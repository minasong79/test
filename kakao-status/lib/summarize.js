// 상담 한 건의 상태를 정하고 집계한다. 대화 원문은 다루지 않는다.
//   완료(done)       : 완료 표시가 있는 상담
//   답변(answered)   : 완료가 아니고 마지막 메시지가 우리 쪽
//   미응답(unanswered): 완료가 아니고 마지막 메시지가 고객 쪽
//   읽지 않음(unread) : 읽지 않은 표시가 있는 상담(미응답과 겹칠 수 있음)
const { parseListTime } = require('./timeparse');

function stateOf(it) { return it.done ? 'done' : it.replied ? 'answered' : 'unanswered'; }

function summarize(items, now) {
  const counts = { total: items.length, unread: 0, unanswered: 0, answered: 0, done: 0 };
  const unanswered = [];
  let unparsedTime = 0;
  for (const it of items) {
    const s = stateOf(it);
    counts[s]++;
    if (it.unread) counts.unread++;
    if (s === 'unanswered') {
      const p = parseListTime(it.time, now);
      if (!p) unparsedTime++;
      unanswered.push({ lastMessageAt: p ? p.at.toISOString() : null, approx: p ? p.approx : null, state: 'unanswered', unread: !!it.unread });
    }
  }
  unanswered.sort((a, b) => (a.lastMessageAt === null) - (b.lastMessageAt === null) || String(a.lastMessageAt).localeCompare(String(b.lastMessageAt)));
  return { counts, unanswered, unparsedTime };
}
module.exports = { summarize, stateOf };
