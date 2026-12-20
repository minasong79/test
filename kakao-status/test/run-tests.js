// 모의 관리자센터를 상대로 수집 스크립트를 시험한다. (실제 카카오 채널 시험이 아님)
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { start, fixture } = require('./mock-server');

const root = path.join(__dirname, '..');
const out = path.join(__dirname, 'out');
const PORT = 3931;
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const setMode = (m, v) => fetch(`http://127.0.0.1:${PORT}/__mode?m=${m}` + (v ? `&v=${v}` : ''));

function collect(extra, env, cfg) {
  return new Promise((res) => {
    const p = spawn('node', ['collect.js', 'run', '--config', cfg || 'test/config.mock.json', ...extra], { cwd: root, env: { ...process.env, ...env } });
    let log = ''; p.stdout.on('data', d => log += d); p.stderr.on('data', d => log += d);
    p.on('close', code => res({ code, log }));
  });
}
// 기대 숫자: 수집 코드와 별개로 fixture 정의에서 직접 센다.
function expected(variant) {
  const f = fixture(variant);
  return {
    total: f.length,
    unread: f.filter(x => x.unread).length,
    unanswered: f.filter(x => !x.done && !x.replied).length,
    answered: f.filter(x => !x.done && x.replied).length,
    done: f.filter(x => x.done).length,
  };
}
const readHist = (d) => { try { return JSON.parse(fs.readFileSync(path.join(d, 'history.json'), 'utf8')); } catch (e) { return null; } };

(async () => {
  fs.rmSync(out, { recursive: true, force: true });
  await start(PORT);
  const D = (n) => path.join(out, n);

  // 1. 정상 수집 + 스크롤 페이지네이션(53건, 20건씩)
  await setMode('ok', 1);
  let r = await collect(['--data-dir', D('a')], { KS_NOW: '2026-12-19T12:00:00' });
  let h = readHist(D('a'));
  ok(r.code === 0, '정상 실행 종료코드 0');
  const e1 = expected(1);
  ok(h && JSON.stringify(h.days['2026-12-19'].counts) === JSON.stringify(e1), '상태별 숫자가 기대값과 일치 ' + JSON.stringify(e1));
  const un = h.days['2026-12-19'].unanswered;
  ok(un.length === e1.unanswered, '미응답 목록 건수 일치');
  const times = un.filter(x => x.lastMessageAt).map(x => x.lastMessageAt);
  ok(times.every((t, i) => i === 0 || times[i - 1] <= t), '미응답 목록이 오래된 순');
  const raw = fs.readFileSync(path.join(D('a'), 'history.json'), 'utf8');
  ok(!/문의드립니다|확인했습니다/.test(raw), '대화 원문이 저장되지 않음');
  ok(!/고객/.test(raw), '고객 이름/표시가 저장되지 않음');

  // 2. 다음 날, 데이터가 조금 다른 상태로 한 번 더 (어제 대비 비교용 기록)
  await setMode('ok', 2);
  r = await collect(['--data-dir', D('a')], { KS_NOW: '2026-12-20T12:00:00' });
  h = readHist(D('a'));
  ok(r.code === 0 && Object.keys(h.days).length === 2, '다음 날 기록이 추가됨(2일치)');
  ok(JSON.stringify(h.days['2026-12-20'].counts) === JSON.stringify(expected(2)), '둘째 날 숫자 일치');

  // 3. 로그인 풀림(헤드리스): 종료코드 2, 저장 없음
  await setMode('loggedout');
  r = await collect(['--data-dir', D('b')], {});
  ok(r.code === 2 && !readHist(D('b')) && /로그인이 필요/.test(r.log), '로그인 풀림 → 종료코드 2, 저장 안 함');

  // 4. 추가인증(헤드리스): 종료코드 3, 저장 없음, 사람 인증 안내
  await setMode('twofactor');
  r = await collect(['--data-dir', D('c')], {});
  ok(r.code === 3 && !readHist(D('c')) && /사람이 직접 인증/.test(r.log), '추가인증 → 멈추고 종료코드 3, 사람 인증 안내');

  // 5. 추가인증 + 사람 대기: 인증이 끝난 것처럼 서버 상태를 바꾸면 이어서 수집
  await setMode('twofactor');
  setTimeout(() => setMode('ok', 1), 3500);
  r = await collect(['--data-dir', D('d'), '--wait-for-human=0.5'], { KS_NOW: '2026-12-19T12:00:00' });
  ok(r.code === 0 && /추가 인증이 필요합니다/.test(r.log) && readHist(D('d')), '추가인증 대기 → 사람이 끝내면 이어서 수집');

  // 6. 선택자가 틀렸을 때: 0건을 저장하지 않고 종료코드 4
  await setMode('ok', 1);
  const bad = JSON.parse(fs.readFileSync(path.join(__dirname, 'config.mock.json'), 'utf8'));
  bad.list.item = '.no-such-item';
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, 'bad.json'), JSON.stringify(bad));
  r = await collect(['--data-dir', D('e')], {}, 'test/out/bad.json');
  ok(r.code === 4 && !readHist(D('e')), '선택자 오류 → 0건을 저장하지 않고 종료코드 4');

  console.log(fails ? `\n실패 ${fails}건` : '\n모두 통과');
  process.exit(fails ? 1 : 0);
})();
