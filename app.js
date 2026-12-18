{
const C = window.COURSE, CFG = C.config;
const KEY = 'printLicense.v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = t => `${Math.floor(t / 60)}:${pad(Math.floor(t % 60))}`;

// 章節與題目索引
const CH = [];
C.parts.forEach((p, pi) => p.chapters.forEach((c, i) => CH.push(Object.assign(c, { part: p, pi, idx: i }))));
const byId = Object.fromEntries(CH.map(c => [c.id, c]));
C.questions.forEach((q, i) => { q.id = 'q' + i; });
const qById = Object.fromEntries(C.questions.map(q => [q.id, q]));
const qOf = ch => C.questions.filter(q => q.ch === ch);
const partOfQ = q => byId[q.ch].part.id;

// Arco 部位標示（位置是 img/arco-parts.jpg 上的百分比）
const PARTS = [
  { x: 55, y: 13, n: '導料管', d: '白色細管。線材從上方順著往下，從這裡進入工具頭。' },
  { x: 54, y: 31, n: '工具頭', d: '裡面有擠出機、熱端和噴嘴，前面是冷卻風扇，旁邊有切料開關。' },
  { x: 16, y: 34, n: '橫樑', d: '工具頭沿著橫樑移動。列印中不要伸手進去。' },
  { x: 78, y: 21, n: '拖鏈', d: '保護工具頭的線路，跟著工具頭移動。' },
  { x: 53, y: 63, n: '列印平台（熱床）', d: '黑色紋理平台，會加熱。不要用手摸列印區。' },
  { x: 81, y: 76, n: '高溫警示貼紙', d: '提醒平台和噴頭是高溫表面。' },
  { x: 43, y: 82, n: '觸控螢幕', d: '所有操作都在這裡：首頁、列印、工具、設定、資訊。' },
  { x: 15, y: 80, n: 'USB 插孔', d: '在底座左側。切好的 G-code 用 USB 隨身碟從這裡讀進機台。' }
];

// 儲存
const blank = () => ({ done: {}, profile: {}, pass: null, tries: 0 });
let st = blank();
try { st = Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } };
const doneIn = p => p.chapters.filter(c => st.done[c.id]).length;
const doneAll = () => CH.filter(c => st.done[c.id]).length;
const allDone = () => CH.every(c => st.done[c.id]);

// 預計時間（秒）：影片長度＋閱讀（每分鐘約 250 字）＋小測驗（每題 20–60 秒）；結業考每題約 40 秒
const READ_CPM = 250, Q_SEC = { single: 30, tf: 20, multi: 45, order: 60 }, EXAM_Q_SEC = 40;
const toSec = s => { const m = /^(\d+):(\d{1,2})$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : null; };
const blockText = b => b.t === 'cmp' ? b.x.flat().join('') : b.t === 'fig' ? b.cap : b.t === 'figs' ? b.x.map(f => f.cap).join('')
  : b.t === 'parts' ? PARTS.map(p => p.n + p.d).join('') : [].concat(b.x).join('');
function chTime(c) {
  const vid = c.local ? c.local.end - (c.local.start || 0) : c.video ? toSec(c.video.len) : 0;
  const read = c.blocks.reduce((n, b) => n + blockText(b).replace(/\*\*/g, '').length, 0) / READ_CPM * 60;
  const quiz = qOf(c.id).reduce((n, q) => n + Q_SEC[q.type], 0);
  return { vid, read, quiz, all: vid == null ? null : vid + read + quiz };
}
const T = Object.fromEntries(CH.map(c => [c.id, chTime(c)]));
const timeKnown = CH.every(c => T[c.id].all != null);
const examSec = CFG.examPerPart * 2 * EXAM_Q_SEC;
const partSec = p => p.chapters.reduce((n, c) => n + T[c.id].all, 0);
const mins = s => Math.max(1, Math.round(s / 60));
const hm = s => { const m = Math.round(s / 600) * 10, h = Math.floor(m / 60), r = m % 60; return h ? `${h} 小時${r ? ` ${r} 分` : ''}` : `${m} 分鐘`; };

// 動畫：捲動到才淡入。「介面設定」把動畫關掉、或系統設定了「減少動態效果」時全部關掉（fx.js）
const OS_STILL = matchMedia('(prefers-reduced-motion: reduce)');
const still = () => window.FX ? !FX.on('motion') : OS_STILL.matches;
const io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { rootMargin: '0px 0px -6% 0px' }) : null;
if (io) document.documentElement.classList.add('anim');
const RV = '.road>li, .partHead, .grid>li, .examPromo, .bookText, .bookFacts>li, .chBody>section, .chBody>nav, .q, .examWrap>:not(.qList):not(#vOut), .next section';
function reveal(root) {
  if (!io || still()) return;
  root.querySelectorAll(RV).forEach(el => {
    el.style.setProperty('--d', ([...el.parentElement.children].indexOf(el) % 4) * 0.07 + 's');
    el.classList.add('rv'); io.observe(el);
  });
}

// 對話框
function ask(title, text, yes = '確定', no = '取消') {
  return new Promise(res => {
    const d = $('#dlg');
    $('#dlgTitle').textContent = title; $('#dlgText').textContent = text;
    $('#dlgYes').textContent = yes; $('#dlgNo').textContent = no;
    $('#dlgNo').hidden = !no;
    d.hidden = false; $('#dlgYes').focus();
    const end = v => { d.hidden = true; $('#dlgYes').onclick = $('#dlgNo').onclick = null; res(v); };
    $('#dlgYes').onclick = () => end(true);
    $('#dlgNo').onclick = () => end(false);
  });
}

/* ---------- 器材組的駕照名單（和預約網站共用同一份 Google 試算表） ---------- */
const API = String((window.BOOKING_CONFIG || {}).api || '').trim();
const PW_KEY = 'printBooking.pw';   // 和預約管理頁共用：登入一次兩邊都能用
const netErr = m => Object.assign(new Error(m), { net: true });
async function api(action, data = {}) {
  if (!API) throw new Error('還沒接上 Google 試算表。');
  let r, res;
  try { r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action }, data)) }); }
  catch (e) { throw netErr('連不上器材組的系統，請檢查網路後再試一次。'); }
  try { res = await r.json(); } catch (e) { throw netErr('系統回應的格式不對，請稍後再試一次。'); }
  // 後端還是舊版（Apps Script 還沒貼上新程式、部署新版本）
  if (!res.ok && /^不認得的動作/.test(res.error || '')) throw Object.assign(new Error('器材組的 Google 試算表程式還是舊版：請把 Code.gs 和 logic.js 的新版貼進 Apps Script，再部署新版本。'), { res, old: true });
  if (!res.ok) throw Object.assign(new Error(res.error || '發生錯誤，請再試一次。'), { res });
  return res;
}
// 考試結果先放進 st.outbox，送成功才拿掉；網路斷掉的話，下次打開網站再送
let flushing = null, waitWhy = '';
function queue(action, data) { st.outbox = (st.outbox || []).concat([{ action, data }]); save(); return flush(); }
function flush() {
  if (!API) return Promise.resolve();
  if (flushing) return flushing;
  flushing = (async () => {
    while ((st.outbox || []).length) {
      const job = st.outbox[0], mine = st.pass && job.data.code && job.data.code === st.pass.code;
      try {
        const r = await api(job.action, job.data);
        if (mine) { st.pass.reg = !!r.licensed; st.pass.regErr = r.licensed ? '' : (r.reason || ''); }
      } catch (e) {
        // 網路斷掉，或後端還是舊版（不認得這個動作）：留著，下次打開網站再送
        if (e.net || e.old) { waitWhy = e.net ? '連不上器材組的系統' : '器材組的系統還沒更新'; break; }
        if (mine) st.pass.regErr = e.message;
      }
      st.outbox.shift(); save(); waitWhy = '';
    }
  })().finally(() => { flushing = null; regStatus(); });
  return flushing;
}
// 這個功能上線前就考過的人：自動補登記到名單
function ensureReg() {
  if (!API || !st.pass || st.pass.reg) return;
  const P = st.pass;
  if (!(st.outbox || []).some(j => j.data.code === P.code))
    st.outbox = (st.outbox || []).concat([{ action: 'license', data: { name: P.name, sid: P.sid, dept: P.dept || '', score: P.score, date: P.date, code: P.code } }]);
  save(); flush();
}
function regStatus() {
  const el = $('#regMsg');
  if (!el || !API || !st.pass) return;
  const P = st.pass, pending = (st.outbox || []).some(j => j.data.code === P.code);
  el.className = 'small regMsg' + (P.reg ? ' ok' : P.regErr && !pending ? ' bad' : '');
  el.textContent = P.reg ? '✓ 已經登記到器材組的駕照名單，可以預約了。'
    : P.regErr && !pending ? `還沒登記到駕照名單：${P.regErr}請把駕照圖片傳給器材長，請他幫你登記。`
    : flushing ? '正在登記到器材組的駕照名單…'
    : `還沒登記到駕照名單（${waitWhy || '連不上器材組的系統'}），下次打開這個網站會自動再試。`;
}

/* ---------- 首頁 ---------- */
function renderHome() {
  C.parts.forEach((p, pi) => {
    const n = doneIn(p);
    $('#part-' + p.id).innerHTML = `<div class="wrap">
      <div class="partHead"><div><h2>${esc(p.name)}</h2><p>${esc(p.blurb)}</p></div>
      <div class="count"><b>${n}</b><small> / ${p.chapters.length} 章過關</small></div></div>
      <ol class="grid">${p.chapters.map((c, i) => `<li><a class="chap ${st.done[c.id] ? 'done' : ''}" href="#c-${c.id}">
        <span class="num">${st.done[c.id] ? '✓' : i + 1}</span>
        <span><h3>${esc(c.title)}</h3><p>${esc(c.sum)}</p>
        <span class="st">${st.done[c.id] ? '已過關' : (c.local ? '廠商影片＋小測驗' : c.video ? '影片＋小測驗' : '圖文＋小測驗')}${timeKnown ? ` · 約 ${mins(T[c.id].all)} 分鐘` : ''}</span></span></a></li>`).join('')}</ol></div>`;
  });
  const lis = document.querySelectorAll('#road li');
  C.parts.forEach((p, i) => {
    const n = doneIn(p), t = p.chapters.length;
    lis[i].classList.toggle('done', n === t);
    lis[i].querySelector('i').style.width = (n / t * 100) + '%';
    lis[i].querySelector('em').textContent = `完成 ${n} / ${t} 章`;
    lis[i].querySelector('span').textContent = p.short + (timeKnown ? ` · 約 ${mins(partSec(p))} 分鐘` : '');
  });
  lis[2].querySelector('span').textContent = `${CFG.examPerPart * 2} 題，${CFG.passScore} 分過關 · 約 ${mins(examSec)} 分鐘`;
  $('#stats').innerHTML = [
    timeKnown && ['預計學習時間', '約 ' + hm(C.parts.reduce((n, p) => n + partSec(p), 0) + examSec), '看影片、讀重點、做測驗和結業考'],
    ['課程內容', `${CH.length} 章`, `${C.parts[0].chapters.length} 章基礎＋${C.parts[1].chapters.length} 章 Arco`],
    ['結業考', `${CFG.examPerPart * 2} 題`, `${CFG.passScore} 分及格，可以重考`]
  ].filter(Boolean).map(([k, v, x]) => `<div><span>${k}</span><b>${v}</b><small>${x}</small></div>`).join('');
  lis[2].classList.toggle('done', !!st.pass);
  lis[2].querySelector('i').style.width = st.pass ? '100%' : '0';
  lis[2].querySelector('em').textContent = st.pass ? `已通過，${st.pass.score} 分` : allDone() ? '已開放，可以考試了' : '兩部分都過關後開放';
  const next = CH.find(c => !st.done[c.id]);
  const sb = $('#startBtn');
  sb.href = next ? '#c-' + next.id : (st.pass ? '#license' : '#exam');
  sb.textContent = st.pass ? '查看我的駕照' : !next ? '參加結業考' : doneAll() ? '繼續學習：' + next.title : '開始學習';
  $('#examPromoBtn').textContent = st.pass ? '查看我的駕照' : '前往結業考';
  $('#examPromoBtn').href = st.pass ? '#license' : '#exam';
}

function renderChrome() {
  const n = doneAll(), t = CH.length;
  $('#navProg').textContent = st.pass ? '已取得駕照' : `${n} / ${t} 章`;
  $('#cardName').textContent = st.pass ? st.pass.name : (st.profile.name || '還沒報名結業考');
  $('#cardState').textContent = st.pass ? `已通過 · ${st.pass.score} 分` : allDone() ? '可以參加結業考' : `學習中 · ${n} / ${t} 章`;
  $('#cardBar').style.width = (st.pass ? 100 : n / t * 100) + '%';
}

/* ---------- 章節 ---------- */
function blockHTML(b) {
  switch (b.t) {
    case 'p': return `<p>${md(b.x)}</p>`;
    case 'ul': return `<ul class="dots">${b.x.map(x => `<li>${md(x)}</li>`).join('')}</ul>`;
    case 'steps': return `<ol class="steps">${b.x.map(x => `<li>${md(x)}</li>`).join('')}</ol>`;
    case 'cmp': return `<dl class="cmp">${b.x.map(([k, v]) => `<div><dt>${md(k)}</dt><dd>${md(v)}</dd></div>`).join('')}</dl>`;
    case 'tip': return `<p class="tip">${md(b.x)}</p>`;
    case 'fig': return `<figure class="fig"><img src="${esc(b.src)}" alt="${esc(b.cap)}" loading="lazy"><figcaption>${md(b.cap)}</figcaption></figure>`;
    case 'figs': return `<div class="figs">${b.x.map(f => `<figure><img src="${esc(f.src)}" alt="${esc(f.cap)}" loading="lazy"><figcaption>${md(f.cap)}</figcaption></figure>`).join('')}</div>`;
    case 'parts': return `<div class="parts"><div class="partsPic"><img src="img/arco-parts.jpg" alt="Phrozen Arco 正面照片，標出各部位">
        ${PARTS.map((p, i) => `<button type="button" class="mark" data-pt="${i}" style="left:${p.x}%;top:${p.y}%" aria-label="${esc(p.n)}">${i + 1}</button>`).join('')}</div>
        <ol class="partsList">${PARTS.map((p, i) => `<li data-pt="${i}"><i>${i + 1}</i><div><b>${esc(p.n)}</b><span>${esc(p.d)}</span></div></li>`).join('')}</ol></div>`;
  }
  return '';
}

function ytHTML(v) {
  return `<div class="yt"><button type="button" class="ytFace" data-yt="${esc(v.yt)}" data-title="${esc(v.title)}"><span class="play"></span><b>${esc(v.title)}</b><small>YouTube · ${esc(v.lang)} · 點一下播放</small></button></div>
    <div class="vidMeta"><span>語言：${esc(v.lang)}</span><a href="https://www.youtube.com/watch?v=${encodeURIComponent(v.yt)}" target="_blank" rel="noopener">在 YouTube 開啟 ↗</a></div>`;
}

function videoHTML(c) {
  if (c.local) {
    const L = c.local;
    return `<section><h2>看影片</h2><div class="vid">
      <video id="lv" controls playsinline preload="metadata" poster="${esc(L.poster)}" src="${esc(L.src)}"></video>
      <div><h3>${esc(L.title)}</h3><p class="vHint">點步驟就會跳到影片的那一段。</p>
      <ol class="vSteps" id="vSteps">${L.steps.map(([t, x]) => `<li data-t="${t}"><button type="button"><span class="t">${fmt(t)}</span><span>${md(x)}</span></button></li>`).join('')}</ol></div></div></section>`;
  }
  if (c.video) {
    return `<section><h2>看影片</h2>${ytHTML(c.video)}${c.more ? `<p class="more">延伸影片：${c.more.map(m => `<a href="https://www.youtube.com/watch?v=${encodeURIComponent(m.yt)}" target="_blank" rel="noopener">${esc(m.title)}</a>（${esc(m.lang)}）`).join('、')}</p>` : ''}</section>`;
  }
  return '';
}

/* 測驗：一份測驗 = 多個題目項目 {q, perm, pick, order} */
function makeItem(q, saved) {
  const it = { q, perm: [], pick: null, order: [] };
  if (q.type === 'single' || q.type === 'multi') it.perm = saved?.perm || shuffle(q.opts.map((_, i) => i));
  if (q.type === 'multi') it.pick = new Set(saved?.pick || []);
  else if (q.type !== 'order') it.pick = saved?.pick ?? null;
  if (q.type === 'order') {
    if (saved?.order) it.order = saved.order;
    else { const idx = q.items.map((_, i) => i); do { it.order = shuffle(idx); } while (idx.length > 1 && it.order.every((v, i) => v === i)); }
  }
  return it;
}
const packItem = it => ({ id: it.q.id, perm: it.perm, pick: it.pick instanceof Set ? [...it.pick] : it.pick, order: it.order });
const answered = it => it.q.type === 'order' || (it.q.type === 'multi' ? it.pick.size > 0 : it.pick !== null);
function isRight(it) {
  const q = it.q;
  if (q.type === 'order') return it.order.every((v, i) => v === i);
  if (q.type === 'multi') { const a = [...it.pick].sort(), b = [...q.ans].sort(); return a.length === b.length && a.every((v, i) => v === b[i]); }
  return it.pick === q.ans;
}
const ansText = q => q.type === 'order' ? q.items.map((x, i) => `${i + 1}. ${x}`).join('　') :
  q.type === 'tf' ? (q.ans === 0 ? '對' : '錯') :
  q.type === 'multi' ? q.ans.map(i => q.opts[i]).join('、') : q.opts[q.ans];

function itemHTML(it, n, scope, quiz) {
  const q = it.q, name = `${scope}-${n}`, lock = quiz.locked;
  const label = { single: '單選', multi: '複選', tf: '是非', order: '排序：按住拖曳調整順序' }[q.type];
  let body;
  if (q.type === 'order') {
    body = `<ol class="ord">${it.order.map((oi, k) => `<li ${lock ? '' : 'tabindex="0"'} aria-label="第 ${k + 1} 項：${esc(q.items[oi].replace(/\*\*/g, ''))}${lock ? '' : '。可拖曳，或用方向鍵上下移動'}">
      <i>${k + 1}</i><span>${md(q.items[oi])}</span>${lock ? '' : '<b class="grip" aria-hidden="true"></b>'}</li>`).join('')}</ol>`;
  } else {
    const opts = q.type === 'tf' ? ['對', '錯'] : q.opts, perm = q.type === 'tf' ? [0, 1] : it.perm;
    const type = q.type === 'multi' ? 'checkbox' : 'radio';
    body = `<div class="opts ${q.type === 'tf' ? 'tfRow' : ''}">${perm.map(oi => {
      const on = q.type === 'multi' ? it.pick.has(oi) : it.pick === oi;
      const good = q.type === 'multi' ? q.ans.includes(oi) : q.ans === oi;
      const cls = lock && quiz.reveal ? (good ? 'right' : on ? 'wrong' : '') : '';
      return `<label class="opt ${cls}"><input type="${type}" name="${name}" value="${oi}" ${on ? 'checked' : ''} ${lock ? 'disabled' : ''}>${md(opts[oi])}</label>`;
    }).join('')}</div>`;
  }
  let res = '';
  if (lock && quiz.reveal) {
    const ok = isRight(it);
    res = `<div class="res ${ok ? 'ok' : 'no'}"><b>${ok ? '✓ 答對了。' : '✗ 答錯了。'}</b>${ok ? '' : ` 正確答案：${md(ansText(q))}。`} ${md(q.exp || '')}</div>`;
  }
  return `<li class="q ${lock ? 'locked' : ''}" data-n="${n}"><p>${md(q.q)}<span class="qtype">${label}</span>${quiz.tags ? `<span class="partTag">${partOfQ(q) === 'p1' ? '基礎' : 'Arco'}</span>` : ''}</p>
    ${q.img ? `<img class="qimg" src="${esc(q.img)}" alt="題目附圖" loading="lazy">` : ''}${body}${res}</li>`;
}

function mountQuiz(list, quiz, scope, onChange) {
  const draw = () => { list.innerHTML = quiz.items.map((it, n) => itemHTML(it, n, scope, quiz)).join(''); };
  draw();
  list.onchange = e => {
    const inp = e.target; if (!inp.name) return;
    const it = quiz.items[+inp.closest('.q').dataset.n];
    if (it.q.type === 'multi') { inp.checked ? it.pick.add(+inp.value) : it.pick.delete(+inp.value); }
    else it.pick = +inp.value;
    onChange && onChange();
  };
  // 排序題：把第 from 項移到第 to 項，重畫這一題
  const moveTo = (qEl, from, to) => {
    const n = +qEl.dataset.n, it = quiz.items[n];
    it.order.splice(to, 0, it.order.splice(from, 1)[0]);
    const tmp = document.createElement('ol'); tmp.innerHTML = itemHTML(it, n, scope, quiz);
    qEl.replaceWith(tmp.firstElementChild);
    onChange && onChange();
    return list.querySelector(`.q[data-n="${n}"] .ord`).children[to];
  };
  // 拖曳（滑鼠、觸控、觸控筆都用 Pointer Events）
  list.onpointerdown = e => {
    const li = e.target.closest('.ord li');
    if (!li || quiz.locked || e.button > 0) return;
    e.preventDefault();
    const ol = li.parentElement, qEl = li.closest('.q'), rows = [...ol.children];
    const from = rows.indexOf(li), rects = rows.map(r => r.getBoundingClientRect());
    const step = rows.length > 1 ? rects[1].top - rects[0].top : rects[0].height;
    const y0 = e.clientY; let to = from, dy = 0;
    li.setPointerCapture(e.pointerId);
    li.classList.add('drag'); ol.classList.add('dragging');
    const move = ev => {
      dy = ev.clientY - y0;
      li.style.transform = `translateY(${dy}px) scale(1.02)`;
      const mid = rects[from].top + rects[from].height / 2 + dy;
      to = from;
      rects.forEach((r, i) => {
        const c = r.top + r.height / 2;
        if (i > from && mid > c) to = i;
        if (i < from && mid < c && to >= from) to = i;
      });
      rows.forEach((r, i) => {
        if (i === from) return;
        const s = from < to && i > from && i <= to ? -step : to < from && i >= to && i < from ? step : 0;
        r.style.transform = s ? `translateY(${s}px)` : '';
      });
    };
    const end = () => {
      li.removeEventListener('pointermove', move); li.removeEventListener('pointerup', end); li.removeEventListener('pointercancel', end);
      const before = li.getBoundingClientRect().top;
      rows.forEach(r => { r.style.transform = ''; });
      li.classList.remove('drag'); ol.classList.remove('dragging');
      if (to === from) return;
      const nu = moveTo(qEl, from, to);
      // 放開後，從手指的位置滑進新位置
      const d = before - nu.getBoundingClientRect().top;
      if (!still() && Math.abs(d) > 1) nu.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
    };
    li.addEventListener('pointermove', move); li.addEventListener('pointerup', end); li.addEventListener('pointercancel', end);
  };
  // 鍵盤：選到某一項後，用方向鍵上下移動
  list.onkeydown = e => {
    const li = e.target.closest('.ord li');
    if (!li || quiz.locked || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const from = [...li.parentElement.children].indexOf(li), to = from + (e.key === 'ArrowUp' ? -1 : 1);
    if (to < 0 || to >= li.parentElement.children.length) return;
    moveTo(li.closest('.q'), from, to).focus();
  };
  return draw;
}

// 章節裡通往互動實驗室的入口
const LAB_OF = {
  b4: ['params', '參數實驗室', '拉桿調層高、牆數、填充和溫度，馬上看到列印時間、強度和外觀怎麼變。'],
  b8: ['doctor', '列印醫生', '看失敗的成品：找出哪裡出錯、叫什麼、該怎麼處理。'],
  a1: ['printer', '可以玩的印表機', '點機台上的零件看名稱，再按下列印，看花瓶一層一層長出來。']
};
function labLink(id) {
  const l = LAB_OF[id]; if (!l) return '';
  return `<a class="labLink" href="#lab-${l[0]}"><span class="labLinkTag">動手玩</span><span><b>${l[1]}</b><small>${l[2]}</small></span><span class="labLinkGo" aria-hidden="true">→</span></a>`;
}

// 交卷後逐題揭曉：一題一題翻開答案，連續答對累積連擊（介面設定的「測驗逐題揭曉」可以關）
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function revealSeq(list, items) {
  let combo = 0, best = 0;
  const fx = window.FX || null;
  if (!fx || !fx.on('combo')) {
    items.forEach(it => { combo = isRight(it) ? combo + 1 : 0; best = Math.max(best, combo); });
    return best;
  }
  const lis = [...list.querySelectorAll('.q')];
  list.classList.add('seq');
  const hud = document.createElement('div');
  hud.className = 'comboHud';
  hud.innerHTML = '<span class="cNo"></span><span class="cHit" aria-hidden="true"></span><button type="button">全部顯示</button>';
  document.body.appendChild(hud);
  let skip = false;
  hud.querySelector('button').onclick = () => { skip = true; };
  for (let i = 0; i < lis.length; i++) {
    const li = lis[i], ok = isRight(items[i]);
    if (!skip) { li.scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' }); await sleep(still() ? 150 : 420); }
    li.classList.add('shown', ok ? 'hit' : 'miss');
    combo = ok ? combo + 1 : 0; best = Math.max(best, combo);
    if (skip) continue;
    hud.querySelector('.cNo').textContent = `第 ${i + 1} / ${lis.length} 題`;
    const h = hud.querySelector('.cHit');
    h.className = 'cHit ' + (ok ? 'ok' : 'no') + (combo >= 3 ? ' hot' : '');
    h.textContent = ok ? (combo >= 2 ? `連擊 ×${combo}` : '答對') : '答錯';
    h.style.animation = 'none'; void h.offsetWidth; h.style.animation = '';
    fx.play(ok ? (combo >= 2 ? 'combo' : 'right') : 'wrong', combo);
    await sleep(still() ? 250 : 380);
  }
  list.classList.remove('seq');
  hud.remove();
  return best;
}

let cleanup = null;
function renderChapter(c) {
  const v = $('#chapter');
  const pos = CH.indexOf(c), prev = CH[pos - 1], next = CH[pos + 1];
  const done = !!st.done[c.id];
  v.innerHTML = `<section class="chHead"><div class="wrap">
      <div class="crumb"><a href="#home">學習地圖</a> · ${esc(c.part.short)} · 第 ${c.idx + 1} 章</div>
      <h1>${esc(c.title)}</h1><p>${esc(c.sum)}</p>
      ${T[c.id].all != null ? `<p class="chTime">預計約 ${mins(T[c.id].all)} 分鐘：${T[c.id].vid ? `影片 ${mins(T[c.id].vid)} 分、` : ''}閱讀 ${mins(T[c.id].read)} 分、小測驗 ${mins(T[c.id].quiz)} 分</p>` : ''}</div></section>
    <div class="chBody">
      ${videoHTML(c)}
      <section><h2>重點整理</h2><div class="blocks">${c.blocks.map(blockHTML).join('')}</div>${labLink(c.id)}</section>
      <section class="quiz" id="quizSec"><h2>小測驗</h2>
        <p>${done ? '你已經過關了，想複習可以再做一次。' : '共 ' + qOf(c.id).length + ' 題，<b>全部答對才算過關</b>。答錯會看到解析，可以馬上重做。'}</p>
        <ol class="qList" id="qList"></ol>
        <div class="quizFoot"><button class="btn" id="qSubmit" type="button">交卷</button><span class="quizMsg" id="qMsg" aria-live="polite"></span></div>
      </section>
      <nav class="chNav">
        ${prev ? `<a class="btn ghost" href="#c-${prev.id}">← ${esc(prev.title)}</a>` : '<a class="btn ghost" href="#home">← 學習地圖</a>'}
        ${next ? `<a class="btn ghost" href="#c-${next.id}">${esc(next.title)} →</a>` : '<a class="btn ghost" href="#exam">結業考 →</a>'}
      </nav>
    </div>`;

  // 影片步驟
  const vid = $('#lv');
  if (vid) {
    const steps = [...v.querySelectorAll('#vSteps li')];
    const start = c.local.start || 0;
    let primed = false;
    const prime = () => { if (!primed && start) { primed = true; vid.currentTime = start; } };
    vid.addEventListener('loadedmetadata', prime);
    vid.addEventListener('timeupdate', () => {
      let cur = -1; steps.forEach((li, i) => { if (vid.currentTime + 0.3 >= +li.dataset.t) cur = i; });
      steps.forEach((li, i) => li.classList.toggle('on', i === cur));
    });
    steps.forEach(li => li.querySelector('button').addEventListener('click', () => {
      primed = true; vid.currentTime = +li.dataset.t; vid.play().catch(() => { });
    }));
  }
  // YouTube
  v.querySelectorAll('.ytFace').forEach(b => b.addEventListener('click', () => {
    const f = document.createElement('iframe');
    f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(b.dataset.yt)}?autoplay=1&rel=0`;
    f.title = b.dataset.title; f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true;
    b.replaceWith(f);
  }));
  // 部位標示
  const pick = i => v.querySelectorAll('[data-pt]').forEach(el => el.classList.toggle('on', +el.dataset.pt === i));
  v.querySelectorAll('[data-pt]').forEach(el => el.addEventListener('click', () => pick(+el.dataset.pt)));

  // 測驗
  const list = $('#qList'), msg = $('#qMsg'), btn = $('#qSubmit');
  let quiz;
  const fresh = () => { quiz = { items: shuffle(qOf(c.id)).map(q => makeItem(q)), locked: false, reveal: true }; return mountQuiz(list, quiz, 'cq'); };
  let draw = fresh(), busy = false;
  btn.onclick = async () => {
    if (busy) return;
    if (quiz.locked) { draw = fresh(); quiz.locked = false; btn.textContent = '交卷'; msg.textContent = ''; msg.className = 'quizMsg'; $('#quizSec').scrollIntoView(); return; }
    const miss = quiz.items.filter(it => !answered(it)).length;
    if (miss && !(await ask('還有題目沒作答', `還有 ${miss} 題沒選答案，確定要交卷嗎？`, '交卷', '回去作答'))) return;
    quiz.locked = true; draw();
    const right = quiz.items.filter(isRight).length, total = quiz.items.length;
    st.qtries = st.qtries || {};
    const tryNo = st.qtries[c.id] = (st.qtries[c.id] || 0) + 1;
    save();
    busy = true; btn.disabled = true;
    const best = await revealSeq(list, quiz.items);
    busy = false; btn.disabled = false;
    if (!list.isConnected) return;
    const first = right === total && !st.done[c.id];
    if (right === total) {
      st.done[c.id] = true; save(); renderChrome();
      msg.className = 'quizMsg pass';
      msg.textContent = first ? `全部答對，第 ${c.idx + 1} 章過關！` : '全部答對！';
      btn.textContent = '再練習一次';
      window.FX && FX.play('pass');
      if (first) confetti(110);
      if (first && allDone()) ask('兩部分都過關了', '所有章節的小測驗都完成了，可以參加結業考。', '前往結業考', '先留在這裡').then(y => { if (y) location.hash = 'exam'; });
    } else {
      msg.className = 'quizMsg';
      msg.textContent = `答對 ${right} / ${total} 題。全部答對才算過關，看完解析再試一次。`;
      btn.textContent = '重新作答';
    }
    $('.quizFoot').scrollIntoView({ block: 'center', behavior: still() ? 'auto' : 'smooth' });
    window.LAB && LAB.event('quiz', { id: c.id, pass: right === total, first, perfect: first && tryNo === 1, combo: best });
  };
}

/* ---------- 結業考 ---------- */
let exam = null; // { items, locked }
function newExam() {
  const pick = pid => shuffle(C.questions.filter(q => partOfQ(q) === pid)).slice(0, CFG.examPerPart);
  exam = { items: [...pick('p1'), ...pick('p2')].map(q => makeItem(q)), locked: false, reveal: false, tags: true };
}

function renderExam() {
  const v = $('#exam');
  const head = `<section class="chHead"><div class="wrap"><div class="crumb"><a href="#home">學習地圖</a> · 結業考</div><h1>結業考</h1>
    <p>從題庫隨機抽 30 題：3D 列印基礎 ${CFG.examPerPart} 題、Arco 機台操作 ${CFG.examPerPart} 題。${CFG.passScore} 分及格。</p></div></section>`;
  if (st.pass) {
    v.innerHTML = head + `<div class="examWrap"><h2>你已經拿到列印駕照了</h2><p>${esc(st.pass.name)}，${esc(st.pass.date)} 通過，${st.pass.score} 分。</p><a class="btn" href="#license">查看我的駕照與 LINE 群組</a></div>`;
    return;
  }
  if (!allDone()) {
    const todo = C.parts.map(p => {
      const left = p.chapters.filter(c => !st.done[c.id]);
      return left.length ? `<h3>${esc(p.name)}</h3><ul class="todo">${left.map(c => `<li><a href="#c-${c.id}">第 ${c.idx + 1} 章：${esc(c.title)}</a></li>`).join('')}</ul>` : '';
    }).join('');
    v.innerHTML = head + `<div class="examWrap"><h2>還差 ${CH.length - doneAll()} 章就能考試</h2><p>兩部分每一章的小測驗都要全對過關，才會開放結業考。還沒過關的章節：</p>${todo}</div>`;
    return;
  }
  if (!exam) newExam();
  const p = st.profile;
  v.innerHTML = head + `<div class="examWrap">
      <div class="rules"><div><b>30 題</b><span>基礎 ${CFG.examPerPart}＋Arco ${CFG.examPerPart}</span></div><div><b>${CFG.passScore} 分</b><span>及格（答對 ${Math.ceil(30 * CFG.passScore / 100)} 題）</span></div><div><b>不限時</b><span>大約 ${mins(examSec)} 分鐘，可以回去翻教材</span></div><div><b>可重考</b><span>每次題目不同</span></div></div>
      <h2>填寫資料</h2><p class="small">會印在你的列印駕照上，器材長加你進群組時會核對。交卷後，姓名、學號、系級和成績會記到器材組的考試紀錄；考過的話也會登記到駕照名單，預約機台時用學號檢查。</p>
      <div class="form">
        <label for="fName">姓名<input id="fName" autocomplete="name" value="${esc(p.name || '')}" required></label>
        <label for="fSid">學號<input id="fSid" autocomplete="off" value="${esc(p.sid || '')}" required></label>
        <label for="fDept">系級<input id="fDept" autocomplete="off" placeholder="例：工設一甲" value="${esc(p.dept || '')}"></label>
      </div>
      <h2>作答</h2>
      <ol class="qList" id="eList"></ol>
    </div>
    <div class="examBar"><span id="eCount"></span><div class="meter"><i id="eBar"></i></div><button class="btn" id="eSubmit" type="button">交卷</button></div>`;
  ['fName', 'fSid', 'fDept'].forEach(id => $('#' + id).addEventListener('input', () => {
    st.profile = { name: $('#fName').value.trim(), sid: $('#fSid').value.trim(), dept: $('#fDept').value.trim() }; save(); renderChrome();
  }));
  const count = () => { const n = exam.items.filter(answered).length, t = exam.items.length; $('#eCount').textContent = `已作答 ${n} / ${t}`; $('#eBar').style.width = (n / t * 100) + '%'; };
  mountQuiz($('#eList'), exam, 'ex', count); count();
  $('#eSubmit').onclick = submitExam;
}

// 證號：PL-發照日期-四碼。四碼由姓名、學號、發照日期、成績算出，器材長可以在 #verify 核對圖片有沒有被改過
function licCode(name, sid, date, score) {
  let h = 0; for (const ch of name + sid + date + score) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `PL-${date.replace(/-/g, '').slice(2)}-${h.toString(36).toUpperCase().slice(-4).padStart(4, '0')}`;
}

async function submitExam() {
  const name = $('#fName').value.trim(), sid = $('#fSid').value.trim();
  if (!name || !sid) { await ask('請先填姓名和學號', '姓名和學號會印在列印駕照上。', '好', ''); (name ? $('#fSid') : $('#fName')).focus(); return; }
  const miss = exam.items.filter(it => !answered(it)).length;
  if (miss && !(await ask('還有題目沒作答', `還有 ${miss} 題沒選答案，沒作答的算錯。確定要交卷嗎？`, '交卷', '回去作答'))) return;
  const items = exam.items, right = items.filter(isRight).length;
  const score = Math.round(right / items.length * 100);
  const byPart = pid => { const xs = items.filter(it => partOfQ(it.q) === pid); return [xs.filter(isRight).length, xs.length]; };
  st.tries = (st.tries || 0) + 1;
  const rec = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, sid, dept: $('#fDept').value.trim(), score, date: today(), n: st.tries };
  if (score >= CFG.passScore) {
    st.pass = { name, sid, dept: rec.dept, score, date: rec.date, code: licCode(name, sid, rec.date, score) };
    rec.code = st.pass.code;
    queue('exam', rec);
    save(); exam = null; renderChrome();
    window.LAB && LAB.event('pass');
    location.hash = 'license';
    return;
  }
  queue('exam', rec);
  save();
  const wrongCh = [...new Set(items.filter(it => !isRight(it)).map(it => it.q.ch))].map(id => byId[id]);
  const [r1, t1] = byPart('p1'), [r2, t2] = byPart('p2');
  exam = null;
  $('#exam').innerHTML = `<section class="chHead"><div class="wrap"><div class="crumb"><a href="#home">學習地圖</a> · 結業考</div><h1>這次還差一點</h1><p>${CFG.passScore} 分及格。複習下面的章節後，可以馬上重考，題目會換一批。</p></div></section>
    <div class="examWrap"><div class="score">${score}<small> 分</small></div>
      <div class="split"><div><span class="small">3D 列印基礎</span><br><b>${r1} / ${t1}</b></div><div><span class="small">Arco 機台操作</span><br><b>${r2} / ${t2}</b></div></div>
      <h2>建議複習</h2><ul class="todo">${wrongCh.map(c => `<li><a href="#c-${c.id}">${esc(c.part.short)} 第 ${c.idx + 1} 章：${esc(c.title)}</a></li>`).join('')}</ul>
      <div class="row"><button class="btn" id="retry" type="button">重新考試</button><a class="btn ghost" href="#home">回學習地圖</a></div></div>`;
  $('#retry').onclick = () => { newExam(); renderExam(); reveal($('#exam')); scrollTo(0, 0); };
  reveal($('#exam'));
  scrollTo(0, 0);
}

/* ---------- 駕照 ---------- */
// qrcode-generator 1.4.4（MIT，Kazuhiko Arase）：先用網站內的檔案，找不到再用 cdnjs
const QR_SRC = ['vendor/qrcode.js', 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js'];
function loadQR(i = 0) {
  if (window.qrcode) return Promise.resolve();
  if (i >= QR_SRC.length) return Promise.reject();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = QR_SRC[i]; s.onload = res; s.onerror = rej; document.head.appendChild(s);
  }).then(() => window.qrcode ? 0 : Promise.reject()).catch(() => loadQR(i + 1));
}

// 慶祝彩帶（fx.js；介面設定可以關掉）
const confetti = n => window.FX && FX.confetti(n);
function countUp(el, to, ms = 1300) {
  if (still() || !el) { if (el) el.textContent = to; return; }
  const t0 = performance.now();
  const f = now => {
    const k = Math.min(1, (now - t0) / ms);
    el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
    if (k < 1 && el.isConnected) requestAnimationFrame(f);
  };
  requestAnimationFrame(f);
}
// 桌機滑鼠移到駕照上會跟著傾斜、反光
function tilt(card) {
  if (!matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  card.onpointermove = e => {
    if (window.FX ? !FX.on('tilt') : still()) return card.onpointerleave();
    const r = card.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    card.style.setProperty('--ry', ((px - .5) * 14).toFixed(2) + 'deg');
    card.style.setProperty('--rx', ((.5 - py) * 10).toFixed(2) + 'deg');
    card.style.setProperty('--mx', (px * 100).toFixed(1) + '%'); card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
    card.classList.add('tilt');
  };
  card.onpointerleave = () => { ['--rx', '--ry'].forEach(k => card.style.removeProperty(k)); card.classList.remove('tilt'); };
}

// 駕照圖片：用 canvas 畫一張 1200×800 的駕照（兩倍解析度），給學員存檔後傳到 LINE 群組
const FONT = '"Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
const MONO = 'ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace';
const licRows = P => [['學號', P.sid], ...(P.dept ? [['系級', P.dept]] : []), ['成績', P.score + ' 分'], ['發照日期', P.date]];
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
function rrect(x, X, Y, w, h, r) {
  x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r);
  x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath();
}
function fitFont(x, t, weight, size, max, min = 16) {
  do { x.font = `${weight} ${size}px ${FONT}`; } while (x.measureText(t).width > max && (size -= 2) >= min);
}
async function licenseImage(P) {
  const text = '列印駕照恭喜通過結業考姓名證號核發可使用機台分合格' + P.name + licRows(P).flat().join('') + CFG.club + CFG.machines;
  if (document.fonts?.load) {
    const fonts = Promise.all([400, 700, 900].map(w => document.fonts.load(`${w} 40px "Noto Sans TC"`, text))).catch(() => 0);
    await Promise.race([fonts, new Promise(r => setTimeout(r, 4000))]);
  }
  const pic = await loadImg('img/hero-printer.svg').catch(() => null);
  try { return await drawLicense(P, pic); } catch (e) { return pic ? drawLicense(P, null).catch(() => null) : null; }
}
function drawLicense(P, pic) {
  const W = 1200, H = 800, S = 2, c = document.createElement('canvas');
  c.width = W * S; c.height = H * S;
  const x = c.getContext('2d'); x.scale(S, S); x.textBaseline = 'alphabetic';
  let seed = [...P.code].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  // 背景：冷色漸層、炫彩光暈、放射光、彩帶
  let g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#f2f8ff'); g.addColorStop(1, '#e4e2ff');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  [[180, 120, '143,220,255'], [1040, 160, '201,166,255'], [980, 720, '255,182,232'], [200, 700, '94,242,208']].forEach(([gx, gy, c]) => {
    const r = x.createRadialGradient(gx, gy, 0, gx, gy, 420); r.addColorStop(0, `rgba(${c},.55)`); r.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = r; x.fillRect(0, 0, W, H);
  });
  x.save(); x.translate(W / 2, H / 2); x.fillStyle = 'rgba(255,255,255,.5)';
  for (let i = 0; i < 28; i++) { x.rotate(Math.PI * 2 / 28); x.beginPath(); x.moveTo(0, 0); x.lineTo(-46, -1000); x.lineTo(46, -1000); x.fill(); }
  x.restore();
  const cols = ['#28d7ff', '#4f74ff', '#9b5cff', '#ff6fcf', '#5ef2d0', '#0a1224', '#b9c8ff'];
  for (let i = 0; i < 90; i++) {
    x.save(); x.translate(rnd() * W, rnd() * H); x.rotate(rnd() * 6.3); x.fillStyle = cols[i % cols.length];
    const w = 8 + rnd() * 8, h = 10 + rnd() * 10;
    if (rnd() < .25) { x.beginPath(); x.arc(0, 0, w / 2, 0, 6.3); x.fill(); } else x.fillRect(-w / 2, -h / 2, w, h);
    x.restore();
  }
  // 卡片
  const X0 = 70, Y0 = 52, CW = 1060, CH = 680, M = 52;
  x.save(); x.shadowColor = 'rgba(28,42,107,.32)'; x.shadowBlur = 60; x.shadowOffsetY = 24;
  rrect(x, X0, Y0, CW, CH, 36); x.fillStyle = '#fbfcff'; x.fill(); x.restore();
  x.save(); rrect(x, X0, Y0, CW, CH, 36); x.clip(); x.translate(X0, Y0);
  // 底紋
  x.lineWidth = 1.2; x.strokeStyle = 'rgba(48,72,232,.08)';
  for (let k = 0; k < 18; k++) {
    x.beginPath();
    for (let px = 0; px <= CW; px += 8) { const py = 190 + k * 26 + Math.sin(px / 70 + k * .55) * 16; px ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke();
  }
  // 上方深藍到紫的色帶，下緣一條炫彩線
  g = x.createLinearGradient(0, 0, CW, 150); g.addColorStop(0, '#0e1c55'); g.addColorStop(.38, '#2a44d8'); g.addColorStop(.7, '#6b3cf0'); g.addColorStop(1, '#b0309a');
  x.fillStyle = g; x.fillRect(0, 0, CW, 150);
  g = x.createLinearGradient(0, 0, CW, 0); ['#28d7ff', '#4f74ff', '#9b5cff', '#ff6fcf', '#5ef2d0'].forEach((cc, i, a) => g.addColorStop(i / (a.length - 1), cc));
  x.fillStyle = g; x.fillRect(0, 144, CW, 8);
  x.save(); x.beginPath(); x.rect(0, 0, CW, 150); x.clip(); x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 3;
  for (let i = -150; i < CW; i += 20) { x.beginPath(); x.moveTo(i, 150); x.lineTo(i + 150, 0); x.stroke(); }
  x.restore();
  x.fillStyle = '#fff'; x.font = `900 66px ${FONT}`; x.fillText('列印駕照', M, 90);
  x.font = `700 18px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText('P R I N T   L I C E N S E   ·   P H R O Z E N   A R C O', M + 2, 124);
  const [club1, ...club2] = CFG.club.split(' ');
  x.textAlign = 'right'; x.fillStyle = '#fff'; x.font = `700 28px ${FONT}`; x.fillText(club1, CW - M, club2.length ? 70 : 86);
  if (club2.length) { x.font = `700 22px ${FONT}`; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText(club2.join(' '), CW - M, 104); }
  x.textAlign = 'left';
  // 插畫框
  rrect(x, M, 190, 300, 330, 24); x.fillStyle = '#eef3fa'; x.fill(); x.strokeStyle = '#d8e0ec'; x.lineWidth = 2; x.stroke();
  if (pic) { x.save(); rrect(x, M, 190, 300, 330, 24); x.clip(); x.drawImage(pic, M, 190 + 17, 300, 296); x.restore(); }
  // 雷射標章
  const hx = M + 282, hy = 500, hr = 50;
  x.save(); x.shadowColor = 'rgba(0,0,0,.25)'; x.shadowBlur = 14; x.shadowOffsetY = 4;
  x.beginPath(); x.arc(hx, hy, hr, 0, 6.3);
  if (x.createConicGradient) { g = x.createConicGradient(-1, hx, hy); ['#bfefff', '#c9d4ff', '#e3ccff', '#ffd1f0', '#c8fff0', '#bfefff'].forEach((s, i, a) => g.addColorStop(i / (a.length - 1), s)); }
  else { g = x.createRadialGradient(hx - 15, hy - 15, 5, hx, hy, hr); g.addColorStop(0, '#e6f7ff'); g.addColorStop(1, '#e3ccff'); }
  x.fillStyle = g; x.fill(); x.restore();
  x.lineWidth = 5; x.strokeStyle = '#fff'; x.beginPath(); x.arc(hx, hy, hr, 0, 6.3); x.stroke();
  x.lineWidth = 1.5; x.strokeStyle = 'rgba(28,42,107,.35)'; x.beginPath(); x.arc(hx, hy, hr - 10, 0, 6.3); x.stroke();
  x.textAlign = 'center'; x.fillStyle = '#1c2a6b'; x.font = `900 28px ${FONT}`; x.fillText('合格', hx, hy + 6);
  x.font = `700 12px ${FONT}`; x.fillText('P A S S', hx, hy + 26); x.textAlign = 'left';
  // 欄位
  const X1 = 400, label = (t, X, Y) => { x.font = `400 22px ${FONT}`; x.fillStyle = '#5d6a80'; x.fillText(t, X, Y); };
  label('姓名', X1, 214); fitFont(x, P.name, 900, 58, CW - X1 - M, 28); x.fillStyle = '#0a1224'; x.fillText(P.name, X1, 274);
  licRows(P).forEach(([k, v], i) => {
    const cx = X1 + (i % 2) * 304, ry = 332 + Math.floor(i / 2) * 94;
    label(k, cx, ry);
    fitFont(x, v, k === '成績' ? 900 : 700, 34, 284, 18); x.fillStyle = k === '成績' ? '#3048e8' : '#0a1224'; x.fillText(v, cx, ry + 44);
  });
  label('可使用機台', X1, 526); fitFont(x, CFG.machines, 700, 32, 340, 18); x.fillStyle = '#0a1224'; x.fillText(CFG.machines, X1, 570);
  // 結業考通過印章
  x.save(); x.translate(CW - 196, 540); x.rotate(-.17); x.globalAlpha = .92;
  x.strokeStyle = '#3048e8'; x.lineWidth = 5; rrect(x, -128, -40, 256, 80, 14); x.stroke();
  x.lineWidth = 2; rrect(x, -118, -30, 236, 60, 9); x.stroke();
  x.fillStyle = '#3048e8'; x.font = `900 36px ${FONT}`; x.textAlign = 'center'; x.fillText('結業考通過', 0, 13); x.restore();
  // 底部證號
  x.setLineDash([8, 8]); x.strokeStyle = '#d3dbe7'; x.lineWidth = 2; x.beginPath(); x.moveTo(M, 608); x.lineTo(CW - M, 608); x.stroke(); x.setLineDash([]);
  label('證號', M, 652); x.font = `700 28px ${MONO}`; x.fillStyle = '#0a1224'; x.fillText(P.code, M + 60, 653);
  x.textAlign = 'right'; x.font = `400 20px ${FONT}`; x.fillStyle = '#5d6a80'; x.fillText(CFG.club + ' 核發', CW - M, 652); x.textAlign = 'left';
  x.restore();
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('toBlob')), 'image/png'));
}

const ICON = {
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 16.8 6.6 19.7l1.1-6.1-4.5-4.2 6.1-.8z" fill="currentColor"/></svg>',
  printer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3h16v18H4zM4 8h16M10 8v4h4V8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8 18h8M9.5 15.5h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19.5h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const MEDAL = `<svg viewBox="0 0 160 196" aria-hidden="true">
  <defs><linearGradient id="mRim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5ef2d0"/><stop offset=".28" stop-color="#28d7ff"/><stop offset=".52" stop-color="#4f74ff"/><stop offset=".76" stop-color="#9b5cff"/><stop offset="1" stop-color="#ff6fcf"/></linearGradient>
  <linearGradient id="mCore" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2a8f"/><stop offset=".55" stop-color="#3048e8"/><stop offset="1" stop-color="#6b3cf0"/></linearGradient></defs>
  <path d="M46 112L26 186l26-12 16 22 14-70z" fill="#1c2a6b"/><path d="M114 112l20 74-26-12-16 22-14-70z" fill="#3048e8"/>
  <circle cx="80" cy="78" r="70" fill="url(#mRim)"/><circle cx="80" cy="78" r="58" fill="url(#mCore)"/>
  <circle cx="80" cy="78" r="52" fill="none" stroke="#ffffff55" stroke-width="2" stroke-dasharray="3 5"/>
  <text x="80" y="92" text-anchor="middle" fill="#fff" font-size="46" font-weight="900" id="medalNum">0</text>
  <text x="80" y="116" text-anchor="middle" fill="#c9e9ff" font-size="15" font-weight="700">分</text>
  <text x="80" y="50" text-anchor="middle" fill="#c9e9ff" font-size="12" font-weight="700" letter-spacing="3">PASS</text></svg>`;

let licUrl = null;
function renderLicense() {
  const v = $('#license'), P = st.pass;
  if (!P) { location.replace('#exam'); return; }
  const SW = CFG.software || {}, os = [['win', 'Windows'], ['mac', 'Mac']];
  const has = os.filter(([k]) => SW[k]), miss = os.filter(([k]) => !SW[k]).map(([, n]) => n);
  const sw = (has.length ? `<div class="row">${has.map(([k, n]) => `<a class="btn" href="${esc(SW[k])}" target="_blank" rel="noopener">下載 ${n} 版</a>`).join('')}</div>` : '')
    + (!has.length ? '<p>安裝檔請在 LINE 群組向器材長索取。</p>'
      : miss.length ? `<p>目前只提供 ${has.map(([, n]) => n).join('、')} 版安裝檔；用 ${miss.join('、')} 的同學請在 LINE 群組詢問器材長。</p>` : '')
    + (SW.win ? `<p class="small">Windows 安裝時，「發行者」應顯示 PHROZEN TECH CO., LTD.；不是的話先不要安裝，並告訴器材長。</p>` : '');
  const field = (k, val, cls = '') => `<div${cls ? ` class="${cls}"` : ''}><dt>${k}</dt><dd>${esc(val)}</dd></div>`;
  const sparks = [[-6, 18, 0], [104, 6, .5], [-18, 92, 1], [112, 84, 1.4], [20, -8, 1.8], [88, 136, .8]]
    .map(([l, t, d]) => `<i class="spark" style="left:${l}%;top:${t}%;--d:${d}s"></i>`).join('');
  v.innerHTML = `<section class="licHero"><div class="wrap">
      <div class="crumb"><a href="#home">學習地圖</a> · 我的駕照</div>
      <button class="medal" id="medal" type="button" aria-label="再放一次彩帶"><span class="rays"></span>${MEDAL}${sparks}</button>
      <p class="kicker">結業考通過</p>
      <h1>恭喜！<span class="nw">你拿到<span class="gold">列印駕照</span>了</span></h1>
      <p class="lead">${esc(P.name)}，你完成了全部 ${CH.length} 章，並以 ${P.score} 分通過結業考。把駕照存成圖片傳到 LINE 群組，給器材長核對後，就可以到列印預約網站預約 Arco。</p>
      <ul class="ach">
        <li style="--d:1.5s"><b>${ICON.check}</b>${CH.length} 章全部過關</li>
        <li style="--d:1.65s"><b>${ICON.star}</b>結業考 ${P.score} 分</li>
        <li style="--d:1.8s"><b>${ICON.printer}</b>可使用 ${esc(CFG.machines.replace(/^Phrozen /, ''))}</li>
      </ul></div></section>
    <div class="lic">
      <div class="licMain">
        <div class="idWrap"><article class="idCard" id="idCard" aria-label="列印駕照">
          <header class="idTop"><div><b>列印駕照</b><small>PRINT LICENSE<span> · PHROZEN ARCO</span></small></div><span>${esc(CFG.club).replace(' ', '<br>')}</span></header>
          <div class="idBody">
            <div class="idPic"><img src="img/hero-printer.svg" alt=""><span class="holo" aria-hidden="true"><b>合格</b><small>PASS</small></span></div>
            <dl class="idF">${field('姓名', P.name, 'name')}${licRows(P).map(([k, val]) => field(k, val, k === '成績' ? 'score' : '')).join('')}${field('可使用機台', CFG.machines, 'full')}</dl>
          </div>
          <footer class="idFoot"><span>證號 <code>${esc(P.code)}</code></span></footer>
          <span class="idStamp">結業考通過</span>
          <span class="glare" aria-hidden="true"></span>
        </article></div>
        <div class="saveBox">
          <button class="btn saveBtn" id="saveImg" type="button">${ICON.save}<span>儲存駕照圖片</span></button>
          <p class="small" id="saveMsg" aria-live="polite">存成圖片後傳到 LINE 群組，給器材長核對。</p>
          <figure class="savePrev" id="savePrev" hidden><img id="prevImg" alt="列印駕照圖片"><figcaption id="prevCap"></figcaption></figure>
        </div>
      </div>
      <div class="next">
        <section><h3>1. 加入器材組 LINE 群組</h3>
          <p class="small">用手機點按鈕；用電腦的話，掃下面的 QR Code。加入後把駕照圖片傳到群組。</p>
          <div class="row"><a class="btn" href="${esc(CFG.lineUrl)}" target="_blank" rel="noopener">加入 LINE 群組</a><button class="btn ghost" id="copyLine" type="button">複製連結</button></div>
          <div class="qr" id="qr" aria-label="LINE 群組 QR Code"></div>
          <p class="small" id="copyMsg" aria-live="polite"></p>
        </section>
        <section><h3>2. 取得切片軟體</h3>${sw}
          <p class="small">安裝和基本操作請看第二部分第 5 章的官方教學影片。</p><a href="#c-a5">複習：切片：用 PhrozenOrca 準備檔案</a></section>
        <section><h3>3. 預約機台</h3>
          <p class="small">到列印預約網站登記時間、上傳切片截圖，系統會自動分配機台。線材自備，只能用拓竹（Bambu Lab）官方線材；教室自己到系辦借。</p>
          <div class="row"><a class="btn" href="${esc(CFG.bookingUrl || 'booking/')}">去預約</a></div>
          <p class="small regMsg" id="regMsg" aria-live="polite"></p>
          <p><a href="#c-a8">複習：系學會使用規範與記點</a></p></section>
      </div>
    </div>`;
  regStatus(); ensureReg();
  $('#copyLine').onclick = () => {
    const done = t => { $('#copyMsg').textContent = t; };
    (navigator.clipboard ? navigator.clipboard.writeText(CFG.lineUrl) : Promise.reject()).then(() => done('已複製群組連結。'), () => done('無法自動複製，連結：' + CFG.lineUrl));
  };
  loadQR().then(() => {
    const q = window.qrcode(0, 'M'); q.addData(CFG.lineUrl); q.make();
    const box = $('#qr'); if (box) box.innerHTML = q.createSvgTag(4, 2);
  }).catch(() => { const box = $('#qr'); if (box) box.remove(); });

  // 慶祝：分數往上跳、彩帶、駕照跟著滑鼠傾斜
  setTimeout(() => countUp($('#medalNum'), P.score), still() ? 0 : 450);
  if (!still()) setTimeout(() => { if ($('#medal')?.isConnected && location.hash === '#license') { confetti(); window.FX && FX.play('pass'); } }, 350);
  $('#medal').onclick = () => confetti(120);
  tilt($('#idCard'));

  // 儲存圖片：先在背景畫好，按下去時才能馬上開分享選單
  const file = `列印駕照_${(P.sid || P.code).replace(/[\\/:*?"<>|\s]/g, '')}.png`;
  const blobP = licenseImage(P).catch(() => null);
  const msg = t => { $('#saveMsg').textContent = t; };
  const preview = (b, cap) => {
    if (licUrl) URL.revokeObjectURL(licUrl);
    licUrl = URL.createObjectURL(b);
    $('#prevImg').src = licUrl; $('#prevCap').textContent = cap; $('#savePrev').hidden = false;
  };
  $('#saveImg').onclick = async () => {
    const btn = $('#saveImg'), label = btn.querySelector('span');
    label.textContent = '產生圖片中…'; btn.disabled = true;
    const b = await blobP;
    label.textContent = '儲存駕照圖片'; btn.disabled = false;
    if (!b) { msg('這個瀏覽器沒辦法產生圖片，請直接截圖上面的駕照。'); return; }
    const inApp = /\bLine\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent);
    if (inApp) { preview(b, '長按圖片就能儲存；或用 Safari、Chrome 開啟這個網頁再按一次「儲存駕照圖片」。'); msg('在 LINE 裡開啟的網頁沒辦法直接下載，請長按下面的圖片儲存，或直接截圖。'); return; }
    const f = new File([b], file, { type: 'image/png' });
    if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) {
      try { await navigator.share({ files: [f] }); msg('在分享選單選「儲存影像」存到相簿，或直接選 LINE 傳到群組。'); return; }
      catch (e) { if (e.name === 'AbortError') { msg('已取消。想存的話再按一次，或長按下面的圖片儲存。'); preview(b, '長按圖片也能儲存。'); return; } }
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    msg(`已下載「${file}」，在下載資料夾裡。傳到 LINE 群組給器材長核對就完成了。`);
    preview(b, '沒有看到下載的檔案？在圖片上按右鍵（手機長按）選「儲存圖片」。');
  };
}

/* ---------- 驗證駕照（給器材長，不放在選單裡） ---------- */
function renderVerify() {
  const v = $('#verify');
  v.innerHTML = `<section class="chHead"><div class="wrap"><div class="crumb"><a href="#home">學習地圖</a> · <a href="#staff">駕照管理</a> · 驗證駕照</div><h1>驗證列印駕照</h1>
      <p>器材組工作人員專用：照著學員傳來的駕照圖片填資料，確認證號和圖片上的資料對得上。</p></div></section>
    <div class="examWrap">
      <form class="form vForm" id="vForm" novalidate>
        <label for="vName">姓名<input id="vName" autocomplete="off" required></label>
        <label for="vSid">學號<input id="vSid" autocomplete="off" autocapitalize="off" spellcheck="false" required></label>
        <label for="vDate">發照日期<input id="vDate" type="date" required></label>
        <label for="vScore">成績<input id="vScore" inputmode="numeric" autocomplete="off" placeholder="例：93" required></label>
        <label for="vCode" class="wide">證號<input id="vCode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例：PL-261218-AB12" required></label>
        <div class="row wide"><button class="btn" type="submit">驗證</button><button class="btn ghost" type="reset">清除</button></div>
      </form>
      <div id="vOut" aria-live="polite"></div>
      <section class="vNote"><h3>這個驗證能確認什麼</h3>
        <ul><li><b>抓得到改過的圖片</b>：例如把別人駕照上的姓名、學號、日期或成績改掉，證號就會對不上。</li>
          <li><b>抓不到懂程式的人</b>：網站是純前端，看得懂原始碼的人可以自己算出證號。新人第一次使用 Arco 時，請器材組的人在旁邊看他進料、開始列印。</li>
          <li>姓名要打得和圖片上一模一樣（例如「台」和「臺」算不同字）。</li></ul></section>
    </div>`;
  const out = (ok, title, body) => {
    $('#vOut').innerHTML = `<div class="vRes ${ok ? 'ok' : 'bad'}" role="status"><b class="vIcon" aria-hidden="true">${ok ? '✓' : '✕'}</b><div><h3>${title}</h3><p>${body}</p></div></div>`;
    $('#vOut').scrollIntoView({ block: 'nearest', behavior: still() ? 'auto' : 'smooth' });
  };
  // 0／O、1／I／L 看起來很像，比對時當成同一個字
  const loose = s => s.replace(/O/g, '0').replace(/[IL]/g, '1');
  $('#vForm').onreset = () => { $('#vOut').innerHTML = ''; };
  $('#vForm').onsubmit = e => {
    e.preventDefault();
    const name = $('#vName').value.trim(), sid = $('#vSid').value.trim(), date = $('#vDate').value, sc = $('#vScore').value.trim().replace(/\s*分$/, '');
    const raw = $('#vCode').value.toUpperCase().replace(/\s+/g, '').replace(/[－–—_]/g, '-');
    const miss = [[name, '姓名'], [sid, '學號'], [date, '發照日期'], [sc, '成績'], [raw, '證號']].filter(([x]) => !x).map(([, n]) => n);
    if (miss.length) { out(false, '還沒填完', `請填：${miss.join('、')}。`); return; }
    const m = /^(?:PL-?)?(\d{6})-?([0-9A-Z]{4})$/.exec(raw);
    if (!m) { out(false, '證號格式不對', '證號應該長得像 PL-261218-AB12：PL、6 位數日期、4 個英數字。'); return; }
    if (!/^\d{1,3}$/.test(sc) || +sc > 100) { out(false, '成績格式不對', '成績請填 0 到 100 的整數。'); return; }
    const score = +sc, code = `PL-${m[1]}-${m[2]}`, ymd = date.replace(/-/g, '').slice(2);
    if (m[1] !== ymd) { out(false, '日期對不上', `證號裡的日期是 20${m[1].slice(0, 2)}-${m[1].slice(2, 4)}-${m[1].slice(4)}，但發照日期填的是 ${esc(date)}。可能是日期被改過，或其中一個打錯。`); return; }
    if (score < CFG.passScore) { out(false, '成績不到及格', `結業考 ${CFG.passScore} 分才及格，${score} 分不會發駕照。`); return; }
    const want = licCode(name, sid, date, score);
    if (loose(want) === loose(code)) out(true, '證號正確', `${esc(name)}（${esc(sid)}）在 ${esc(date)} 以 ${score} 分通過結業考，圖片上的資料跟發照時一致。`);
    else out(false, '對不上', '姓名、學號、發照日期或成績，至少有一項跟發照時不一樣，圖片可能被改過。先檢查有沒有打錯字；還是對不上的話，請學員當面打開自己手機或電腦上的駕照頁給你看。');
  };
}

/* ---------- 駕照管理（器材組，要管理密碼；和預約管理同一個密碼） ---------- */
let staffData = null, staffQ = '', staffF = 'all';
const tw = (t, o) => new Date(t).toLocaleString('zh-TW', Object.assign({ timeZone: 'Asia/Taipei', hour12: false }, o));
const twTime = t => t ? tw(t, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
async function renderStaff(force) {
  const v = $('#staff');
  const head = `<section class="chHead"><div class="wrap"><div class="crumb"><a href="#home">學習地圖</a> · 駕照管理</div><h1>駕照管理</h1>
    <p>器材組工作人員專用：誰考到列印駕照、考試紀錄和通過率。</p></div></section>`;
  const box = html => { v.innerHTML = head + `<div class="examWrap staffWrap">${html}</div>`; };
  if (!API) return box(`<p>還沒接上器材組的 Google 試算表（<code>booking/config.js</code> 的 <code>api</code> 是空白），所以沒有名單可以看。</p><p><a href="#verify">用駕照圖片上的資料驗算證號</a></p>`);
  const pw = sessionStorage.getItem(PW_KEY) || '';
  if (!pw) {
    box(`<form class="form sLogin" id="sLogin"><label for="sPw">管理密碼<input id="sPw" type="password" autocomplete="current-password" required></label>
      <div class="row"><button class="btn" type="submit">登入</button></div></form><p class="err" id="sErr" role="alert"></p>
      <p class="small">和預約網站的管理密碼一樣。登入一次，關掉這個分頁前兩邊都不用再輸入。</p>`);
    $('#sPw').focus();
    $('#sLogin').onsubmit = async e => {
      e.preventDefault();
      const btn = $('#sLogin button'); btn.disabled = true; btn.textContent = '登入中…';
      try { staffData = await api('licAdmin', { pw: $('#sPw').value, asAdmin: true }); sessionStorage.setItem(PW_KEY, $('#sPw').value); renderStaff(); }
      catch (err) { $('#sErr').textContent = err.message; btn.disabled = false; btn.textContent = '登入'; }
    };
    return;
  }
  if (!staffData || force) {
    if (!staffData) box('<p class="small">載入中…</p>');
    try { staffData = await api('licAdmin', { pw, asAdmin: true }); }
    catch (err) {
      if (err.res && /管理密碼/.test(err.message)) { sessionStorage.removeItem(PW_KEY); staffData = null; return renderStaff(); }
      return box(`<p class="err">${esc(err.message)}</p><div class="row"><button class="btn" type="button" id="sRetry">再試一次</button></div>`), ($('#sRetry').onclick = () => renderStaff(true));
    }
  }
  if (location.hash !== '#staff') return;
  const D = staffData, lic = D.licenses, ex = D.exams.slice().sort((a, b) => b.t - a.t);
  const passN = ex.filter(e => e.pass).length, people = new Set(ex.map(e => e.sid)).size;
  const avg = ex.length ? Math.round(ex.reduce((n, e) => n + e.score, 0) / ex.length) : 0;
  const month = today().slice(0, 7), newThisMonth = lic.filter(l => String(l.date).startsWith(month)).length;
  const tries = {}; ex.forEach(e => { tries[e.sid] = (tries[e.sid] || 0) + 1; });
  const depts = {}; lic.forEach(l => { const k = l.dept || '（沒填）'; depts[k] = (depts[k] || 0) + 1; });
  const tile = (label, value, sub) => `<div class="kpi"><span>${label}</span><b>${value}</b><small>${sub}</small></div>`;
  box(`<div class="row sBar"><button class="btn ghost" type="button" data-s="reload">重新整理</button><button class="btn ghost" type="button" data-s="logout">登出</button></div>
    <div class="kpis">
      ${tile('有列印駕照', `${lic.length} 人`, `本月新增 ${newThisMonth} 人`)}
      ${tile('參加過結業考', `${people} 人`, `共考了 ${ex.length} 次`)}
      ${tile('通過率', ex.length ? Math.round(passN / ex.length * 100) + '%' : '—', ex.length ? `${ex.length} 次考試中 ${passN} 次及格` : '還沒有考試紀錄')}
      ${tile('平均分數', ex.length ? `${avg} 分` : '—', `及格分數 ${D.passScore} 分`)}
    </div>
    ${lic.length ? `<h2>各系級</h2><div class="sWrap"><table class="sTbl sDept"><thead><tr><th>系級</th><th class="n">有駕照</th></tr></thead><tbody>
      ${Object.entries(depts).sort((a, b) => (a[0] === '（沒填）') - (b[0] === '（沒填）') || b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `<tr><td>${esc(k)}</td><td class="n">${n} 人</td></tr>`).join('')}</tbody></table></div>` : ''}
    <h2>駕照名單</h2>
    <label class="sSearch">搜尋<input id="sQ" type="search" placeholder="姓名、學號、證號或系級" value="${esc(staffQ)}" autocomplete="off"></label>
    <p class="small" id="sCount"></p>
    <div class="sWrap"><table class="sTbl"><thead><tr><th>發照日期</th><th>姓名</th><th>學號</th><th>系級</th><th class="n">分數</th><th>證號</th><th class="n">考了幾次</th><th>登記方式</th><th></th></tr></thead>
      <tbody id="sRows"></tbody></table></div>
    <details class="sAdd"><summary>手動登記一位（例如換了手機、找不到駕照頁的人）</summary>
      <form class="form" id="sAddForm">
        <label for="aSid">學號<input id="aSid" required autocomplete="off"></label>
        <label for="aName">姓名<input id="aName" required autocomplete="off"></label>
        <label for="aDept">系級<input id="aDept" autocomplete="off" placeholder="例：工設一甲"></label>
        <label for="aNote">備註<input id="aNote" autocomplete="off" placeholder="例：當面看過駕照頁"></label>
        <div class="row"><button class="btn" type="submit">登記</button></div>
      </form><p class="err" id="aErr" role="alert"></p></details>
    <h2>考試紀錄</h2>
    <div class="row sFilter" role="group" aria-label="篩選考試紀錄">${[['all', '全部'], ['pass', '及格'], ['fail', '沒過']].map(([k, n]) => `<button type="button" class="chip${staffF === k ? ' on' : ''}" data-f="${k}" aria-pressed="${staffF === k}">${n}</button>`).join('')}</div>
    <div class="sWrap"><table class="sTbl"><thead><tr><th>時間</th><th>姓名</th><th>學號</th><th>系級</th><th class="n">分數</th><th>結果</th><th class="n">第幾次</th></tr></thead>
      <tbody id="eRows"></tbody></table></div>
    <p class="small" id="eCount"></p>
    <p class="small">完整資料在 Google 試算表的「駕照」和「考試紀錄」分頁。名單裡找不到的人，可以<a href="#verify">用駕照圖片上的資料驗算證號</a>。</p>`);
  const viaTxt = { 考試: '考試', 補登記: '補登記', 手動: '手動' };
  const drawLic = () => {
    const q = staffQ.trim().toUpperCase();
    const rows = lic.filter(l => !q || [l.name, l.sid, l.code, l.dept].some(x => String(x || '').toUpperCase().includes(q)));
    $('#sRows').innerHTML = rows.map(l => `<tr><td>${esc(l.date)}</td><td>${esc(l.name)}</td><td>${esc(l.sid)}</td><td>${esc(l.dept || '')}</td>
      <td class="n">${l.score === '' ? '' : esc(l.score)}</td><td class="mono">${esc(l.code || '')}</td><td class="n">${tries[l.sid] || ''}</td>
      <td title="${esc(l.note || '')}">${esc(viaTxt[l.via] || l.via || '')}</td><td><button class="link" type="button" data-s="remove" data-sid="${esc(l.sid)}" data-name="${esc(l.name)}">移除</button></td></tr>`).join('')
      || `<tr><td colspan="9" class="empty">${lic.length ? '沒有符合的人。' : '還沒有人登記。'}</td></tr>`;
    $('#sCount').textContent = q ? `符合 ${rows.length} 人（共 ${lic.length} 人）` : `共 ${lic.length} 人`;
  };
  const drawEx = () => {
    const rows = ex.filter(e => staffF === 'all' || (staffF === 'pass') === e.pass), shown = rows.slice(0, 100);
    $('#eRows').innerHTML = shown.map(e => `<tr><td>${esc(twTime(e.t))}</td><td>${esc(e.name)}</td><td>${esc(e.sid)}</td><td>${esc(e.dept || '')}</td>
      <td class="n">${e.score}</td><td><span class="rPill ${e.pass ? 'ok' : 'bad'}">${e.pass ? '及格' : '沒過'}</span></td><td class="n">${e.n}</td></tr>`).join('')
      || '<tr><td colspan="7" class="empty">還沒有考試紀錄。</td></tr>';
    $('#eCount').textContent = rows.length > 100 ? `只顯示最近 100 筆（共 ${rows.length} 筆）。` : '';
  };
  drawLic(); drawEx();
  $('#sQ').oninput = e => { staffQ = e.target.value; drawLic(); };
  v.querySelector('.sFilter').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; staffF = b.dataset.f;
    v.querySelectorAll('.sFilter .chip').forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', c === b); }); drawEx(); };
  $('#sAddForm').onsubmit = async e => {
    e.preventDefault();
    const btn = $('#sAddForm button'); btn.disabled = true;
    try {
      await api('licAdd', { pw, asAdmin: true, sid: $('#aSid').value, name: $('#aName').value, dept: $('#aDept').value, note: $('#aNote').value });
      staffQ = ''; await renderStaff(true);
    } catch (err) { $('#aErr').textContent = err.message; btn.disabled = false; }
  };
  v.querySelector('.staffWrap').onclick = async e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    if (b.dataset.s === 'reload') { b.disabled = true; return renderStaff(true); }
    if (b.dataset.s === 'logout') { sessionStorage.removeItem(PW_KEY); staffData = null; return renderStaff(); }
    if (b.dataset.s === 'remove') {
      if (!(await ask(`把 ${b.dataset.name} 移出駕照名單？`, '移除後這個學號就不能預約機台，要重新考過或手動登記才會回來。', '移除', '取消'))) return;
      try { await api('licRemove', { pw, asAdmin: true, sid: b.dataset.sid }); await renderStaff(true); }
      catch (err) { await ask('沒有移除成功', err.message, '好', ''); }
    }
  };
}

/* ---------- 路由 ---------- */
// 換頁：舊頁淡出、新頁淡入（支援 View Transitions 的瀏覽器）；其他瀏覽器只做淡入
let booted = false;
function route() {
  if (booted && !still() && document.startViewTransition) document.startViewTransition(show);
  else show();
  booted = true;
}
function show() {
  const h = location.hash.slice(1) || 'home';
  document.querySelectorAll('main.view').forEach(m => { m.hidden = true; });
  window.LAB && LAB.leave();
  document.querySelectorAll('.confetti').forEach(c => c.remove());
  let id = 'home';
  if (h.startsWith('c-') && byId[h.slice(2)]) { id = 'chapter'; renderChapter(byId[h.slice(2)]); document.title = byId[h.slice(2)].title + '｜列印駕照'; }
  else if (h === 'exam') { id = 'exam'; renderExam(); document.title = '結業考｜列印駕照'; }
  else if (h === 'license') { id = 'license'; renderLicense(); document.title = '我的駕照｜列印駕照'; }
  else if (h === 'verify') { id = 'verify'; renderVerify(); document.title = '驗證駕照｜列印駕照'; }
  else if (h === 'staff') { id = 'staff'; renderStaff(); document.title = '駕照管理｜列印駕照'; }
  else if ((h === 'lab' || h.startsWith('lab-')) && window.LAB) { id = 'lab'; document.title = LAB.render(h, $('#lab')) + '｜列印駕照'; }
  else { renderHome(); document.title = '列印駕照'; }
  const v = $('#' + id);
  v.hidden = false;
  if (booted && !still() && !document.startViewTransition) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
  reveal(v);
  renderChrome();
  scrollTo(0, 0);
}

$('#resetBtn').addEventListener('click', async () => {
  if (await ask('清除學習進度？', '這台裝置上的章節進度、填寫的資料、駕照紀錄和實驗室的徽章都會刪除。', '清除', '取消')) {
    st = blank(); save(); exam = null;
    window.LAB && LAB.reset();
    route();
  }
});

// 重新發布頁面時保留作答中的結業考
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ exam: exam && !exam.locked ? exam.items.map(packItem) : null }));
function start(data) {
  if (data?.exam) {
    const items = data.exam.filter(x => qById[x.id]).map(x => makeItem(qById[x.id], x));
    if (items.length) exam = { items, locked: false, reveal: false, tags: true };
  }
  addEventListener('hashchange', route);
  route();
  ensureReg(); flush();
  addEventListener('online', () => flush());
}
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
