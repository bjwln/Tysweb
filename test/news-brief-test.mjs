// npm run build 后执行 node test/news-brief-test.mjs，全程离线。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { onRequestGet } from '../functions/api/daily/brief.js';

const article = (id, title, lead, hours = 1) =>
  '<item><title>' + title + '</title><link>https://www.chinanews.com.cn/test/' + id + '.shtml</link>' +
  '<description><![CDATA[' + lead + ']]></description><pubDate>' +
  new Date(Date.now() - hours * 3600000).toUTCString() + '</pubDate></item>';
const xml = article(1, '旧闻', '这条消息不应出现在摘要里。', 49) +
  article(2, '跨江大桥首次通车', '中新社北京12月1日电 (记者 甲)跨江大桥正式通车，两岸通行时间缩短到10分钟。') +
  article(3, '市图书馆启动夜间开放', '市图书馆（以下简称市图）本周启动夜间开放，闭馆时间延后两小时。') +
  article(4, '无效链接', '这一条应被剔除。').replace('www.chinanews.com.cn', 'example.invalid');
globalThis.fetch = async url => new Response(xml, { status: url.includes('finance') ? 503 : 200 });
const cache = new Map();
globalThis.caches = { default: {
  match: key => cache.get(key.url)?.clone(),
  put: (key, value) => cache.set(key.url, value),
} };
const context = { request: new Request('https://example.org/api/daily/brief'), env: {}, waitUntil() {} };
const fallback = await (await onRequestGet(context)).json();
assert.deepEqual(fallback.stories.map(s => s.keyword), ['跨江大桥', '市图书馆']);
assert(!fallback.stories[0].text.includes('记者'));
assert(!fallback.stories[1].text.includes('以下简称'));
cache.clear();
let calls = 0;
context.env.AI = { run: async () => {
  calls++;
  return { response: JSON.stringify({ stories: [
    { id: 1, text: '市图书馆本周夜间开放，闭馆时间延后两小时。', keyword: '市图书馆', link: 'https://example.invalid' },
    { id: 0, text: '跨江大桥已经通车，两岸通行只需1分钟。', keyword: '跨江大桥' },
    { id: 0, text: '跨江大桥已经通车，两岸通行只需10分钟。', keyword: '跨江大桥' },
    { id: 99, text: '不存在的来源。', keyword: '来源' },
  ] }) };
} };
const data = await (await onRequestGet(context)).json();
assert.deepEqual(data.stories.map(s => s.link), fallback.stories.map(s => s.link).reverse());
assert(data.stories[1].text.includes('10分钟'));
await onRequestGet({ ...context, request: new Request(context.request.url + '?t=42') });
assert.equal(calls, 1);

const read = file => readFileSync('public/' + file, 'utf8');
const { window } = new JSDOM(read('index.html'), { url: 'https://example.org/', runScripts: 'outside-only' });
const host = window.document.querySelector('p#mb-brief');
assert(host && !window.document.querySelector('.j-daily-grid'));
window.fetch = async () => Response.json(data);
window.eval(read('js/moyu-brief.js'));
await new Promise(resolve => setImmediate(resolve));
assert.equal(host.textContent, data.stories.map(s => s.text).join(''));
assert.deepEqual([...host.querySelectorAll('a')].map(a => [a.textContent, a.href]), data.stories.map(s => [s.keyword, s.link]));
window.fetch = async () => new Response(null, { status: 503 });
window.document.getElementById('mb-refresh').click();
await new Promise(resolve => setImmediate(resolve));
assert.equal(host.querySelectorAll('a').length, 2);
window.close();
console.log('News sources, summary, inline links, cache and refresh passed');
