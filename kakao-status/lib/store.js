// 날짜별 집계 기록. 같은 날 다시 실행하면 그날 기록을 최신 결과로 바꾼다.
const fs = require('fs');
const path = require('path');

function localDate(d) {
  const p = n => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function save(dataDir, entry, now) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'history.json');
  let h = { days: {} };
  try { h = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {}
  h.days[localDate(now)] = entry;
  const keys = Object.keys(h.days).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 400))) delete h.days[k];
  fs.writeFileSync(file + '.tmp', JSON.stringify(h));
  fs.renameSync(file + '.tmp', file);
  // 현황판(dashboard.html)이 파일을 직접 열어도 읽을 수 있도록 .js 사본도 만든다.
  fs.writeFileSync(path.join(dataDir, 'history.js'), 'window.__HISTORY__=' + JSON.stringify(h) + ';');
  return h;
}
module.exports = { save, localDate };
