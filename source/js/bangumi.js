(() => {
  'use strict'

  const CACHE_KEY = 'bangumi-cache-v1'
  const grid = document.getElementById('bangumi-grid')
  const tabs = document.getElementById('bangumi-tabs')
  if (!grid) return
  const loading = document.getElementById('bangumi-loading')
  const fallback = document.getElementById('bangumi-fallback')

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  const safeUrl = url => /^(https?:\/\/|\/[^/])/i.test(url || '') ? esc(url) : ''
  let active = ''
  let lastJson = ''

  // 未看集数:有 total 且 > 已看时为落后集数,否则 null(看完/还没更新的/没填集数)
  const unwatchedOf = item => {
    const ep = parseFloat(item.episode)
    const total = parseFloat(item.total)
    if (!item.total || isNaN(total) || isNaN(ep) || total <= ep) return null
    return Math.round(total - ep)
  }

  const cardHTML = item => {
    const cover = safeUrl(item.latest_cover) || safeUrl(item.image)
    const poster = !item.latest_cover && ['番剧', '电影', '电视剧'].includes(item.category_name)
    const left = unwatchedOf(item)
    const ep = parseFloat(item.episode), total = parseFloat(item.total)
    const progress = total > 0 && ep >= 0
      ? `<div class="j-meter"><span style="width:${Math.min(100, ep / total * 100)}%"></span></div>
         <div class="j-progress"><span>${ep} / ${total} 集</span><strong>${left ? '余 ' + left + ' 集' : '已追平'}</strong></div>`
      : `<p>${item.episode ? (item.episode === '看完' ? '已看完' : '看到第 ' + esc(item.episode) + ' 集') : item.total ? '更新至 ' + esc(item.total) + ' 集' : esc(item.status)}</p>`
    const link = safeUrl(item.link), watched = safeUrl(item.watched_url), latest = safeUrl(item.latest_url)
    const href = link || watched || latest
    const image = cover ? `<img src="${cover}" data-backup="${safeUrl(item.image)}" loading="lazy" decoding="async" alt="" referrerpolicy="no-referrer">` : ''
    const meta = [item.author !== item.title && item.author, item.status].filter(Boolean).map(esc).join(' · ')
    const body = `${image ? `<div class="j-cover${poster ? ' poster' : ''}">${image}</div>` : ''}
      <div class="j-show-body">
        <h3>${href ? `<a href="${href}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a>` : esc(item.title)}</h3>
        ${meta ? `<small>${meta}</small>` : ''}
        ${progress}
      </div>`
    return `<article class="j-show">${body}
      <div class="j-show-foot">
        ${watched ? `<a href="${watched}" target="_blank" rel="noopener noreferrer">上次看到 ↗</a>` : ''}
        ${latest ? `<a href="${latest}" target="_blank" rel="noopener noreferrer" title="${esc(item.latest_title)}">最新更新 ↗</a>` : ''}
        ${item.intro || item.latest_title ? `<details><summary>详情</summary><p>${esc(item.latest_title)}${item.latest_title && item.intro ? ' · ' : ''}${esc(item.intro)}</p></details>` : ''}
      </div></article>`
  }

  grid.addEventListener('error', e => {
    const img = e.target
    if (img.tagName !== 'IMG') return
    if (img.dataset.backup && img.getAttribute('src') !== img.dataset.backup) img.src = img.dataset.backup
    else img.parentElement.hidden = true
  }, true)

  const render = data => {
    const items = data.items.slice().sort((a, b) => (unwatchedOf(a) ?? Infinity) - (unwatchedOf(b) ?? Infinity))
    const inProgress = i => i.status === '在看' && i.episode !== '看完'

    const categories = (data.categories || []).filter(c => items.some(i => i.category_id === c.id))
    if (!categories.some(c => String(c.id) === active)) active = ''
    const count = id => items.filter(i => id === '' || i.category_id === id).length
    tabs.innerHTML = [{ id: '', name: '全部' }, ...categories].map(c =>
      `<button type="button" data-id="${esc(c.id)}">${esc(c.name)} <span>${count(c.id)}</span></button>`).join('')
    const update = () => {
      for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.id === active))
      const groups = new Map()
      for (const item of items) {
        if (active && String(item.category_id) !== active) continue
        const section = item.episode === '看完' || item.status === '看完' ? '已看完'
          : inProgress(item) ? (unwatchedOf(item) ? '继续观看' : '正在追') : '其他收藏'
        if (!groups.has(section)) groups.set(section, [])
        groups.get(section).push(item)
      }
      grid.innerHTML = ['继续观看', '正在追', '其他收藏', '已看完'].filter(k => groups.has(k)).map(k =>
        `<section><h2>${k}</h2><div class="j-shows">${groups.get(k).map(cardHTML).join('')}</div></section>`
      ).join('') || '<p>暂时没有收藏</p>'
    }
    tabs.onclick = e => {
      const btn = e.target.closest('button')
      if (!btn) return
      active = btn.dataset.id
      update()
    }
    update()
  }

  const showGrid = data => {
    const j = JSON.stringify([data.categories, data.items])
    if (j !== lastJson) {
      render(data)
      lastJson = j
    }
    if (grid) grid.hidden = false
    if (loading) loading.hidden = true
    if (fallback) fallback.hidden = true
  }

  const showFallback = () => {
    if (fallback) fallback.hidden = false
    if (loading) loading.hidden = true
    if (grid) grid.hidden = true
  }

  const readCache = () => {
    try {
      const v = JSON.parse(localStorage.getItem(CACHE_KEY))
      return v && Array.isArray(v.items) ? v : null
    } catch { return null }
  }

  const writeCache = data => {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)) } catch { /* 隐私模式等场景忽略 */ }
  }

  const init = () => {
    // 缓存秒开:老访客直接渲染上次数据,随后后台刷新
    const cached = readCache()
    if (cached) showGrid(cached)

    fetch('/api/bangumi', { signal: AbortSignal.timeout?.(10000) })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error('bad status'))))
      .then(data => {
        if (!data || !Array.isArray(data.items)) throw new Error('bad data')
        writeCache(data)
        showGrid(data)
      })
      .catch(() => {
        // 拉取失败:已有缓存渲染则保持;否则显示静态兜底
        if (!lastJson) showFallback()
      })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
  document.addEventListener('pjax:complete', init)
})()
