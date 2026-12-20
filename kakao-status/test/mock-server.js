// 시험용 가짜 관리자센터. 실제 카카오 화면이 아니며, 수집 스크립트의 동작(스크롤 페이지네이션, 로그인 풀림,
// 추가인증, 선택자 오류)을 확인하는 용도입니다.  실행: node test/mock-server.js
const http = require('http');

const TOTAL = 53;
// 같은 규칙으로 상담 목록을 만든다. 시험은 이 정의에서 기대 숫자를 따로 계산해 수집 결과와 맞춰 본다.
function fixture(variant) {
  const v = variant || 1;
  const list = [];
  for (let i = 0; i < TOTAL; i++) {
    const done = (i + v) % 10 === 9;
    const replied = !done && (i + v) % 3 === 1;
    const unread = !done && !replied && i % 4 === 0;
    let time;
    if (i < 8) time = String(9 + Math.floor(i / 2)).padStart(2, '0') + ':' + (i % 2 ? '40' : '05');
    else if (i < 20) time = '어제';
    else if (i < 35) time = '12/' + (10 + (i % 6));
    else time = '2026.11.' + String(1 + (i % 28)).padStart(2, '0');
    list.push({ id: 'c' + i, time, done, replied, unread, byPrefix: i % 2 === 0 });
  }
  return list;
}

function start(port) {
  const state = { mode: 'ok', variant: 1 };
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type + '; charset=utf-8' }); res.end(body); };
    if (u.pathname === '/__mode') { state.mode = u.searchParams.get('m') || 'ok'; state.variant = +(u.searchParams.get('v') || state.variant); return send(200, 'text/plain', 'ok'); }
    if (u.pathname === '/__state') return send(200, 'text/plain', state.mode);
    if (u.pathname === '/login') return send(200, 'text/html', '<h1>로그인</h1><input type="password"><button>로그인</button>');
    if (u.pathname === '/verify') return send(200, 'text/html', '<h1>추가 인증이 필요합니다</h1><p>카카오톡으로 전송된 인증을 완료해 주세요.</p><script>setInterval(async()=>{if((await(await fetch("/__state")).text())==="ok")location.href="/chats"},500)</script>');
    if (u.pathname === '/api/chats') {
      const off = +u.searchParams.get('offset') || 0, lim = +u.searchParams.get('limit') || 20;
      return send(200, 'application/json', JSON.stringify(fixture(state.variant).slice(off, off + lim)));
    }
    if (u.pathname === '/chats' || u.pathname === '/') {
      if (state.mode === 'loggedout') { res.writeHead(302, { Location: '/login' }); return res.end(); }
      if (state.mode === 'twofactor') { res.writeHead(302, { Location: '/verify' }); return res.end(); }
      return send(200, 'text/html', PAGE);
    }
    send(404, 'text/plain', 'not found');
  });
  return new Promise(r => srv.listen(port, '127.0.0.1', () => r({ srv, state })));
}

const PAGE = `<!DOCTYPE html><meta charset="utf-8"><title>mock 관리자센터</title>
<style>body{font-family:sans-serif}#list{height:420px;overflow:auto;width:420px;border:1px solid #ccc}.chat{padding:8px;border-bottom:1px solid #eee}.badge-unread{background:red;color:#fff;border-radius:9px;padding:0 6px;font-size:11px}.done-tag{color:green}.replied-mark{color:#888}</style>
<div id="list"></div>
<script>
let off=0,busy=false,end=false;
const list=document.getElementById('list');
async function more(){ if(busy||end)return; busy=true;
  const r=await (await fetch('/api/chats?offset='+off+'&limit=20')).json();
  if(!r.length){end=true;busy=false;return;}
  r.forEach(c=>{const d=document.createElement('div');d.className='chat';d.dataset.id=c.id;
    d.innerHTML='<b>고객</b> <span class="time"></span> '+(c.unread?'<span class="badge-unread">1</span>':'')+(c.done?' <span class="done-tag">완료</span>':'')+(c.replied&&!c.byPrefix?' <span class="replied-mark">↩</span>':'')+'<div class="preview"></div>';
    d.querySelector('.time').textContent=c.time;
    d.querySelector('.preview').textContent=(c.replied&&c.byPrefix?'나: 확인했습니다':'문의드립니다');
    list.appendChild(d);});
  off+=r.length;busy=false; if(list.scrollHeight<=list.clientHeight) more();
}
list.addEventListener('scroll',()=>{ if(list.scrollTop+list.clientHeight>=list.scrollHeight-40) more(); });
more();
</script>`;

module.exports = { start, fixture, TOTAL };
if (require.main === module) start(3931).then(() => console.log('mock 관리자센터: http://127.0.0.1:3931/chats'));
