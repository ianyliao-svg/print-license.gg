/* 介面特效（課程和預約網站共用）
   每一項都能在右上角的「介面設定」開關，設定存在這台裝置的瀏覽器。
   系統設定了「減少動態效果」時，動畫、傾斜、彩帶一律關閉。 */
(function () {
  'use strict';
  const KEY = 'printFx.v1';
  const DEF = { motion: true, tilt: true, three: true, confetti: true, combo: true, toast: true, sound: false };
  const OPTS = [
    ['motion', '動畫效果', '換頁淡入、捲動時淡入、彩虹流動、插畫裡的機台動作'],
    ['tilt', '卡片 3D 傾斜', '滑鼠移到卡片上，卡片會跟著傾斜（只有電腦）'],
    ['three', '3D 立體場景', '實驗室的小遊戲用可以轉動的 3D 模型。手機或電腦跑不順，可以關掉改回平面圖'],
    ['confetti', '慶祝彩帶', '過關、考到駕照、預約成功時噴彩帶'],
    ['combo', '測驗逐題揭曉', '交卷後一題一題翻開答案，連續答對會累積連擊'],
    ['toast', '徽章通知', '拿到新徽章或升級時，在畫面角落跳出通知'],
    ['sound', '音效', '答對、過關、拿到徽章、預約成功時的短音效']
  ];
  const MOVING = ['motion', 'tilt', 'confetti'];
  const osStill = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover:hover) and (pointer:fine)');
  const root = document.documentElement;
  let S = read();
  function read() {
    try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { return Object.assign({}, DEF); }
  }
  function write() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { } }
  function on(k) {
    if (k === 'motion') return !!S.motion && !osStill.matches;
    if (k === 'tilt') return !!S.tilt && on('motion') && fine.matches;
    if (k === 'confetti') return !!S.confetti && on('motion');
    return !!S[k];
  }
  const subs = [];
  function apply() {
    root.classList.toggle('fx-still', !on('motion'));
    root.classList.toggle('fx-noTilt', !on('tilt'));
    if (!on('tilt') && cur) { untilt(cur); cur = null; }
    if (!on('confetti')) document.querySelectorAll('.confetti').forEach(c => c.remove());
    stillImgs();
    syncPanel();
    subs.forEach(f => { try { f(); } catch (e) { } });
  }
  function set(k, v) { S[k] = !!v; write(); apply(); }

  // <img data-fx-still> 的 SVG 插畫：動畫關掉時換成靜止版（內嵌的 SVG 動畫無法從外面停）
  const stillUrl = {};
  function stillImgs() {
    document.querySelectorAll('img[data-fx-still]').forEach(async img => {
      const src = img.dataset.src || (img.dataset.src = img.getAttribute('src'));
      if (on('motion')) { if (img.getAttribute('src') !== src) img.src = src; return; }
      try {
        stillUrl[src] = stillUrl[src] || fetch(src).then(r => r.ok ? r.text() : Promise.reject())
          .then(t => URL.createObjectURL(new Blob([t.replace('</style>', '*{animation:none!important}</style>')], { type: 'image/svg+xml' })));
        const u = await stillUrl[src];
        if (!on('motion')) img.src = u;
      } catch (e) { stillUrl[src] = null; }
    });
  }

  /* ---------- 音效：用 Web Audio 即時合成，不需要下載音檔 ---------- */
  let ac = null, out = null;
  function audio() {
    if (!ac) {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!A) return null;
      ac = new A(); out = ac.createGain(); out.gain.value = .7; out.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume().catch(() => { });
    return ac;
  }
  function tone(f, t, dur, type = 'triangle', vol = .1, to = 0) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .03);
  }
  const arp = (t, fs, gap, dur, type, vol) => fs.forEach((f, i) => tone(f, t + i * gap, dur, type, vol));
  const SFX = {
    tap: t => tone(1320, t, .05, 'sine', .05),
    right: t => { tone(660, t, .1); tone(990, t + .07, .16); },
    wrong: t => tone(240, t, .22, 'sawtooth', .04, 150),
    combo: (t, n) => { const f = 523 * Math.pow(2, Math.min(n || 1, 12) / 12); tone(f, t, .09, 'square', .035); tone(f * 1.5, t + .06, .16, 'triangle', .09); },
    pass: t => arp(t, [523, 659, 784, 1047], .09, .3, 'triangle', .1),
    badge: t => arp(t, [784, 988, 1175, 1568], .06, .26, 'sine', .09),
    level: t => { arp(t, [392, 523, 659, 784, 1047], .07, .22, 'square', .035); tone(1568, t + .38, .5, 'sine', .08); },
    book: t => arp(t, [440, 554, 659, 880], .08, .28, 'triangle', .1),
    print: t => arp(t, [880, 660], .1, .12, 'sine', .07),
    beep: t => tone(1760, t, .08, 'square', .03)
  };
  function play(name, arg) {
    if (!on('sound') || !SFX[name]) return;
    const a = audio(); if (!a) return;
    try { SFX[name](a.currentTime + .02, arg); } catch (e) { }
  }
  // 瀏覽器要等使用者點過畫面才允許出聲：第一次點擊時先把音效系統叫醒
  addEventListener('pointerdown', () => { if (on('sound')) audio(); }, { capture: true, passive: true });

  /* ---------- 彩帶：從畫面左下、右下兩側噴出 ---------- */
  function confetti(n = 160) {
    if (!on('confetti')) return;
    document.querySelectorAll('.confetti').forEach(c => c.remove());
    const c = document.createElement('canvas'), x = c.getContext('2d');
    if (!x) return;
    c.className = 'confetti'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
    const dpr = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight, R = Math.random, g = .3;
    c.width = W * dpr; c.height = H * dpr;
    const cols = ['#28d7ff', '#4f74ff', '#9b5cff', '#ff6fcf', '#5ef2d0', '#0a1224', '#b9c8ff'];
    const P = Array.from({ length: n }, (_, i) => {
      const s = i % 2 ? -1 : 1, vy = Math.sqrt(2 * g * H * (.45 + R() * .4)) * 1.1;
      return {
        x: s > 0 ? -10 : W + 10, y: H * (.7 + R() * .2), vx: s * W * (.18 + R() * .42) / (vy / g) * 1.3, vy: -vy,
        w: 7 + R() * 7, h: 9 + R() * 9, r: R() * 6.3, vr: (R() - .5) * .3, t: R() * 6.3, c: cols[i % cols.length], round: R() < .25
      };
    });
    const t0 = performance.now(); let last = t0;
    (function f(now) {
      const dt = Math.min(2.5, (now - last) / 16.7), age = now - t0; last = now;
      x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
      x.globalAlpha = age > 4600 ? Math.max(0, 1 - (age - 4600) / 900) : 1;
      let alive = 0;
      for (const p of P) {
        p.vx *= Math.pow(.985, dt); p.vy = Math.min(p.vy + g * dt, 2.6 + p.w * .12);
        p.t += .1 * dt; p.x += (p.vx + (p.vy > 0 ? Math.sin(p.t) * .9 : 0)) * dt; p.y += p.vy * dt; p.r += p.vr * dt;
        if (p.y > H + 20) continue;
        alive++;
        x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.scale(1, Math.cos(p.t * 1.7)); x.fillStyle = p.c;
        if (p.round) { x.beginPath(); x.arc(0, 0, p.w / 2, 0, 6.3); x.fill(); } else x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        x.restore();
      }
      if (alive && age < 5500 && c.isConnected) requestAnimationFrame(f); else c.remove();
    })(t0);
  }

  /* ---------- 角落通知（徽章、升級） ---------- */
  function notify(title, text = '', icon = '', force = false) {
    if (!force && !on('toast')) return;
    let box = document.querySelector('.fxToasts');
    if (!box) { box = document.createElement('div'); box.className = 'fxToasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.appendChild(box); }
    const el = document.createElement('div');
    el.className = 'fxToast';
    el.innerHTML = (icon ? `<span class="fxToastIcon" aria-hidden="true">${icon}</span>` : '') + `<span><b></b><small></small></span>`;
    el.querySelector('b').textContent = title; el.querySelector('small').textContent = text;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), on('motion') ? 400 : 0); }, 4200);
  }

  /* ---------- 卡片 3D 傾斜：滑鼠在卡片上移動時跟著轉 ---------- */
  const TILT = '.chap, .labCard, .mcard, .kpi, .bookFacts>li, [data-tilt]';
  let cur = null;
  function untilt(el) {
    el.classList.remove('tilt3d');
    ['--tX', '--tY', '--tgx', '--tgy'].forEach(k => el.style.removeProperty(k));
  }
  document.addEventListener('pointermove', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    const el = on('tilt') && e.target.closest ? e.target.closest(TILT) : null;
    if (el !== cur) { if (cur) untilt(cur); cur = el; }
    if (!el) return;
    const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    const k = Math.min(1, 340 / Math.max(r.width, r.height, 1));   // 越大的卡片轉得越少
    el.style.setProperty('--tY', ((px - .5) * 14 * k).toFixed(2) + 'deg');
    el.style.setProperty('--tX', ((.5 - py) * 12 * k).toFixed(2) + 'deg');
    el.style.setProperty('--tgx', (px * 100).toFixed(1) + '%');
    el.style.setProperty('--tgy', (py * 100).toFixed(1) + '%');
    el.classList.add('tilt3d');
  }, { passive: true });
  root.addEventListener('mouseleave', () => { if (cur) { untilt(cur); cur = null; } });
  addEventListener('scroll', () => { if (cur) { untilt(cur); cur = null; } }, { passive: true });

  /* ---------- 介面設定面板 ---------- */
  let btn = null, panel = null;
  const GEAR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="15" cy="7" r="2.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="9" cy="17" r="2.4" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  function build() {
    const nav = document.querySelector('.top nav');
    if (!nav || document.querySelector('.fxBtn')) return;
    btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'fxBtn'; btn.innerHTML = GEAR;
    btn.setAttribute('aria-label', '介面設定'); btn.title = '介面設定';
    btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'fxPanel');
    nav.appendChild(btn);
    panel = document.createElement('div');
    panel.className = 'fxPanel'; panel.id = 'fxPanel'; panel.hidden = true;
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-labelledby', 'fxTitle');
    panel.innerHTML = `<div class="fxHead"><h2 id="fxTitle">介面設定</h2><button type="button" class="fxClose" aria-label="關閉">✕</button></div>
      <p class="fxLead">覺得效果太多就關掉。設定只存在這台裝置，列印駕照和列印預約兩個網站共用。</p>
      <p class="fxOs" hidden>你的系統開了「減少動態效果」，動畫、傾斜和彩帶會一直保持關閉。</p>
      <div class="fxList">${OPTS.map(([k, n, d]) => `<label class="fxRow"><span><b>${n}</b><small>${d}</small></span>
        <input type="checkbox" role="switch" class="fxSw" data-k="${k}"></label>`).join('')}</div>
      <div class="fxFoot"><button type="button" class="btn ghost" data-fx="off">全部關閉</button><button type="button" class="btn ghost" data-fx="def">恢復預設</button></div>`;
    document.body.appendChild(panel);
    btn.addEventListener('click', () => toggle());
    panel.querySelector('.fxClose').addEventListener('click', () => toggle(false));
    panel.addEventListener('change', e => {
      const k = e.target.dataset && e.target.dataset.k; if (!k) return;
      set(k, e.target.checked);
      if (k === 'sound' && e.target.checked) play('right');
    });
    panel.addEventListener('click', e => {
      const a = e.target.closest('[data-fx]'); if (!a) return;
      S = a.dataset.fx === 'off' ? Object.fromEntries(Object.keys(DEF).map(k => [k, false])) : Object.assign({}, DEF);
      write(); apply();
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { toggle(false); btn.focus(); } });
    document.addEventListener('pointerdown', e => {
      if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) toggle(false);
    });
    syncPanel();
  }
  function toggle(open) {
    if (!panel) return;
    open = open === undefined ? panel.hidden : open;
    panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); btn.classList.toggle('on', open);
    if (open) { syncPanel(); panel.querySelector('.fxSw').focus(); }
  }
  function syncPanel() {
    if (!panel) return;
    panel.querySelectorAll('.fxSw').forEach(i => {
      const k = i.dataset.k, locked = MOVING.includes(k) && osStill.matches;
      i.checked = !!S[k] && !locked; i.disabled = locked;
      i.closest('.fxRow').classList.toggle('locked', locked);
    });
    panel.querySelector('.fxOs').hidden = !osStill.matches;
  }

  osStill.addEventListener && osStill.addEventListener('change', apply);
  // 另一個分頁改了設定，這裡跟著更新
  addEventListener('storage', e => { if (e.key === KEY) { S = read(); apply(); } });

  window.FX = { on, set, play, confetti, notify, open: () => toggle(true), onChange: f => subs.push(f) };
  apply();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { build(); apply(); });
  else { build(); apply(); }
})();
