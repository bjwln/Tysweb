'use strict';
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

console.log(failed === 0 ? '\nbangumi sync tests passed' : `\n${failed} bangumi sync test(s) failed`);
process.exit(failed === 0 ? 0 : 1);
