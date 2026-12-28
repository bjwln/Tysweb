'use strict';
/* 博客管理端前端 SPA(无构建,原生 JS) */

// ---------- 基础工具 ----------
const $ = s => document.querySelector(s);
const main = () => $('#main');

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function toast(msg, type) {
  const t = document.createElement('div');
  t.className = 'toast-item ' + (type || '');
  t.textContent = msg;
  $('#toast').appendChild(t);
  setTimeout(() => t.remove(), type === 'err' ? 6000 : 3000);
}
function fmtSize(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + 'B';
  if (n < 1048576) return (n / 1024).toFixed(1) + 'K';
  return (n / 1048576).toFixed(1) + 'M';
}
function fmtTime(ts) {
  const d = new Date(ts);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// 'YYYY-MM-DD HH:mm:ss' ⇄ datetime-local
function dtToLocal(s) { return String(s || '').slice(0, 16).replace(' ', 'T'); }
function localToDt(s) { return String(s || '').replace('T', ' ') + (String(s || '').length === 16 ? ':00' : ''); }
function enc(s) { return encodeURIComponent(String(s)); }
function confirmBox(msg) { return window.confirm(msg); }

async function api(path, opts = {}) {
  const headers = Object.assign({}, opts.headers);
  const pw = localStorage.getItem('adminPw');
  if (pw) headers['X-Admin-Token'] = pw;
  const init = { method: opts.method || 'GET', headers };
  if (opts.json !== undefined) { headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.json); init.method = opts.method || 'POST'; }
  if (opts.formData) { init.body = opts.formData; init.method = opts.method || 'POST'; }
  const r = await fetch(path, init);
  if (r.status === 401) { showLogin(); throw new Error('需要登录'); }
  let d = {};
  try { d = await r.json(); } catch { /* ignore */ }
  if (!r.ok) { toast(d.error || ('请求失败 ' + r.status), 'err'); throw new Error(d.error || r.status); }
  return d;
}

// ---------- 登录 ----------
function showLogin() {
  $('#login-mask').style.display = 'flex';
}
async function doLogin() {
  const pw = $('#login-pw').value;
  try {
    const r = await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    if (!r.ok) { $('#login-err').textContent = '密码错误'; return; }
    localStorage.setItem('adminPw', pw);
    $('#login-mask').style.display = 'none';
    route();
  } catch (e) { $('#login-err').textContent = '网络错误'; }
}
$('#login-pw').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin(); });

// ---------- 路由 ----------
let pollTimer = null;
function clearPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }

const ROUTES = [
  [/^#\/dashboard$/, () => vDashboard()],
  [/^#\/posts$/, () => vPosts()],
  [/^#\/drafts$/, () => vPosts('draft')],
  [/^#\/post\/(.+)$/, m => vPostEdit('post', decodeURIComponent(m[1]))],
  [/^#\/draft\/(.+)$/, m => vPostEdit('draft', decodeURIComponent(m[1]))],
  [/^#\/trash$/, () => vTrash()],
  [/^#\/pages$/, () => vPages()],
  [/^#\/page\/(.+)$/, m => vPageEdit(decodeURIComponent(m[1]))],
  [/^#\/research$/, () => vResearch('articles')],
  [/^#\/research\/(\w+)$/, m => vResearch(m[1])],
  [/^#\/data\/widget$/, () => vResearch('widget')], // 旧入口别名
  [/^#\/data(?:\/(\w+))?$/, () => vResearch('yml')], // 旧入口别名
  [/^#\/taxonomy$/, () => vTaxonomy()],
  [/^#\/media$/, () => vMedia()],
  [/^#\/comments$/, () => vComments()],
  [/^#\/stats$/, () => vStats()],
  [/^#\/bangumi$/, () => vBangumi()],
  [/^#\/moyulinks$/, () => vMoyuLinks()],
  [/^#\/build$/, () => vBuild()],
  [/^#\/settings$/, () => vSettings()],
];

function toggleSide(open) {
  $('#app').classList.toggle('nav-open', open);
  $('#nav-open').setAttribute('aria-expanded', String(open));
  if (open) ($('#nav a.active') || $('#nav a')).focus();
  else if ($('#side').contains(document.activeElement)) $('#nav-open').focus();
}
$('#nav').addEventListener('click', () => toggleSide(false));
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#app').classList.contains('nav-open')) toggleSide(false);
});

async function route() {
  clearPoll();
  bgRpClose();
  if (document.getElementById('bg-modal')) bgCloseForm();
  const hash = location.hash || '#/dashboard';
  for (const [re, fn] of ROUTES) {
    const m = re.exec(hash);
    if (m) {
      const seg = hash.split('/')[1];
      const selected = ({ post: 'posts', draft: 'drafts', page: 'pages' })[seg] || seg;
      document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#/' + selected));
      main().scrollTop = 0;
      try { await fn(m); } catch (e) { if (e.message !== '需要登录') console.error(e); }
      return;
    }
  }
  location.hash = '#/dashboard';
}
window.addEventListener('hashchange', route);

// ---------- 仪表盘 ----------
async function vDashboard() {
  main().innerHTML = '<div class="empty">正在读取工作台…</div>';
  const d = await api('/api/dashboard');
  if (location.hash && location.hash !== '#/dashboard') return;
  const edits = d.recentEdits || d.recent;
  const last = edits[0];
  const cfCards = d.cfError
    ? `<div class="card"><div class="num warn">未连接</div><div class="lbl"><a href="#/settings">${esc(d.cfError)}</a></div></div>`
    : `<div class="card"><div class="num">${d.totalPv ?? '-'}</div><div class="lbl">总浏览量 PV</div></div>
       <div class="card"><div class="num">${d.totalUv ?? '-'}</div><div class="lbl">访客数 UV</div></div>
       <div class="card"><div class="num">${d.commentCount ?? '-'}</div><div class="lbl">评论总数</div></div>`;
  main().innerHTML = `
    <div class="page-head"><h2>工作台</h2><div class="spacer"></div>
      <button onclick="newPostDialog()">＋ 新建文章</button>
      <button class="ghost" onclick="location.hash='#/build'">🚀 构建发布</button></div>
    <div class="desk-grid">
      <section class="panel"><div class="page-head"><h2>最近编辑</h2><div class="spacer"></div>
        ${last ? `<a href="#/${last.kind || 'post'}/${enc(last.slug)}">继续写作 →</a>` : ''}</div>
        ${edits.map(p => `<a class="desk-line" href="#/${p.kind || 'post'}/${enc(p.slug)}">
        <span>${esc(p.title)}<small>${p.kind === 'draft' ? '草稿' : p.research ? '科研文章' : '文章'} · ${p.words} 字</small></span>
        <small>${esc(fmtTime(p.mtime).slice(5))}</small></a>`).join('') || '<p class="muted">还没有文章</p>'}
      </section>
      <aside><section class="panel"><h3>本地内容</h3>
        <a href="#/drafts" class="desk-line">草稿箱 <strong>${d.drafts}</strong></a>
        <a href="#/research" class="desk-line">科研记录 <span>管理 →</span></a>
        <a href="#/build" class="desk-line">博客未提交文件 <strong>${d.changes ?? '查看'}</strong></a></section>
        <section class="panel"><h3>线上动态</h3>
        <a href="#/bangumi" class="desk-line">追番有更新 <strong>${d.watchUpdates ?? '查看'}</strong></a>
        <a href="#/comments" class="desk-line">全部评论 <strong>${d.commentCount ?? '查看'}</strong></a>
        <a href="#/stats" class="desk-line">流量统计 <span>查看 →</span></a></section>
      </aside>
    </div>
    <details class="dashboard-stats"><summary>网站统计与热门文章</summary>
    <div class="cards">
      <div class="card"><div class="num">${d.posts}</div><div class="lbl">文章</div></div>
      <div class="card"><div class="num">${d.drafts}</div><div class="lbl">草稿</div></div>
      <div class="card"><div class="num">${(d.words / 10000).toFixed(1)} 万</div><div class="lbl">总字数</div></div>
      <div class="card"><div class="num">${d.tags}</div><div class="lbl">标签</div></div>
      <div class="card"><div class="num">${d.categories}</div><div class="lbl">分类</div></div>
      <div class="card"><div class="num">${d.trash}</div><div class="lbl">回收站</div></div>
      ${cfCards}
    </div>
      <div class="panel"><h3>浏览量 TOP8 <a class="muted" style="float:right;font-size:12px" href="#/stats">全部 →</a></h3>
        ${d.topPosts.length ? `<table><thead><tr><th>页面</th><th>PV</th><th>UV</th></tr></thead><tbody>
        ${d.topPosts.map(p => `<tr><td><code>${esc(p.path)}</code></td><td>${p.pv}</td><td>${p.uv}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">暂无数据(需在设置中配置 Cloudflare Token)</div>'}</div>
    </details>`;
}

// ---------- 新建文章 ----------
async function newPostDialog() {
  let folders = [];
  try { folders = await api('/api/posts/folders'); } catch { /* 忽略 */ }
  const html = `<div class="panel" id="np-panel"><h3>新建文章</h3>
    <div class="toolbar">
      <input type="text" id="np-title" placeholder="标题(必填)" style="width:260px">
      <select id="np-folder"><option value="">📁 根目录(_posts)</option>${folders.map(f => `<option value="${esc(f)}">📁 ${esc(f)}</option>`).join('')}</select>
      <input type="text" id="np-tags" placeholder="标签,逗号分隔(可空)" style="width:180px">
      <input type="text" id="np-cats" placeholder="分类(可空)" style="width:130px">
      <label class="flex checkline"><input type="checkbox" id="np-draft"> 保存为草稿</label>
      <button onclick="createPost()">创建</button>
      <button class="ghost" onclick="$('#np-panel').remove()">取消</button>
    </div></div>`;
  const anchor = main().querySelector('.page-head');
  anchor.insertAdjacentHTML('afterend', html);
  $('#np-title').focus();
}
async function createPost() {
  const title = $('#np-title').value.trim();
  if (!title) { toast('请填写标题', 'err'); return; }
  const tags = $('#np-tags').value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
  const cats = $('#np-cats').value.trim();
  const folder = $('#np-folder') ? $('#np-folder').value : '';
  const r = await api('/api/posts', { json: { title, tags, categories: cats || undefined, folder: folder || undefined, isDraft: $('#np-draft').checked } });
  toast('已创建:' + r.slug, 'ok');
  location.hash = (r.kind === 'draft' ? '#/draft/' : '#/post/') + enc(r.slug);
}

// ---------- 文章/草稿列表 ----------
let postCache = [];
let folderCache = [];
async function vPosts(kind) {
  kind = kind || 'post';
  [postCache, folderCache] = await Promise.all([
    api(kind === 'draft' ? '/api/drafts' : '/api/posts'),
    api('/api/posts/folders' + (kind === 'draft' ? '?type=draft' : '')).catch(() => []),
  ]);
  const tags = [...new Set(postCache.flatMap(p => p.tags))].sort();
  const cats = [...new Set(postCache.flatMap(p => p.categories))].sort();
  main().innerHTML = `
    <div class="page-head"><h2>${kind === 'draft' ? '草稿箱' : '文章管理'}</h2><div class="spacer"></div>
      <button onclick="newPostDialog()">＋ 新建</button></div>
    <div class="toolbar">
      <input type="search" placeholder="搜索标题…" oninput="filterPosts('${kind}')">
      <select onchange="filterPosts('${kind}')"><option value="">全部文件夹</option>${folderCache.map(f => `<option>${esc(f)}</option>`).join('')}</select>
      <select onchange="filterPosts('${kind}')"><option value="">全部标签</option>${tags.map(t => `<option>${esc(t)}</option>`).join('')}</select>
      <select onchange="filterPosts('${kind}')"><option value="">全部分类</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select>
      <span class="muted" id="post-count"></span></div>
    <div class="panel" style="padding:0"><table class="post-list"><thead>
      <tr><th>标题</th><th>日期</th><th>标签</th><th>分类</th><th>字数</th><th>标记</th><th style="width:220px">操作</th></tr>
    </thead><tbody id="post-rows"></tbody></table></div>`;
  renderPostRows(kind, postCache);
}
function renderPostRows(kind, list) {
  $('#post-rows').innerHTML = list.length ? list.map(p => {
    const fk = kind === 'draft' ? 'draft' : 'post';
    return `<tr>
    <td><a href="#/${fk}/${enc(p.slug)}">${esc(p.title)}</a>${p.parseError ? ' <span class="muted">⚠️</span>' : ''}${p.folder ? ` <span class="chip" title="所在文件夹">📁 ${esc(p.folder)}</span>` : ''}</td>
    <td class="muted">${esc(p.date).slice(0,10)}</td>
    <td>${p.tags.map(t => `<span class="chip">${esc(t)}</span>`).join(' ')}</td>
    <td class="muted">${esc(p.categories.join(', '))}</td>
    <td class="muted">${p.words}</td>
    <td>${p.research ? `<span class="chip">科研 · ${esc(p.research)}</span>` : ''}${p.sticky ? `<span class="chip">置顶${p.sticky}</span>` : ''}${p.mathjax ? '<span class="chip">公式</span>' : ''}</td>
    <td>${kind === 'draft' ? `<button class="small" onclick="publishDraft('${esc(p.slug)}')">发布</button>` : ''}
        <button class="small ghost" onclick="location.hash='#/${fk}/${enc(p.slug)}'">编辑</button>
        <button class="small ghost" onclick="movePostPrompt('${fk}','${esc(p.slug)}','${esc(p.folder || '')}')">移动</button>
        <button class="small danger" onclick="deletePost('${kind}','${esc(p.slug)}')">删除</button></td>
  </tr>`;
  }).join('') : '<tr><td colspan="7" class="empty">空空如也</td></tr>';
  const el = $('#post-count'); if (el) el.textContent = `共 ${list.length} 篇`;
}
function filterPosts(kind) {
  const q = $('input[type="search"]').value.trim().toLowerCase();
  const [folderSel, tagSel, catSel] = document.querySelectorAll('.toolbar select');
  const list = postCache.filter(p =>
    (!q || p.title.toLowerCase().includes(q)) &&
    (!folderSel.value || (p.folder || '') === folderSel.value) &&
    (!tagSel.value || p.tags.includes(tagSel.value)) &&
    (!catSel.value || p.categories.includes(catSel.value)));
  renderPostRows(kind, list);
}
async function movePostPrompt(kind, slug, folder) {
  const to = window.prompt(`移动「${slug}」到文件夹(留空 = 根目录 _posts,可用 / 多级,如 research):`, folder || '');
  if (to === null) return;
  const r = await api(`/api/posts/${enc(slug)}/move?type=${kind}`, { method: 'POST', json: { folder: to.trim() } });
  toast('已移动到 ' + (r.slug || slug), 'ok');
  route();
}
async function publishDraft(slug) {
  if (!(await confirmBox(`发布草稿「${slug}」到 _posts?`))) return;
  await api(`/api/posts/${enc(slug)}/publish`, { method: 'POST' });
  toast('已发布到文章列表', 'ok');
  route();
}
async function deletePost(kind, slug) {
  if (!(await confirmBox(`把「${slug}」移入回收站?\n(md 文件和图片资源文件夹会一起移入,可在回收站恢复)`))) return;
  await api(`/api/posts/${enc(slug)}?type=${kind}`, { method: 'DELETE' });
  toast('已移入回收站', 'ok');
  if (location.hash.includes(enc(slug))) location.hash = kind === 'draft' ? '#/drafts' : '#/posts';
  else route();
}

// ---------- 文章编辑器 ----------
let ED = null; // 当前编辑器状态
async function vPostEdit(kind, slug) {
  const p = await api(`/api/posts/${enc(slug)}?type=${kind}`);
  ED = { kind, slug, orig: p.data, data: p.data, body: p.body, assets: p.assets, origTitle: p.data.title, origDate: p.data.date, dir: p.dir, dirty: false };
  const isPost = kind === 'post';
  const d = p.data;
  main().innerHTML = `
    <div class="page-head">
      <a href="${isPost ? '#/posts' : '#/drafts'}">← 返回</a>
      <span class="muted" style="font-size:12px" id="ed-path">${esc(p.dir)}/${esc(p.file || slug + '.md')}</span>
      <div class="spacer"></div>
      <span class="muted" id="ed-words"></span>
      <span id="ed-state">本地文件</span>
      <button class="ghost" id="ed-options" aria-expanded="false" aria-controls="ed-fields" onclick="toggleFields()">发布设置</button>
      <button class="ghost" onclick="togglePreview()" id="btn-preview">隐藏预览</button>
      <button onclick="savePost(false)">保存到本地</button></div>
    <div id="ed-warn"></div>
    ${p.parseError ? `<div class="errbox">frontmatter 解析失败:${esc(d.__parseError)}<br>请先手动修复 YAML,否则保存可能丢失 frontmatter。</div>` : ''}
    <div class="panel writing">
      <input id="f-title" aria-label="标题" placeholder="文章标题" value="${esc(d.title || '')}">
      <aside id="ed-fields" hidden>
        <div class="fm-grid">
        <label>文章摘要<textarea id="f-desc" placeholder="选填，首页列表不显示">${esc(d.description || '')}</textarea></label>
        <label>日期<input type="datetime-local" id="f-date" value="${dtToLocal(d.date)}" step="1"></label>
        <label>标签(逗号分隔)<input id="f-tags" value="${esc((Array.isArray(d.tags) ? d.tags : d.tags ? [d.tags] : []).join(', '))}"></label>
        <label>分类(逗号分隔)<input id="f-cats" value="${esc((Array.isArray(d.categories) ? d.categories : d.categories ? [d.categories] : []).join(', '))}"></label>
        <label>封面图片<input id="f-cover" value="${esc(d.cover || '')}" placeholder="cover.jpg / /images/x.png / URL"></label>
        <label>封面显示<select id="f-coverfit">${['', 'contain', 'cover'].map(v => `<option value="${v}" ${d.cover_fit === v ? 'selected' : ''}>${v === 'contain' ? '完整显示' : v === 'cover' ? '填满裁切' : '默认'}</option>`).join('')}</select></label>
        <label>置顶顺序<input type="number" id="f-sticky" value="${d.sticky ?? ''}" style="width:100%"></label>
        <details ${d.research ? 'open' : ''}><summary>科研属性</summary>
        <label>研究计划标识<input id="f-research" value="${esc(d.research || '')}" placeholder="如 literature(科研文章)"></label>
        <label>科研排序<input type="number" id="f-rorder" value="${d.research_order ?? ''}" style="width:100%"></label></details>
        <label class="checkline"><input type="checkbox" id="f-mathjax" ${d.mathjax ? 'checked' : ''}> 数学公式</label>
        </div>
      </aside>
      <div class="writing-body">
      <div class="toolbar" style="margin-bottom:8px">
        <button class="small ghost" onclick="mdWrap('**','**')">B 粗体</button>
        <button class="small ghost" onclick="mdWrap('*','*')">I 斜体</button>
        <button class="small ghost" onclick="mdWrap('==','==')">高亮</button>
        <button class="small ghost" onclick="mdLine('### ')">H3</button>
        <button class="small ghost" onclick="mdWrap('\\n> ','')">引用</button>
        <button class="small ghost" onclick="mdWrap('\\n\`\`\`\\n','\\n\`\`\`\\n')">代码块</button>
        <button class="small ghost" onclick="mdWrap('[', '](https://)')">链接</button>
        <button class="small ghost" onclick="$('#ed-file').click()">🖼 上传图片</button>
        <input type="file" id="ed-file" multiple accept="image/*,application/pdf" style="display:none" onchange="uploadEditorFiles(this.files)">
        <span class="muted" style="font-size:12px">支持直接粘贴 / 拖拽图片到编辑器</span></div>
      <div class="editor-wrap" id="ed-wrap">
        <textarea id="ta-editor" spellcheck="false">${esc(p.body)}</textarea>
        <div id="preview-pane"></div>
      </div>
      <div class="asset-strip" id="asset-strip"></div></div>
    </div>`;
  const ta = $('#ta-editor');
  if (matchMedia('(max-width: 760px)').matches) togglePreview();
  $('.writing').addEventListener('input', () => { ED.dirty = true; $('#ed-state').textContent = '尚未保存'; }, true);
  ta.addEventListener('input', () => { ED.body = ta.value; schedulePreview(); updateWords(); });
  ta.addEventListener('paste', editorPaste);
  ta.addEventListener('drop', editorDrop);
  ta.addEventListener('dragover', e => e.preventDefault());
  ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); savePost(false); } });
  $('#f-title').addEventListener('change', checkPermalinkChange);
  $('#f-date').addEventListener('change', checkPermalinkChange);
  renderPreview();
  updateWords();
  checkPermalinkChange();
  renderAssets();
}

function collectForm() {
  const d = ED.data;
  const num = v => v === '' ? undefined : Number(v);
  d.title = $('#f-title').value.trim() || d.title || '无标题';
  const dt = $('#f-date').value;
  if (dt) d.date = localToDt(dt);
  const setList = (id, key) => {
    const arr = $(id).value.split(/[,，]/).map(s => s.trim()).filter(Boolean);
    if (arr.length) d[key] = arr.length === 1 ? arr[0] : arr; else delete d[key];
  };
  setList('#f-tags', 'tags');
  setList('#f-cats', 'categories');
  const str = (id, key) => { const v = $(id).value.trim(); if (v) d[key] = v; else delete d[key]; };
  str('#f-desc', 'description'); str('#f-cover', 'cover'); str('#f-coverfit', 'cover_fit'); str('#f-research', 'research');
  const n = (id, key) => { const v = num($(id).value); if (v !== undefined && !isNaN(v)) d[key] = v; else delete d[key]; };
  n('#f-sticky', 'sticky'); n('#f-rorder', 'research_order');
  if ($('#f-mathjax').checked) d.mathjax = true; else delete d.mathjax;
}
async function savePost(silent) {
  collectForm();
  const state = $('#ed-state');
  ED.dirty = false;
  const r = await api(`/api/posts/${enc(ED.slug)}?type=${ED.kind}`, { method: 'PUT', json: { data: ED.data, body: ED.body } });
  if (!state.isConnected) return;
  if (!ED.dirty) state.textContent = '已保存到本地';
  // 标题改名后文件名随动:更新编辑器状态、地址栏与资源路径前缀
  if (r.slug && r.slug !== ED.slug) {
    ED.slug = r.slug;
    history.replaceState(null, '', `#/${ED.kind === 'draft' ? 'draft' : 'post'}/${enc(r.slug)}`);
    const pathEl = $('#ed-path');
    if (pathEl) pathEl.textContent = `${ED.dir}/${r.slug.split('/').pop()}.md`;
    renderAssets();
  }
  ED.origTitle = ED.data.title; ED.origDate = ED.data.date; checkPermalinkChange();
  if (r.warnings && r.warnings.length) toast(r.warnings.join(' '), 'err');
  else if (!silent && !ED.dirty) toast(r.renamed ? '已保存到本地(md 与图片文件夹已随标题重命名),尚未推送 GitHub' : '已保存到本地,尚未推送 GitHub', 'ok');
}
function permalinkOf(title, date) {
  const d = String(date || '');
  const [y, m, day] = [d.slice(0, 4), d.slice(5, 7), d.slice(8, 10)];
  return `/${y}/${m}/${day}/${title}/`;
}
function checkPermalinkChange() {
  const el = $('#ed-warn'); if (!el || !ED) return;
  const t1 = $('#f-title').value.trim(), t2 = $('#f-date').value;
  const changed = (t1 && t1 !== ED.origTitle) || (t2 && localToDt(t2) !== String(ED.origDate));
  el.innerHTML = changed
    ? `<div class="warnbox">⚠️ 标题/日期被修改:文章 URL 由 <code>${esc(permalinkOf(ED.origTitle, ED.origDate))}</code> 变为 <code>${esc(permalinkOf(t1, localToDt(t2)))}</code>,已积累的浏览量统计将无法自动延续,确认无外链依赖再保存。</div>`
    : '';
}
function updateWords() {
  const cjk = (ED.body.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (ED.body.match(/[A-Za-z0-9][A-Za-z0-9'_-]*/g) || []).length;
  const el = $('#ed-words'); if (el) el.textContent = `字数 ${cjk + latin}`;
}
function toggleFields() {
  const fields = $('#ed-fields');
  fields.hidden = !fields.hidden;
  $('#ed-options').setAttribute('aria-expanded', String(!fields.hidden));
}
function togglePreview() {
  const w = $('#ed-wrap');
  w.classList.toggle('no-preview');
  $('#btn-preview').textContent = w.classList.contains('no-preview') ? '显示预览' : '隐藏预览';
}
let pvTimer = null;
function schedulePreview() { clearTimeout(pvTimer); pvTimer = setTimeout(renderPreview, 400); }
function renderPreview() {
  if (!ED || !window.marked) return;
  let html;
  try { html = marked.parse(ED.body || ''); }
  catch (e) { $('#preview-pane').textContent = '预览出错: ' + e.message; return; }
  // 图片路径改写:让预览面板能经 /asset/ 服务显示图片
  const base = ED.kind === 'page'
    ? '/asset/page/' + ED.id.replace(/\/?index\.md$/, '').split('/').map(enc).join('/') + '/'
    : (ED.kind === 'draft' ? '/asset/draft/' : '/asset/post/') + enc(ED.slug) + '/';
  $('#preview-pane').innerHTML = html.replace(/<img([^>]*?)src="([^"]*)"([^>]*?)>/g, (m, a, src, b) => {
    if (/^(https?:|data:|\/asset\/)/.test(src)) return m;
    if (src.startsWith('../images/')) src = src.slice(2);
    if (src.startsWith('/images/')) return `<img${a}src="/asset/images/${src.slice(8)}"${b}>`;
    if (src.startsWith('/')) return m; // 站内绝对路径,预览不解析,保持原样
    if (ED.kind !== 'page') {
      const folder = ED.slug.split('/').pop() + '/';
      src = src.replace(/^\.\//, '');
      if (src.startsWith(encodeURI(folder)) || src.startsWith(folder)) src = src.slice(src.indexOf('/') + 1);
    }
    return `<img${a}src="${base}${src}"${b}>`;
  });
}

// 编辑器 markdown 工具
function mdWrap(pre, post) {
  const ta = $('#ta-editor');
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
  ta.value = v.slice(0, s) + pre + v.slice(s, e) + post + v.slice(e);
  ta.selectionStart = s + pre.length; ta.selectionEnd = e + pre.length;
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
function mdLine(pre) {
  const ta = $('#ta-editor');
  const s = ta.selectionStart, v = ta.value;
  const ls = v.lastIndexOf('\n', s - 1) + 1;
  ta.value = v.slice(0, ls) + pre + v.slice(ls);
  ta.selectionStart = ta.selectionEnd = s + pre.length;
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
function insertAtCursor(text) {
  const ta = $('#ta-editor');
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value;
  ta.value = v.slice(0, s) + text + v.slice(e);
  ta.selectionStart = ta.selectionEnd = s + text.length;
  ta.focus(); ta.dispatchEvent(new Event('input'));
}
async function editorPaste(e) {
  const items = [...(e.clipboardData?.items || [])].filter(i => i.type.startsWith('image/'));
  if (!items.length) return;
  e.preventDefault();
  for (const it of items) {
    const blob = it.getAsFile();
    if (blob) await uploadEditorFiles([blob]);
  }
}
async function editorDrop(e) {
  e.preventDefault();
  await uploadEditorFiles(e.dataTransfer.files);
}
async function uploadEditorFiles(fileList) {
  const files = [...fileList].filter(f => f.type.startsWith('image/') || f.type === 'application/pdf');
  if (!files.length || !ED) return;
  const fd = new FormData();
  files.forEach(f => {
    const ext = (f.name.match(/\.\w+$/) || ['.png'])[0];
    fd.append('files', f, f.name || `paste-${Date.now()}${ext}`);
  });
  const r = await api(`/api/posts/${enc(ED.slug)}/assets?type=${ED.kind}`, { formData: fd });
  for (const name of r.saved) {
    if (name.toLowerCase().endsWith('.pdf')) insertAtCursor(`[${name}](${name})`);
    else insertAtCursor(`![](${name})`);
  }
  toast('已上传 ' + r.saved.length + ' 个文件', 'ok');
  const p = await api(`/api/posts/${enc(ED.slug)}?type=${ED.kind}`);
  ED.assets = p.assets;
  renderAssets();
}
async function renderAssets() {
  const el = $('#asset-strip'); if (!el) return;
  const base = (ED.kind === 'draft' ? '/asset/draft/' : '/asset/post/') + enc(ED.slug) + '/';
  const isImg = a => /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i.test(a);
  el.innerHTML = ED.assets.map(a => {
    const snippet = isImg(a) ? `![](${a})` : `[${a}](${a})`;
    return `<div class="asset" title="${esc(a)}(点击插入到正文)" onclick="insertAtCursor('${snippet}')">
    ${isImg(a) ? `<img src="${base}${enc(a)}" loading="lazy">` : esc(a)}
    <span class="del" onclick="delAsset(event,'${esc(a)}')">✕</span></div>`;
  }).join('');
}
async function delAsset(e, name) {
  e.stopPropagation();
  if (!(await confirmBox('删除资源文件 ' + name + '?(不影响正文)'))) return;
  await api(`/api/posts/${enc(ED.slug)}/assets/${enc(name)}?type=${ED.kind}`, { method: 'DELETE' });
  ED.assets = ED.assets.filter(a => a !== name);
  renderAssets();
}

// ---------- 回收站 ----------
async function vTrash() {
  const list = await api('/api/trash');
  main().innerHTML = `
    <div class="page-head"><h2>回收站</h2><span class="muted">删除的文章先存放在这里,确认不需要后再彻底删除</span></div>
    <div class="panel" style="padding:0"><table><thead><tr><th>标题</th><th>文件名</th><th>类型</th><th>删除时间</th><th>操作</th></tr></thead><tbody>
    ${list.length ? list.map(t => `<tr>
      <td>${esc(t.title)}</td><td><code>${esc(t.slug)}.md</code></td><td>${t.kind === 'draft' ? '草稿' : '文章'}</td>
      <td class="muted">${esc(t.deletedAt)}</td>
      <td><button class="small" onclick="restoreTrash('${t.id}')">恢复</button>
          <button class="small danger" onclick="purgeTrash('${t.id}')">彻底删除</button></td></tr>`).join('')
      : '<tr><td colspan="5" class="empty">回收站是空的</td></tr>'}
    </tbody></table></div>`;
}
async function restoreTrash(id) {
  await api(`/api/trash/${id}/restore`, { method: 'POST' });
  toast('已恢复', 'ok'); route();
}
async function purgeTrash(id) {
  if (!(await confirmBox('彻底删除?此操作不可恢复!'))) return;
  await api(`/api/trash/${id}`, { method: 'DELETE' });
  toast('已彻底删除', 'ok'); route();
}

// ---------- 页面 ----------
async function vPages() {
  const list = await api('/api/pages');
  main().innerHTML = `
    <div class="page-head"><h2>页面管理</h2><span class="muted">自定义页面(科研/追番/热门等)依赖主题模板,这里只做内容编辑</span></div>
    <div class="panel" style="padding:0"><table><thead><tr><th>路径</th><th>标题</th><th>type</th><th>字数</th><th>操作</th></tr></thead><tbody>
    ${list.map(p => `<tr>
      <td><code>${esc(p.id)}</code></td><td><a href="#/page/${enc(p.id)}">${esc(p.title)}</a></td>
      <td class="muted">${esc(p.type) || '-'}</td><td class="muted">${p.words}</td>
      <td><button class="small ghost" onclick="location.hash='#/page/${enc(p.id)}'">编辑</button></td></tr>`).join('')}
    </tbody></table></div>`;
}
async function vPageEdit(id) {
  const p = await api('/api/pages/detail?p=' + encodeURIComponent(id));
  ED = { kind: 'page', id, orig: p.data, data: p.data, body: p.body };
  const d = p.data;
  main().innerHTML = `
    <div class="page-head"><a href="#/pages">← 返回</a><code>${esc(id)}</code><div class="spacer"></div>
      <button class="ghost" onclick="togglePreview()" id="btn-preview">👁 预览中</button>
      <button onclick="savePage()">💾 保存 (Ctrl+S)</button></div>
    ${p.parseError ? `<div class="errbox">frontmatter 解析失败:${esc(d.__parseError)}</div>` : ''}
    <div class="panel">
      <div class="fm-grid">
        <label>标题<input id="f-title" value="${esc(d.title || '')}"></label>
        <label>type<input id="f-type" value="${esc(d.type || '')}" placeholder="research / bangumi / 空"></label>
        <label>description<input id="f-desc" value="${esc(d.description || '')}"></label>
        <label>日期<input type="datetime-local" id="f-date" value="${dtToLocal(d.date)}" step="1"></label>
      </div>
      <p class="muted mb8" style="font-size:12px">其余 frontmatter 字段(top_img/aside/comment 等)编辑时原样保留。</p>
      <div class="editor-wrap" id="ed-wrap">
        <textarea id="ta-editor" spellcheck="false">${esc(p.body)}</textarea>
        <div id="preview-pane"></div>
      </div>
    </div>`;
  const ta = $('#ta-editor');
  ta.addEventListener('input', () => { ED.body = ta.value; schedulePreview(); });
  ta.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); savePage(); } });
  renderPreview();
}
async function savePage() {
  const d = ED.data;
  d.title = $('#f-title').value.trim() || d.title;
  const t = $('#f-type').value.trim(); if (t) d.type = t; else delete d.type;
  const de = $('#f-desc').value.trim(); if (de) d.description = de; else delete d.description;
  const dt = $('#f-date').value; if (dt) d.date = localToDt(dt);
  await api('/api/pages/detail?p=' + encodeURIComponent(ED.id), { method: 'PUT', json: { data: d, body: ED.body } });
  toast('页面已保存', 'ok');
}

// ---------- 科研文章 ----------
let DF = null; // research.yml 编辑状态(原始编辑 / 文章管理共用)
let RA = null; // 文章管理视图状态 { curPi, posts }

async function vResearch(tab = 'articles') {
  main().innerHTML = `
    <div class="page-head"><h2>科研文章</h2>
      <a href="#/research" class="${tab === 'articles' ? '' : 'muted'}">文章管理</a>
      <a href="#/research/yml" class="${tab === 'yml' ? '' : 'muted'}">计划与时间线</a>
      <a href="#/research/widget" class="${tab === 'widget' ? '' : 'muted'}">侧栏设置</a></div>
    <div id="data-body"></div>`;
  if (tab === 'yml') { if (RA) RA.origLinks = null; await vDataResearch(); } // 原始编辑不做行内改名检测
  else if (tab === 'widget') await vDataWidget();
  else if (tab === 'bangumi') await vBangumiMigrated();
  else await vResearchArticles();
}

// —— 文章管理:按计划(科研页 plans)增删改查 ——
async function vResearchArticles() {
  const [r, posts] = await Promise.all([api('/api/data/research'), api('/api/posts')]);
  DF = { parsed: r.parsed, titles: r.titles };
  // 记住加载时的 link 快照,保存时用来识别「行内改 link = 改文章标题」
  RA = { curPi: Math.min(RA?.curPi || 0, Math.max((r.parsed.plans || []).length - 1, 0)), posts,
    origLinks: r.parsed.plans.map(p => (p.timeline || []).map(t => String(t.link || ''))) };
  $('#data-body').innerHTML = `
    ${r.warnings.length ? `<div class="warnbox">⚠️ 检测到 ${r.warnings.length} 条断链(link 与任何文章标题都不匹配,点条目上的「＋ 建文章」可就地补建):<br>${r.warnings.map(esc).join('<br>')}</div>` : ''}
    <div class="plan-tabs" id="ra-plan-tabs"></div>
    <div id="ra-plan-box"></div>
    <datalist id="dl-titles">${DF.titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
  renderPlanTabs();
  renderPlanBox();
}
function planCount(plan) {
  return (plan.timeline || []).filter(t => t.date && t.status !== 'planned' && RA.posts.some(p => p.research && p.title === t.link)).length;
}
function renderPlanTabs() {
  $('#ra-plan-tabs').innerHTML = DF.parsed.plans.map((p, i) =>
    `<button class="chip plan-tab ${i === RA.curPi ? 'active' : ''}" onclick="switchPlan(${i})">${esc(p.title || p.key || '计划' + (i + 1))} · ${planCount(p)}${p.unlimited ? '' : '/' + (p.total ?? 0)}</button>`
  ).join('') + `<a class="chip plan-tab" href="#/research/yml" title="编辑计划字段/进度轴/项目信息">⚙ 计划设置</a>`;
}
function switchPlan(i) {
  RA.curPi = i;
  renderPlanTabs();
  renderPlanBox();
}
function renderPlanBox() {
  const plan = DF.parsed.plans[RA.curPi];
  const box = $('#ra-plan-box');
  if (!plan) { box.innerHTML = '<div class="panel"><div class="empty">暂无计划,请到「research.yml 原始编辑」新增</div></div>'; return; }
  const tl = plan.timeline || [];
  const linked = tl.filter(t => t.link && RA.posts.some(p => p.title === t.link)).length;
  box.innerHTML = `
    <div class="panel">
      <div class="ra-head">
        <strong>${esc(plan.title || plan.key || '计划')}</strong>
        <span class="muted">已整理 ${planCount(plan)}${plan.unlimited ? '' : '/' + (plan.total ?? 0)} ${esc(plan.unit || '条')}</span>
        ${plan.goal ? `<span class="muted">目标 · ${esc(plan.goal)}</span>` : ''}
        <span class="spacer"></span>
        <span class="muted">${linked}/${tl.length} 已关联文章</span>
        <button onclick="newResearchDialog()">＋ 新建文章</button>
      </div>
      ${tl.length ? tl.map((t, ti) => renderRaRow(plan, RA.curPi, ti)).reverse().join('') : '<p class="muted">暂无记录，点击「新建文章」开始。</p>'}
      <div class="toolbar mt8 ra-save">
        <button onclick="saveResearch()">💾 保存修改</button>
        <button class="ghost" onclick="addTimeline(RA.curPi);renderPlanBox()">＋ 仅加空白条目</button>
        <span class="muted" id="ra-save-hint"></span>
        <span class="muted">修改后请保存。新建与删除会立即写入本地。</span>
      </div>
    </div>`;
}
function renderRaRow(plan, pi, ti) {
  const t = plan.timeline[ti] || {};
  const post = t.link ? RA.posts.find(p => p.title === t.link) : null;
  const status = post
    ? `<span class="chip chip-ok" title="已匹配文章 ${esc(post.slug)}">✓ 已关联</span>`
    : t.link ? '<span class="chip chip-warn" title="link 与任何文章标题都不匹配">⚠ 断链</span>'
      : '<span class="chip">○ 未关联</span>';
  const act = post
    ? `<button class="small" onclick="location.hash='#/post/${enc(post.slug)}'">📝 编辑文章</button>`
    : `<button class="small" onclick="newResearchDialog(${pi},${ti})" title="创建文章并就地替换这条条目(link=标题)">＋ 建文章</button>`;
  const track = (plan.tracks || []).find(tr => tr.key === t.track);
  return `<details class="ra-item" ${t.link ? '' : 'open'}>
    <summary><span>${esc(t.date || '待定')}</span><strong>${esc(t.label || t.link || t.title || '新条目')}</strong>
      <span>${esc(track?.axis_label || t.track || '')}</span>${status}</summary>
    <div class="ra-row">
      <label>日期<input type="date" value="${esc(t.date || '')}" onchange="raSet(${pi},${ti},'date',this.value)"></label>
      <label>方向<select onchange="raSet(${pi},${ti},'track',this.value)">${raTrackOptions(plan, t.track)}</select></label>
      <label>科研页短标题<input value="${esc(t.label || '')}" oninput="raSet(${pi},${ti},'label',this.value)"></label>
      <label>同日排序<input type="number" value="${esc(t.order ?? ti)}" oninput="raSet(${pi},${ti},'order',Number(this.value))"></label>
      <label class="ra-wide">关联文章标题（改为新标题会同步重命名原文章）<input list="dl-titles" value="${esc(t.link || '')}" oninput="raSet(${pi},${ti},'link',this.value)"></label>
      <label class="ra-wide">摘要<textarea oninput="raSet(${pi},${ti},'summary',this.value)">${esc(t.summary || '')}</textarea></label>
      <div class="ra-acts ra-wide">${act}
        <button class="small ghost" onclick="delResearchArticle(${pi},${ti})">${post ? '移除并将文章移入回收站' : '移除条目'}</button></div>
    </div>
  </details>`;
}
function raTrackOptions(plan, cur) {
  return '<option value="">轴?</option>' + (plan.tracks || []).map(tr =>
    `<option value="${esc(tr.key)}" ${cur === tr.key ? 'selected' : ''}>${esc(tr.axis_label || tr.key)}</option>`).join('');
}
// 行内编辑时间线元信息(仅改内存,点「保存修改」才写入)
function raSet(pi, ti, key, val) {
  const t = DF.parsed.plans[pi]?.timeline?.[ti];
  if (!t) return;
  t[key] = val;
  const hint = $('#ra-save-hint');
  if (hint) hint.textContent = '有未保存修改';
}

// 新建科研文章:md+资源文件夹在 _posts/research/ 生成,timeline 同步写入,然后直接进编辑器
function newResearchDialog(pi, ti) {
  if (!DF) return;
  const plans = DF.parsed.plans;
  if (pi == null) pi = RA?.curPi ?? 0;
  const plan = plans[pi] || plans[0];
  if (!plan) { toast('请先在「research.yml 原始编辑」里新增计划', 'err'); return; }
  pi = plans.indexOf(plan);
  const t = (ti != null && plan.timeline?.[ti]) ? plan.timeline[ti] : null;
  const d = new Date();
  const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const html = `<div class="panel" id="ra-np"><h3>${t ? '补建文章(就地替换该条目)' : '新建科研文章'}</h3>
    <div class="fm-grid">
      <label>计划<select id="ra-np-plan" ${t ? 'disabled' : ''}>${plans.map((p, i) => `<option value="${i}" ${i === pi ? 'selected' : ''}>${esc(p.title || p.key || '计划' + (i + 1))}</option>`).join('')}</select></label>
      <label>标题(必填)<input id="ra-np-title" value="${esc(t ? (t.link || t.title || '') : '')}" placeholder="论文/文章标题"></label>
      <label>日期<input type="date" id="ra-np-date" value="${esc(t?.date || today)}"></label>
      <label>进度轴 track<select id="ra-np-track">${raTrackOptions(plan, t?.track)}</select></label>
      <label>label(时间线卡片短标)<input id="ra-np-label" value="${esc(t?.label || '')}"></label>
      <label>标签(逗号分隔)<input id="ra-np-tags" placeholder="论文,多智能体"></label>
      <label class="wide">时间线摘要 summary<textarea id="ra-np-summary">${esc(t?.summary || '')}</textarea></label>
      <label class="wide">文章简介 description(留空则用摘要)<textarea id="ra-np-desc"></textarea></label>
    </div>
    <div class="toolbar">
      <button onclick="createResearchArticle(${pi}${t ? ',' + ti : ''})">创建</button>
      <button class="ghost" onclick="$('#ra-np').remove()">取消</button>
      <span class="muted">创建 = 在 source/_posts/research/ 生成 md + 同名图片文件夹(frontmatter 自动带 research/research_order),并写入该计划 timeline(link=标题)</span>
    </div></div>`;
  main().querySelector('.page-head').insertAdjacentHTML('afterend', html);
  if (!t) $('#ra-np-plan').addEventListener('change', e => {
    const p = plans[Number(e.target.value)] || {};
    $('#ra-np-track').innerHTML = raTrackOptions(p, null);
  });
  $('#ra-np-title').focus();
}
async function createResearchArticle(pi, ti) {
  const plan = DF.parsed.plans[pi];
  const title = $('#ra-np-title').value.trim();
  if (!title) { toast('请填写标题', 'err'); return; }
  const body = {
    planKey: plan.key || plan.title,
    title,
    date: $('#ra-np-date').value,
    track: $('#ra-np-track')?.value || '',
    label: $('#ra-np-label').value.trim(),
    tags: $('#ra-np-tags').value.split(/[,，]/).map(s => s.trim()).filter(Boolean),
    summary: $('#ra-np-summary').value,
    description: $('#ra-np-desc').value.trim(),
  };
  if (ti != null) body.replaceTimelineIndex = ti;
  const r = await api('/api/research/articles', { json: body });
  const np = $('#ra-np'); if (np) np.remove();
  toast(`已创建:${r.slug},正在打开编辑器`, 'ok');
  location.hash = '#/post/' + enc(r.slug);
}
// 删除 = 时间线条目移除 + 关联文章本体(md+图片)进回收站
async function delResearchArticle(pi, ti) {
  const plan = DF.parsed.plans[pi];
  const t = plan?.timeline?.[ti];
  if (!t) return;
  const post = t.link ? RA.posts.find(p => p.title === t.link) : null;
  const msg = post
    ? `删除「${t.title || t.link}」?\n· research.yml 时间线条目将被移除\n· 文章「${post.title}」(md + 图片文件夹)移入回收站,可在回收站恢复`
    : `删除时间线条目「${t.title || t.date || ti}」?(未关联文章,仅移除条目)`;
  if (!(await confirmBox(msg))) return;
  if (post) await api('/api/posts/' + enc(post.slug), { method: 'DELETE' });
  plan.timeline.splice(ti, 1);
  await api('/api/data/research', { method: 'PUT', json: { parsed: DF.parsed } });
  toast(post ? '条目已移除,文章已进回收站' : '条目已移除', 'ok');
  route();
}

// —— research.yml 原始编辑 ——
async function vDataResearch() {
  const r = await api('/api/data/research');
  DF = { parsed: r.parsed, titles: r.titles };
  const P = DF.parsed;
  const box = $('#data-body');
  box.innerHTML = `
    <div class="panel"><h3>项目信息</h3><div class="fm-grid">
      <label>项目名称<input id="r-project" value="${esc(P.project || '')}"></label>
      <label>研究方向<input id="r-focus" value="${esc(P.focus || '')}"></label>
      <label class="wide">项目简介<input id="r-desc" value="${esc(P.description || '')}"></label>
      <label>当前阶段<input id="r-stage" value="${esc(P.current_stage || '')}"></label>
      <label>更新日期<input id="r-updated" value="${esc(P.updated || '')}" placeholder="YYYY-MM-DD"></label>
    </div></div>
    <div id="plans-box"></div>
    <div class="toolbar"><button onclick="addPlan()">＋ 新增计划</button>
      <button onclick="saveResearch()">💾 保存 research.yml</button>
      <span class="muted">timeline 的 link 用于跳转文章,必须与文章标题完全一致(可用下拉补全)</span></div>
    <div id="data-warn"></div>
    <datalist id="dl-titles">${DF.titles.map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
  renderPlans();
  bindProjectFields();
}
function bindProjectFields() {
  [['r-project', 'project'], ['r-focus', 'focus'], ['r-desc', 'description'], ['r-stage', 'current_stage'], ['r-updated', 'updated']]
    .forEach(([id, key]) => $('#' + id).addEventListener('input', e => { DF.parsed[key] = e.target.value; }));
}
function renderPlans() {
  const el = $('#plans-box');
  if (!el) return; // 文章管理视图没有原始编辑容器(addTimeline 等共用函数会触发本次渲染)
  $('#plans-box').innerHTML = DF.parsed.plans.map((plan, pi) => `
    <div class="plan-card">
      <div class="row">
        <strong>计划 ${pi + 1}</strong>
        <input value="${esc(plan.key || '')}" placeholder="key" style="width:100px" oninput="DF.parsed.plans[${pi}].key=this.value">
        <input value="${esc(plan.title || '')}" placeholder="标题" style="width:120px" oninput="DF.parsed.plans[${pi}].title=this.value">
        <input value="${esc(plan.goal || '')}" placeholder="目标" style="width:200px" oninput="DF.parsed.plans[${pi}].goal=this.value">
        <span class="muted" title="进度按有日期、已关联的非规划科研文章统计">目标数量</span>
        <input type="number" value="${plan.total ?? 0}" style="width:70px" title="总量" ${plan.unlimited ? 'disabled' : ''} oninput="DF.parsed.plans[${pi}].total=Number(this.value)">
        <input value="${esc(plan.unit || '')}" placeholder="单位" style="width:60px" oninput="DF.parsed.plans[${pi}].unit=this.value">
        <label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;white-space:nowrap" title="不限总量，按有日期、已关联的非规划科研文章计数">
          <input type="checkbox" ${plan.unlimited ? 'checked' : ''} onchange="DF.parsed.plans[${pi}].unlimited=this.checked;renderPlans()">不限量</label>
        <input value="${esc(plan.plan_link || '')}" placeholder="规划文章或链接" style="width:150px" oninput="DF.parsed.plans[${pi}].plan_link=this.value">
        <button class="small danger" onclick="delPlan(${pi})">删除计划</button></div>
      <div class="mini-label">“已整理”只统计有日期、已关联科研文章且不处于规划中的记录。</div>
      <span class="mini-label">研究方向</span>
      <div class="tracks-row" id="tracks-${pi}">
        ${(plan.tracks || []).map((t, ti) => `<span class="chip">${esc(t.key)}:${esc(t.axis_label)}
          <button onclick="delTrack(${pi},${ti})">✕</button></span>`).join('')}
        <input id="new-track-${pi}" placeholder="key:label" style="width:130px">
        <button class="small ghost" onclick="addTrack(${pi})">＋轴</button></div>
      <span class="mini-label">时间线</span>
      ${renderTimeline(plan, pi)}
      <div class="row mt8"><button class="small ghost" onclick="addTimeline(${pi})">＋ 新增时间线</button></div>
    </div>`).join('');
}
function renderTimeline(plan, pi) {
  return (plan.timeline || []).map((t, ti) => {
    const tracks = (plan.tracks || []).map(tr => `<option value="${esc(tr.key)}" ${t.track === tr.key ? 'selected' : ''}>${esc(tr.axis_label || tr.key)}</option>`).join('');
    return `<div class="tl-row">
      <input type="date" value="${esc(t.date || '')}" title="日期" onchange="DF.parsed.plans[${pi}].timeline[${ti}].date=this.value">
      <input value="${esc(t.title || '')}" placeholder="标题" oninput="DF.parsed.plans[${pi}].timeline[${ti}].title=this.value">
      <select onchange="DF.parsed.plans[${pi}].timeline[${ti}].track=this.value"><option value="">轴?</option>${tracks}</select>
      <textarea placeholder="摘要" oninput="DF.parsed.plans[${pi}].timeline[${ti}].summary=this.value">${esc(t.summary || '')}</textarea>
      <input list="dl-titles" value="${esc(t.link || '')}" placeholder="link = 文章标题" oninput="DF.parsed.plans[${pi}].timeline[${ti}].link=this.value">
      <input value="${esc(t.label || '')}" placeholder="短标题" oninput="DF.parsed.plans[${pi}].timeline[${ti}].label=this.value">
      <input type="number" value="${t.order ?? ti}" title="排序" style="width:56px" oninput="DF.parsed.plans[${pi}].timeline[${ti}].order=Number(this.value)">
      <div class="flex" style="gap:2px">
        <button class="small ghost" onclick="moveTimeline(${pi},${ti},-1)">↑</button>
        <button class="small ghost" onclick="moveTimeline(${pi},${ti},1)">↓</button>
        <button class="small danger" onclick="delTimeline(${pi},${ti})">✕</button></div></div>`;
  }).join('') || '<div class="muted mb8" style="font-size:12px">(暂无条目)</div>';
}
function addPlan() {
  DF.parsed.plans.push({ key: 'new-plan', title: '新计划', goal: '', completed: 0, total: 0, unit: '篇', plan_link: '', tracks: [{ key: 'main', axis_label: '主线' }], timeline: [] });
  renderPlans();
}
function delPlan(pi) {
  if (!confirmBox('删除整个计划(含时间线)?')) return;
  DF.parsed.plans.splice(pi, 1); renderPlans();
}
function addTrack(pi) {
  const v = $('#new-track-' + pi).value.trim();
  if (!v.includes(':')) { toast('格式:key:显示名,如 survey:综述', 'err'); return; }
  const [key, label] = v.split(':');
  (DF.parsed.plans[pi].tracks = DF.parsed.plans[pi].tracks || []).push({ key: key.trim(), axis_label: label.trim() });
  renderPlans();
}
function delTrack(pi, ti) {
  DF.parsed.plans[pi].tracks.splice(ti, 1); renderPlans();
}
function addTimeline(pi) {
  const plan = DF.parsed.plans[pi];
  plan.timeline = plan.timeline || [];
  plan.timeline.push({ date: new Date().toISOString().slice(0, 10), title: '', track: (plan.tracks || [])[0]?.key || '', summary: '', link: '', order: plan.timeline.length });
  renderPlans();
}
function delTimeline(pi, ti) { DF.parsed.plans[pi].timeline.splice(ti, 1); renderPlans(); }
function moveTimeline(pi, ti, d) {
  const tl = DF.parsed.plans[pi].timeline;
  const j = ti + d;
  if (j < 0 || j >= tl.length) return;
  [tl[ti], tl[j]] = [tl[j], tl[ti]];
  renderPlans();
}
// 保存前处理行内改 link:旧 link 对应文章、新 link 不存在 → 视为「重命名文章本体」,
// md 文件/图片文件夹/正文引用/frontmatter 标题/research.yml link 一起更新;
// 新 link 已是其他文章标题 → 仅改条目指向(不重命名);旧 link 本来就没文章 → 纯改 link(可为预留条目)
async function raApplyLinkRenames() {
  if (!RA || !RA.origLinks) return;
  const renames = [];
  DF.parsed.plans.forEach((plan, pi) => (plan.timeline || []).forEach((t, ti) => {
    const old = String(RA.origLinks[pi]?.[ti] ?? '').trim();
    const cur = String(t.link || '').trim();
    if (!old || !cur || cur === old) return;
    const hadOld = RA.posts.some(p => p.title === old);
    const hasNew = RA.posts.some(p => p.title === cur);
    if (hadOld && !hasNew) renames.push({ old, cur, pi, ti });
  }));
  for (const r of renames) {
    const go = confirmBox(`把文章「${r.old}」重命名为「${r.cur}」?\n确定 = 标题、md 文件、图片文件夹、正文引用一并重命名\n取消 = 仅改 link 指向,文章本体保持原名`);
    if (!go) continue;
    try {
      const resp = await api('/api/research/rename', { json: { from: r.old, to: r.cur } });
      // 内存同步:同旧 link 的其他条目/标题跟随(与后端 syncResearchLinks 一致),文章列表更新
      DF.parsed.plans.forEach(plan => (plan.timeline || []).forEach(t => {
        if (t && String(t.link || '').trim() === r.old) {
          t.link = r.cur;
          if (t.title === r.old) t.title = r.cur;
        }
      }));
      const post = RA.posts.find(p => p.title === r.old);
      if (post) { post.title = r.cur; if (resp.slug) post.slug = resp.slug; }
      if (resp.warnings && resp.warnings.length) toast(resp.warnings.join(' '), 'err');
      else toast(`文章已重命名:${resp.slug || r.cur}(md + 图片文件夹)`, 'ok');
    } catch (e) {
      // 重命名失败(如同名文章已存在):该条目 link 回退,避免指向不存在的标题
      const t = DF.parsed.plans[r.pi]?.timeline?.[r.ti];
      if (t) t.link = r.old;
      renderPlanBox();
    }
  }
  if (renames.length) renderPlanBox();
}
async function saveResearch() {
  await raApplyLinkRenames();
  const r = await api('/api/data/research', { method: 'PUT', json: { parsed: DF.parsed } });
  if (RA && RA.origLinks) RA.origLinks = DF.parsed.plans.map(p => (p.timeline || []).map(t => String(t.link || '')));
  const box = $('#data-warn');
  if (box) box.innerHTML = r.warnings.length
    ? `<div class="warnbox">⚠️ 存在断链(链接与文章标题不匹配):<br>${r.warnings.map(esc).join('<br>')}</div>`
    : `<div class="okbox">已保存到本地,断链校验通过;尚未推送 GitHub</div>`;
  if ($('#ra-plan-tabs')) { renderPlanTabs(); renderPlanBox(); }
  const hint = $('#ra-save-hint');
  if (hint) hint.textContent = '本地已保存 · 尚未推送 GitHub';
  toast(r.warnings.length ? `已保存到本地,但有 ${r.warnings.length} 条断链;尚未推送 GitHub` : 'research.yml 已保存到本地,尚未推送 GitHub', 'ok');
}

// —— bangumi.yml(已迁移:追番内容由线上 D1 管理,此编辑器退役) ——
function vBangumiMigrated() {
  $('#data-body').innerHTML = `<div class="panel">
    <h3>追番内容已迁移</h3>
    <p class="muted mb8">追番的条目与分类现在由线上数据库(Cloudflare D1)管理,追番页直接读取线上数据,保存即生效——请使用左侧「📺 追番管理」编辑。</p>
    <p class="muted" style="font-size:12px">本文件(source/_data/bangumi.yml)仅作为追番页在接口故障时的静态兜底数据,不再随编辑更新。</p>
    <a href="#/bangumi"><button>→ 打开追番管理</button></a></div>`;
}
function tokenHeaders() {
  const h = {};
  const pw = localStorage.getItem('adminPw');
  if (pw) h['X-Admin-Token'] = pw;
  return h;
}

// —— widget.yml ——
async function vDataWidget() {
  const r = await api('/api/data/widget');
  $('#data-body').innerHTML = `
    <div class="panel"><h3>widget.yml(源码编辑,内嵌 html/script)</h3>
      <textarea class="console" style="max-height:none;height:400px;color:var(--text)" id="widget-ta" spellcheck="false">${esc(r.raw)}</textarea>
      <div class="toolbar mt8"><button onclick="saveWidget()">💾 保存</button>
        <span class="muted">保存前会做 YAML 合法性校验,不合法则拒绝写入</span></div></div>`;
}
async function saveWidget() {
  await api('/api/data/widget', { method: 'PUT', json: { raw: $('#widget-ta').value } });
  toast('widget.yml 已保存', 'ok');
}

// ---------- 标签/分类 ----------
async function vTaxonomy() {
  const t = await api('/api/taxonomy');
  const col = (title, kind, list) => `
    <div class="panel"><h3>${title}</h3>
      ${list.length ? list.map(x => `<div class="flex mb8" data-kind="${kind}" data-name="${esc(x.name)}">
        <span class="chip" style="min-width:80px;justify-content:center">${esc(x.name)}</span>
        <span class="muted">${x.count} 篇</span>
        <button class="small ghost" onclick="renameTaxonomy('${kind}','${esc(x.name)}')">重命名</button></div>`).join('')
      : '<div class="empty">暂无</div>'}</div>`;
  main().innerHTML = `
    <div class="page-head"><h2>标签 / 分类</h2><span class="muted">重命名会更新所有文章(含草稿)的 frontmatter</span></div>
    <div class="two-col">${col('标签', 'tags', t.tags)}${col('分类', 'categories', t.categories)}</div>`;
}
async function renameTaxonomy(kind, from) {
  const to = window.prompt(`把「${kind === 'tags' ? '标签' : '分类'}」${from} 重命名为:` , from);
  if (!to || to === from) return;
  const r = await api('/api/taxonomy/rename', { json: { kind, from, to } });
  toast(`已更新 ${r.changed} 篇文章`, 'ok');
  route();
}

// ---------- 媒体库 ----------
let MEDIA = null, curGroup = null;
async function vMedia() {
  MEDIA = await api('/api/media/tree');
  curGroup = MEDIA.groups[0]?.key || '';
  main().innerHTML = `
    <div class="page-head"><h2>媒体库</h2><div class="spacer"></div>
      <input type="file" id="media-file" multiple accept="image/*,application/pdf" style="display:none" onchange="mediaUpload(this.files)">
      <button onclick="$('#media-file').click()">⬆ 上传到当前目录</button></div>
    <div class="media-layout">
      <div class="media-groups panel" style="padding:8px" id="media-groups"></div>
      <div class="file-grid" id="file-grid"></div>
    </div>`;
  renderMediaGroups();
  renderMediaFiles();
}
function renderMediaGroups() {
  $('#media-groups').innerHTML = MEDIA.groups.map(g =>
    `<a href="javascript:void(0)" class="${g.key === curGroup ? 'active' : ''}" onclick="curGroup='${g.kind === 'images' ? 'images' : g.kind + ':' + esc(g.slug)}';renderMediaGroups();renderMediaFiles()">📁 ${esc(g.title)} <span class="muted">(${g.files.length})</span></a>`).join('');
}
function curGroupFiles() {
  const g = MEDIA.groups.find(g => g.key === curGroup || (g.kind + ':' + g.slug) === curGroup);
  return g ? g.files : [];
}
function renderMediaFiles() {
  const files = curGroupFiles();
  $('#file-grid').innerHTML = files.length ? files.map(f => `<div class="file-item">
    <div class="thumb" onclick="window.open('${f.url}','_blank')">${f.name.match(/\.(png|jpe?g|gif|webp|svg|bmp|ico|avif)$/i) ? `<img src="${f.url}" loading="lazy">` : '📄'}</div>
    <div class="info"><div class="name" title="${esc(f.name)}">${esc(f.name)}</div>
      <div class="ops"><button class="small ghost" onclick="copyRef('${esc(f.ref)}')">复制引用</button>
      <button class="small danger" onclick="delMedia('${esc(f.path)}')">删除</button></div></div></div>`).join('')
    : '<div class="empty">此目录暂无文件</div>';
}
function copyRef(ref) {
  navigator.clipboard.writeText(ref).then(() => toast('已复制:' + ref, 'ok'));
}
async function mediaUpload(files) {
  files = [...files];
  if (!files.length) return;
  let target = curGroup.startsWith('post:') || curGroup.startsWith('draft:') ? curGroup : 'images';
  const fd = new FormData();
  fd.append('target', target);
  files.forEach(f => fd.append('files', f));
  const r = await fetch('/api/media/upload', { method: 'POST', body: fd, headers: tokenHeaders() });
  const d = await r.json();
  if (!r.ok) { toast(d.error || '上传失败', 'err'); return; }
  toast('已上传 ' + d.saved.length + ' 个文件', 'ok');
  MEDIA = await api('/api/media/tree');
  renderMediaGroups(); renderMediaFiles();
}
async function delMedia(p) {
  if (!(await confirmBox('删除文件 ' + p + '?'))) return;
  await api('/api/media?p=' + encodeURIComponent(p), { method: 'DELETE' });
  toast('已删除', 'ok');
  MEDIA = await api('/api/media/tree');
  renderMediaGroups(); renderMediaFiles();
}

// ---------- 评论管理(线上) ----------
async function vComments() {
  main().innerHTML = `<div class="page-head"><h2>评论管理</h2><span class="muted">数据来自 Cloudflare D1(线上)</span></div><div id="cf-body"><div class="empty">加载中…</div></div>`;
  try {
    const list = await api('/api/cf/comments');
    $('#cf-body').innerHTML = `<div class="panel" style="padding:0"><table><thead>
      <tr><th>ID</th><th>页面</th><th>昵称</th><th>内容</th><th>时间</th><th>操作</th></tr></thead><tbody>
      ${list.length ? list.map(c => `<tr>
        <td>${c.id}</td><td><code>${esc(c.path)}</code></td><td>${esc(c.nickname)}</td>
        <td style="max-width:360px">${esc(c.content)}</td><td class="muted">${fmtTime(c.created_at)}</td>
        <td><button class="small danger" onclick="delComment(${c.id})">删除</button></td></tr>`).join('')
      : '<tr><td colspan="6" class="empty">还没有评论</td></tr>'}
      </tbody></table></div>`;
  } catch (e) {
    $('#cf-body').innerHTML = `<div class="errbox">加载失败:${esc(e.message)}<br><a href="#/settings">→ 去设置页配置 Cloudflare Token</a></div>`;
  }
}
async function delComment(id) {
  if (!(await confirmBox('删除该评论?线上数据,不可恢复!'))) return;
  await api('/api/cf/comments/delete', { json: { id } });
  toast('已删除', 'ok'); route();
}

// ---------- 流量统计(线上) ----------
async function vStats() {
  main().innerHTML = `<div class="page-head"><h2>流量统计</h2><span class="muted">浏览量修正后立即在线上生效</span></div><div id="cf-body"><div class="empty">加载中…</div></div>`;
  try {
    const list = await api('/api/cf/pages');
    $('#cf-body').innerHTML = `<div class="panel" style="padding:0"><table><thead>
      <tr><th>页面路径</th><th>PV</th><th>UV</th><th>操作</th></tr></thead><tbody>
      ${list.length ? list.map((p, i) => `<tr>
        <td><code>${esc(p.path)}</code></td>
        <td><input type="number" class="inline-input" id="pv-${i}" value="${p.pv}"></td>
        <td><input type="number" class="inline-input" id="uv-${i}" value="${p.uv}"></td>
        <td><button class="small" onclick="savePv(${i},'${esc(p.path)}')">保存</button>
            <button class="small danger" onclick="delPv('${esc(p.path)}')">删除</button></td></tr>`).join('')
      : '<tr><td colspan="4" class="empty">暂无数据</td></tr>'}
      </tbody></table></div>`;
  } catch (e) {
    $('#cf-body').innerHTML = `<div class="errbox">加载失败:${esc(e.message)}<br><a href="#/settings">→ 去设置页配置 Cloudflare Token</a></div>`;
  }
}
async function savePv(i, path) {
  await api('/api/cf/pages/update', { json: { path, pv: Number($('#pv-' + i).value), uv: Number($('#uv-' + i).value) } });
  toast('已更新 ' + path, 'ok');
}
async function delPv(path) {
  if (!(await confirmBox('删除 ' + path + ' 的统计记录?'))) return;
  await api('/api/cf/pages/delete', { json: { path } });
  toast('已删除', 'ok'); route();
}

// ---------- 构建发布 ----------
async function vBuild() {
  main().innerHTML = `
    <div class="page-head"><h2>构建发布</h2></div>
    <div class="two-col">
      <div class="panel"><h3>本地预览(hexo server)</h3>
        <div class="flex mb8"><span id="pv-state" class="muted">查询中…</span></div>
        <div class="flex"><button onclick="previewStart()">▶ 启动预览</button>
          <button class="ghost" onclick="previewStop()">■ 停止</button>
          <a id="pv-link" href="#" target="_blank" style="display:none">打开预览 ↗</a></div>
        <div class="console mt8" id="pv-log" style="max-height:180px"></div></div>
      <div class="panel"><h3>发布到线上</h3>
        <p class="muted mb8" style="font-size:12px">发布将提交博客相关文件并推送到远程仓库，由 Cloudflare Pages 构建部署。</p>
        <div class="toolbar"><input type="text" id="commit-msg" placeholder="提交信息(默认 update)" style="width:240px">
          <button onclick="doPublish()">🚀 发布</button>
          <button class="ghost" onclick="doGenerate()">🔨 本地构建验证</button></div>
        <p class="muted" style="font-size:12px">本地构建用于 push 前验证;正式部署由 CI 完成,无需本地部署。</p></div>
    </div>
    <div class="panel"><h3>任务日志</h3><div class="console" id="task-log">暂无任务</div></div>`;
  refreshBuildStatus();
  pollTimer = setInterval(refreshBuildStatus, 2000);
}
async function refreshBuildStatus(statusData) {
  const s = statusData || await api('/api/build/status');
  const ps = $('#pv-state');
  if (ps) ps.innerHTML = s.previewRunning
    ? `✅ 预览运行中,端口 ${s.previewPort} <a href="http://localhost:${s.previewPort}/" target="_blank">打开 ↗</a>`
    : '未启动';
  const link = $('#pv-link');
  if (link) { link.href = 'http://localhost:' + (s.previewPort || 4000) + '/'; link.style.display = s.previewRunning ? 'inline' : 'none'; }
  const pl = $('#pv-log');
  if (pl) { pl.textContent = (s.previewLogs || []).join('\n') || '暂无输出'; pl.scrollTop = pl.scrollHeight; }
  const tl = $('#task-log');
  if (tl) {
    tl.textContent = s.logs.length ? s.logs.join('\n') : '暂无任务';
    tl.scrollTop = tl.scrollHeight;
  }
  return s;
}
async function previewStart() {
  const s = await api('/api/settings');
  const r = await api('/api/build/preview/start', { json: { port: s.previewPort } });
  toast('预览已启动,端口 ' + r.port, 'ok');
  refreshBuildStatus();
}
async function previewStop() {
  await api('/api/build/preview/stop', { method: 'POST' });
  toast('预览已停止', 'ok');
  refreshBuildStatus();
}
async function doGenerate() {
  await api('/api/build/generate', { method: 'POST' });
  toast('构建任务已开始,日志见下方', 'ok');
}
async function doPublish() {
  const msg = $('#commit-msg').value.trim();
  if (!(await confirmBox(msg ? `提交信息:「${msg}」,确认发布?` : '使用默认提交信息「update」,确认发布?'))) return;
  try {
    const r = await api('/api/build/publish', { json: { message: msg || undefined } });
    toast('发布任务已开始,正在等待最终结果…', 'ok');
    const startedAt = r.task && r.task.startedAt;
    for (let i = 0; i < 600; i++) {
      const s = await refreshBuildStatus();
      if (s.task && s.task.startedAt === startedAt && (s.task.status === 'ok' || s.task.status === 'error')) {
        if (s.task.status === 'ok') toast('发布完成:改动已推送到 GitHub', 'ok');
        else toast('发布失败,请查看下方任务日志', 'err');
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    toast('发布任务仍在运行,请稍后查看任务日志', 'err');
  } catch (e) {
    toast('发布失败: ' + e.message, 'err');
  }
}

// 侧边栏快捷推送:等同于 publish-blog.bat(git add → commit update → push),复用后台发布任务
let quickPublishBusy = false;
async function quickPublish() {
  if (quickPublishBusy) return;
  if (!(await confirmBox('确认推送博客?将把本地改动提交并推送到 GitHub(等同于 publish-blog.bat)。'))) return;
  const btn = $('#quick-publish');
  const label = btn ? btn.textContent : '';
  quickPublishBusy = true;
  if (btn) { btn.disabled = true; btn.textContent = '推送中…'; }
  try {
    const r = await api('/api/build/publish', { json: { message: 'update' } });
    toast('推送任务已开始,正在等待最终结果…', 'ok');
    const startedAt = r.task && r.task.startedAt;
    let result = null;
    for (let i = 0; i < 600; i++) {
      const s = await api('/api/build/status');
      if (s.task && s.task.startedAt === startedAt && (s.task.status === 'ok' || s.task.status === 'error')) { result = s.task.status; break; }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (result === 'ok') toast('推送完成:改动已推送到 GitHub', 'ok');
    else if (result === 'error') toast('推送失败,请到「构建发布」查看任务日志', 'err');
    else toast('推送任务仍在运行,请到「构建发布」查看任务日志', 'err');
  } catch (e) {
    toast('推送失败: ' + e.message, 'err');
  } finally {
    quickPublishBusy = false;
    if (btn) { btn.disabled = false; btn.textContent = label; }
  }
}

// ---------- 摸鱼页网址推荐 ----------
let moyuLinksData = [];
async function vMoyuLinks() {
  const d = await api('/api/data/moyulinks');
  moyuLinksData = d.parsed.links || [];
  main().innerHTML = `
    <div class="page-head"><h2>摸鱼链接</h2><span class="muted" style="font-size:12px">摸鱼页「实用工具 · 网址推荐」区块的数据，保存后需构建发布才会上线</span></div>
    <div class="panel"><div id="ml-rows"></div>
      <div class="flex" style="margin-top:10px"><button onclick="mlAdd()">➕ 添加一条</button>
      <span class="muted" style="font-size:12px">网址需以 http(s):// 开头；描述建议一两句话，超长会自动截断显示</span></div></div>
    <div class="toolbar"><button onclick="mlSave()">💾 保存全部</button>
      <button class="ghost" onclick="route()">放弃修改</button>
      <a href="/moyu/" target="_blank"><button class="ghost">打开摸鱼页预览 ↗</button></a></div>`;
  mlRender();
}
function mlRender() {
  const box = $('#ml-rows');
  if (!moyuLinksData.length) { box.innerHTML = '<p class="muted">还没有条目，点下方「添加一条」。</p>'; return; }
  box.innerHTML = moyuLinksData.map((it, i) => `
    <div class="ml-row" data-i="${i}" style="border:1px solid var(--line,#2a2a35);border-radius:10px;padding:10px 12px;margin-bottom:10px">
      <div class="fm-grid">
        <label class="wide">名称 <input value="${esc(it.name || '')}" oninput="mlSet(${i},'name',this.value)"></label>
        <label class="wide">网址 <input value="${esc(it.url || '')}" oninput="mlSet(${i},'url',this.value)" placeholder="https://..."></label>
        <label class="wide">简介 <input value="${esc(it.desc || '')}" oninput="mlSet(${i},'desc',this.value)" placeholder="一两句话介绍这个网站"></label>
      </div>
      <div class="flex" style="margin-top:6px">
        <button class="ghost" onclick="mlMove(${i},-1)" ${i === 0 ? 'disabled' : ''}>↑ 上移</button>
        <button class="ghost" onclick="mlMove(${i},1)" ${i === moyuLinksData.length - 1 ? 'disabled' : ''}>↓ 下移</button>
        <button class="ghost" onclick="mlDel(${i})">🗑 删除</button>
        <a href="${esc(it.url || '#')}" target="_blank"><button class="ghost">打开 ↗</button></a>
      </div></div>`).join('');
}
function mlSet(i, key, val) { moyuLinksData[i][key] = val.trim(); }
function mlAdd() { moyuLinksData.push({ name: '', url: 'https://', desc: '' }); mlRender(); }
function mlDel(i) {
  confirmBox('确认删除「' + (moyuLinksData[i].name || '未命名') + '」?').then(ok => {
    if (!ok) return;
    moyuLinksData.splice(i, 1); mlRender();
  });
}
function mlMove(i, dir) {
  const j = i + dir;
  [moyuLinksData[i], moyuLinksData[j]] = [moyuLinksData[j], moyuLinksData[i]];
  mlRender();
}
async function mlSave() {
  const empty = moyuLinksData.findIndex(x => !x.name || !x.url);
  if (empty >= 0) { toast(`第 ${empty + 1} 条的名称/网址没填完`, 'err'); return; }
  await api('/api/data/moyulinks', { method: 'PUT', json: { parsed: { links: moyuLinksData } } });
  toast(`已保存 ${moyuLinksData.length} 条`, 'ok');
}

// ---------- 设置 ----------
async function vSettings() {
  const s = await api('/api/settings');
  main().innerHTML = `
    <div class="page-head"><h2>设置</h2></div>
    <div class="panel"><h3>Cloudflare 线上数据(评论/浏览量)</h3>
      <div class="fm-grid">
        <label class="wide">站点地址(线上 API 所在)<input id="s-cfurl" value="${esc(s.cfBaseUrl)}"></label>
        <label class="wide">ADMIN_TOKEN(即线上管理密码)<input type="password" id="s-cftoken" value="${esc(s.cfToken)}" placeholder="Cloudflare Pages 环境变量 ADMIN_TOKEN"></label>
      </div>
      <p class="muted" style="font-size:12px">Token 保存在本机 admin/data/settings.json(已 gitignore),仅本机服务使用。</p></div>
    <div class="panel"><h3>Cloudflare 部署清理(Deployment Storage 10GB 限额)</h3>
      <div class="fm-grid">
        <label class="wide">Cloudflare API Token<input type="password" id="s-cfapitoken" value="${esc(s.cfApiToken || '')}" placeholder="需「Cloudflare Pages 编辑」权限(dashboard → 我的个人资料 → API 令牌)"></label>
        <label class="wide">Account ID<input id="s-cfaccount" value="${esc(s.cfAccountId || '')}" placeholder="Cloudflare 控制台账户首页右侧的「帐户 ID」"></label>
        <label>Pages 项目名<input id="s-cfproject" value="${esc(s.cfPagesProject || 'tysweb')}"></label>
        <label>保留最近 N 个部署<input type="number" min="1" id="s-cfkeep" value="${s.cfDeployKeep ?? 5}"></label>
      </div>
      <div class="flex" style="margin-top:8px"><button class="ghost" onclick="cleanupDeployments()">🧹 立即清理一次</button>
        <span class="muted" style="font-size:12px">每次「发布」后会自动清理;删除最旧的部署,只保留最近 N 个(当前正在服务的部署不可删)。未填 Token 时自动跳过。</span></div>
      <div id="cf-clean-result" class="muted" style="font-size:12px;margin-top:6px"></div></div>
    <div class="panel"><h3>Vercel 部署清理(Deployment Storage 10GB 限额)</h3>
      <div class="fm-grid">
        <label class="wide">Vercel Access Token<input type="password" id="s-vcrtoken" value="${esc(s.vercelToken || '')}" placeholder="vercel.com → 头像 → Settings → Tokens 创建(整帐户范围即可)"></label>
        <label class="wide">团队 slug<input id="s-vcrtteam" value="${esc(s.vercelTeam || 'bjwlns-projects')}" placeholder="团队首页网址里的名字,如 bjwlns-projects"></label>
        <label>保留最近 N 个部署<input type="number" min="1" id="s-vcrtkeep" value="${s.vercelKeep ?? 5}"></label>
        <label class="wide">本机代理(可选)<input id="s-vcrtproxy" value="${esc(s.vercelProxy || '')}" placeholder="api.vercel.com 直连超时时填,如 http://127.0.0.1:7897"></label>
      </div>
      <div class="flex" style="margin-top:8px"><button class="ghost" onclick="cleanupVercelDeployments()">🧹 立即清理一次</button>
        <span class="muted" style="font-size:12px">每次「发布」后自动清理;Vercel 用量按 GB-months 计,删除后数字要 24h+ 才回落。未填 Token 时自动跳过。</span></div>
      <div id="vcr-clean-result" class="muted" style="font-size:12px;margin-top:6px"></div></div>
    <div class="panel"><h3>B站 Cookie(追番集数同步用,可选)</h3>
      <div class="flex"><textarea id="s-bilicookie" rows="2" class="w3" placeholder="浏览器登录B站后,F12 → 网络 → 任一请求 → 复制请求头里的 Cookie 值">${esc(s.biliCookie || '')}</textarea></div>
      <p class="muted" style="font-size:12px">动态漫条目的 view 接口常被 B 站风控(412),填入登录 Cookie 可大幅提高同步成功率。保存在本机,不会上传。</p></div>
    <div class="panel"><h3>AI 深度解读(算运页,OpenAI 兼容协议)</h3>
      <div class="fm-grid">
        <label class="wide">Base URL<input id="s-aiurl" value="${esc(s.ai?.baseUrl || '')}" placeholder="如 https://api.openai.com/v1 或中转站地址"></label>
        <label class="wide">API Key<input type="password" id="s-aikey" value="${esc(s.ai?.apiKey || '')}" placeholder="仅保存在本机 admin/data/settings.json,不会出现在博客页面"></label>
        <label>模型名<input id="s-aimodel" value="${esc(s.ai?.model || '')}" placeholder="如 gpt-4o-mini / deepseek-chat / glm-4-flash"></label>
        <label>温度(0-2)<input type="number" step="0.1" min="0" max="2" id="s-aitemp" value="${s.ai?.temperature ?? 0.8}"></label>
        <label>每日上限(次)<input type="number" min="1" id="s-ailimit" value="${s.ai?.dailyLimit ?? 60}"></label>
      </div>
      <div class="flex" style="margin-top:8px"><button onclick="testAi()">🔌 测试连接</button>
        <span id="ai-test-result" class="muted" style="font-size:12px"></span></div>
      <p class="muted" style="font-size:12px">博客「算运」页通过本机服务代理调用(key 不进浏览器)；后台未运行或未配置时,页面自动回退为纯本地解读。</p></div>
    <div class="panel"><h3>数据备份(Cloudflare D1)</h3>
      <div class="flex"><button onclick="backupDB()">⬇ 导出备份到本机</button>
        <span class="muted" style="font-size:12px">备份浏览量/评论/追番数据,保存到 admin/data/backups/(已 gitignore,建议定期导出)</span></div>
      <div id="backup-result" class="muted" style="font-size:12px;margin-top:6px"></div></div>
    <div class="panel"><h3>服务</h3><div class="fm-grid">
      <label>监听地址<select id="s-host"><option value="127.0.0.1" ${s.host === '127.0.0.1' ? 'selected' : ''}>127.0.0.1 仅本机(推荐)</option><option value="0.0.0.0" ${s.host === '0.0.0.0' ? 'selected' : ''}>0.0.0.0 局域网(需设密码)</option></select></label>
      <label>管理端端口<input type="number" id="s-port" value="${s.port}"></label>
      <label>预览端口(hexo server)<input type="number" id="s-pvport" value="${s.previewPort}"></label>
      <label>编辑器字号<input type="number" id="s-font" value="${s.editorFontSize}"></label></div>
      <p class="muted" style="font-size:12px">监听地址/端口修改后需重启管理端(npm run admin)生效。</p></div>
    <div class="panel"><h3>访问密码</h3>
      <div class="flex"><input type="password" id="s-pw" placeholder="${s.password ? '已设置,输入新密码可修改' : '未设置,仅本机监听时可留空'}" style="width:220px">
        <button onclick="savePassword()">保存密码</button>
        ${s.password ? '<button class="ghost" onclick="clearPassword()">清除密码</button>' : ''}</div></div>
    <div class="toolbar"><button onclick="saveSettings()">💾 保存设置</button></div>`;
}
async function backupDB() {
  const r = await api('/api/cf/export');
  $('#backup-result').textContent = '最近备份: ' + r.file + '(' + Object.entries(r.counts).map(([k, n]) => k + ' ' + n + ' 条').join(', ') + ')';
  toast('备份完成: ' + r.file, 'ok');
}
async function cleanupDeployments() {
  const el = $('#cf-clean-result');
  el.textContent = '保存设置并清理中…';
  await saveSettings(); // 先把当前填写的 Token/Account ID 落盘,避免"填完忘保存"
  const r = await api('/api/cf/deployments/cleanup', { method: 'POST', json: { keep: Number($('#s-cfkeep').value) || undefined } });
  el.textContent = `项目 ${r.project}:原有 ${r.total} 个部署,已删 ${r.deleted} 个,现存 ${r.kept} 个` + (r.failed.length ? `;${r.failed.length} 个未能删除(当前服务中的部署不可删)` : '');
  toast(`已清理 ${r.deleted} 个历史部署,现存 ${r.kept} 个`, 'ok');
}
async function cleanupVercelDeployments() {
  const el = $('#vcr-clean-result');
  el.textContent = '保存设置并清理中…';
  await saveSettings();
  const r = await api('/api/vercel/deployments/cleanup', { method: 'POST', json: { keep: Number($('#s-vcrtkeep').value) || undefined } });
  el.textContent = `团队 ${r.team}:原有 ${r.total} 个部署,已删 ${r.deleted} 个,现存 ${r.kept} 个` + (r.failed.length ? `;${r.failed.length} 个未能删除` : '');
  toast(`已清理 ${r.deleted} 个 Vercel 历史部署,现存 ${r.kept} 个(用量 24h 后回落)`, 'ok');
}
async function saveSettings() {
  await api('/api/settings', { method: 'PUT', json: {
    cfBaseUrl: $('#s-cfurl').value.trim(),
    cfToken: $('#s-cftoken').value.trim(),
    cfApiToken: $('#s-cfapitoken').value.trim(),
    cfAccountId: $('#s-cfaccount').value.trim(),
    cfPagesProject: $('#s-cfproject').value.trim() || 'tysweb',
    cfDeployKeep: Number($('#s-cfkeep').value) || 5,
    host: $('#s-host').value,
    port: Number($('#s-port').value) || 14001,
    previewPort: Number($('#s-pvport').value) || 4000,
    editorFontSize: Number($('#s-font').value) || 14,
    biliCookie: $('#s-bilicookie').value.trim(),
    ai: {
      baseUrl: $('#s-aiurl').value.trim(),
      apiKey: $('#s-aikey').value.trim(),
      model: $('#s-aimodel').value.trim(),
      temperature: Number($('#s-aitemp').value) || 0.8,
      dailyLimit: Number($('#s-ailimit').value) || 60,
    },
  } });
  toast('设置已保存', 'ok');
}
async function testAi() {
  const el = $('#ai-test-result');
  el.textContent = '测试中…';
  // 先保存当前填写的 AI 配置再测试,避免"填完忘保存"
  await saveSettings();
  try {
    const r = await api('/api/ai/test', { method: 'POST', json: {} });
    el.textContent = '✅ 连通:' + (r.reply || '').slice(0, 30);
  } catch (e) {
    el.textContent = '❌ ' + e.message;
  }
}
async function savePassword() {
  const pw = $('#s-pw').value;
  if (pw && pw.length < 4) { toast('密码至少 4 位', 'err'); return; }
  await api('/api/settings/password', { method: 'PUT', json: { password: pw } });
  if (pw) localStorage.setItem('adminPw', pw); else localStorage.removeItem('adminPw');
  toast(pw ? '密码已设置' : '密码已清除', 'ok'); route();
}
async function clearPassword() {
  if (!(await confirmBox('确认清除访问密码?'))) return;
  await savePasswordWith('');
}
async function savePasswordWith(pw) {
  await api('/api/settings/password', { method: 'PUT', json: { password: pw } });
  if (pw) localStorage.setItem('adminPw', pw); else localStorage.removeItem('adminPw');
  toast('已保存', 'ok'); route();
}

// ---------- 启动 ----------
(async function init() {
  try {
    const s = await fetch('/api/settings').then(r => r.json());
    document.documentElement.style.setProperty('--ed-font', (s.editorFontSize || 14) + 'px');
  } catch { /* ignore */ }
  route();
})();

// ---------- 追番管理(线上 D1) ----------
let bgData = { categories: [], items: [] };
let bgFormId = null;
let bgFilterCat = '';
let bgSearchQ = '';
let bgEpState = null;
let bgEpReqId = 0;
var bgRowPick = null;
var bgRpReqId = 0;

// 行内「选集」下拉框:点击外部 / Esc / 窗口缩放时收起
document.addEventListener('click', e => {
  if (!bgRowPick) return;
  const t = e.target;
  if (t && t.closest && (t.closest('#bg-pick-pop') || t.closest('.bg-pick-btn'))) return;
  bgRpClose();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const modal = document.getElementById('bg-modal');
  if (modal && modal.style.display !== 'none') { bgCloseForm(); return; }
  if (bgRowPick) bgRpClose();
});
window.addEventListener('resize', () => {
  if (!bgRowPick) return;
  const pop = document.getElementById('bg-pick-pop');
  if (pop && bgRowPick.btn && document.body.contains(bgRowPick.btn)) bgRpPosition(pop, bgRowPick.btn);
  else bgRpClose();
});

async function vBangumi() {
  main().innerHTML = `<div class="page-head"><h2>追番管理</h2><span class="muted">数据来自 Cloudflare D1(线上),保存后立即生效</span>
    <div class="spacer"></div>
    <button class="ghost" onclick="bgSync()">🔄 同步集数</button>
    <button onclick="bgShowForm()">＋ 新增条目</button></div>
    <div id="bg-sync" style="display:none"></div>
    <div id="bg-body"><div class="empty">加载中…</div></div>`;
  await bgReload();
}

async function bgSync() {
  const box = $('#bg-sync');
  const btn = [...document.querySelectorAll('.page-head button')].find(b => b.textContent.includes('同步集数'));
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 同步中…'; }
  box.style.display = 'block';
  box.innerHTML = '<div class="panel"><div class="empty">正在逐条获取最新集数(每条间隔 0.4 秒,请稍候)…</div></div>';
  try {
    const d = await api('/api/bangumi/sync', { json: {} });
    const rows = d.results.map(r => {
      const uw = r.unwatched != null ? ` · <b style="color:${r.unwatched > 0 ? 'var(--warn,#f59e0b)' : 'var(--ok,#22c55e)'}">未看 ${r.unwatched}</b>` : '';
      const line = r.error
        ? `<span class="muted">${esc(r.title)} — ${esc(r.error)}</span>`
        : r.changed
          ? `<strong>${esc(r.title)}</strong>:${esc(r.old || '无') || '无'} → <b style="color:var(--ok,#22c55e)">${esc(r.total)}</b>${uw} <span class="muted">(${esc(r.source)})</span>`
          : `<span class="muted">${esc(r.title)} — 已是最新${r.total ? '(' + esc(r.total) + ')' : ''}${uw}</span>`;
      return `<div style="padding:3px 0;font-size:13px">${line}</div>`;
    }).join('');
    box.innerHTML = `<div class="panel"><h3>同步结果(${d.results.filter(r => r.changed).length} 条有更新 / 共 ${d.results.length} 条)</h3>${rows || '<div class="empty">没有条目</div>'}</div>`;
    toast('同步完成', 'ok');
  } catch (e) {
    box.innerHTML = `<div class="errbox">同步失败:${esc(e.message)}</div>`;
  }
  if (btn) { btn.disabled = false; btn.textContent = '🔄 同步集数'; }
  await bgReload();
}

async function bgReload() {
  bgRpClose();
  try {
    bgData = await api('/api/cf/bangumi');
    bgData.categories = bgData.categories || [];
    bgData.items = bgData.items || [];
    $('#bg-body').innerHTML = bgRender();
  } catch (e) {
    $('#bg-body').innerHTML = `<div class="errbox">加载失败:${esc(e.message)}<br><a href="#/settings">→ 去设置页配置 Cloudflare Token</a></div>`;
  }
}

function bgRender() {
  const { categories, items } = bgData;
  const countFor = id => items.filter(i => i.category_id === id).length;
  return `<details class="panel bg-cats"><summary>管理分类 · ${categories.length}</summary>
      <div class="toolbar">
        ${categories.map(c => `<span class="chip">${esc(c.name)} <em class="muted">${countFor(c.id)}</em>
          <button class="small" onclick="bgRenameCat(${c.id})">改名</button>
          <button class="small danger" onclick="bgDelCat(${c.id})">删除</button></span>`).join('')}
        <input type="text" id="bg-new-cat" placeholder="新分类名" style="width:130px">
        <button class="small" onclick="bgAddCat()">添加分类</button></div></details>
    <div class="panel"><div class="toolbar">
        <input type="text" id="bg-q" placeholder="🔍 搜索标题 / 作者 / 简介" style="flex:1;min-width:160px" value="${esc(bgSearchQ)}" oninput="bgSetSearch(this.value)">
        <select id="bg-cat-sel" onchange="bgSetCat(this.value)">
          <option value="">全部分类(${items.length})</option>
          ${categories.map(c => `<option value="${c.id}"${String(bgFilterCat) === String(c.id) ? ' selected' : ''}>${esc(c.name)}(${countFor(c.id)})</option>`).join('')}
          <option value="none"${bgFilterCat === 'none' ? ' selected' : ''}>未分类(${items.filter(i => !i.category_id).length})</option>
        </select></div></div>
    <div id="bg-table-wrap">${bgRenderTable()}</div>`;
}

// 筛选:分类下拉 + 关键字(标题/作者/简介)
function bgFilteredItems() {
  const q = bgSearchQ.trim().toLowerCase();
  return bgData.items.filter(i => {
    if (bgFilterCat === 'none' && i.category_id) return false;
    if (bgFilterCat && bgFilterCat !== 'none' && String(i.category_id || '') !== String(bgFilterCat)) return false;
    if (!q) return true;
    return [i.title, i.author, i.intro].map(x => String(x || '').toLowerCase()).join(' ').includes(q);
  });
}

// 只重渲染表格(筛选时保持工具栏焦点)
function bgRenderTable() {
  const { categories, items } = bgData;
  const catName = id => (categories.find(c => c.id === id) || {}).name || '';
  const list = bgFilteredItems();
  if (!items.length) {
    return `<div class="panel" style="padding:0"><table><tbody><tr><td class="empty">还没有条目,点右上角「＋ 新增条目」</td></tr></tbody></table></div>`;
  }
  return `<div class="panel" style="padding:0"><table class="watch-table"><thead>
      <tr><th>作品</th><th>观看进度</th><th>操作</th></tr></thead><tbody>
      ${list.length ? list.map(i => {
        const cover = i.latest_cover || i.image;
        const diff = parseFloat(i.total) - parseFloat(i.episode);
        return `<tr>
        <td><div class="watch-name">${cover ? `<img class="bg-thumb" src="${esc(cover)}" referrerpolicy="no-referrer" alt="" onerror="this.hidden=true">` : ''}
          <div><button class="text-btn" onclick="bgEditItem(${i.id})">${esc(i.title)}</button>
          <small>${esc(catName(i.category_id) || '未分类')} · ${esc(i.status)}${i.sync_url ? ' · 自动同步' : ''}</small>
          ${i.latest_title ? `<a class="watch-latest" href="${esc(i.latest_url || '#')}" target="_blank" rel="noopener noreferrer">最新 · ${esc(i.latest_title)}</a>` : ''}</div></div></td>
        <td><span>${esc(i.episode || '—')} / ${esc(i.total || '—')}</span>
          ${diff > 0 ? `<small class="pending">余 ${diff} 集</small>` : diff === 0 ? '<small>已追平</small>' : ''}</td>
        <td><div class="watch-ops">
          <button class="small bg-pick-btn" onclick="bgPickItem(${i.id}, this)">选集 ▾</button>
          ${bgHasNew(i) ? `<button class="small ghost" onclick="bgCatchup(${i.id})">追平</button>` : ''}
          <details><summary>更多</summary><div>
            <button class="small ghost" onclick="this.closest('details').open=false;bgEditItem(${i.id})">编辑</button>
            <button class="small danger" onclick="bgDelItem(${i.id})">删除</button>
          </div></details>
        </div></td></tr>`;
      }).join('') : '<tr><td colspan="3" class="empty">没有匹配的条目</td></tr>'}
      </tbody></table><div style="padding:8px 12px;font-size:12px" class="muted">显示 ${list.length} / ${items.length} 条</div></div>`;
}

function bgSetSearch(v) { bgSearchQ = v; const el = $('#bg-table-wrap'); if (el) el.innerHTML = bgRenderTable(); }
function bgSetCat(v) { bgFilterCat = v; const el = $('#bg-table-wrap'); if (el) el.innerHTML = bgRenderTable(); }

async function bgCatchup(id) {
  const it = bgData.items.find(x => x.id === id);
  if (!it || !it.total) return;
  if (!(await confirmBox(`把「${it.title}」的看完进度一键追平到 ${it.total} 集?`))) return;
  await api('/api/cf/bangumi/action', { json: { action: 'item.catchup', id } });
  toast(`已追平至 ${it.total} 集`, 'ok');
  await bgReload();
}

function bgHasNew(i) {
  const t = parseFloat(i.total), e = parseFloat(i.episode)
  return !isNaN(t) && !isNaN(e) && t > e
}

// 编辑/新增条目浮窗(首次打开时创建,挂在 body 上,不随列表重绘)
function bgEnsureModal() {
  let m = document.getElementById('bg-modal');
  if (m) return m;
  m = document.createElement('div');
  m.id = 'bg-modal';
  m.className = 'bg-modal';
  m.style.display = 'none';
  m.innerHTML = `<div class="bg-modal-card" role="dialog" aria-modal="true" aria-labelledby="bg-form-title">
    <div class="bg-modal-head">
      <h3 id="bg-form-title">新增条目</h3>
      <button type="button" class="bg-pick-close" onclick="bgCloseForm()" aria-label="关闭">×</button>
    </div>
    <div class="bg-modal-body">
      <div class="toolbar">
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">标题 *</label><input type="text" id="bg-f-title" placeholder="如:我在大明那些年" style="width:200px"></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">作者 / UP主</label><input type="text" id="bg-f-author" placeholder="作者" style="width:120px"></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">分类</label><select id="bg-f-cat"><option value="">未分类</option></select></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">状态</label><select id="bg-f-status"><option>在看</option><option>想看</option><option>看完</option><option>弃</option></select></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">看完</label><div style="display:flex;gap:4px;align-items:center"><input type="text" id="bg-f-episode" placeholder="第几集" style="width:74px"><button type="button" class="small ghost" id="bg-ep-btn" onclick="bgFetchEpisodes()" title="从链接爬取集数或UP主视频列表并点选">选集</button></div></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">更新至</label><input type="text" id="bg-f-total" placeholder="自动同步" style="width:90px"></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">同步源(自动同步用)</label><input type="text" id="bg-f-syncurl" placeholder="UP主空间/搜索页链接" style="width:200px"></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">最后看完的视频链接(同步时按它推进「看完」)</label><input type="text" id="bg-f-watched" placeholder="填了的话,同步时按它更新「看完」和未看数" style="width:220px"></span>
        <span style="display:flex;flex-direction:column;gap:3px"><label style="font-size:11px;color:#9ca3af">排序</label><input type="number" id="bg-f-sort" placeholder="0" style="width:70px" value="0"></span></div>
      <div id="bg-ep-picker" class="bg-ep-picker" style="display:none"></div>
      <div class="toolbar" style="flex-direction:column;align-items:stretch;gap:3px"><label style="font-size:11px;color:#9ca3af">封面图 URL</label><input type="text" id="bg-f-image" placeholder="封面图片地址" style="width:100%"></div>
      <div class="toolbar" style="flex-direction:column;align-items:stretch;gap:3px"><label style="font-size:11px;color:#9ca3af">链接(点卡片跳转)</label><input type="text" id="bg-f-link" placeholder="播放/详情页地址" style="width:100%"></div>
      <div class="toolbar" style="flex-direction:column;align-items:stretch;gap:3px"><label style="font-size:11px;color:#9ca3af">简介</label><textarea id="bg-f-intro" rows="3" placeholder="一句话介绍" style="width:100%"></textarea></div>
    </div>
    <div class="bg-modal-foot">
      <button type="button" class="ghost" onclick="bgCloseForm()">取消</button>
      <button type="button" onclick="bgSaveItem()">保存</button>
    </div>
  </div>`;
  m.addEventListener('mousedown', e => { if (e.target === m) bgCloseForm(); });
  document.body.appendChild(m);
  return m;
}

function bgShowForm(id) {
  bgRpClose();
  bgFormId = id || null;
  const it = bgFormId ? bgData.items.find(x => x.id === bgFormId) : null;
  const modal = bgEnsureModal();
  $('#bg-form-title').textContent = bgFormId ? '编辑条目 #' + bgFormId : '新增条目';
  const catSel = $('#bg-f-cat');
  catSel.innerHTML = '<option value="">未分类</option>' + bgData.categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
  catSel.value = it && it.category_id ? String(it.category_id) : '';
  $('#bg-f-title').value = it ? it.title : '';
  $('#bg-f-author').value = it ? (it.author || '') : '';
  $('#bg-f-status').value = it ? (it.status || '在看') : '在看';
  $('#bg-f-episode').value = it ? (it.episode || '') : '';
  $('#bg-f-total').value = it ? (it.total || '') : '';
  $('#bg-f-syncurl').value = it ? (it.sync_url || '') : '';
  $('#bg-f-watched').value = it ? (it.watched_url || '') : '';
  $('#bg-f-sort').value = it ? (it.sort || 0) : 0;
  $('#bg-f-image').value = it ? (it.image || '') : '';
  $('#bg-f-link').value = it ? (it.link || '') : '';
  $('#bg-f-intro').value = it ? (it.intro || '') : '';
  bgEpReset();
  modal.style.display = 'flex';
  const body = modal.querySelector('.bg-modal-body');
  if (body) body.scrollTop = 0;
  const t = $('#bg-f-title');
  if (t) { try { t.focus({ preventScroll: true }); } catch { /* ignore */ } }
}
function bgCloseForm() {
  bgEpReset();
  const m = document.getElementById('bg-modal');
  if (m) m.style.display = 'none';
  bgFormId = null;
}
function bgEditItem(id) { bgShowForm(id); }

// ---------- 列表行「选集」:在按钮正下方弹出下拉框,点选后直接保存 ----------
function bgRpClose() {
  bgRpReqId++;
  bgRowPick = null;
  const pop = document.getElementById('bg-pick-pop');
  if (pop) pop.remove();
  document.querySelectorAll('.bg-pick-btn.is-open').forEach(b => b.classList.remove('is-open'));
}

function bgRpPosition(pop, btn) {
  const mainEl = $('#main');
  if (!pop || !btn || !mainEl) return;
  const mr = mainEl.getBoundingClientRect();
  const br = btn.getBoundingClientRect();
  const sl = mainEl.scrollLeft || 0, stp = mainEl.scrollTop || 0;
  const w = pop.offsetWidth || 560;
  const btnLeft = br.left - mr.left + sl;
  const btnRight = br.right - mr.left + sl;
  const btnCx = (btnLeft + btnRight) / 2;
  const minLeft = 10;
  const maxLeft = Math.max(minLeft, mainEl.clientWidth + sl - w - 10);
  let left = btnRight - w; // 下拉框右缘对齐按钮,整体在按钮下方展开
  left = Math.min(Math.max(left, minLeft), maxLeft);
  const top = br.bottom - mr.top + stp + 10;
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  // 限制最大高度,尽量让下拉框留在当前视口内(列表内部滚动)
  const availH = window.innerHeight - br.bottom - 16;
  pop.style.maxHeight = Math.min(560, Math.max(280, availH)) + 'px';
  const arrowX = Math.min(Math.max(btnCx - left - 6, 14), w - 24);
  pop.style.setProperty('--arrow-x', arrowX + 'px');
}

function bgPickItem(id, btn) {
  const item = bgData.items.find(x => x.id === id);
  if (!item) return;
  if (bgRowPick && bgRowPick.itemId === id) { bgRpClose(); return; } // 再点一次收起
  bgEpReset(); // 收起表单内的选集面板,避免两个同时开
  bgRpClose();
  bgRowPick = {
    itemId: id, btn, isUp: false, total: '', items: [], page: null,
    q: '', order: 'desc', error: '', savingKey: '', loadingMore: false,
  };
  const reqId = ++bgRpReqId;
  if (btn) btn.classList.add('is-open');

  const mainEl = $('#main');
  const pop = document.createElement('div');
  pop.id = 'bg-pick-pop';
  pop.className = 'bg-pick-pop';
  pop.innerHTML = `<div class="bg-pick-head">
      <div class="bg-pick-heading"><strong>${esc(item.title)}</strong><span class="muted">正在读取…</span></div>
      <button type="button" class="bg-pick-close" onclick="bgRpClose()" aria-label="关闭">×</button>
    </div>
    <div class="bg-ep-loading">⏳ 正在爬取集数 / 视频列表…</div>`;
  mainEl.appendChild(pop);
  bgRpPosition(pop, btn);

  const cat = (bgData.categories.find(c => c.id === item.category_id) || {}).name || '';
  api('/api/bangumi/episodes', { json: { link: item.link || '', sync_url: item.sync_url || '', title: item.title || '', category: cat } })
    .then(d => {
      if (reqId !== bgRpReqId || !bgRowPick) return; // 已关闭或切换了条目
      Object.assign(bgRowPick, {
        isUp: d.kind === 'up',
        total: d.total || '',
        items: d.items || [],
        page: d.page || { pn: 1, total: (d.items || []).length, loaded: (d.items || []).length, hasMore: false },
      });
      bgRpRenderChrome();
    })
    .catch(e => {
      if (reqId !== bgRpReqId || !bgRowPick) return;
      bgRowPick.error = (e && e.message) || String(e);
      bgRpRenderChrome();
    });
}

function bgRpRetry() {
  if (!bgRowPick) return;
  const { itemId, btn } = bgRowPick;
  bgRpClose();
  bgPickItem(itemId, btn);
}

function bgRpOrderLabel() {
  if (!bgRowPick) return '';
  return bgRowPick.order === 'desc' ? (bgRowPick.isUp ? '最新在前' : '倒序') : (bgRowPick.isUp ? '最早在前' : '正序');
}

function bgRpRenderChrome() {
  const st = bgRowPick;
  const pop = document.getElementById('bg-pick-pop');
  if (!st || !pop) return;
  const item = bgData.items.find(x => x.id === st.itemId) || { title: '' };
  if (st.error) {
    pop.innerHTML = `<div class="bg-pick-head">
        <div class="bg-pick-heading"><strong>${esc(item.title)}</strong></div>
        <button type="button" class="bg-pick-close" onclick="bgRpClose()" aria-label="关闭">×</button>
      </div>
      <div style="padding:0 12px 12px">
        <div class="errbox" style="margin:0 0 8px">爬取失败：${esc(st.error)}</div>
        <button type="button" class="small" onclick="bgRpRetry()">重试</button>
      </div>`;
    bgRpPosition(pop, st.btn);
    return;
  }
  const count = st.total || st.page.total || st.items.length;
  const summary = st.isUp
    ? `共 ${esc(count)} 个视频${st.page.hasMore ? `(已加载 ${st.items.length})` : ''} · 点击选择`
    : `共 ${esc(count)} 集${st.page.hasMore ? `(已加载 ${st.items.length})` : ''} · 点击选择`;
  pop.innerHTML = `<div class="bg-pick-head">
      <div class="bg-pick-heading"><strong>${esc(item.title)}</strong><span class="muted">${summary}</span></div>
      <button type="button" class="bg-pick-close" onclick="bgRpClose()" aria-label="关闭">×</button>
    </div>
    <div class="bg-pick-tools">
      <input type="text" id="bg-rp-q" placeholder="${st.isUp ? '筛选视频标题…' : '筛选集数 / 标题…'}" value="${esc(st.q)}" oninput="bgRpSetSearch(this.value)">
      <button type="button" class="small ghost" id="bg-rp-order" onclick="bgRpToggleOrder()">${bgRpOrderLabel()}</button>
    </div>
    <div class="bg-ep-list bg-pick-list" id="bg-rp-list"></div>
    <div class="bg-ep-foot" id="bg-rp-foot"></div>`;
  bgRpRenderList(false);
  bgRpPosition(pop, st.btn);
  bgRpScrollToSelected();
  bgRpEnsureVisible(pop, st.btn);
  const qe = $('#bg-rp-q');
  if (qe) { try { qe.focus({ preventScroll: true }); } catch { /* ignore */ } }
}

// 下拉框比视口底部还低时,把主区域轻轻滚一点,让整个框(和按钮)都看得见
function bgRpEnsureVisible(pop, btn) {
  const mainEl = $('#main');
  if (!pop || !mainEl) return;
  const pr = pop.getBoundingClientRect();
  const over = pr.bottom - (window.innerHeight - 12);
  if (over > 0) {
    const maxDelta = mainEl.scrollHeight - mainEl.clientHeight - mainEl.scrollTop;
    mainEl.scrollTop += Math.min(over, Math.max(0, maxDelta));
  }
  if (btn) {
    const br = btn.getBoundingClientRect();
    if (br.top < 8) mainEl.scrollTop -= (8 - br.top);
  }
}

// 只滚动列表内部,把当前选中的一行完整露出来(不动整个页面)
function bgRpScrollToSelected() {
  const listEl = $('#bg-rp-list');
  if (!listEl) return;
  const selEl = listEl.querySelector('.bg-ep-row.is-selected');
  if (!selEl) return;
  const top = selEl.offsetTop;
  const bottom = top + selEl.offsetHeight;
  if (top < listEl.scrollTop) listEl.scrollTop = top;
  else if (bottom > listEl.scrollTop + listEl.clientHeight) listEl.scrollTop = bottom - listEl.clientHeight;
}

function bgRpVisible() {
  const st = bgRowPick;
  if (!st) return [];
  let list = st.items.slice();
  if (st.order === 'asc') list.reverse();
  const q = st.q.trim().toLowerCase();
  if (q) {
    list = list.filter(it => {
      const hay = st.isUp
        ? String(it.title || '').toLowerCase()
        : (`第${it.ep}集 ${it.ep} ${it.title || ''} ${it.rawTitle || ''}`).toLowerCase();
      return hay.includes(q);
    });
  }
  return list;
}

function bgRpIsSelected(it, st) {
  const item = bgData.items.find(x => x.id === st.itemId);
  if (!item) return false;
  const w = String(item.watched_url || '').trim();
  if (w) {
    const wEp = (w.match(/bangumi\/play\/ep(\d+)/) || [])[1];
    const itEp = (String(it.url || '').match(/bangumi\/play\/ep(\d+)/) || [])[1];
    if (wEp && itEp) return wEp === itEp;
    const wP = (w.match(/[?&]p=(\d+)/) || [])[1];
    const itP = (String(it.url || '').match(/[?&]p=(\d+)/) || [])[1];
    if (wP && itP) {
      const wBv = (w.match(/video\/(BV[0-9A-Za-z]+)/) || [])[1];
      const itBv = (String(it.url || '').match(/video\/(BV[0-9A-Za-z]+)/) || [])[1];
      return wBv === itBv && wP === itP;
    }
    const wBv = (w.match(/video\/(BV[0-9A-Za-z]+)/) || [])[1];
    if (wBv && it.bvid) return wBv === it.bvid;
    return w === (it.url || '');
  }
  if (!st.isUp) return String(it.ep) === String(item.episode || '');
  return false;
}

function bgRpRenderList(scrollToSelected) {
  const st = bgRowPick;
  const listEl = $('#bg-rp-list');
  const footEl = $('#bg-rp-foot');
  if (!st || !listEl) return;
  const vis = bgRpVisible();
  const prevScroll = listEl.scrollTop;
  if (!vis.length) {
    listEl.innerHTML = `<div class="bg-ep-empty">${st.q ? '没有匹配的结果' : '列表为空'}</div>`;
  } else {
    listEl.innerHTML = vis.map(it => {
      const sel = bgRpIsSelected(it, st);
      const key = bgEpMatchKey(it);
      const saving = st.savingKey === key;
      const tag = saving ? '<span class="bg-ep-check">保存中…</span>' : (sel ? '<span class="bg-ep-check">✓ 当前</span>' : '');
      // UP 主只看视频标题;番剧/合集/连载显示「第 N 集 + 标题」
      const inner = st.isUp
        ? `<span class="bg-ep-title">${esc(it.title)}</span>${tag}`
        : `<span class="bg-ep-num">第 ${esc(it.ep)} 集</span><span class="bg-ep-title">${esc(it.title || '')}</span>${tag}`;
      return `<div class="bg-ep-row${sel ? ' is-selected' : ''}${saving ? ' is-saving' : ''}" data-key="${esc(key)}" onclick="bgRpSelect(this.dataset.key)">${inner}</div>`;
    }).join('');
  }
  if (scrollToSelected) bgRpScrollToSelected();
  else listEl.scrollTop = prevScroll;
  if (footEl) {
    if (st.page && st.page.hasMore) {
      footEl.innerHTML = `<button type="button" class="small ghost" ${st.loadingMore ? 'disabled' : ''} onclick="bgRpLoadMore()">${st.loadingMore ? '加载中…' : `加载更多（已加载 ${st.items.length}${st.total ? ` / 共 ${st.total} ${st.isUp ? '个视频' : '集'}` : ''}）`}</button>`;
    } else {
      footEl.innerHTML = `<span class="muted">${st.q.trim() ? `匹配 ${vis.length} /` : '已显示全部'} ${st.items.length} ${st.isUp ? '个视频' : '集'}</span>`;
    }
  }
}

function bgRpSetSearch(v) {
  if (!bgRowPick) return;
  bgRowPick.q = v;
  bgRpRenderList(false);
}

function bgRpToggleOrder() {
  if (!bgRowPick) return;
  bgRowPick.order = bgRowPick.order === 'desc' ? 'asc' : 'desc';
  const btn = $('#bg-rp-order');
  if (btn) btn.textContent = bgRpOrderLabel();
  bgRpRenderList(false);
}

async function bgRpLoadMore() {
  const st = bgRowPick;
  if (!st || !st.page || !st.page.hasMore || st.loadingMore) return;
  const reqId = bgRpReqId;
  st.loadingMore = true;
  bgRpRenderList(false);
  const item = bgData.items.find(x => x.id === st.itemId) || {};
  const cat = (bgData.categories.find(c => c.id === item.category_id) || {}).name || '';
  try {
    const d = await api('/api/bangumi/episodes', { json: { link: item.link || '', sync_url: item.sync_url || '', title: item.title || '', category: cat, pn: st.page.pn } });
    if (reqId !== bgRpReqId || !bgRowPick) return;
    const seen = new Set(st.items.map(bgEpMatchKey));
    for (const it of (d.items || [])) {
      const k = bgEpMatchKey(it);
      if (!seen.has(k)) { seen.add(k); st.items.push(it); }
    }
    st.page = d.page || st.page;
    if (d.total) {
      const curT = parseFloat(st.total), newT = parseFloat(d.total);
      if (isNaN(curT) || (!isNaN(newT) && newT > curT)) st.total = d.total;
    }
    st.loadingMore = false;
    bgRpRenderList(false);
  } catch (e) {
    if (reqId !== bgRpReqId || !bgRowPick) return;
    st.loadingMore = false;
    toast('加载更多失败：' + e.message, 'err');
    bgRpRenderList(false);
  }
}

async function bgRpSelect(key) {
  const st = bgRowPick;
  if (!st || st.savingKey) return;
  const it = st.items.find(x => bgEpMatchKey(x) === key);
  const dbItem = bgData.items.find(x => x.id === st.itemId);
  if (!it || !dbItem) return;
  st.savingKey = key;
  bgRpRenderList(false);
  const newEp = it.ep != null ? String(it.ep) : String(dbItem.episode || '');
  const newWatched = it.url || dbItem.watched_url || '';
  let newTotal = String(dbItem.total || '');
  const curT = parseFloat(newTotal), listT = parseFloat(st.total);
  if (!isNaN(listT) && (isNaN(curT) || listT > curT)) newTotal = String(st.total);
  const label = st.isUp ? `「${it.title}」` : `第 ${it.ep} 集${it.title ? ' · ' + it.title : ''}`;
  try {
    await api('/api/cf/bangumi/action', { json: {
      action: 'item.save', id: dbItem.id, title: dbItem.title, author: dbItem.author || '', image: dbItem.image || '',
      link: dbItem.link || '', intro: dbItem.intro || '', episode: newEp, total: newTotal,
      sync_url: dbItem.sync_url || '', watched_url: newWatched, status: dbItem.status || '在看',
      category_id: dbItem.category_id, sort: dbItem.sort || 0,
    } });
    bgRpClose();
    toast(`已更新「${dbItem.title}」：看完 ${label}`, 'ok');
    await bgRefreshTable();
  } catch (e) {
    if (bgRowPick === st) { st.savingKey = ''; bgRpRenderList(false); }
  }
}

// 只刷新表格(点选保存后),不重绘编辑表单以免丢失正在填的内容
async function bgRefreshTable() {
  try {
    const fresh = await api('/api/cf/bangumi');
    bgData.categories = fresh.categories || [];
    bgData.items = fresh.items || [];
    const wrap = $('#bg-table-wrap');
    if (wrap) wrap.innerHTML = bgRenderTable();
  } catch (e) { /* api 已提示 */ }
}

// ---------- 表单内「选集」爬取与点选(新增/编辑时用) ----------
function bgEpReset() {
  bgEpReqId++;
  bgEpState = null;
  const box = $('#bg-ep-picker');
  if (box) { box.style.display = 'none'; box.innerHTML = ''; }
  const btn = $('#bg-ep-btn');
  if (btn) { btn.disabled = false; btn.textContent = '选集'; }
}

function bgEpMatchKey(item) {
  if (!item) return '';
  if (item.bvid) return 'bv:' + item.bvid;
  if (item.url) return 'u:' + item.url;
  return 'ep:' + item.ep + '|' + (item.title || '');
}

function bgEpCurrentKey() {
  const w = ($('#bg-f-watched') && $('#bg-f-watched').value || '').trim();
  const bv = (w.match(/video\/(BV[0-9A-Za-z]+)/) || [])[1];
  if (bv) return 'bv:' + bv;
  const epId = (w.match(/bangumi\/play\/ep(\d+)/) || [])[1];
  if (epId) return 'u:https://www.bilibili.com/bangumi/play/ep' + epId;
  if (w) return 'u:' + w;
  const ep = ($('#bg-f-episode') && $('#bg-f-episode').value || '').trim();
  return ep ? 'epOnly:' + ep : '';
}

function bgEpIsSelected(item) {
  if (!bgEpState) return false;
  const k = bgEpMatchKey(item);
  if (bgEpState.selectedKey) return k === bgEpState.selectedKey;
  const cur = bgEpState.initialKey || '';
  if (!cur) return false;
  if (cur.startsWith('epOnly:')) return !bgEpState.isUp && String(item.ep) === cur.slice(7);
  return k === cur;
}

async function bgFetchEpisodes(loadMore) {
  const link = ($('#bg-f-link') && $('#bg-f-link').value || '').trim();
  const sync_url = ($('#bg-f-syncurl') && $('#bg-f-syncurl').value || '').trim();
  const title = ($('#bg-f-title') && $('#bg-f-title').value || '').trim();
  const catSel = $('#bg-f-cat');
  const category = catSel && catSel.selectedOptions && catSel.selectedOptions[0] ? catSel.selectedOptions[0].textContent : '';
  const box = $('#bg-ep-picker');
  const btn = $('#bg-ep-btn');
  if (!box) return;

  const isMore = !!loadMore && bgEpState && bgEpState.page && bgEpState.page.hasMore;
  const pn = isMore ? bgEpState.page.pn : 1;

  const reqId = ++bgEpReqId;
  if (!isMore) {
    box.style.display = 'block';
    box.innerHTML = '<div class="bg-ep-loading">⏳ 正在爬取集数 / 视频列表…</div>';
    if (btn) { btn.disabled = true; btn.textContent = '爬取中…'; }
  } else {
    bgEpState.loadingMore = true;
    bgEpRenderListOnly();
  }

  try {
    const d = await api('/api/bangumi/episodes', { json: { link, sync_url, title, category, pn } });
    if (reqId !== bgEpReqId) return; // 已切换条目或关闭表单
    const isUp = d.kind === 'up';
    if (!isMore) {
      // 新增条目时顺手补齐空字段,不覆盖用户已填内容
      if (d.upName || d.title) {
        if (!$('#bg-f-title').value.trim()) $('#bg-f-title').value = d.upName || d.title;
        if (d.upName && !$('#bg-f-author').value.trim()) $('#bg-f-author').value = d.upName;
      }
      if (d.normalizedUrl) {
        if (!$('#bg-f-link').value.trim()) $('#bg-f-link').value = d.normalizedUrl;
        if (!$('#bg-f-syncurl').value.trim() && (isUp || d.episodic && /space\.bilibili\.com/.test(d.normalizedUrl))) {
          $('#bg-f-syncurl').value = d.normalizedUrl;
        }
      }
      if (d.total) {
        const curT = parseFloat($('#bg-f-total').value);
        const newT = parseFloat(d.total);
        if (isNaN(curT) || (!isNaN(newT) && newT > curT)) $('#bg-f-total').value = d.total;
      }
      bgEpState = {
        isUp,
        source: d.source || '',
        total: d.total || '',
        items: d.items || [],
        page: d.page || { pn: 1, total: (d.items || []).length, loaded: (d.items || []).length, hasMore: false },
        q: '',
        order: 'desc',
        selectedKey: '',
        selectedLabel: '',
        initialKey: bgEpCurrentKey(),
        loadingMore: false,
        reqParams: { link: $('#bg-f-link').value.trim(), sync_url: $('#bg-f-syncurl').value.trim(), title: $('#bg-f-title').value.trim(), category },
      };
      bgEpRenderPicker(true);
    } else {
      const seen = new Set(bgEpState.items.map(bgEpMatchKey));
      for (const it of (d.items || [])) {
        const k = bgEpMatchKey(it);
        if (!seen.has(k)) { seen.add(k); bgEpState.items.push(it); }
      }
      bgEpState.page = d.page || bgEpState.page;
      if (d.total) {
        const curT = parseFloat(bgEpState.total);
        const newT = parseFloat(d.total);
        if (isNaN(curT) || (!isNaN(newT) && newT > curT)) bgEpState.total = d.total;
      }
      bgEpState.loadingMore = false;
      bgEpRenderPicker(false);
    }
  } catch (e) {
    if (reqId !== bgEpReqId) return;
    if (!isMore) {
      box.innerHTML = `<div class="bg-ep-head"><span class="errbox" style="margin:0;flex:1">爬取失败：${esc(e.message)}</span><button type="button" class="small ghost" onclick="bgEpReset()">收起</button></div>`;
    } else if (bgEpState) {
      bgEpState.loadingMore = false;
      toast('加载更多失败：' + e.message, 'err');
      bgEpRenderListOnly();
    }
  } finally {
    if (reqId === bgEpReqId && btn) { btn.disabled = false; btn.textContent = '选集'; }
  }
}

function bgEpVisibleItems() {
  if (!bgEpState) return [];
  const q = bgEpState.q.trim().toLowerCase();
  let list = bgEpState.items.slice();
  if (bgEpState.order === 'asc') list.reverse();
  if (q) {
    list = list.filter(it => {
      const hay = bgEpState.isUp
        ? String(it.title || '').toLowerCase()
        : (`第${it.ep}集 ${it.ep} ${it.title || ''} ${it.rawTitle || ''}`).toLowerCase();
      return hay.includes(q);
    });
  }
  return list;
}

function bgEpRenderPicker(scrollToSelected) {
  const box = $('#bg-ep-picker');
  if (!box || !bgEpState) return;
  const st = bgEpState;
  const totalLabel = st.isUp
    ? `共 ${esc(st.page.total || st.items.length)} 个视频${st.page.hasMore ? `(已加载 ${st.items.length})` : ''} · 点击选择你看到的视频`
    : `共 ${esc(st.total || st.items.length)} 集${st.page.hasMore ? `(已加载 ${st.items.length})` : ''} · 点击选择你看到的集数`;
  box.style.display = 'block';
  box.innerHTML = `<div class="bg-ep-head">
      <span class="bg-ep-summary">${totalLabel}</span>
      <div class="bg-ep-tools">
        <input type="text" id="bg-ep-q" placeholder="${st.isUp ? '筛选视频标题…' : '筛选集数 / 标题…'}" value="${esc(st.q)}" oninput="bgEpSetSearch(this.value)">
        <button type="button" class="small ghost" onclick="bgEpToggleOrder()">${st.order === 'desc' ? (st.isUp ? '最新在前' : '倒序') : (st.isUp ? '最早在前' : '正序')}</button>
        <button type="button" class="small" onclick="bgSaveItem()">保存</button>
        <button type="button" class="small ghost" onclick="bgEpReset()">收起</button>
      </div>
    </div>
    <div id="bg-ep-selbar" class="bg-ep-selbar" style="display:none"></div>
    <div id="bg-ep-list" class="bg-ep-list"></div>
    <div id="bg-ep-foot" class="bg-ep-foot"></div>`;
  bgEpRenderSelBar();
  bgEpRenderListOnly(scrollToSelected);
}

function bgEpRenderSelBar() {
  const bar = $('#bg-ep-selbar');
  if (!bar || !bgEpState) return;
  if (!bgEpState.selectedLabel) {
    bar.style.display = 'none';
    bar.innerHTML = '';
    return;
  }
  bar.style.display = 'flex';
  bar.innerHTML = `<span>已选：<strong>${esc(bgEpState.selectedLabel)}</strong>（已填入上方「看完」与链接，点右侧或下方「保存」生效）</span>`;
}

function bgEpRenderListOnly(scrollToSelected) {
  const listEl = $('#bg-ep-list');
  const footEl = $('#bg-ep-foot');
  if (!listEl || !bgEpState) return;
  const st = bgEpState;
  const vis = bgEpVisibleItems();
  const prevScroll = listEl.scrollTop;
  if (!vis.length) {
    listEl.innerHTML = `<div class="empty" style="padding:20px 0">${st.q ? '没有匹配的结果' : '列表为空'}</div>`;
  } else {
    listEl.innerHTML = vis.map(it => {
      const sel = bgEpIsSelected(it);
      const key = bgEpMatchKey(it);
      // UP 主模式只显示视频标题;番剧/合集/连载显示集号 + 标题
      const inner = st.isUp
        ? `<span class="bg-ep-title">${esc(it.title)}</span>${sel ? '<span class="bg-ep-check">✓ 当前</span>' : ''}`
        : `<span class="bg-ep-num">第 ${esc(it.ep)} 集</span><span class="bg-ep-title">${esc(it.title || '')}</span>${sel ? '<span class="bg-ep-check">✓ 当前</span>' : ''}`;
      return `<div class="bg-ep-row${sel ? ' is-selected' : ''}" data-key="${esc(key)}" onclick="bgEpSelect(this.dataset.key)">${inner}</div>`;
    }).join('');
  }
  if (scrollToSelected) {
    const selEl = listEl.querySelector('.bg-ep-row.is-selected');
    if (selEl) selEl.scrollIntoView({ block: 'nearest' });
  } else {
    listEl.scrollTop = prevScroll;
  }
  if (footEl) {
    if (st.page && st.page.hasMore) {
      footEl.innerHTML = `<button type="button" class="small ghost" ${st.loadingMore ? 'disabled' : ''} onclick="bgFetchEpisodes(true)">${st.loadingMore ? '加载中…' : `加载更多（已加载 ${st.items.length} / ${st.page.total}）`}</button>`;
    } else {
      footEl.innerHTML = `<span class="muted">${st.q.trim() ? `匹配 ${vis.length} /` : '已显示全部'} ${st.items.length} ${st.isUp ? '个视频' : '集'}</span>`;
    }
  }
}

function bgEpSetSearch(v) {
  if (!bgEpState) return;
  bgEpState.q = v;
  bgEpRenderListOnly(false);
}

function bgEpToggleOrder() {
  if (!bgEpState) return;
  bgEpState.order = bgEpState.order === 'desc' ? 'asc' : 'desc';
  bgEpRenderPicker(false);
}

function bgEpSelect(key) {
  if (!bgEpState) return;
  const it = bgEpState.items.find(x => bgEpMatchKey(x) === key);
  if (!it) return;
  bgEpState.selectedKey = key;
  if (it.ep) $('#bg-f-episode').value = it.ep;
  if (it.url) $('#bg-f-watched').value = it.url;
  if (bgEpState.total) {
    const curT = parseFloat($('#bg-f-total').value);
    const newT = parseFloat(bgEpState.total);
    if (isNaN(curT) || (!isNaN(newT) && newT > curT)) $('#bg-f-total').value = bgEpState.total;
  }
  bgEpState.selectedLabel = bgEpState.isUp
    ? it.title
    : `第 ${it.ep} 集${it.title ? ' · ' + it.title : ''}`;
  bgEpRenderSelBar();
  bgEpRenderListOnly(false);
  toast(`已选：${bgEpState.selectedLabel}（点保存生效）`, 'ok');
}

async function bgSaveItem() {
  const title = $('#bg-f-title').value.trim();
  if (!title) return toast('标题不能为空', 'err');
  await api('/api/cf/bangumi/action', { json: { action: 'item.save', id: bgFormId || undefined, title,
    author: $('#bg-f-author').value.trim(), image: $('#bg-f-image').value.trim(), link: $('#bg-f-link').value.trim(),
    intro: $('#bg-f-intro').value.trim(), episode: $('#bg-f-episode').value.trim(), total: $('#bg-f-total').value.trim(), sync_url: $('#bg-f-syncurl').value.trim(), watched_url: $('#bg-f-watched').value.trim(), status: $('#bg-f-status').value,
    category_id: $('#bg-f-cat').value ? Number($('#bg-f-cat').value) : null, sort: Number($('#bg-f-sort').value) || 0 } });
  toast('已保存,线上即时生效', 'ok');
  await bgReload();
  bgCloseForm();
}
async function bgDelItem(id) {
  if (!(await confirmBox('删除该条目?线上数据,不可恢复!'))) return;
  await api('/api/cf/bangumi/action', { json: { action: 'item.delete', id } });
  toast('已删除', 'ok'); await bgReload();
}
async function bgAddCat() {
  const name = $('#bg-new-cat').value.trim();
  if (!name) return toast('请输入分类名', 'err');
  await api('/api/cf/bangumi/action', { json: { action: 'category.save', name } });
  toast('已添加', 'ok'); await bgReload();
}
async function bgRenameCat(id) {
  const c = bgData.categories.find(x => x.id === id);
  const name = prompt('修改分类名:', c ? c.name : '');
  if (name === null) return;
  if (!name.trim() || (c && name.trim() === c.name)) return;
  await api('/api/cf/bangumi/action', { json: { action: 'category.save', id, name: name.trim() } });
  toast('已改名', 'ok'); await bgReload();
}
async function bgDelCat(id) {
  const c = bgData.categories.find(x => x.id === id);
  if (!(await confirmBox(`删除分类「${c ? c.name : id}」?其下条目会变成未分类`))) return;
  await api('/api/cf/bangumi/action', { json: { action: 'category.delete', id } });
  toast('已删除', 'ok'); await bgReload();
}
