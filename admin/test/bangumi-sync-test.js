'use strict';
const fs = require('fs');
const path = require('path');
const Module = require('module');
const { reconcileEpisode } = require('../lib/bangumisync');

let failed = 0;
function check(name, cond, extra) {
  if (cond) console.log('  ok', name);
  else { failed++; console.log('  FAIL', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 300)); }
}

check(
  '已看链接低于误写的看完集数时以链接为准',
  (() => { const r = reconcileEpisode('98', '99'); return r.epNow === 98 && r.epAuto === true; })(),
  reconcileEpisode('98', '99')
);
check(
  '已看链接推进看完进度',
  (() => { const r = reconcileEpisode('99', '98'); return r.epNow === 99 && r.epAuto === true; })(),
  reconcileEpisode('99', '98')
);
check(
  '已看链接与库内一致时不重复写入',
  (() => { const r = reconcileEpisode('98', '98'); return r.epNow === 98 && r.epAuto === false; })(),
  reconcileEpisode('98', '98')
);
check(
  '没有已看链接时保留手填集数',
  (() => { const r = reconcileEpisode(undefined, '606'); return r.epNow === 606 && r.epAuto === false; })(),
  reconcileEpisode(undefined, '606')
);
check(
  '链接无法解析出集数时保留库内集数',
  (() => { const r = reconcileEpisode(null, '98'); return r.epNow === 98 && r.epAuto === false; })(),
  reconcileEpisode(null, '98')
);

// ---------- fetchEpisodes 离线单测(桩替换 fetchJson,不访问网络) ----------
const FILE = path.join(__dirname, '..', 'lib', 'bangumisync.js');
let src = fs.readFileSync(FILE, 'utf8');
const DECL = 'async function fetchJson(url, referer) {';
src = src.replace(DECL, 'async function __realFetchJson(url, referer) {');
src = "'use strict';\nconst fetchJson = (u, r) => global.__EP_STUB(u, r);\n" + src.slice(src.indexOf('\n') + 1);

function loadWithStub(stub) {
  global.__EP_STUB = stub;
  const m = new Module(FILE, null);
  m.filename = FILE;
  m.paths = Module._nodeModulePaths(path.dirname(FILE));
  const real = m.require.bind(m);
  m.require = id => (id === './cf' ? { viewVideo: async () => ({ code: -1 }) } : id === './settings' ? { load: async () => ({}) } : real(id));
  m._compile(src, FILE);
  return m.exports;
}

(async () => {
  // 1) UP 主(无编号,含 /upload/video 链接)→ kind='up',只保留原视频标题,按总投稿倒推序号
  {
    const mod = loadWithStub(async url => {
      if (url.includes('/card?mid=144709395')) return { code: 0, data: { card: { name: '小南QAQ', sign: '' }, archive_count: 3 } };
      if (url.includes('recArchivesByKeywords')) {
        const pn = Number((url.match(/pn=(\d+)/) || [])[1] || 1);
        const all = [
          { bvid: 'BV3', title: '航天基地，我开个战斗机很正常吧？', pic: 'http://i1.hdslb.com/a.jpg', pubdate: 300 },
          { bvid: 'BV2', title: '根本没有这样的干员！！2.0', pic: '', pubdate: 200 },
          { bvid: 'BV1', title: '“反派大佬爱上痴呆的我”', pic: '', pubdate: 100 },
        ];
        return { code: 0, data: { archives: all.slice((pn - 1) * 50, pn * 50), page: { num: pn, size: 50, total: all.length } } };
      }
      return { code: -1 };
    });
    const r = await mod.fetchEpisodes({ link: 'http://space.bilibili.com/144709395/upload/video', category: 'UP主' });
    check('UP主识别 mid(含/upload/video)并返回 kind=up', r.ok && r.kind === 'up' && r.upName === '小南QAQ' && r.total === '3', r);
    check('UP主条目保留纯视频标题与倒推序号', r.items[0].title === '航天基地，我开个战斗机很正常吧？' && r.items[0].ep === '3' && r.items[2].ep === '1', r.items);
  }

  // 2) B站番剧(ss)→ 过滤预告,返回正片分集列表
  {
    const mod = loadWithStub(async url => {
      if (url.includes('pgc/view/web/season?season_id=28747')) {
        return {
          code: 0,
          result: {
            title: '凡人修仙传',
            episodes: [
              { id: 101, title: '1', long_title: '凡人风起天南1', badge: '', bvid: 'BV101', pub_time: 100 },
              { id: 102, title: '2', long_title: '凡人风起天南2', badge: '会员', bvid: 'BV102', pub_time: 200 },
              { id: 103, title: '3', long_title: '', badge: '预告', bvid: 'BV103', pub_time: 300 },
            ],
          },
        };
      }
      return { code: -1 };
    });
    const r = await mod.fetchEpisodes({ link: 'https://www.bilibili.com/bangumi/play/ss28747' });
    check('番剧过滤预告并返回正片分集', r.ok && r.kind === 'episode' && r.total === '2' && r.items.length === 2, r);
    check('番剧集号与副标题拆分正确', r.items[1].ep === '2' && r.items[1].title === '凡人风起天南2' && r.items[1].url.includes('ep102'), r.items);
  }

  // 3) 连载 UP(合集+单集混合)→ 过滤合集,识别为 episode 模式
  {
    const mod = loadWithStub(async url => {
      if (url.includes('/card?mid=365435872')) return { code: 0, data: { card: { name: '虾仁不吃饭丨', sign: '' }, archive_count: 3 } };
      if (url.includes('recArchivesByKeywords')) {
        return {
          code: 0,
          data: {
            archives: [
              { bvid: 'BV10', title: '第10集，人皆重名', pic: '', pubdate: 300 },
              { bvid: 'BVC', title: '【一口气看完系列】《元武帝虾仁》 第1-10集>合集', pic: '', pubdate: 250 },
              { bvid: 'BV9', title: '第9集，替代品', pic: '', pubdate: 200 },
            ],
            page: { num: 1, size: 50, total: 3 },
          },
        };
      }
      return { code: -1 };
    });
    const r = await mod.fetchEpisodes({ link: 'https://www.bilibili.com/video/BV10', sync_url: 'https://space.bilibili.com/365435872', category: '沙雕动画' });
    check('连载UP过滤合集并识别为 episode 模式', r.ok && r.kind === 'episode' && r.total === '10' && r.items.length === 2, r);
    check('连载UP去掉重复集号前缀', r.items[0].ep === '10' && r.items[0].title === '人皆重名', r.items);
  }

  // 4) B站分P视频 → 返回分P列表
  {
    const mod = loadWithStub(async url => {
      if (url.includes('x/web-interface/view?bvid=BVP1')) {
        return {
          code: 0,
          data: {
            bvid: 'BVP1',
            title: '合集视频',
            owner: { name: '测试UP' },
            pages: [{ page: 1, part: '上集' }, { page: 2, part: '下集' }],
          },
        };
      }
      return { code: -1 };
    });
    const r = await mod.fetchEpisodes({ link: 'https://www.bilibili.com/video/BVP1' });
    check('分P视频返回分P列表与链接', r.ok && r.kind === 'episode' && r.total === '2' && r.items[1].url.endsWith('?p=2'), r);
  }

  console.log(failed === 0 ? '\nbangumi sync tests passed' : `\n${failed} bangumi sync test(s) failed`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
