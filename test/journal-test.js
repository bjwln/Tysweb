'use strict'

// 在项目根目录执行 npm run build 后运行 node test/journal-test.js
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { JSDOM } = require('jsdom')
const read = path => readFileSync('public/' + path, 'utf8')

for (const path of ['index.html', 'page/2/index.html']) {
  const { document } = new JSDOM(read(path)).window
  assert.equal(!!document.querySelector('.j-daily'), path === 'index.html')
  assert(document.querySelector('.j-entry h3 a'))
  assert(!document.querySelector('.j-entry p, .j-feature, #j-watching, script[src*="bangumi.js"]'))
  const contacts = document.querySelectorAll('.j-contacts a')
  assert.equal(contacts.length, 3)
  for (const link of contacts) {
    const account = link.querySelector('strong').textContent.trim()
    assert(account && link.href.includes(account))
  }
}

const { window } = new JSDOM(read('research/index.html'), {
  url: 'http://localhost/research/', runScripts: 'outside-only'
})
window.eval(read('js/research-tasks.js'))
const tabs = window.document.querySelectorAll('[role="tab"][data-plan]')
assert(tabs.length)
for (const tab of tabs) {
  tab.click()
  const plan = window.document.getElementById(tab.getAttribute('aria-controls'))
  assert(plan.classList.contains('is-active'))
  const records = [...plan.querySelectorAll('.j-record')].filter(row => row.querySelector('[data-pv-path]') && row.querySelector('time').dateTime)
  const points = plan.querySelectorAll('.j-point')
  assert.equal(points.length, new Set(records.map(row => row.querySelector('time').dateTime)).size)
  let total = 0
  for (const point of points) {
    point.click()
    const date = point.dataset.date
    const articles = records.filter(row => row.querySelector('time').dateTime === date)
    total += articles.length
    assert.equal(plan.querySelector('.j-day-nav time').dateTime, date)
    assert.equal(Number(plan.querySelector('.j-day-nav span').textContent.match(/\d+/)[0]), total)
    const shown = [...plan.querySelectorAll('.j-day:not([hidden]) a')]
    assert.deepEqual(shown.map(a => a.href), articles.map(row => row.querySelector('a').href), date)
  }
  assert.equal(total, records.length)
}
console.log('Homepage and research checks passed')
