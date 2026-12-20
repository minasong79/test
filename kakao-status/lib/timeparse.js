// 목록에 보이는 시각 표시("19:56", "어제", "12/18" ...)를 Date로 바꾼다. 원문은 저장하지 않고 이 결과만 쓴다.
// 날짜만 알 수 있는 표시는 그날 23:59로 잡고 approx=true 로 표시한다(대기 시간을 부풀리지 않기 위해).
function endOfDay(d) { const x = new Date(d); x.setHours(23, 59, 0, 0); return x; }

function parseListTime(label, now) {
  const t = String(label || '').trim();
  if (!t) return null;
  let m;
  if ((m = t.match(/^(오전|오후)?\s*(\d{1,2}):(\d{2})$/))) {
    let h = +m[2];
    if (m[1] === '오후' && h < 12) h += 12;
    if (m[1] === '오전' && h === 12) h = 0;
    const d = new Date(now); d.setHours(h, +m[3], 0, 0);
    return { at: d, approx: false };
  }
  if (/^방금/.test(t)) return { at: new Date(now), approx: false };
  if ((m = t.match(/^(\d+)\s*분\s*전$/))) return { at: new Date(now - m[1] * 60000), approx: false };
  if ((m = t.match(/^(\d+)\s*시간\s*전$/))) return { at: new Date(now - m[1] * 3600000), approx: false };
  if (t === '어제') return { at: endOfDay(new Date(now - 86400000)), approx: true };
  if ((m = t.match(/^(\d+)\s*일\s*전$/))) return { at: endOfDay(new Date(now - m[1] * 86400000)), approx: true };
  if ((m = t.match(/^(\d{4})[.\-\/\s]+(\d{1,2})[.\-\/\s]+(\d{1,2})/))) return { at: endOfDay(new Date(+m[1], m[2] - 1, +m[3])), approx: true };
  if ((m = t.match(/^(\d{1,2})\s*[\/.월]\s*(\d{1,2})\s*일?\.?$/))) {
    const nowD = new Date(now);
    let d = new Date(nowD.getFullYear(), m[1] - 1, +m[2]);
    if (d > nowD) d = new Date(nowD.getFullYear() - 1, m[1] - 1, +m[2]);
    return { at: endOfDay(d), approx: true };
  }
  return null;
}
module.exports = { parseListTime };
