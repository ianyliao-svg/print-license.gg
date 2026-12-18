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

// 動畫：捲動到才淡入；使用者設定「減少動態效果」時全部關掉
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const io = !reduce && 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { rootMargin: '0px 0px -6% 0px' }) : null;
if (io) document.documentElement.classList.add('anim');
const RV = '.road>li, .partHead, .grid>li, .examPromo, .chBody>section, .chBody>nav, .q, .examWrap>:not(.qList), .next section';
function reveal(root) {
  if (!io) return;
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

/* ---------- 首頁 ---------- */
function renderHome() {
  C.parts.forEach((p, pi) => {
    const n = doneIn(p);
    $('#part-' + p.id).innerHTML = `<div class="wrap">
      <div class="partHead"><div><h2>${esc(p.name)}</h2><p>${esc(p.blurb)}</p></div>
      <div class="count">${n}<small> / ${p.chapters.length} 章過關</small></div></div>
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
      if (!reduce && Math.abs(d) > 1) nu.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.7,.2,1)' });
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
      <section><h2>重點整理</h2><div class="blocks">${c.blocks.map(blockHTML).join('')}</div></section>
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
  let draw = fresh();
  btn.onclick = async () => {
    if (quiz.locked) { draw = fresh(); quiz.locked = false; btn.textContent = '交卷'; msg.textContent = ''; msg.className = 'quizMsg'; $('#quizSec').scrollIntoView(); return; }
    const miss = quiz.items.filter(it => !answered(it)).length;
    if (miss && !(await ask('還有題目沒作答', `還有 ${miss} 題沒選答案，確定要交卷嗎？`, '交卷', '回去作答'))) return;
    quiz.locked = true; draw();
    const right = quiz.items.filter(isRight).length, total = quiz.items.length;
    if (right === total) {
      const first = !st.done[c.id];
      st.done[c.id] = true; save(); renderChrome();
      msg.className = 'quizMsg pass';
      msg.textContent = first ? `全部答對，第 ${c.idx + 1} 章過關！` : '全部答對！';
      btn.textContent = '再練習一次';
      if (first && allDone()) ask('兩部分都過關了', '所有章節的小測驗都完成了，可以參加結業考。', '前往結業考', '先留在這裡').then(y => { if (y) location.hash = 'exam'; });
    } else {
      msg.className = 'quizMsg';
      msg.textContent = `答對 ${right} / ${total} 題。全部答對才算過關，看完解析再試一次。`;
      btn.textContent = '重新作答';
    }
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
      <h2>填寫資料</h2><p class="small">會印在你的列印駕照上，器材長加你進群組時會核對。</p>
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

async function submitExam() {
  const name = $('#fName').value.trim(), sid = $('#fSid').value.trim();
  if (!name || !sid) { await ask('請先填姓名和學號', '姓名和學號會印在列印駕照上。', '好', ''); (name ? $('#fSid') : $('#fName')).focus(); return; }
  const miss = exam.items.filter(it => !answered(it)).length;
  if (miss && !(await ask('還有題目沒作答', `還有 ${miss} 題沒選答案，沒作答的算錯。確定要交卷嗎？`, '交卷', '回去作答'))) return;
  const items = exam.items, right = items.filter(isRight).length;
  const score = Math.round(right / items.length * 100);
  const byPart = pid => { const xs = items.filter(it => partOfQ(it.q) === pid); return [xs.filter(isRight).length, xs.length]; };
  st.tries = (st.tries || 0) + 1;
  if (score >= CFG.passScore) {
    const date = today();
    let h = 0; for (const ch of name + sid + date + score) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    st.pass = { name, sid, dept: $('#fDept').value.trim(), score, date, code: `PL-${date.replace(/-/g, '').slice(2)}-${h.toString(36).toUpperCase().slice(-4).padStart(4, '0')}` };
    save(); exam = null; renderChrome();
    location.hash = 'license';
    return;
  }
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

function renderLicense() {
  const v = $('#license'), P = st.pass;
  if (!P) { location.replace('#exam'); return; }
  const SW = CFG.software || {}, os = [['win', 'Windows'], ['mac', 'Mac']];
  const has = os.filter(([k]) => SW[k]), miss = os.filter(([k]) => !SW[k]).map(([, n]) => n);
  const sw = (has.length ? `<div class="row">${has.map(([k, n]) => `<a class="btn" href="${esc(SW[k])}" target="_blank" rel="noopener">下載 ${n} 版</a>`).join('')}</div>` : '')
    + (miss.length ? `<p>${miss.join('、')} 版安裝檔請在 LINE 群組向器材長索取。</p>` : '')
    + (SW.win ? `<p class="small">Windows 安裝時，「發行者」應顯示 PHROZEN TECH CO., LTD.；不是的話先不要安裝，並告訴器材長。</p>` : '');
  v.innerHTML = `<section class="chHead"><div class="wrap"><div class="crumb"><a href="#home">學習地圖</a> · 我的駕照</div><h1>恭喜，你拿到列印駕照了</h1>
      <p>截圖這張駕照，加入 LINE 群組後傳給器材長核對，就可以開始登記使用 Arco。</p></div></section>
    <div class="lic">
      <div class="bigCard">
        <div class="cardTop"><b>列印駕照</b><span>${esc(CFG.club)}</span></div>
        <dl><dt>姓名</dt><dd>${esc(P.name)}</dd><dt>學號</dt><dd>${esc(P.sid)}</dd>${P.dept ? `<dt>系級</dt><dd>${esc(P.dept)}</dd>` : ''}
          <dt>成績</dt><dd>${P.score} 分</dd><dt>發照日期</dt><dd>${esc(P.date)}</dd><dt>證號</dt><dd>${esc(P.code)}</dd><dt>機台</dt><dd>${esc(CFG.machines)}</dd></dl>
        <span class="stamp">結業考通過</span>
      </div>
      <div class="next">
        <section><h3>1. 加入器材組 LINE 群組</h3>
          <p class="small">用手機點按鈕；用電腦的話，掃下面的 QR Code。</p>
          <div class="row"><a class="btn" href="${esc(CFG.lineUrl)}" target="_blank" rel="noopener">加入 LINE 群組</a><button class="btn ghost" id="copyLine" type="button">複製連結</button></div>
          <div class="qr" id="qr" aria-label="LINE 群組 QR Code"></div>
          <p class="small" id="copyMsg" aria-live="polite"></p>
        </section>
        <section><h3>2. 取得切片軟體</h3>${sw}
          <p class="small">安裝和基本操作請看第二部分第 5 章的官方教學影片。</p><a href="#c-a5">複習：切片：用 PhrozenOrca 準備檔案</a></section>
        <section><h3>3. 開始使用前</h3><p>在群組登記使用時間，遵守<a href="#c-a8">系學會使用規範</a>。</p></section>
      </div>
    </div>`;
  $('#copyLine').onclick = () => {
    const done = t => { $('#copyMsg').textContent = t; };
    (navigator.clipboard ? navigator.clipboard.writeText(CFG.lineUrl) : Promise.reject()).then(() => done('已複製群組連結。'), () => done('無法自動複製，連結：' + CFG.lineUrl));
  };
  loadQR().then(() => {
    const q = window.qrcode(0, 'M'); q.addData(CFG.lineUrl); q.make();
    const box = $('#qr'); if (box) box.innerHTML = q.createSvgTag(4, 2);
  }).catch(() => { const box = $('#qr'); if (box) box.remove(); });
}

/* ---------- 路由 ---------- */
// 換頁：舊頁淡出、新頁淡入（支援 View Transitions 的瀏覽器）；其他瀏覽器只做淡入
let booted = false;
function route() {
  if (booted && !reduce && document.startViewTransition) document.startViewTransition(show);
  else show();
  booted = true;
}
function show() {
  const h = location.hash.slice(1) || 'home';
  document.querySelectorAll('main.view').forEach(m => { m.hidden = true; });
  let id = 'home';
  if (h.startsWith('c-') && byId[h.slice(2)]) { id = 'chapter'; renderChapter(byId[h.slice(2)]); document.title = byId[h.slice(2)].title + '｜列印駕照'; }
  else if (h === 'exam') { id = 'exam'; renderExam(); document.title = '結業考｜列印駕照'; }
  else if (h === 'license') { id = 'license'; renderLicense(); document.title = '我的駕照｜列印駕照'; }
  else { renderHome(); document.title = '列印駕照'; }
  const v = $('#' + id);
  v.hidden = false;
  if (booted && !reduce && !document.startViewTransition) { v.classList.remove('enter'); void v.offsetWidth; v.classList.add('enter'); }
  reveal(v);
  renderChrome();
  scrollTo(0, 0);
}

$('#resetBtn').addEventListener('click', async () => {
  if (await ask('清除學習進度？', '這台裝置上的章節進度、填寫的資料和駕照紀錄都會刪除。', '清除', '取消')) {
    st = blank(); save(); exam = null; route();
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
}
hot?.ready ? hot.ready(start) : start(hot?.data ?? {});
}
