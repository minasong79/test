// 카카오(또는 상담톡 제휴사)가 보내는 웹훅 본문을 대시보드 공통 형식으로 바꾸는 곳.
// ⚠ 필드 이름은 가정입니다. 실제 제휴사 문서의 필드명에 맞춰 아래 pick() 후보를 고치세요.
// 공통 형식: { roomId, roomName, from: 'c'(고객) | 's'(직원), text, ts(ms) }
function pick(o, keys) {
  for (const k of keys) {
    const v = k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

function normalize(body) {
  const roomId = pick(body, ['roomId', 'chatId', 'room_id', 'user_key', 'userKey', 'user.id']);
  const text = pick(body, ['text', 'message', 'content', 'message.text', 'userRequest.utterance']);
  if (!roomId || text === undefined) return null;
  const sender = String(pick(body, ['from', 'sender', 'senderType', 'direction', 'author']) || 'customer').toLowerCase();
  const fromStaff = /agent|staff|admin|manager|operator|counselor|out|직원|상담원/.test(sender);
  let ts = pick(body, ['timestamp', 'ts', 'sentAt', 'created_at', 'time']);
  ts = ts ? (typeof ts === 'number' ? (ts < 1e12 ? ts * 1000 : ts) : Date.parse(ts)) : Date.now();
  if (!Number.isFinite(ts)) ts = Date.now();
  return {
    roomId: String(roomId),
    roomName: String(pick(body, ['roomName', 'customerName', 'nickname', 'user.name', 'name']) || '거래처 ' + roomId),
    from: fromStaff ? 's' : 'c',
    text: String(text),
    ts,
  };
}
module.exports = { normalize };
