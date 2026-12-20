#!/usr/bin/env node
// 카카오톡 채널 관리자센터 1:1 채팅 목록을 읽어 상태별 상담 수를 집계한다. (읽기 전용)
//
//   node collect.js login     사람이 직접 로그인해 브라우저 세션(.browser-profile)을 만든다
//   node collect.js inspect   화면 구조를 (글자 내용 없이) 출력해 config.json 선택자를 정하는 데 쓴다
//   node collect.js run       목록을 읽어 집계하고 data/ 에 저장한다
//
// 옵션: --config 파일  --headed  --wait-for-human[=분]  --data-dir 폴더
//
// 종료 코드: 0 성공 / 2 로그인 필요 / 3 추가인증 필요 / 4 목록을 읽지 못함(선택자 확인) / 1 기타 오류
// 이 도구는 로그인 정보나 인증 코드를 다루지 않고, 인증을 대신 처리하지 않으며,
// 고객에게 메시지를 보내거나 상담 상태를 바꾸지 않는다. 대화 원문은 저장하지 않는다.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { summarize } = require('./lib/summarize');
const { save } = require('./lib/store');

const args = process.argv.slice(2);
const mode = args[0];
const flag = (n) => args.some(a => a === '--' + n || a.startsWith('--' + n + '='));
const opt = (n, d) => { const i = args.findIndex(a => a === '--' + n || a.startsWith('--' + n + '=')); if (i < 0) return d; const a = args[i]; return a.includes('=') ? a.split('=').slice(1).join('=') : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };

const cfgPath = path.resolve(opt('config', path.join(__dirname, 'config.json')));
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const dataDir = path.resolve(opt('data-dir', path.join(__dirname, 'data')));
const profileDir = path.resolve(cfg.profileDir || path.join(__dirname, '.browser-profile'));
const headed = mode === 'login' || mode === 'inspect' || flag('headed');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const now = () => (process.env.KS_NOW ? new Date(process.env.KS_NOW) : new Date());

function log(...a) { console.log('[kakao-status]', ...a); }
function die(code, msg) { console.error('[kakao-status] ' + msg); process.exitCode = code; }

async function visible(page, sel) {
  if (!sel) return false;
  try { return await page.locator(sel).first().isVisible(); } catch (e) { return false; }
}
// 화면 상태 판정: ready(목록 보임) / twofactor(추가인증) / login(로그인 필요) / unknown
async function detect(page) {
  if (await visible(page, cfg.list.container)) return 'ready';
  const url = page.url();
  let text = '';
  try { text = await page.evaluate(() => document.body ? document.body.innerText : ''); } catch (e) {}
  const tf = cfg.twoFactor || {};
  if ((tf.urlPattern && new RegExp(tf.urlPattern).test(url)) || (tf.textPatterns || []).some(p => text.includes(p))) return 'twofactor';
  const lg = cfg.login || {};
  if ((lg.urlPattern && new RegExp(lg.urlPattern).test(url)) || await visible(page, lg.formSelector)) return 'login';
  return 'unknown';
}

async function waitState(page, timeoutMs) {
  const t0 = Date.now(); let st = 'unknown';
  while (Date.now() - t0 < timeoutMs) {
    st = await detect(page);
    if (st !== 'unknown') return st;
    await sleep(500);
  }
  return st;
}

// 사람이 로그인·추가인증을 마칠 때까지 기다린다(대신 처리하지 않는다).
async function waitForHuman(page, st, minutes) {
  const msgs = { login: '로그인이 필요합니다. 열린 브라우저에서 직접 로그인해 주세요.', twofactor: '추가 인증이 필요합니다. 카카오톡/SMS 인증을 직접 완료해 주세요. (자동화를 멈추고 기다립니다)' };
  let shown = '';
  const end = Date.now() + minutes * 60000;
  while (Date.now() < end) {
    if (st !== shown && msgs[st]) { log(msgs[st]); shown = st; }
    await sleep(1000);
    st = await detect(page);
    if (st === 'ready') return true;
  }
  return false;
}

async function openList(ctx, wait) {
  const page = ctx.pages()[0] || await ctx.newPage();
  page.setDefaultTimeout(cfg.timeoutMs || 30000);
  await page.goto(cfg.listUrl, { waitUntil: 'domcontentloaded' }).catch(e => log('이동 경고:', e.message));
  let st = await waitState(page, cfg.timeoutMs || 30000);
  if (st !== 'ready') {
    if (wait) {
      if (!(await waitForHuman(page, st, wait))) { die(st === 'twofactor' ? 3 : 2, '대기 시간이 지나도 인증/로그인이 끝나지 않았습니다.'); return null; }
    } else if (st === 'twofactor') {
      die(3, '추가 인증이 필요합니다. 사람이 직접 인증해야 합니다: `node collect.js run --headed --wait-for-human` 으로 실행해 열린 브라우저에서 인증하세요.'); return null;
    } else if (st === 'login') {
      die(2, '로그인이 필요합니다. `node collect.js login` 으로 직접 로그인한 뒤 다시 실행하세요.'); return null;
    } else {
      die(4, '채팅 목록 영역을 찾지 못했습니다. config.json 의 listUrl 과 list.container 선택자를 확인하세요 (`node collect.js inspect`).'); return null;
    }
  }
  return page;
}

function launch() {
  return chromium.launchPersistentContext(profileDir, {
    headless: !headed,
    channel: cfg.browserChannel || undefined,
    viewport: { width: 1280, height: 900 },
  });
}

// 안전장치: 클릭은 설정에 적은 "다음 페이지" 버튼에만 한다. 입력(타이핑)은 하지 않는다.
async function clickNext(page) {
  const sel = cfg.pagination.next;
  const el = page.locator(sel).first();
  if (!(await el.count()) || !(await el.isVisible()) || !(await el.isEnabled())) return false;
  if ((await el.getAttribute('aria-disabled')) === 'true') return false;
  await el.click();
  return true;
}

async function readBatch(page) {
  const f = cfg.fields;
  const prefixes = cfg.repliedPrefixes || [];
  return page.$$eval(cfg.list.item, (els, a) => {
    const q = (el, s) => (s ? el.querySelector(s) : null);
    const txt = (el, s) => { const n = q(el, s); return n ? n.textContent.trim() : ''; };
    const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; };
    return els.map((el) => {
      const preview = txt(el, a.f.preview);
      const time = txt(el, a.f.time);
      // 미리보기 글자는 "우리가 보낸 메시지인가" 판정에만 쓰고 결과에 담지 않는다.
      const byPrefix = a.prefixes.some(p => preview.startsWith(p));
      return {
        key: a.keyAttr ? el.getAttribute(a.keyAttr) : time + '|' + hash(preview),
        time,
        unread: !!q(el, a.f.unread),
        replied: byPrefix || !!q(el, a.f.replied),
        done: !!q(el, a.f.done),
      };
    });
  }, { f, prefixes, keyAttr: cfg.list.keyAttr || null });
}

async function collectAll(page) {
  const items = new Map();
  const pg = cfg.pagination || { type: 'none' };
  const add = (batch) => { let n = 0; for (const b of batch) if (!items.has(b.key)) { items.set(b.key, b); n++; } return n; };
  add(await readBatch(page));
  if (pg.type === 'scroll') {
    let stable = 0;
    for (let i = 0; i < (pg.maxRounds || 300) && stable < 3; i++) {
      await page.evaluate((s) => { const el = s ? document.querySelector(s) : null; if (el) el.scrollTop = el.scrollHeight; else window.scrollTo(0, document.body.scrollHeight); }, pg.scrollTarget || cfg.list.container);
      await sleep(pg.waitMs || 600);
      stable = add(await readBatch(page)) === 0 ? stable + 1 : 0;
    }
  } else if (pg.type === 'next') {
    for (let i = 0; i < (pg.maxPages || 200); i++) {
      if (!(await clickNext(page))) break;
      await sleep(pg.waitMs || 800);
      if (add(await readBatch(page)) === 0) break;
    }
  }
  return [...items.values()];
}

async function run() {
  const wait = flag('wait-for-human') ? (parseFloat(opt('wait-for-human', 10)) || 10) : (headed ? 10 : 0);
  const ctx = await launch();
  try {
    const page = await openList(ctx, wait);
    if (!page) return;
    const items = await collectAll(page);
    if (!items.length) {
      const empty = await visible(page, cfg.list.empty);
      if (!empty) { die(4, '목록 영역은 보이지만 상담 항목을 찾지 못했습니다. list.item 선택자를 확인하세요. (잘못된 0건을 저장하지 않기 위해 저장하지 않았습니다)'); return; }
    }
    const t = now();
    const { counts, unanswered, unparsedTime } = summarize(items, t.getTime());
    save(dataDir, { collectedAt: t.toISOString(), source: cfg.source || 'real', counts, unanswered }, t);
    log('저장 완료', JSON.stringify(counts));
    if (unparsedTime) log(`경고: 미응답 ${unparsedTime}건의 시각 표시를 해석하지 못했습니다 (lib/timeparse.js 에 형식 추가 필요).`);
  } finally { await ctx.close(); }
}

async function login() {
  const ctx = await launch();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(cfg.listUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
  log('열린 브라우저에서 직접 로그인(필요하면 추가 인증)하세요. 채팅 목록이 보이면 자동으로 끝납니다. (최대 15분)');
  const ok = await waitForHuman(page, 'login', 15);
  if (ok) log('로그인 세션이 저장되었습니다. 이제 `node collect.js run` 을 실행할 수 있습니다.');
  else die(2, '시간 안에 목록 화면에 도달하지 못했습니다. config.json 의 list.container 선택자도 확인하세요.');
  await ctx.close();
}

// 선택자를 정하기 위한 구조 출력. 글자 내용은 길이만 남기고 모두 가린다.
async function inspect() {
  const ctx = await launch();
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(cfg.listUrl, { waitUntil: 'domcontentloaded' }).catch(() => {});
  log('채팅 목록 화면까지 직접 이동하세요. 목록이 보이면 Enter 를 누르세요. (대화 내용은 출력되지 않습니다)');
  await new Promise(r => process.stdin.once('data', r));
  const out = await page.evaluate(() => {
    const sig = (el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
    const groups = {};
    document.querySelectorAll('body *').forEach((p) => {
      const kids = [...p.children]; if (kids.length < 5) return;
      const bySig = {}; kids.forEach(k => { (bySig[sig(k)] = bySig[sig(k)] || []).push(k); });
      Object.entries(bySig).forEach(([s, arr]) => { if (arr.length >= 5) groups[sig(p) + ' > ' + s] = arr; });
    });
    const skel = (el, d) => {
      const attrs = [...el.attributes].filter(a => a.name !== 'class' && a.name !== 'style').map(a => a.name + (/^(role|aria-|data-)/.test(a.name) ? '=' + a.value.slice(0, 30) : '')).join(' ');
      const own = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => `"${'…'.repeat(1)}(${n.textContent.trim().length}자)"`).join(' ');
      const kids = d < 4 ? [...el.children].slice(0, 8).map(k => skel(k, d + 1)) : [];
      return { el: sig(el), attrs, text: own, kids };
    };
    return Object.entries(groups).sort((a, b) => b[1].length - a[1].length).slice(0, 5).map(([k, arr]) => ({ group: k, count: arr.length, sample: skel(arr[0], 0) }));
  });
  console.log(JSON.stringify(out, null, 1));
  await ctx.close();
  process.exit(0);
}

(async () => {
  if (mode === 'run' && JSON.stringify([cfg.list, cfg.fields]).includes('TODO')) {
    return die(4, 'config.json 에 TODO 로 남은 선택자가 있습니다. `node collect.js inspect` 로 화면 구조를 확인해 채워 주세요.');
  }
  if (mode === 'run') await run();
  else if (mode === 'login') await login();
  else if (mode === 'inspect') await inspect();
  else console.log('사용법: node collect.js <login|inspect|run> [--config 파일] [--headed] [--wait-for-human[=분]] [--data-dir 폴더]');
})().catch(e => { console.error('[kakao-status] 오류:', e.message); process.exit(1); });
