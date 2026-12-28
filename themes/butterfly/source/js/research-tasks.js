(() => {
  const sections = [...document.querySelectorAll('.research-chart-section[data-plan-section]')]
  const tabs = [...document.querySelectorAll('.research-task-tab[data-plan]')]
  if (!sections.length) return

  const activate = (key, updateHash) => {
    const target = sections.find(section => section.dataset.planSection === key)
    if (!target) return false

    sections.forEach(section => section.classList.toggle('is-active', section === target))
    tabs.forEach(tab => {
      const active = tab.dataset.plan === key
      tab.tabIndex = active ? 0 : -1
      tab.setAttribute('aria-selected', active ? 'true' : 'false')
    })

    if (updateHash && history.replaceState) history.replaceState(null, '', '#' + key)

    return true
  }

  tabs.forEach(tab => {
    tab.addEventListener('click', () => activate(tab.dataset.plan, true))
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      const index = tabs.indexOf(tab)
      const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
      next.focus()
      activate(next.dataset.plan, true)
      event.preventDefault()
    })
  })

  const hash = decodeURIComponent(location.hash.slice(1))
  if (!activate(hash, false)) activate(sections[0].dataset.planSection, false)

  sections.forEach(section => {
    const order = section.querySelector('.j-order')
    const list = section.querySelector('.j-timeline')
    order.addEventListener('click', () => {
      list.append(...[...list.children].reverse())
      order.textContent = order.textContent === '最新在前 ↓' ? '最早在前 ↑' : '最新在前 ↓'
    })

    const filters = section.querySelectorAll('.j-filters button')
    filters.forEach(button => button.addEventListener('click', () => {
      filters.forEach(item => item.setAttribute('aria-pressed', String(item === button)))
      const track = button.dataset.track
      list.querySelectorAll('.j-record').forEach(row => {
        row.hidden = !!track && row.dataset.track !== track
      })
    }))

    // 同日文章共用一个点。图上选点、键盘和日期按钮同步更新当日列表。
    const points = [...section.querySelectorAll('.j-point')]
    if (!points.length) return
    const days = section.querySelectorAll('.j-day')
    const date = section.querySelector('.j-day-nav time')
    const count = section.querySelector('.j-day-nav span')
    const [prev, next] = section.querySelectorAll('.j-day-nav button')
    let current = points.length - 1
    const select = index => {
      if (!points[index] || index === current) return
      points[current].setAttribute('aria-pressed', 'false')
      days[current].hidden = true
      current = index
      points[index].setAttribute('aria-pressed', 'true')
      days[index].hidden = false
      date.textContent = date.dateTime = points[index].dataset.date
      count.textContent = points[index].dataset.count
      prev.disabled = index === 0
      next.disabled = index === points.length - 1
    }

    prev.addEventListener('click', () => select(current - 1))
    next.addEventListener('click', () => select(current + 1))
    points.forEach((point, index) => {
      point.addEventListener('click', () => select(index))
      point.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') select(index) })
      point.addEventListener('focus', () => select(index))
      point.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
        event.preventDefault()
        points[index + (event.key === 'ArrowRight' ? 1 : -1)]?.focus()
      })
    })
  })
})()
