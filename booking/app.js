{
const L = window.Logic, R = L.R, MIN = L.MIN, CFG = window.BOOKING_CONFIG || {};
const DEMO = !CFG.api;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// 動畫：介面設定（../fx.js）或系統的「減少動態效果」可以關掉
const still = () => window.FX ? !FX.on('motion') : matchMedia('(prefers-reduced-motion: reduce)').matches;
const fx = (m, ...a) => window.FX && FX[m] ? FX[m](...a) : undefined;
const WEEK = '日一二三四五六';
const ME_KEY = 'printBooking.me', PW_KEY = 'printBooking.pw', DEMO_KEY = 'printBooking.demo.v1', SHOT_KEY = 'printBooking.demoShot.';

const load = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const store = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } };
const getPw = () => { try { return sessionStorage.getItem(PW_KEY) || ''; } catch (e) { return ''; } };
const setPw = v => { try { v ? sessionStorage.setItem(PW_KEY, v) : sessionStorage.removeItem(PW_KEY); } catch (e) { } };

/* ---------- 示範模式：在瀏覽器裡跑同一套規則，資料存在 localStorage ---------- */
const Demo = {
  db: null, shots: {},
  io: {
    saveShot(d) { const id = 'D' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); Demo.shots[id] = d; try { localStorage.setItem(SHOT_KEY + id, d); } catch (e) { } return id; },
    readShot(id) { let d = Demo.shots[id]; try { d = d || localStorage.getItem(SHOT_KEY + id); } catch (e) { } return d || ''; },
    deleteShot(id) { delete Demo.shots[id]; try { localStorage.removeItem(SHOT_KEY + id); } catch (e) { } }
  },
  open() { this.db = load(DEMO_KEY); if (!this.db || !this.db.bookings) { this.db = seed(); this.save(); } },
  save() { const d = Object.assign({}, this.db); delete d.dirty; store(DEMO_KEY, d); },
  reset() { Object.keys(localStorage).filter(k => k.startsWith(SHOT_KEY)).forEach(k => localStorage.removeItem(k)); this.db = seed(); this.save(); },
  handle(req) {
    if (!this.db) this.open();
    const r = L.dispatch(this.db, req, Date.now(), this.io, req.pw === 'demo');
    if (this.db.dirty) { this.db.dirty = false; this.save(); }
    return JSON.parse(JSON.stringify(r));
  }
};
function seed() {
  const db = L.fresh(), now = Date.now(), H = L.HOUR, slot = L.floorSlot(now);
  const add = (name, sid, m, start, est, status, startedAt) => {
    const end = start + L.lenFor(est) * MIN;
    if (L.windowError(db, start, end) || !L.isFree(db, m, start, end, now) || end <= now) return;
    db.bookings.push({ id: 'DEMO' + db.bookings.length, created: now - H, name, sid, machine: m, start, end, est, status,
      startedAt: startedAt || 0, doneAt: 0, overtime: false, shot: '', note: '示範資料' });
    db.people[sid] = db.people[sid] || { sid, name, points: R.startPoints, until: 0, updated: now };
  };
  add('陳怡君', '112460021', '1', slot - 2 * H, 210, 'printing', slot - 2 * H + 5 * MIN);
  add('林家豪', '112460034', '2', slot + H, 120, 'booked');
  add('黃詩涵', '113460012', '3', slot + 3 * H, 300, 'booked');
  let d = L.dayStart(now) + L.DAY;
  while (L.windowError(db, d, d + L.DAY)) d += L.DAY;
  add('吳承恩', '113460045', '1', d + 9 * H, 240, 'booked');
  add('許雅婷', '112460008', '2', d + 10 * H, 480, 'booked');
  add('陳怡君', '112460021', '3', d + 13 * H, 90, 'booked');
  const p = db.people['112460008'];
  if (p) {
    p.points = 8;
    db.log.push({ t: now - 3 * L.DAY, sid: p.sid, name: p.name, type: '扣點', delta: -2, note: '預約了沒來（示範資料）', by: '系統', booking: '' });
  }
  return db;
}

/* ---------- 和後端溝通 ---------- */
async function api(action, data = {}, admin = false) {
  const req = Object.assign({ action }, data);
  if (admin) { req.pw = getPw(); req.asAdmin = true; }
  let res;
  if (DEMO) { await new Promise(r => setTimeout(r, 120)); res = Demo.handle(req); }
  else {
    let r;
    try { r = await fetch(CFG.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) }); }
    catch (e) { throw new Error('連不上預約系統，請檢查網路後再試一次。'); }
    try { res = await r.json(); } catch (e) { throw new Error('預約系統回應的格式不對，請稍後再試一次。'); }
  }
  if (!res.ok) { const e = new Error(res.error || '發生錯誤，請再試一次。'); e.data = res; throw e; }
  return res;
}

/* ---------- 共用 ---------- */
let S = null, lastAt = 0, view = 'board', me = load(ME_KEY), fresh = true; // fresh：剛換頁，播進場動畫（自動更新時不播）
const who = b => `${esc(b.name)}<small>‧${esc(b.tail)}</small>`;
const dayWord = t => { const n = Math.round((L.dayStart(t) - L.dayStart(Date.now())) / L.DAY); return n === 0 ? '今天' : n === 1 ? '明天' : n === -1 ? '昨天' : L.day(t); };
const range = b => `${dayWord(b.start)} ${L.clock(b.start)}–${L.dayStart(b.end - 1) !== L.dayStart(b.start) ? dayWord(b.end - 1) + ' ' : ''}${L.clock(b.end)}`;
const pill = b => {
  const over = b.status === 'printing' && Date.now() > b.end;
  return `<span class="spill ${over ? 'over' : b.status}">${over ? '超時' : L.STATUS[b.status]}</span>`
    + (b.overtime && !over ? '<span class="spill over">超時</span>' : '');
};
// 用公開資料組一份規則計算用的資料（判斷哪些時段有空）
function localDb() {
  const machines = {};
  (S ? S.machines : []).forEach(m => { machines[m.id] = { down: m.down, note: m.note }; });
  return { bookings: S ? S.bookings : [], machines, closed: S ? S.closed : [], people: {}, log: [] };
}
function toast(msg, bad) {
  document.querySelectorAll('.toast').forEach(x => x.remove());
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('out'), bad ? 5200 : 3200);
  setTimeout(() => t.remove(), bad ? 5700 : 3700);
}
function dialog(title, html, yes = '確定', no = '取消') {
  return new Promise(res => {
    const d = $('#dlg');
    $('#dlgTitle').textContent = title; $('#dlgBody').innerHTML = html;
    $('#dlgYes').textContent = yes; $('#dlgYes').hidden = !yes;
    $('#dlgNo').textContent = no; $('#dlgNo').hidden = !no;
    d.hidden = false;
    const first = $('#dlgBody input, #dlgBody select') || (yes ? $('#dlgYes') : $('#dlgNo'));
    first.focus();
    const done = v => { d.hidden = true; d.onkeydown = null; res(v); };
    $('#dlgYes').onclick = () => done(true);
    $('#dlgNo').onclick = () => done(false);
    d.onclick = e => { if (e.target === d) done(false); };
    d.onkeydown = e => { if (e.key === 'Escape') done(false); };
  });
}
async function showShot(id, title) {
  const p = dialog(title || '切片截圖', '<p class="small">載入中…</p>', '', '關閉');
  try {
    const r = await api('shot', { id });
    $('#dlgBody').innerHTML = r.data ? `<img class="shotBig" src="${r.data}" alt="切片截圖">` : '<p>示範模式沒有保存這張截圖。</p>';
  } catch (e) { $('#dlgBody').innerHTML = `<p>${esc(e.message)}</p>`; }
  return p;
}
function busyBtn(btn, on, text) {
  if (!btn) return;
  if (on) { btn.dataset.label = btn.textContent; btn.textContent = text || '處理中…'; btn.disabled = true; }
  else { btn.textContent = btn.dataset.label || btn.textContent; btn.disabled = false; }
}

/* ---------- 預約狀況 ---------- */
let selDay = null;
function machineNow(m, now) {
  const bs = S.bookings.filter(b => b.machine === m.id);
  return {
    cur: bs.find(b => b.status === 'printing'),
    wait: bs.filter(b => b.status === 'booked' && b.start <= now + R.earlyStart * MIN && b.end > now).sort((a, b) => a.start - b.start)[0],
    next: bs.filter(b => b.status === 'booked' && b.start > now).sort((a, b) => a.start - b.start)[0]
  };
}
// 列印中的機台卡片上放一台小印表機：噴頭來回跑，作品高度跟著進度長高
function miniPrinter(id, pct) {
  const h = 3 + pct / 100 * 22, top = 40 - h;
  return `<svg class="miniP" viewBox="0 0 56 48" width="56" height="48" aria-hidden="true"><defs><linearGradient id="mpG${id}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#28d7ff"/><stop offset=".5" stop-color="#4f74ff"/><stop offset="1" stop-color="#b04cff"/></linearGradient></defs>
    <rect x="4" y="2" width="4" height="38" fill="#171b26"/><rect x="48" y="2" width="4" height="38" fill="#171b26"/><rect x="4" y="2" width="48" height="4" fill="#171b26"/>
    <rect x="20" y="${top.toFixed(1)}" width="16" height="${h.toFixed(1)}" rx="2" fill="url(#mpG${id})"/>
    <g transform="translate(0 ${(top - 13).toFixed(1)})"><rect x="8" y="3" width="40" height="3" fill="#3a4c86"/><g class="mpHead"><rect x="22" y="0" width="12" height="10" rx="2" fill="#12151e"/><path d="M26.5 10h3l-1 2.5h-1z" fill="#b9c4d6"/><circle class="mpGlow" cx="28" cy="13" r="2.6" fill="#ff6fcf"/></g></g>
    <rect x="0" y="40" width="56" height="7" rx="2" fill="#171b26"/></svg>`;
}
function mcard(m, now) {
  const { cur, wait, next } = machineNow(m, now);
  let cls = 'free', st = '空閒', body;
  if (m.down) { cls = 'down'; st = '維修中'; body = `<p>${esc(m.note || '暫停使用')}</p>`; }
  else if (cur) {
    const over = now > cur.end, s0 = cur.startedAt || cur.start, pct = Math.min(100, Math.max(2, (now - s0) / (cur.end - s0) * 100));
    cls = over ? 'over' : 'busy'; st = over ? '超時' : '列印中';
    body = `<p class="who">${who(cur)}</p><p>${over ? `預約 ${L.clock(cur.end)} 已結束，還沒按「已完成」` : `預計 ${L.clock(cur.end)} 前完成・還有 ${L.hm(Math.max(1, Math.ceil((cur.end - now) / MIN)))}`}</p>
      <div class="bar" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${pct}%"></i></div>`;
  } else if (wait) { cls = 'wait'; st = '等待開始'; body = `<p class="who">${who(wait)}</p><p>預約 ${L.clock(wait.start)} 開始，等他按「開始列印」。</p>`; }
  else body = `<p class="who">現在可以用</p><p>${next ? `下一筆：${dayWord(next.start)} ${L.clock(next.start)}` : '7 天內沒有預約'}</p>`;
  const pic = cls === 'busy' ? miniPrinter(m.id, Math.min(100, Math.max(2, (now - (cur.startedAt || cur.start)) / (cur.end - (cur.startedAt || cur.start)) * 100))) : '';
  return `<li class="mcard ${cls}"><div class="mtop"><h3>${m.name}</h3>${pic}<span class="st">${st}</span></div>${body}</li>`;
}
function offReason(d) {
  const p = L.parts(d);
  if (p.dow === 0 || p.dow === 6) return `週${WEEK[p.dow]}不開放預約`;
  const c = S.closed.find(x => x.date === L.dateKey(d));
  return c ? `這天不開放${c.note ? '（' + esc(c.note) + '）' : ''}` : '';
}
function renderBoard() {
  const v = $('#board');
  if (!S) { v.innerHTML = `<section class="bHead"><div class="wrap"><h1>3D 列印機預約</h1><p>載入中…</p></div></section>`; return; }
  const now = Date.now(), today = L.dayStart(now), anim = fresh;
  fresh = false;
  const days = []; for (let i = 0; i <= R.aheadDays; i++) days.push(today + i * L.DAY);
  if (selDay == null || !days.includes(selDay)) selDay = days.find(d => !offReason(d)) || today;
  const freeN = S.machines.filter(m => !m.down && (() => { const x = machineNow(m, now); return !x.cur && !x.wait; })()).length;
  const d = selDay, off = offReason(d);
  const dayBs = S.bookings.filter(b => b.start < d + L.DAY && b.end > d && b.status !== 'cancelled').sort((a, b) => a.start - b.start);
  const bar = b => {
    const hEnd = b.status === 'printing' ? Math.max(b.end, now) : b.status === 'done' && b.doneAt ? b.doneAt : b.end;
    const s = Math.max(b.start, d), e = Math.min(hEnd, d + L.DAY);
    if (e <= s) return '';
    const over = b.status === 'printing' && now > b.end;
    return `<button class="tlBar ${over ? 'over' : b.status}" type="button" data-id="${b.id}" style="left:${(s - d) / L.DAY * 100}%;width:${(e - s) / L.DAY * 100}%"
      title="${esc(b.name)}‧${esc(b.tail)} ${L.clock(b.start)}–${L.clock(b.end)}"><b>${esc(b.name)}</b><span>${L.clock(b.start)}–${L.clock(b.end)}</span></button>`;
  };
  const hours = []; for (let h = 0; h < 24; h += 2) hours.push(h);
  const nowLine = d === today ? `<i class="nowLine" style="left:${(now - d) / L.DAY * 100}%"></i>` : '';
  v.innerHTML = `<section class="bHead"><div class="wrap">
      <h1>3D 列印機預約</h1>
      <p class="lead">${S.machines.length} 台 Phrozen Arco，平日開放預約。現在 <b class="freeN">${freeN} 台</b>空閒。</p>
      <div class="row"><a class="btn" href="#book">我要預約</a><a class="btn ghost" href="#me">我的預約</a></div>
      <p class="small noLic">還沒有列印駕照？<a href="../">先去上課、考結業考 →</a></p>
      <p class="upd" id="upd">更新於 ${new Date(lastAt).toLocaleTimeString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' })}・每 30 秒自動更新 <button class="link" id="refreshBtn" type="button">立即更新</button></p>
    </div></section>
    <div class="bWrap">
      <ul class="mcards${anim ? ' in' : ''}">${S.machines.map(m => mcard(m, now)).join('')}</ul>
      <h2>時間表</h2>
      <div class="days" role="tablist">${days.map((x, i) => {
        const p = L.parts(x), o = offReason(x);
        return `<button class="dchip${x === d ? ' on' : ''}${o ? ' off' : ''}" type="button" role="tab" aria-selected="${x === d}" data-day="${x}"><b>${i === 0 ? '今天' : i === 1 ? '明天' : '週' + WEEK[p.dow]}</b><span>${p.mo}/${p.d}</span></button>`;
      }).join('')}</div>
      ${off ? `<p class="offDay">${off}</p>` : `
      <div class="tlWrap" id="tlWrap"><div class="tl">
        <div class="tlHead"><span></span><div class="hrs">${hours.map(h => `<i style="left:${h / 24 * 100}%"${d === today && Math.abs(now - d - h * L.HOUR) < 50 * L.MIN ? ' class="near"' : ''}>${L.pad(h)}:00</i>`).join('')}</div></div>
        ${S.machines.map(m => `<div class="tlRow${m.down ? ' down' : ''}"><span class="tlName">${m.name}${m.down ? '<em>維修中</em>' : ''}</span>
          <div class="tlTrack">${dayBs.filter(b => b.machine === m.id).map(bar).join('')}${nowLine}</div></div>`).join('')}
      </div></div>
      <p class="small tlHint">點空白的地方，可以直接預約那個時間；點色塊看詳細資料。往左右滑可以看整天。灰色是已完成，深藍是列印中，淺藍是已預約，紅色是超時。</p>`}
      <h3 class="dayTitle">${dayWord(d)}的預約</h3>
      ${dayBs.length ? `<ul class="blist">${dayBs.map(b => `<li data-id="${b.id}">
          <span class="bTime">${range(b)}</span>
          <span class="bWho">${who(b)}</span>
          <span class="bM">${R.names[b.machine]}</span>${pill(b)}
          ${b.shot ? `<button class="link shotBtn" type="button" data-shot="${b.id}">看截圖</button>` : ''}</li>`).join('')}</ul>`
        : `<p class="empty">${off ? '' : '這天還沒有人預約，'}<a href="#book">去預約</a></p>`}
    </div>`;
  const w = $('#tlWrap');
  if (w && d === today) w.scrollLeft = Math.max(0, (now - d) / L.DAY * w.scrollWidth - w.clientWidth * .3);
}
// 時間表：滑鼠移到空白處會出現「＋ 預約」，點下去就帶著那個時間去填預約表
let pendingPick = null;
const SLOT = () => R.slot * MIN;
function slotAt(track, x) {
  const r = track.getBoundingClientRect(), k = Math.min(.9999, Math.max(0, (x - r.left) / r.width));
  return selDay + Math.floor(k * L.DAY / SLOT()) * SLOT();
}
const dropGhosts = keep => $$('.tlGhost').forEach(g => { if (g.parentElement !== keep) g.remove(); });
$('#board').addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  const track = e.target.closest('.tlTrack');
  dropGhosts(track);
  if (!track) return;
  let g = $('.tlGhost', track);
  const t = slotAt(track, e.clientX);
  if (e.target.closest('.tlBar') || track.closest('.tlRow.down') || t + SLOT() <= Date.now()) { if (g) g.remove(); return; }
  if (!g) { g = document.createElement('span'); g.className = 'tlGhost'; g.setAttribute('aria-hidden', 'true'); track.appendChild(g); }
  g.style.left = (t - selDay) / L.DAY * 100 + '%'; g.style.width = SLOT() / L.DAY * 100 + '%';
  g.dataset.t = '＋ ' + L.clock(t) + ' 預約';
});
$('#board').addEventListener('pointerleave', () => dropGhosts(null));
$('#board').addEventListener('click', e => {
  const day = e.target.closest('[data-day]'), shot = e.target.closest('[data-shot]'), bar = e.target.closest('.tlBar'), track = e.target.closest('.tlTrack');
  if (track && !bar) {
    if (track.closest('.tlRow.down')) return toast('這台在維修中，系統會自動分配其他有空的機台。');
    const t = slotAt(track, e.clientX);
    if (t + SLOT() <= Date.now()) return toast('這個時間已經過了，選晚一點的時間。', true);
    pendingPick = Math.max(t, L.floorSlot(Date.now()));
    fx('play', 'tap');
    location.hash = 'book';
    return;
  }
  if (day) { selDay = +day.dataset.day; renderBoard(); }
  else if (shot) showShot(shot.dataset.shot);
  else if (bar) {
    const b = S.bookings.find(x => x.id === bar.dataset.id);
    if (!b) return;
    dialog(`${R.names[b.machine]}・${L.STATUS[b.status]}`, `<dl class="dl">
      <dt>預約人</dt><dd>${who(b)}</dd><dt>時間</dt><dd>${range(b)}</dd><dt>切片預估</dt><dd>${L.hm(b.est)}</dd>
      ${b.startedAt ? `<dt>開始列印</dt><dd>${L.label(b.startedAt)}</dd>` : ''}${b.doneAt ? `<dt>完成</dt><dd>${L.label(b.doneAt)}</dd>` : ''}</dl>`,
      b.shot ? '看截圖' : '', '關閉').then(y => { if (y) showShot(b.id); });
  }
  else if (e.target.id === 'refreshBtn') refresh();
});

/* ---------- 我要預約 ---------- */
let shotData = '';
function renderBook() {
  const v = $('#book');
  if (!$('#bForm', v)) {
    v.innerHTML = `<section class="bHead"><div class="wrap"><h1>我要預約</h1><p class="lead">填好資料、附上切片截圖，系統會自動分配有空的機台。</p></div></section>
    <div class="bWrap narrow">
      <form id="bForm" class="bForm" novalidate>
        <fieldset><legend><i>1</i>你是誰</legend>
          <div class="form two"><label for="fName">姓名<input id="fName" autocomplete="name" maxlength="20"></label>
          <label for="fSid">學號<input id="fSid" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12"></label></div>
          <p class="sidHint" id="sidHint" aria-live="polite"></p>
          <label class="chk"><input type="checkbox" id="fRemember" checked> 在這台裝置記住我</label>
        </fieldset>
        <fieldset><legend><i>2</i>切片預估時間</legend>
          <p class="small">在 PhrozenOrca 切片後，照畫面上的預估列印時間填寫。</p>
          <div class="hmRow"><label><input id="fH" type="number" inputmode="numeric" min="0" max="12" placeholder="0"><span>小時</span></label>
            <label><input id="fM" type="number" inputmode="numeric" min="0" max="59" placeholder="0"><span>分</span></label></div>
          <div class="shotBox">
            <label class="btn ghost fileBtn"><input type="file" id="fShot" accept="image/*"><span id="shotLabel">上傳切片截圖</span></label>
            <p class="small">截圖要看得到預估時間和用料；${R.shotDays} 天後自動刪除。</p>
            <img id="shotPrev" alt="切片截圖預覽" hidden>
          </div>
        </fieldset>
        <fieldset><legend><i>3</i>什麼時候開始</legend>
          <div class="form two"><label for="fDay">日期<select id="fDay"></select></label><label for="fTime">開始時間<select id="fTime"></select></label></div>
          <div id="sum" class="sum" aria-live="polite"></div>
        </fieldset>
        <ul class="notes">
          <li>教室請自己到<b>系辦</b>用紙本借用。</li>
          <li>線材<b>自備</b>，只能用<b>拓竹（Bambu Lab）官方線材</b>；自己進料，用完退料帶走。</li>
          <li>時間到了在「我的預約」按<b>開始列印</b>；超過 ${R.noShow} 分鐘沒按，會自動取消並扣 2 點。</li>
          <li>印完取件、清平台、退料後按<b>已完成</b>；預約時間結束還沒按、也沒延長，扣 2 點。</li>
        </ul>
        <p class="err" id="bErr" role="alert"></p>
        <button class="btn big" id="bSubmit" type="submit">送出預約</button>
      </form>
      <div id="bDone" class="bDone" hidden></div>
    </div>`;
    if (me) { $('#fName').value = me.name || ''; $('#fSid').value = me.sid || ''; }
    const f = $('#bForm');
    f.addEventListener('input', e => { if (['fH', 'fM'].includes(e.target.id)) { fillTimes(); summary(); } });
    f.addEventListener('change', e => {
      if (e.target.id === 'fDay') { fillTimes(); summary(); }
      if (e.target.id === 'fTime') summary();
      if (e.target.id === 'fShot') pickShot(e.target.files[0]);
      if (e.target.id === 'fSid') checkLicense();
    });
    f.addEventListener('click', e => { const c = e.target.closest('[data-alt]'); if (c) { pickTime(+c.dataset.alt); summary(); } });
    f.addEventListener('submit', e => { e.preventDefault(); submitBook(); });
  }
  fillDays(); fillTimes();
  if (pendingPick) { pickTime(pendingPick); pendingPick = null; }
  summary();
}
// 填完學號就先查有沒有列印駕照（示範模式不檢查）
let licSeq = 0;
async function checkLicense() {
  const el = $('#sidHint'), sid = L.normSid($('#fSid').value), seq = ++licSeq;
  if (!el) return;
  el.className = 'sidHint'; el.innerHTML = '';
  if (DEMO || !/^[A-Z0-9]{5,12}$/.test(sid)) return;
  try {
    const r = await api('me', { sid });
    if (seq !== licSeq || r.licensed == null) return;
    el.className = 'sidHint ' + (r.licensed ? 'ok' : 'bad');
    el.innerHTML = r.licensed ? '✓ 這個學號有列印駕照。'
      : '這個學號還沒有列印駕照紀錄，不能預約。<a href="../">先去考列印駕照</a>；已經考過的話，用考試時的那台裝置打開「我的駕照」頁面就會自動登記。';
  } catch (e) { }
}
const estMin = () => (Math.max(0, parseInt($('#fH').value, 10) || 0)) * 60 + Math.max(0, parseInt($('#fM').value, 10) || 0);
function fillDays() {
  const sel = $('#fDay'), keep = sel.value, now = Date.now(), db = localDb(), out = [];
  for (let i = 0; i <= R.aheadDays; i++) {
    const d = L.dayStart(now) + i * L.DAY;
    if (L.windowError(db, d, d + 1)) continue;
    if (d + L.DAY <= L.floorSlot(now) + R.slot * MIN) continue;
    out.push(`<option value="${d}">${dayWord(d)}${i > 1 ? '' : ' ' + L.day(d)}</option>`);
  }
  sel.innerHTML = out.join('') || '<option value="">7 天內沒有開放的日子</option>';
  if (keep && $$('option', sel).some(o => o.value === keep)) sel.value = keep;
}
function fillTimes() {
  const d = +$('#fDay').value, sel = $('#fTime'), keep = sel.value, now = Date.now(), db = localDb();
  if (!d) { sel.innerHTML = ''; return; }
  const len = L.lenFor(estMin() || 30), out = [];
  for (let t = d; t < d + L.DAY; t += R.slot * MIN) {
    if (t < L.floorSlot(now) || t >= now + R.aheadDays * L.DAY) continue;
    const e = t + len * MIN, ok = !L.windowError(db, t, e) && L.pickMachine(db, t, e, now);
    out.push(`<option value="${t}">${L.clock(t)}${ok ? '' : '（沒有空機台）'}</option>`);
  }
  sel.innerHTML = out.join('');
  if (keep && $$('option', sel).some(o => o.value === keep)) sel.value = keep;
  else { const o = $$('option', sel).find(o => !o.textContent.includes('沒有')); if (o) sel.value = o.value; }
}
function pickTime(t) {
  const d = L.dayStart(t);
  if (!$$('#fDay option').some(o => +o.value === d)) return;
  $('#fDay').value = String(d); fillTimes(); $('#fTime').value = String(t);
}
function summary() {
  const box = $('#sum'), est = estMin(), t = +$('#fTime').value;
  if (!est) { box.className = 'sum'; box.innerHTML = '先填切片預估時間，這裡會算出要預約多久。'; return; }
  if (est > R.maxEst) { box.className = 'sum bad'; box.innerHTML = '切片預估時間最長 12 小時。請把模型拆開，分成兩次預約。'; return; }
  const len = L.lenFor(est);
  if (!t) { box.className = 'sum bad'; box.innerHTML = '請選日期和開始時間。'; return; }
  const e = t + len * MIN, db = localDb(), now = Date.now(), w = L.windowError(db, t, e), m = !w && L.pickMachine(db, t, e, now);
  const head = `<p class="len">預約 <b>${L.hm(len)}</b>（切片 ${L.hm(est)}＋取件清理 ${R.buffer} 分，以 ${R.slot} 分為單位）</p>
    <p class="when">${dayWord(t)} ${L.clock(t)} – ${L.dayStart(e - 1) !== L.dayStart(t) ? dayWord(e - 1) + ' ' : ''}${L.clock(e)}</p>`;
  if (m) { box.className = 'sum ok'; box.innerHTML = head + '<p class="av">這個時段有空，送出後系統會自動分配機台。</p>'; return; }
  const alt = L.options(db, len, t, now, 4);
  box.className = 'sum bad';
  box.innerHTML = head + `<p class="av">${w ? esc(w) : '這個時段三台都有人預約了。'}</p>`
    + (alt.length ? `<p class="small">最近可以的時間：</p><div class="alts">${alt.map(a => `<button class="chip" type="button" data-alt="${a}">${dayWord(a)} ${L.clock(a)}</button>`).join('')}</div>` : '<p class="small">7 天內沒有空的時段。</p>');
}
// 截圖縮小成最長邊 1800px 的 JPEG，上傳比較快
function compress(file) {
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type || 'image/')) return rej(new Error('請選一張圖片。'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', .85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('這張圖片讀不出來，請改用一般的螢幕截圖（PNG 或 JPG）。')); };
    img.src = url;
  });
}
async function pickShot(file) {
  if (!file) return;
  $('#shotLabel').textContent = '處理圖片中…';
  try {
    shotData = await compress(file);
    const p = $('#shotPrev'); p.src = shotData; p.hidden = false;
    $('#shotLabel').textContent = '換一張截圖';
    $('#bErr').textContent = '';
  } catch (e) { shotData = ''; $('#shotLabel').textContent = '上傳切片截圖'; $('#bErr').textContent = e.message; }
}
async function submitBook() {
  const name = $('#fName').value.trim(), sid = L.normSid($('#fSid').value), est = estMin(), start = +$('#fTime').value, err = $('#bErr');
  const miss = [[name, '姓名'], [sid, '學號'], [est, '切片預估時間'], [shotData, '切片截圖'], [start, '開始時間']].filter(([x]) => !x).map(([, n]) => n);
  if (miss.length) { err.textContent = '請填：' + miss.join('、') + '。'; return; }
  err.textContent = '';
  const btn = $('#bSubmit'); busyBtn(btn, true, '送出中…');
  try {
    const r = await api('book', { name, sid, est, start, shot: shotData });
    if ($('#fRemember').checked) { me = { name, sid }; store(ME_KEY, me); } else { me = null; store(ME_KEY, null); }
    const b = r.booking;
    $('#bForm').hidden = true;
    const done = $('#bDone');
    done.hidden = false;
    done.innerHTML = `<div class="okBig"><span class="tick" aria-hidden="true"></span><h2>預約成功</h2>
      <p class="mach">${R.names[b.machine]}</p><p class="when">${range(b)}</p>
      <p>時間到了在「我的預約」按<b>開始列印</b>。教室記得到系辦借，線材自備拓竹官方線材。</p>
      <div class="row center"><a class="btn" href="#me">看我的預約</a><button class="btn ghost" type="button" id="bAgain">再預約一筆</button></div></div>`;
    $('#bAgain').onclick = () => { done.hidden = true; $('#bForm').hidden = false; resetBookForm(); };
    fx('play', 'book'); fx('confetti', 130);
    shotData = '';
    await refresh(true);
  } catch (e) {
    err.textContent = e.message;
    if (e.data && e.data.alt) summary();
  } finally { busyBtn(btn, false); }
}
function resetBookForm() {
  ['fH', 'fM'].forEach(id => { $('#' + id).value = ''; });
  $('#fShot').value = ''; shotData = ''; $('#shotPrev').hidden = true; $('#shotLabel').textContent = '上傳切片截圖';
  fillDays(); fillTimes(); summary();
}

/* ---------- 我的預約 ---------- */
let meData = null;
function renderMe() {
  const v = $('#me');
  if (!$('#meForm', v)) {
    v.innerHTML = `<section class="bHead"><div class="wrap"><h1>我的預約</h1><p class="lead">用學號查自己的預約和點數。開始列印、已完成、延長、取消都在這裡按。</p></div></section>
      <div class="bWrap narrow"><form id="meForm" class="meForm"><label for="meSid">學號<input id="meSid" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12"></label>
        <button class="btn" type="submit">查詢</button></form><div id="meOut" aria-live="polite"></div></div>`;
    $('#meForm').addEventListener('submit', e => { e.preventDefault(); loadMe(); });
    $('#meOut').addEventListener('click', meAction);
    if (me && me.sid) $('#meSid').value = me.sid;
  }
  if ($('#meSid').value) loadMe(true, true);
}
async function loadMe(quiet, anim = !quiet) {
  const sid = L.normSid($('#meSid').value);
  if (!sid) { $('#meOut').innerHTML = '<p class="err">請填學號。</p>'; return; }
  try { meData = await api('me', { sid }); drawMe(anim); }
  catch (e) { if (!quiet) $('#meOut').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
function drawMe(anim) {
  const { person: p, bookings, history } = meData, now = Date.now();
  const open = bookings.filter(b => b.status === 'booked' || b.status === 'printing').sort((a, b) => a.start - b.start);
  const past = bookings.filter(b => !open.includes(b));
  const pips = Array.from({ length: R.startPoints }, (_, i) => `<i class="${i < p.points ? 'on' : ''}"></i>`).join('');
  const susp = p.points <= 0;
  const actions = b => {
    if (b.status === 'printing') return `<button class="btn" type="button" data-act="done" data-id="${b.id}">已完成</button>
      <label class="ext"><select data-ext="${b.id}" aria-label="延長多久"><option value="30">30 分</option><option value="60">1 小時</option><option value="120">2 小時</option></select>
      <button class="btn ghost" type="button" data-act="extend" data-id="${b.id}">延長</button></label>`;
    const canStart = now >= b.start - R.earlyStart * MIN;
    return `<button class="btn${canStart ? '' : ' off'}" type="button" data-act="start" data-id="${b.id}" ${canStart ? '' : 'aria-disabled="true"'}>開始列印</button>
      <button class="btn ghost" type="button" data-act="cancel" data-id="${b.id}">取消預約</button>
      ${canStart ? '' : `<p class="small">${L.clock(b.start - R.earlyStart * MIN)} 以後可以按開始列印。</p>`}`;
  };
  $('#meOut').innerHTML = `
    <section class="pts${susp ? ' susp' : ''}${anim ? ' in' : ''}"><div><h2>${esc(p.name || '（還沒有預約紀錄）')}<small>${esc(p.sid)}</small></h2>
      <p>${susp ? (now < p.until ? `點數扣完，停權到 ${L.dateKey(p.until)}。之後重考結業考，再請器材組恢復點數。` : '點數扣完。請重考結業考，再請器材組恢復點數。') : '違規才會扣點，扣完停權 2 週。'}</p></div>
      <div class="ptsNum"><b>${p.points}</b><span>/ ${R.startPoints} 點</span><div class="pips">${pips}</div></div></section>
    <h3>進行中的預約</h3>
    ${open.length ? `<ul class="myList${anim ? ' in' : ''}">${open.map(b => `<li class="${b.status}">
        <div class="myTop"><b>${R.names[b.machine]}</b>${pill(b)}</div>
        <p class="when">${range(b)}</p><p class="small">切片預估 ${L.hm(b.est)}${b.startedAt ? `・${L.clock(b.startedAt)} 開始列印` : ''}</p>
        <div class="row">${actions(b)}</div></li>`).join('')}</ul>` : `<p class="empty">目前沒有預約。<a href="#book">去預約</a></p>`}
    ${past.length ? `<h3>過去的預約</h3><ul class="blist">${past.map(b => `<li><span class="bTime">${range(b)}</span><span class="bM">${R.names[b.machine]}</span>${pill(b)}</li>`).join('')}</ul>` : ''}
    ${history.length ? `<h3>點數紀錄</h3><ul class="hist">${history.map(h => `<li><span>${L.label(h.t)}</span><b class="${h.delta < 0 ? 'neg' : 'pos'}">${h.delta > 0 ? '+' : ''}${h.delta}</b><span>${esc(h.note)}</span></li>`).join('')}</ul>` : ''}
    <p><button class="link" type="button" data-act="forget">${me && me.sid === p.sid ? '不是你？清除這台裝置記住的資料' : ''}</button></p>`;
}
async function meAction(e) {
  const btn = e.target.closest('[data-act]');
  if (!btn || btn.classList.contains('off')) return;
  const act = btn.dataset.act, id = btn.dataset.id, sid = meData && meData.person.sid;
  if (act === 'forget') { me = null; store(ME_KEY, null); $('#meSid').value = ''; $('#meOut').innerHTML = ''; return; }
  if (act === 'cancel' && !(await dialog('取消這筆預約？', '<p>取消後這個時段會讓給其他人。</p>', '取消預約', '不要取消'))) return;
  const data = { id, sid };
  if (act === 'extend') data.add = +$(`[data-ext="${id}"]`).value;
  busyBtn(btn, true);
  try {
    const r = await api(act, data);
    fx('play', act === 'cancel' ? 'tap' : act === 'start' ? 'print' : 'right');
    toast({ start: r.moved ? `已開始列印。原本的機台沒空，幫你換成 ${R.names[r.booking.machine]}。` : '已開始列印，記得看完第一層再離開。', done: '已完成，謝謝你把機台整理好。', extend: '已延長到 ' + L.clock(r.booking.end) + '。', cancel: '已取消預約。' }[act]);
    await Promise.all([loadMe(), refresh(true)]);
  } catch (err) { toast(err.message, true); busyBtn(btn, false); }
}

/* ---------- 規則 ---------- */
function renderRules() {
  const v = $('#rules');
  if (v.innerHTML) return;
  v.innerHTML = `<section class="bHead"><div class="wrap"><h1>預約與記點規則</h1><p class="lead">和列印駕照課程裡的「系學會使用規範」一樣。</p></div></section>
    <div class="bWrap narrow bRules">
      <h2>預約</h2>
      <ul>
        <li>只有<b>通過列印駕照結業考</b>的人可以預約（系統會用學號檢查）。填姓名、學號、切片預估時間，並上傳切片截圖。</li>
        <li>只開放<b>平日</b>，可以過夜列印；週五的預約最晚要在 24:00 前結束。</li>
        <li>時段以 ${R.slot} 分鐘為單位；預約時間＝切片預估時間＋${R.buffer} 分鐘取件清理。</li>
        <li>單次最長 ${R.maxEst / 60} 小時，最多預約 ${R.aheadDays} 天內，每人同時最多 ${R.maxOpen} 筆還沒完成的預約。</li>
        <li>機台由系統<b>自動分配</b>。教室請自己到<b>系辦</b>用紙本借用。</li>
      </ul>
      <h2>使用</h2>
      <ul>
        <li>開始前 ${R.earlyStart} 分鐘起，可以在「我的預約」按<b>開始列印</b>；至少看完第一層再離開。</li>
        <li>線材<b>自備</b>，只能用<b>拓竹（Bambu Lab）官方線材</b>；自己進料，用完退料帶走。</li>
        <li>印完取件、清平台、退料，再按<b>已完成</b>，剩下的時間會讓給其他人。</li>
        <li>可能印不完時，在預約結束前按<b>延長</b>（後面沒人預約才能延長）。</li>
      </ul>
      <h2>記點</h2>
      <p>每人 ${R.startPoints} 點，違規才扣。扣完停權 ${R.suspendDays} 天，之後要重考列印駕照結業考，再請器材組恢復點數。每學期開學恢復為 ${R.startPoints} 點。</p>
      <table class="tbl"><thead><tr><th>違規</th><th>扣點</th><th>怎麼扣</th></tr></thead><tbody>
        ${R.penalties.filter(p => p.key !== 'other').map(p => `<tr><td>${esc(p.name)}</td><td class="nc">−${p.pts}</td><td>${p.auto ? '系統自動' : '器材組'}</td></tr>`).join('')}
        <tr><td>操作不當造成機台故障</td><td class="nc">器材長決定</td><td>器材組</td></tr>
      </tbody></table>
    </div>`;
}

/* ---------- 器材組管理 ---------- */
let adminData = null;
async function renderAdmin(reload) {
  const v = $('#admin');
  const head = `<section class="bHead admin"><div class="wrap"><h1>預約管理</h1><p class="lead">器材組工作人員專用。</p></div></section>`;
  if (!getPw()) {
    v.innerHTML = head + `<div class="bWrap narrow"><form id="pwForm" class="meForm"><label for="pwIn">管理密碼<input id="pwIn" type="password" autocomplete="current-password"></label>
      <button class="btn" type="submit">登入</button></form>${DEMO ? '<p class="small">示範模式的管理密碼是 <b>demo</b>。</p>' : ''}<p class="err" id="pwErr" role="alert"></p></div>`;
    $('#pwForm').onsubmit = async e => {
      e.preventDefault();
      setPw($('#pwIn').value);
      try { await api('login', {}, true); adminData = null; renderAdmin(true); }
      catch (err) { setPw(''); $('#pwErr').textContent = err.message; }
    };
    return;
  }
  if (!adminData || reload) {
    if (!adminData) v.innerHTML = head + '<div class="bWrap"><p>載入中…</p></div>';
    try { adminData = await api('admin', {}, true); }
    catch (err) { if (/管理密碼/.test(err.message)) { setPw(''); adminData = null; return renderAdmin(); } toast(err.message, true); return; }
  }
  const A = adminData, now = Date.now();
  const live = A.bookings.filter(b => b.status === 'booked' || b.status === 'printing');
  const past = A.bookings.filter(b => !live.includes(b)).reverse();
  const row = b => `<tr data-id="${b.id}"><td>${range(b)}</td>
      <td>${live.includes(b) ? `<select data-move="${b.id}" aria-label="換機台">${R.machines.map(m => `<option value="${m}"${m === b.machine ? ' selected' : ''}>${R.names[m]}</option>`).join('')}</select>` : R.names[b.machine]}</td>
      <td>${esc(b.name)}</td><td>${esc(b.sid)}</td><td>${L.hm(b.est)}</td><td>${pill(b)}</td>
      <td class="acts">${b.status === 'booked' ? `<button class="link" data-a="start">開始</button><button class="link" data-a="cancel">取消</button>` : ''}
        ${b.status === 'printing' ? `<button class="link" data-a="done">完成</button><button class="link" data-a="extend">延長 30 分</button>` : ''}
        ${b.shot ? `<button class="link" data-a="shot">截圖</button>` : ''}</td></tr>`;
  const table = (list, empty) => list.length ? `<div class="tblWrap"><table class="tbl"><thead><tr><th>時間</th><th>機台</th><th>姓名</th><th>學號</th><th>預估</th><th>狀態</th><th>操作</th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<p class="empty">${empty}</p>`;
  v.innerHTML = head + `<div class="bWrap">
    <div class="row adminBar"><button class="btn ghost" type="button" data-a="reload">重新整理</button><button class="btn ghost" type="button" data-a="logout">登出</button></div>
    <h2>機台</h2>
    <ul class="mAdmin">${A.machines.map(m => `<li class="${m.down ? 'down' : ''}"><b>${m.name}</b><span>${m.down ? '維修中' + (m.note ? '：' + esc(m.note) : '') : '正常'}</span>
      <button class="btn ${m.down ? '' : 'ghost'}" type="button" data-a="${m.down ? 'up' : 'down'}" data-m="${m.id}">${m.down ? '恢復使用' : '設為維修中'}</button></li>`).join('')}</ul>
    <h2>進行中與未來的預約</h2>${table(live, '目前沒有預約。')}
    <h2>點數</h2>
    <form class="adjForm" id="adjForm">
      <label>學號<input id="adjSid" list="sidList" autocomplete="off" autocapitalize="characters" required></label>
      <label>項目<select id="adjKey">${R.penalties.map(p => `<option value="${p.key}">扣 ${p.pts} 點：${esc(p.name)}</option>`).join('')}<option value="bonus">加 1 點</option></select></label>
      <label>備註<input id="adjNote" maxlength="60" placeholder="例：12/18 沒清平台"></label>
      <button class="btn" type="submit">送出</button>
      <datalist id="sidList">${A.people.map(p => `<option value="${esc(p.sid)}">${esc(p.name)}</option>`).join('')}</datalist>
    </form>
    ${A.people.length ? `<div class="tblWrap"><table class="tbl ppl"><thead><tr><th>學號</th><th>姓名</th><th>點數</th><th>狀態</th><th></th></tr></thead><tbody>
      ${A.people.map(p => `<tr><td>${esc(p.sid)}</td><td>${esc(p.name)}</td><td class="nc ${p.points <= 0 ? 'neg' : ''}">${p.points}</td>
        <td>${p.points <= 0 ? (now < p.until ? '停權到 ' + L.dateKey(p.until) : '停權結束，等重考') : '正常'}</td>
        <td>${p.points < R.startPoints ? `<button class="link" data-a="restore" data-sid="${esc(p.sid)}">恢復 ${R.startPoints} 點</button>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">還沒有人預約過。</p>'}
    <p><button class="btn ghost" type="button" data-a="semester">新學期：所有人恢復 ${R.startPoints} 點</button></p>
    <h2>不開放的日子</h2>
    <p class="small">週六、週日本來就不開放。國定假日、考試週、系上活動在這裡加。</p>
    <form class="adjForm" id="closeForm"><label>日期<input id="cDate" type="date" required></label><label>原因<input id="cNote" maxlength="40" placeholder="例：國定假日"></label><button class="btn" type="submit">加入</button></form>
    ${A.closed.length ? `<ul class="closedList">${A.closed.map(c => `<li><b>${esc(c.date)}</b><span>${esc(c.note)}</span><button class="link" data-a="open" data-date="${esc(c.date)}">移除</button></li>`).join('')}</ul>` : ''}
    <h2>最近 14 天</h2>${table(past, '沒有紀錄。')}
    <h2>紀錄</h2>
    <div class="tblWrap"><table class="tbl log"><thead><tr><th>時間</th><th>項目</th><th>學號</th><th>姓名</th><th>點數</th><th>說明</th><th>操作者</th></tr></thead><tbody>
      ${A.log.map(e => `<tr><td>${L.label(e.t)}</td><td>${esc(e.type)}</td><td>${esc(e.sid)}</td><td>${esc(e.name)}</td><td class="nc ${e.delta < 0 ? 'neg' : ''}">${e.delta ? (e.delta > 0 ? '+' : '') + e.delta : ''}</td><td>${esc(e.note)}</td><td>${esc(e.by)}</td></tr>`).join('')}
    </tbody></table></div>
  </div>`;
}
async function adminDo(action, data, msg) {
  try { const r = await api(action, data, true); if (msg) toast(typeof msg === 'function' ? msg(r) : msg); await renderAdmin(true); refresh(true); return r; }
  catch (e) { toast(e.message, true); }
}
$('#admin').addEventListener('click', async e => {
  const b = e.target.closest('[data-a]');
  if (!b) return;
  const a = b.dataset.a, id = b.closest('tr') && b.closest('tr').dataset.id;
  if (a === 'reload') return renderAdmin(true);
  if (a === 'logout') { setPw(''); adminData = null; return renderAdmin(); }
  if (a === 'shot') return showShot(id);
  if (a === 'down') {
    const ok = await dialog('設為維修中', '<label class="dlgField">原因（會顯示在預約狀況）<input id="dnNote" maxlength="60" placeholder="例：噴頭堵塞，等廠商"></label>', '設為維修中');
    if (!ok) return;
    const r = await adminDo('setMachine', { machine: b.dataset.m, down: true, note: $('#dnNote').value });
    if (r && !r.moved.length && !r.stuck.length) toast(`${R.names[b.dataset.m]}已設為維修中。`);
    else if (r) dialog('已設為維修中', `${r.moved.length ? `<p>已經把 ${r.moved.length} 筆預約換到別台。</p>` : ''}${r.stuck.length ? `<p class="err">${r.stuck.length} 筆找不到空機台，請聯絡預約的人：</p><ul>${r.stuck.map(x => `<li>${esc(x.name)}‧${esc(x.tail)} ${range(x)}</li>`).join('')}</ul>` : ''}`, '', '關閉');
    return;
  }
  if (a === 'up') return adminDo('setMachine', { machine: b.dataset.m, down: false }, '已恢復使用。');
  if (a === 'restore') return adminDo('restore', { sid: b.dataset.sid }, `已恢復為 ${R.startPoints} 點。`);
  if (a === 'semester') { if (await dialog('新學期重置點數？', `<p>所有人的點數都會恢復成 ${R.startPoints} 點，停權也會解除。</p>`, '全部恢復')) adminDo('semester', {}, r => `已重置，${r.changed} 人有變動。`); return; }
  if (a === 'open') return adminDo('closeDay', { date: b.dataset.date, closed: false }, '已移除。');
  if (a === 'cancel' && !(await dialog('取消這筆預約？', '<p>取消後會留在紀錄裡。</p>', '取消預約', '不要'))) return;
  if (['start', 'done', 'cancel'].includes(a)) return adminDo(a, { id }, '已更新。');
  if (a === 'extend') return adminDo('extend', { id, add: 30 }, '已延長 30 分鐘。');
});
$('#admin').addEventListener('change', e => {
  const s = e.target.closest('[data-move]');
  if (s) adminDo('move', { id: s.dataset.move, machine: s.value }, '已換機台。');
});
$('#admin').addEventListener('submit', async e => {
  e.preventDefault();
  if (e.target.id === 'adjForm') {
    const key = $('#adjKey').value;
    await adminDo('adjust', { sid: $('#adjSid').value, key, note: $('#adjNote').value, pts: key === 'bonus' ? 1 : null }, r => `${r.person.sid} 現在 ${r.person.points} 點。`);
  }
  if (e.target.id === 'closeForm') {
    const r = await adminDo('closeDay', { date: $('#cDate').value, note: $('#cNote').value, closed: true }, '已加入不開放的日子。');
    if (r && r.affected.length) dialog('這天已經有預約', `<p>下面這些預約碰到這一天，請聯絡他們或取消：</p><ul>${r.affected.map(x => `<li>${esc(x.name)}（${esc(x.sid)}）${range(x)}</li>`).join('')}</ul>`, '', '關閉');
  }
});

/* ---------- 換頁與自動更新 ---------- */
const VIEWS = ['board', 'book', 'me', 'rules', 'admin'];
function render() {
  if (view === 'board') renderBoard();
  if (view === 'book') renderBook();
  if (view === 'me') renderMe();
  if (view === 'rules') renderRules();
  if (view === 'admin') renderAdmin();
}
function route() {
  const h = location.hash.slice(1), id = VIEWS.includes(h) ? h : 'board';
  view = id; fresh = true;
  VIEWS.forEach(x => { $('#' + x).hidden = x !== id; });
  $$('.bnav a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + id));
  document.title = { board: '預約狀況', book: '我要預約', me: '我的預約', rules: '預約規則', admin: '預約管理' }[id] + '｜列印預約';
  render();
  const v = $('#' + id);
  if (!still()) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
  scrollTo(0, 0);
}
async function refresh(quiet) {
  try {
    S = await api('state'); lastAt = Date.now();
    if (view === 'board') renderBoard();
    if (view === 'book' && $('#bForm')) { fillDays(); fillTimes(); summary(); }
  } catch (e) {
    if (!quiet) toast(e.message, true);
    const u = $('#upd'); if (u) u.textContent = '更新失敗：' + e.message;
  }
}
if (DEMO) {
  $('#demoBar').hidden = false;
  $('#demoReset').onclick = async () => { if (await dialog('重設示範資料？', '<p>這台裝置上的示範預約和點數都會換成一開始的範例。</p>', '重設')) { Demo.reset(); meData = null; adminData = null; await refresh(); render(); } };
}
addEventListener('hashchange', route);
route();
refresh();
setInterval(() => { if (document.visibilityState === 'visible') { refresh(true); if (view === 'me' && meData) loadMe(true); } }, 30000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - lastAt > 20000) refresh(true); });
}
