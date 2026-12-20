// 의존성 없는 Node 서버: 웹훅 수신 → JSON 파일 저장 → 대시보드 API.
// 실행: DASH_USER=admin DASH_PASS=비밀번호 WEBHOOK_KEY=긴임의문자열 node server/server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { normalize } = require('./adapter');

const PORT = process.env.PORT || 3000;
const DATA = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const STAFF = (process.env.STAFF || '김하늘,이서준,박지우,최민서').split(',').map(s => s.trim()).filter(Boolean);
const TAGS = (process.env.TAGS || '부가세,원천세,4대보험,급여,종합소득세,법인세,자료요청,기타').split(',');
const { DASH_USER, DASH_PASS, WEBHOOK_KEY } = process.env;
if (!DASH_USER || !DASH_PASS || !WEBHOOK_KEY) {
  console.error('DASH_USER, DASH_PASS, WEBHOOK_KEY 환경변수를 모두 설정하세요.');
  process.exit(1);
}

let db = { rooms: {} };
try { db = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch (e) {}
let saving = false;
function save() {
  if (saving) return;
  saving = true;
  setTimeout(() => {
    saving = false;
    fs.writeFile(DATA + '.tmp', JSON.stringify(db), err => { if (!err) fs.renameSync(DATA + '.tmp', DATA); });
  }, 200);
}

const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
function authed(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Basic ')) return false;
  const [u, ...p] = Buffer.from(h.slice(6), 'base64').toString().split(':');
  return eq(u, DASH_USER) && eq(p.join(':'), DASH_PASS);
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }
function body(req) {
  return new Promise((ok, no) => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > 1e6) { no(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { no(e); } });
  });
}

// 채팅방 목록 스냅샷을 반영한다. 마지막 메시지가 저장된 것과 다를 때만 새 메시지로 추가한다.
// lastFrom 이 없으면 안 읽은 수(unread)가 있을 때 고객 메시지로 본다.
function parseTs(v) {
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  if (!v) return Date.now();
  const hm = String(v).trim().match(/^(\d{1,2}):(\d{2})$/);
  if (hm) { const d = new Date(); d.setHours(+hm[1], +hm[2], 0, 0); return d.getTime(); }
  const t = Date.parse(String(v).replace(' ', 'T'));
  return Number.isFinite(t) ? t : Date.now();
}
function ingestSnapshot(list) {
  let added = 0, created = 0;
  for (const x of list) {
    const name = String(x.name || '').trim();
    const text = String(x.lastText || '').trim();
    if (!name || !text) continue;
    const unread = parseInt(x.unread, 10) || 0;
    const f = String(x.lastFrom || '').toLowerCase();
    const from = /^(s|staff|직원|나|agent)/.test(f) ? 's' : /^(c|customer|고객)/.test(f) ? 'c' : (unread > 0 ? 'c' : 's');
    const id = String(x.id || 'n:' + name.replace(/\s+/g, ''));
    let r = db.rooms[id];
    if (!r) { r = db.rooms[id] = { id, name, type: '법인', staff: '', tag: '기타', memo: '', doneCount: 0, msgs: [] }; created++; }
    if (x.staff) r.staff = String(x.staff).slice(0, 40);
    if (x.tag) r.tag = String(x.tag).slice(0, 40);
    if (x.type) r.type = String(x.type).slice(0, 10);
    if (Array.isArray(x.msgs) && x.msgs.length) {
      // 대화 이력이 함께 오면 아직 없는 메시지만 시각 순서로 합친다.
      const seen = new Set(r.msgs.map(m => m.ts + '|' + m.from + '|' + m.text));
      for (const m of x.msgs.slice(-200)) {
        const k = m.ts + '|' + m.from + '|' + m.text;
        if (!seen.has(k) && m.text) { r.msgs.push({ from: m.from === 's' ? 's' : 'c', text: String(m.text).slice(0, 2000), ts: +m.ts || Date.now() }); seen.add(k); added++; }
      }
      r.msgs.sort((a, b) => a.ts - b.ts);
      continue;
    }
    const l = r.msgs[r.msgs.length - 1];
    if (!l || l.text !== text || l.from !== from) { r.msgs.push({ from, text, ts: parseTs(x.lastTs) }); added++; }
  }
  save();
  return { rooms: list.length, created, added };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (req.method === 'POST' && url.pathname === '/webhook/kakao') {
      if (!eq(url.searchParams.get('key') || '', WEBHOOK_KEY)) return json(res, 401, { error: 'bad key' });
      const m = normalize(await body(req));
      if (!m) return json(res, 400, { error: 'unrecognized payload; adjust server/adapter.js' });
      const r = db.rooms[m.roomId] || (db.rooms[m.roomId] = { id: m.roomId, name: m.roomName, type: '법인', staff: '', tag: '기타', memo: '', doneCount: 0, msgs: [] });
      if (m.roomName && /^거래처 /.test(r.name)) r.name = m.roomName;
      r.msgs.push({ from: m.from, text: m.text, ts: m.ts });
      r.msgs.sort((a, b) => a.ts - b.ts);
      save();
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/ingest/snapshot') {
      if (!eq(url.searchParams.get('key') || '', WEBHOOK_KEY)) return json(res, 401, { error: 'bad key' });
      const b = await body(req);
      return json(res, 200, ingestSnapshot(Array.isArray(b.rooms) ? b.rooms : []));
    }
    if (!authed(req)) { res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="dashboard"' }); return res.end('login required'); }

    if (req.method === 'POST' && url.pathname === '/api/snapshot') {
      const b = await body(req);
      return json(res, 200, ingestSnapshot(Array.isArray(b.rooms) ? b.rooms : []));
    }
    if (req.method === 'GET' && url.pathname === '/api/config') return json(res, 200, { staff: STAFF, tags: TAGS });
    if (req.method === 'GET' && url.pathname === '/api/rooms') return json(res, 200, Object.values(db.rooms));
    let m = url.pathname.match(/^\/api\/rooms\/([^/]+)(\/done)?$/);
    if (m && req.method === 'POST') {
      const r = db.rooms[decodeURIComponent(m[1])];
      if (!r) return json(res, 404, { error: 'no room' });
      const b = await body(req);
      if (m[2]) r.doneCount = b.done ? r.msgs.length : 0;
      else {
        if (typeof b.staff === 'string') r.staff = b.staff.slice(0, 40);
        if (typeof b.tag === 'string') r.tag = b.tag.slice(0, 40);
        if (typeof b.type === 'string') r.type = b.type.slice(0, 10);
        if (typeof b.memo === 'string') r.memo = b.memo.slice(0, 5000);
      }
      save();
      return json(res, 200, { ok: true });
    }
    if (req.method === 'GET') {
      // / 는 랜딩 화면, /dashboard 는 대시보드
      const pages = { '/': 'landing.html', '/dashboard': 'index.html', '/index.html': 'index.html' };
      if (pages[url.pathname]) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return fs.createReadStream(path.join(__dirname, '..', pages[url.pathname])).pipe(res);
      }
    }
    json(res, 404, { error: 'not found' });
  } catch (e) { json(res, 400, { error: String(e.message || e) }); }
}).listen(PORT, () => console.log('http://localhost:' + PORT));
