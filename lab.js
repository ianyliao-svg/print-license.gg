/* 互動實驗室（#lab）：可以玩的印表機、參數實驗室、列印醫生、我的成就
   這裡的小遊戲不算成績；徽章、經驗值和進度存在這台裝置的瀏覽器（printLab.v1）。 */
(function () {
  'use strict';
  const LKEY = 'printLab.v1', CKEY = 'printLicense.v1';
  const C = window.COURSE;
  const CH = C.parts.flatMap(p => p.chapters.map((c, i) => Object.assign({}, c, { part: p, idx: i })));
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fx = (m, ...a) => window.FX && FX[m] ? FX[m](...a) : undefined;
  const still = () => window.FX ? !FX.on('motion') : matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const readJ = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch (e) { return null; } };

  /* ---------- 進度、徽章、等級 ---------- */
  const blank = () => ({ v: 1, badges: {}, seen: [], hunt: 0, prints: 0, rainbow: false, shelf: [], missions: {}, doctor: 0, combo: 0, perfect: false, lvl: 0 });
  const firstRun = !readJ(LKEY);
  let G = Object.assign(blank(), readJ(LKEY) || {});
  const save = () => { try { localStorage.setItem(LKEY, JSON.stringify(G)); } catch (e) { } };
  const course = () => Object.assign({ done: {}, pass: null }, readJ(CKEY) || {});

  const PARTS = [
    { n: '料盤', d: '線材捲在料盤上，掛在機台上方的料架。用完把線頭卡進料盤邊緣的小孔，再收進密封袋。', at: [226, 58], area: '<circle cx="226" cy="58" r="50"/>' },
    { n: '導料管', d: '白色細管。線材從上方順著往下，從這裡進入工具頭。', at: [281, 157], area: '<circle cx="281" cy="157" r="24"/>' },
    { n: '工具頭', d: '裡面有擠出機、熱端和噴嘴，前面是冷卻風扇，旁邊有切料開關。噴嘴超過 200°C，不要摸。', at: [326, 276], area: '<rect x="280" y="220" width="100" height="108" rx="14"/>' },
    { n: '橫樑', d: '工具頭沿著橫樑左右移動，整根橫樑也會上下移動。列印中不要伸手進去。', at: [214, 257], area: '<rect x="176" y="240" width="104" height="34" rx="8"/>' },
    { n: '拖鏈', d: '保護工具頭的線路，跟著工具頭移動。', at: [421, 203], area: '<circle cx="423" cy="200" r="26"/>' },
    { n: '列印平台（熱床）', d: '黑色紋理平台，會加熱到 50–60°C。不要用手摸列印區，手上的油脂會讓第一層黏不住。', at: [420, 432], area: '<path d="M200 404h270l-32 54H170z"/>' },
    { n: '高溫警示貼紙', d: '黃色三角形，提醒平台和噴頭是高溫表面，冷卻前不要碰。', at: [458, 492], area: '<circle cx="442" cy="499" r="26"/>' },
    { n: '觸控螢幕', d: '所有操作都在這裡：首頁、列印、工具、設定、資訊。發現問題就在這裡按停止。', at: [372, 506], area: '<rect x="248" y="492" width="136" height="80" rx="10"/>' },
    { n: 'USB 插孔', d: '在底座左側。切好的 G-code 用 USB 隨身碟從這裡讀進機台。', at: [113, 498], area: '<rect x="92" y="490" width="44" height="42" rx="8"/>' }
  ];
  const MISSIONS = [
    { id: 'rush', name: '趕作業', goal: '明天早上就要交：70 分鐘內印完，表面品質至少 60，懸空的地方不能塌。',
      hint: '層高加大、速度調快一點，但右邊的懸臂一定要加支撐。',
      ck: r => [[r.time <= 70, `時間 70 分鐘內（現在 ${Math.round(r.time)} 分鐘）`], [r.quality >= 60, `表面品質至少 60（現在 ${r.quality}）`], [!r.droop, '懸臂沒有下垂']] },
    { id: 'hook', name: '耐用掛勾', goal: '要掛重物的掛勾：強度至少 80，用料不超過 32 g。',
      hint: '強度主要來自牆。比起把填充拉到 100%，多加幾圈牆更有效率、更省料。',
      ck: r => [[r.strength >= 80, `強度至少 80（現在 ${r.strength}）`], [r.grams <= 32, `用料 32 g 以內（現在 ${r.grams.toFixed(1)} g）`]] },
    { id: 'show', name: '評圖展示品', goal: '要放上評圖桌的模型：表面品質至少 85，不能有拉絲，懸空的地方不能塌。',
      hint: '層高調小、溫度不要太高，再加上支撐。',
      ck: r => [[r.quality >= 85, `表面品質至少 85（現在 ${r.quality}）`], [!r.strings, '沒有拉絲'], [!r.droop, '懸臂沒有下垂']] }
  ];
  function stats() {
    const s = course(), done = s.done || {};
    return {
      n: CH.filter(c => done[c.id]).length,
      p1: C.parts[0].chapters.every(c => done[c.id]),
      p2: C.parts[1].chapters.every(c => done[c.id]),
      pass: !!s.pass, s
    };
  }
  const BADGES = [
    { id: 'start', ch: '起', name: '起步', how: '第一次通過章節小測驗', ok: s => s.n >= 1 },
    { id: 'base', ch: '基', name: '基礎畢業', how: '第一部分 9 章全部過關', ok: s => s.p1 },
    { id: 'arco', ch: '機', name: 'Arco 上手', how: '第二部分 8 章全部過關', ok: s => s.p2 },
    { id: 'perfect', ch: '全', name: '一次全對', how: '某一章第一次交卷就全部答對', ok: () => G.perfect },
    { id: 'combo', ch: '連', name: '連擊高手', how: '小測驗連續答對 5 題', ok: () => G.combo >= 5 },
    { id: 'license', ch: '照', name: '列印駕照', how: '通過結業考', ok: s => s.pass },
    { id: 'parts', ch: '探', name: '零件偵探', how: '完成「可以玩的印表機」的找零件挑戰', ok: () => G.hunt > 0 },
    { id: 'print', ch: '印', name: '第一次列印', how: '在「可以玩的印表機」印完一個花瓶', ok: () => G.prints >= 1 },
    { id: 'rainbow', ch: '彩', name: '彩虹花瓶', how: '列印中換色，印出 3 種顏色以上的花瓶', ok: () => G.rainbow },
    { id: 'params', ch: '參', name: '參數大師', how: '完成參數實驗室的 3 個任務', ok: () => MISSIONS.every(m => G.missions[m.id]) },
    { id: 'doctor', ch: '醫', name: '列印醫生', how: '列印醫生拿到 15 分以上（滿分 18）', ok: () => G.doctor >= 15 },
    { id: 'all', ch: '霸', name: '全制霸', how: '拿到其他 11 個徽章', ok: () => BADGES.every(b => b.id === 'all' || G.badges[b.id]) }
  ];
  const LEVELS = [[0, '新手'], [200, '見習生'], [500, '進料學徒'], [900, '切片好手'], [1400, '調校師'], [2000, '列印達人'], [2700, '列印大師']];
  const XP = { ch: 100, pass: 500, badge: 60 };
  const xpOf = s => s.n * XP.ch + (s.pass ? XP.pass : 0) + Object.keys(G.badges).length * XP.badge;
  const levelOf = xp => { let i = 0; while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1][0]) i++; return i; };

  // 檢查有沒有新徽章、有沒有升級；有的話跳通知、播音效
  function sync(quiet) {
    const s = stats(), got = [];
    BADGES.forEach(b => { if (!G.badges[b.id] && b.ok(s)) { G.badges[b.id] = today(); got.push(b); } });
    const xp = xpOf(s), lv = levelOf(xp), prev = G.lvl || 0;
    G.lvl = lv; save();
    if (quiet) return got;
    got.forEach((b, i) => setTimeout(() => { fx('notify', '拿到徽章：' + b.name, b.how, badgeSVG(b, true, 38)); fx('play', 'badge'); }, 300 + i * 900));
    if (lv > prev) setTimeout(() => { fx('notify', `升級！Lv.${lv + 1} ${LEVELS[lv][1]}`, `經驗值 ${xp} XP`, lvIcon(lv)); fx('play', 'level'); }, 300 + got.length * 900);
    return got;
  }

  /* ---------- 共用圖形 ---------- */
  const HOLO = '<stop offset="0" stop-color="#28d7ff"/><stop offset=".35" stop-color="#4f74ff"/><stop offset=".65" stop-color="#9b5cff"/><stop offset="1" stop-color="#ff6fcf"/>';
  function defs() {
    if ($('#labDefs')) return;
    const d = document.createElement('div');
    d.innerHTML = `<svg id="labDefs" width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
      <linearGradient id="labHolo" x1="0" y1="0" x2="1" y2="1">${HOLO}</linearGradient>
      <linearGradient id="dcPrint" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#36c4f5"/><stop offset=".4" stop-color="#4f74ff"/><stop offset=".75" stop-color="#8b4cf0"/><stop offset="1" stop-color="#c43fb0"/></linearGradient>
      <pattern id="dcLayers" width="8" height="5" patternUnits="userSpaceOnUse"><path d="M0 4.5H8" stroke="#0a1224" stroke-opacity=".22" stroke-width="1"/></pattern>
      <pattern id="dcGrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="#cdd8ea" stroke-width="1"/></pattern>
      <pattern id="dcTex" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#252a38"/><circle cx="1.5" cy="1.5" r=".8" fill="#343b50"/><circle cx="4.5" cy="4.2" r=".7" fill="#2e3446"/></pattern>
    </defs></svg>`;
    document.body.appendChild(d.firstChild);
  }
  function badgeSVG(b, got, size = 64) {
    return `<svg class="bdg${got ? ' got' : ''}" viewBox="0 0 64 72" width="${size}" height="${Math.round(size * 72 / 64)}" aria-hidden="true">
      <path d="M32 3 60 19v34L32 69 4 53V19z" fill="${got ? 'url(#labHolo)' : '#e6ebf3'}" stroke="${got ? '#0a1224' : '#b7c1d1'}" stroke-width="${got ? 0 : 2}" ${got ? '' : 'stroke-dasharray="4 4"'}/>
      <path d="M32 10 54 23v26L32 62 10 49V23z" fill="none" stroke="${got ? '#ffffffa6' : '#d3dbe7'}" stroke-width="2"/>
      <text x="32" y="45" text-anchor="middle" font-size="25" font-weight="900" fill="${got ? '#fff' : '#9aa6b8'}" font-family="'Noto Sans TC',sans-serif">${b.ch}</text></svg>`;
  }
  const lvIcon = lv => `<svg class="bdg got" viewBox="0 0 64 72" width="38" height="43" aria-hidden="true"><path d="M32 3 60 19v34L32 69 4 53V19z" fill="url(#labHolo)"/><text x="32" y="30" text-anchor="middle" font-size="12" font-weight="700" fill="#fff" font-family="'Space Grotesk',sans-serif">Lv</text><text x="32" y="52" text-anchor="middle" font-size="24" font-weight="700" fill="#fff" font-family="'Space Grotesk',sans-serif">${lv + 1}</text></svg>`;
  const head = (title, lead, sub = true) => `<section class="chHead labHead"><div class="wrap">
    <div class="crumb"><a href="#home">學習地圖</a> · ${sub ? '<a href="#lab">互動實驗室</a> · ' : ''}${esc(title)}</div>
    <h1>${esc(title)}</h1><p>${lead}</p></div></section>`;
  function lvlStrip() {
    const s = stats(), xp = xpOf(s), lv = levelOf(xp), nx = LEVELS[lv + 1];
    const pct = nx ? (xp - LEVELS[lv][0]) / (nx[0] - LEVELS[lv][0]) * 100 : 100;
    return `<a class="lvl" href="#lab-me">${lvIcon(lv)}<span class="lvlTxt"><b>Lv.${lv + 1} ${LEVELS[lv][1]}</b>
      <small>${xp} XP${nx ? ` · 再 ${nx[0] - xp} XP 升到「${nx[1]}」` : ' · 已經是最高等級'}</small></span>
      <span class="lvlBar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span>
      <span class="lvlN">徽章 <b>${Object.keys(G.badges).length}</b> / ${BADGES.length}</span></a>`;
  }

  /* ---------- 頁面 ---------- */
  let stops = [];
  const onLeave = f => stops.push(f);
  function leave() { stops.forEach(f => { try { f(); } catch (e) { } }); stops = []; }

  // 3D 場景（lab3d.js + vendor/three.lab.js）：瀏覽器支援 WebGL2、介面設定沒關掉才用；
  // 載入失敗或太久，就留在原本的平面圖。
  let gl2 = null;
  const canGL = () => {
    if (gl2 === null) { try { const c = document.createElement('canvas'); gl2 = !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch (e) { gl2 = false; } }
    return gl2;
  };
  const want3d = () => (window.FX ? FX.on('three') : true) && canGL();
  let mod3d = null;
  const load3d = () => mod3d || (mod3d = import('./lab3d.js').catch(e => { mod3d = null; throw e; }));
  function mount3d(host, make, ready) {
    if (!want3d()) return;
    let gone = false;
    host.classList.add('v3wait');
    const timer = setTimeout(() => { gone = true; host.classList.remove('v3wait'); }, 9000);
    onLeave(() => { gone = true; clearTimeout(timer); });
    load3d().then(m => {
      if (gone) return;
      clearTimeout(timer);
      const v = make(m);
      onLeave(() => v.dispose());
      host.classList.remove('v3wait'); host.classList.add('is3d');
      ready(v);
    }).catch(e => {
      clearTimeout(timer); host.classList.remove('v3wait');
      if (window.console) console.warn('3D 場景載入失敗，改用平面圖', e);
    });
  }
  const PAGES = {};

  // 實驗室首頁
  const ICON = {
    printer: `<svg viewBox="0 0 120 96" aria-hidden="true"><rect x="18" y="12" width="8" height="66" fill="#171b26"/><rect x="94" y="12" width="8" height="66" fill="#171b26"/><rect x="18" y="12" width="84" height="8" fill="#171b26"/><rect x="26" y="34" width="68" height="7" fill="#1e2230"/><rect x="50" y="28" width="20" height="22" rx="3" fill="#12151e"/><path d="M57 50h6l-2 5h-2z" fill="#b9c4d6"/><path d="M48 78c-2-6-2-11 1-16 3-5 3-8 3-12h16c0 4 0 7 3 12 3 5 3 10 1 16z" fill="url(#dcPrint)"/><rect x="12" y="78" width="96" height="12" rx="3" fill="#171b26"/><rect x="50" y="81" width="20" height="6" rx="1.5" fill="#4f74ff"/></svg>`,
    params: `<svg viewBox="0 0 120 96" aria-hidden="true"><g stroke-linecap="round"><path d="M18 24h84M18 48h84M18 72h84" stroke="#cdd6e6" stroke-width="7"/><path d="M18 24h50M18 48h26M18 72h68" stroke="url(#labHolo)" stroke-width="7"/></g><g fill="#fff" stroke="#3048e8" stroke-width="3"><circle cx="68" cy="24" r="8"/><circle cx="44" cy="48" r="8"/><circle cx="86" cy="72" r="8"/></g></svg>`,
    doctor: `<svg viewBox="0 0 120 96" aria-hidden="true"><path d="M20 84h56" stroke="#171b26" stroke-width="6" stroke-linecap="round"/><path d="M28 81V40h14v14h12V24h14v57z" fill="url(#dcPrint)"/><path d="M54 40l6 6-4 4 6 5" fill="none" stroke="#fff" stroke-width="2"/><circle cx="82" cy="44" r="18" fill="#ffffffb3" stroke="#0a1224" stroke-width="5"/><path d="M95 57l14 14" stroke="#0a1224" stroke-width="8" stroke-linecap="round"/></svg>`,
    me: `<svg viewBox="0 0 120 96" aria-hidden="true"><path d="M60 6 96 27v42L60 90 24 69V27z" fill="url(#labHolo)"/><path d="M60 16 87 32v32L60 80 33 64V32z" fill="none" stroke="#ffffffa6" stroke-width="3"/><path d="m60 30 6 13 14 1-11 9 4 14-13-8-13 8 4-14-11-9 14-1z" fill="#fff"/></svg>`
  };
  PAGES.hub = el => {
    const nm = MISSIONS.filter(m => G.missions[m.id]).length;
    const cards = [
      ['printer', '可以玩的印表機', '點機台上的零件看名稱、玩找零件挑戰，再按下列印，看花瓶一層一層長出來，中途還能換色。', `認識 ${G.seen.length} / ${PARTS.length} 個零件 · 印了 ${G.prints} 個`],
      ['params', '參數實驗室', '拉桿調層高、牆數、填充、溫度和速度，馬上看到時間、強度和外觀怎麼變。', `任務 ${nm} / ${MISSIONS.length}`],
      ['doctor', '列印醫生', '看失敗的成品：點出哪裡出錯、說出它叫什麼、選出該怎麼處理。', G.doctor ? `最佳 ${G.doctor} / 18 分` : '還沒看過診'],
      ['me', '我的成就', '等級、經驗值、12 個徽章，還有 17 章的闖關地圖。', `${Object.keys(G.badges).length} / ${BADGES.length} 個徽章`]
    ];
    el.innerHTML = head('互動實驗室', '動手玩比看說明更好記。每個小遊戲都對應課程裡的一章，玩完會拿到徽章和經驗值。', false)
      + `<div class="labWrap">${lvlStrip()}
      <ul class="labGrid">${cards.map(([id, t, d, m]) => `<li><a class="labCard" href="#lab-${id}"><span class="labPic">${ICON[id]}</span>
        <span class="labTxt"><h2>${t}</h2><p>${d}</p><span class="labMeta">${m}</span></span></a></li>`).join('')}</ul>
      <p class="labNote">實驗室的小遊戲不算成績，也不影響結業考。徽章和進度只存在這台裝置。小遊戲是可以拖曳轉動的 3D 模型；覺得特效太多或手機跑不順，可以按右上角的 <b>介面設定</b> 關掉。</p></div>`;
    return '互動實驗室';
  };

  /* ---------- 可以玩的印表機 ---------- */
  const COLORS = [['冰藍', '#28d7ff'], ['電光藍', '#4f74ff'], ['紫', '#9b5cff'], ['粉紅', '#ff6fcf'], ['薄荷', '#5ef2d0'], ['白', '#eef2f8'], ['黑', '#2a3040']];
  const VASE = 'M287 452c-6-14-8-30-2-46 7-18 12-30 10-48l-1-8h62l-1 8c-2 18 3 30 10 48 6 16 4 32-2 46z';
  const L = 48, LH = 102 / L;   // 48 層，每層 2.125 單位高
  function printerSVG() {
    return `<svg class="lpSvg" viewBox="0 0 640 632" role="group" aria-label="可以互動的 3D 印表機">
  <defs>
    <pattern id="lpGrid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#cdd8ea" stroke-width="1"/></pattern>
    <linearGradient id="lpScreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#36b4ff"/><stop offset=".6" stop-color="#3f5cf0"/><stop offset="1" stop-color="#7a45ea"/></linearGradient>
    <linearGradient id="lpShade" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".72" stop-color="#0a1224" stop-opacity="0"/><stop offset="1" stop-color="#0a1224" stop-opacity=".38"/></linearGradient>
    <radialGradient id="lpBlobA"><stop offset="0" stop-color="#cbb8ff" stop-opacity=".75"/><stop offset="1" stop-color="#cbb8ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="lpBlobB"><stop offset="0" stop-color="#9fe6ff" stop-opacity=".7"/><stop offset="1" stop-color="#9fe6ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="lpGlowG"><stop offset="0" stop-color="#ffd27a" stop-opacity=".95"/><stop offset=".5" stop-color="#ff6fcf" stop-opacity=".5"/><stop offset="1" stop-color="#4f74ff" stop-opacity="0"/></radialGradient>
    <radialGradient id="lpShadow"><stop offset="0" stop-color="#1c2a6b" stop-opacity=".24"/><stop offset="1" stop-color="#1c2a6b" stop-opacity="0"/></radialGradient>
    <clipPath id="lpVaseClip"><path d="${VASE}"/></clipPath>
    <clipPath id="lpReveal"><rect id="lpRevealRect" x="260" y="452" width="130" height="0"/></clipPath>
  </defs>
  <rect x="20" y="4" width="600" height="624" rx="28" fill="#eef3fa"/>
  <rect x="20" y="4" width="600" height="624" rx="28" fill="url(#lpGrid)" opacity=".7"/>
  <circle cx="500" cy="170" r="118" fill="url(#lpBlobA)"/>
  <circle cx="180" cy="440" r="140" fill="url(#lpBlobB)"/>
  <g font-family="system-ui,'Noto Sans TC',sans-serif"><text x="596" y="40" font-size="14" fill="#5d6a80" text-anchor="end">列印尺寸</text>
  <text x="596" y="62" font-size="15" font-weight="700" fill="#1c2a44" text-anchor="end">300 × 300 × 300 mm</text></g>
  <path d="M474 74h122" stroke="url(#labHolo)" stroke-width="3"/>
  <ellipse cx="320" cy="586" rx="250" ry="22" fill="url(#lpShadow)"/>
  <path d="M226 96v-14" stroke="#171b26" stroke-width="8" stroke-linecap="round"/>
  <g id="lpSpool"><circle cx="226" cy="58" r="44" fill="#171b26"/><circle id="lpSpoolRing" cx="226" cy="58" r="37" fill="#4f74ff"/>
    <circle cx="226" cy="58" r="37" fill="none" stroke="#ffffff73" stroke-width="2" stroke-dasharray="2 4"/><circle cx="226" cy="58" r="16" fill="#171b26"/><circle cx="226" cy="58" r="6" fill="#eef3fa"/>
    <g fill="#eef3fa" opacity=".9"><circle cx="226" cy="30" r="3.5"/><circle cx="250" cy="72" r="3.5"/><circle cx="202" cy="72" r="3.5"/></g></g>
  <path d="M490 104l14-10v344l-14 10z" fill="#0b0d14"/><path d="M150 104h340l14-10H164z" fill="#262c3b"/>
  <rect x="150" y="104" width="24" height="344" fill="#171b26"/><rect x="466" y="104" width="24" height="344" fill="#171b26"/><rect x="150" y="104" width="340" height="24" fill="#171b26"/>
  <path d="M174 128h292" stroke="#353c50" stroke-width="2"/><path d="M162 112v330M478 112v330" stroke="#303750" stroke-width="2"/>
  <path id="lpTubeA" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path id="lpTubeB" fill="none" stroke="#4f74ff" stroke-width="3" stroke-linecap="round"/>
  <path id="lpChainA" fill="none" stroke="#171b26" stroke-width="14"/><path id="lpChainB" fill="none" stroke="#384056" stroke-width="10" stroke-dasharray="7 4"/>
  <path d="M206 410h258l-28 44H176z" fill="#121520"/><path d="M210 412h250l-24 38H182z" fill="url(#dcTex)"/>
  <g id="lpPurge"></g>
  <g clip-path="url(#lpVaseClip)"><g clip-path="url(#lpReveal)"><g id="lpBands"></g>
    <rect x="270" y="340" width="110" height="120" fill="url(#lpShade)"/>
    <path d="M270 356h110M270 362h110M270 368h110M270 374h110M270 380h110M270 386h110M270 392h110M270 398h110M270 404h110M270 410h110M270 416h110M270 422h110M270 428h110M270 434h110M270 440h110M270 446h110" stroke="#1c2a6b" stroke-width="1" opacity=".28"/></g></g>
  <g id="lpRim" opacity="0"><ellipse id="lpRimA" cx="324" cy="350" rx="31" ry="6" fill="#a8dcff"/><ellipse cx="324" cy="350" rx="23" ry="3.5" fill="#1c2a6b" opacity=".75"/></g>
  <g id="lpZ"><rect x="174" y="244" width="292" height="26" fill="#1e2230"/><rect x="174" y="250" width="292" height="7" fill="#3a4c86"/><path d="M174 266h292" stroke="#353c50" stroke-width="2"/>
    <g id="lpHead"><rect x="286" y="226" width="80" height="94" rx="10" fill="#12151e"/><rect x="286" y="226" width="80" height="16" rx="8" fill="#232838"/>
      <circle cx="326" cy="276" r="25" fill="#07080d"/><circle cx="326" cy="276" r="25" fill="none" stroke="#353c50" stroke-width="2"/>
      <g id="lpFan" stroke="#2c3245" stroke-width="3"><path d="M307 276h38M326 257v38M313 263l26 26M339 263l-26 26"/></g>
      <circle cx="326" cy="276" r="7" fill="#232838"/><rect id="lpLed" x="366" y="262" width="9" height="20" rx="3" fill="#28d7ff"/>
      <path d="M318 320h16l-5 14h-6z" fill="#b9c4d6"/>
      <ellipse id="lpGlow" cx="326" cy="340" rx="22" ry="10" fill="url(#lpGlowG)" opacity="0"/></g></g>
  <path d="M136 454h368l-16 22H120z" fill="#262c3b"/><path d="M504 454v108l-16 22V476z" fill="#0b0d14"/>
  <rect x="120" y="476" width="368" height="108" rx="6" fill="#171b26"/><path d="M126 482h356" stroke="#343b4f" stroke-width="2"/>
  <rect x="250" y="494" width="132" height="76" rx="8" fill="#07080d"/><rect x="256" y="500" width="120" height="64" rx="4" fill="url(#lpScreen)"/>
  <g fill="#dbe8ff"><rect x="262" y="506" width="12" height="52" rx="3" opacity=".35"/><circle cx="268" cy="514" r="3"/><circle cx="268" cy="526" r="3"/><circle cx="268" cy="538" r="3"/><circle cx="268" cy="550" r="3"/></g>
  <text id="lpScr1" x="325" y="521" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="system-ui,'Noto Sans TC',sans-serif">就緒</text>
  <text id="lpScr2" x="325" y="538" text-anchor="middle" font-size="10" fill="#e6eeff" font-family="system-ui,'Noto Sans TC',sans-serif">噴頭 25° 熱床 25°</text>
  <rect x="282" y="550" width="86" height="6" rx="3" fill="#fff" opacity=".35"/><rect id="lpBar" x="282" y="550" width="0" height="6" rx="3" fill="#fff"/>
  <rect x="104" y="512" width="22" height="12" rx="3" fill="#4f74ff"/>
  <path d="M434 492l10 17h-20z" fill="#f2c200" stroke="#171b26" stroke-width="1.5" stroke-linejoin="round"/>
  <rect x="452" y="560" width="26" height="6" rx="3" fill="#353c50"/>
  <rect x="136" y="584" width="40" height="10" rx="3" fill="#0b0d14"/><rect x="432" y="584" width="40" height="10" rx="3" fill="#0b0d14"/>
  <g id="lpHots">${PARTS.map((p, i) => `<g class="lpHot" data-i="${i}" tabindex="0" role="button" aria-label="${esc(p.n)}">
    <g class="lpArea">${p.area}</g><circle class="lpRing" cx="${p.at[0]}" cy="${p.at[1]}" r="9"/><circle class="lpDot" cx="${p.at[0]}" cy="${p.at[1]}" r="8"/></g>`).join('')}</g>
</svg>`;
  }
  const vaseMini = (bands, i) => `<svg viewBox="278 344 94 112" width="46" height="55" aria-hidden="true"><defs><clipPath id="lpMini${i}"><path d="${VASE}"/></clipPath></defs>
    <g clip-path="url(#lpMini${i})">${bands.map(([f, c], k) => { const t = k + 1 < bands.length ? bands[k + 1][0] : L; return `<rect x="270" y="${(452 - t * LH).toFixed(1)}" width="110" height="${((t - f) * LH + .6).toFixed(1)}" fill="${c}"/>`; }).join('')}
    <rect x="270" y="340" width="110" height="120" fill="url(#lpShade)"/></g></svg>`;

  PAGES.printer = el => {
    el.innerHTML = head('可以玩的印表機', '這台是照系上 Arco 做的示意模型。先認識零件，再挑戰找零件，最後按下列印。')
      + `<div class="labWrap lpWrap"><div class="lpStage" id="lpStage">${printerSVG()}</div>
      <div class="lpPanel">
        <div class="seg" role="group" aria-label="模式"><button type="button" data-m="explore" aria-pressed="true">認識零件</button><button type="button" data-m="hunt" aria-pressed="false">找零件挑戰</button><button type="button" data-m="print" aria-pressed="false">試印一個</button></div>
        <section class="lpPane" data-pane="explore">
          <p class="lpHint">點機台上發亮的圓點，看看每個零件叫什麼、要注意什麼。也可以點下面的名稱。</p>
          <div class="lpInfo" id="lpInfo" aria-live="polite"><b>還沒選零件</b><p>先點一個圓點試試看。</p></div>
          <p class="lpFound" id="lpFound"></p>
          <div class="chips" id="lpChips">${PARTS.map((p, i) => `<button type="button" class="chip" data-i="${i}">${esc(p.n)}</button>`).join('')}</div>
        </section>
        <section class="lpPane" data-pane="hunt" hidden>
          <p class="lpHint">畫面會出一個零件名稱，在機台上點出它在哪裡。越快越好，點錯會記下來。</p>
          <div class="huntBox" id="huntBox" aria-live="polite"></div>
          <div class="row"><button class="btn" type="button" id="huntGo">開始挑戰</button></div>
        </section>
        <section class="lpPane" data-pane="print" hidden>
          <p class="lpHint">先選線材顏色，再按開始列印。列印中換顏色試試看：機台會先停下來，把舊線材擠乾淨。還沒開始前，滑鼠移到機台上可以移動噴頭。</p>
          <fieldset class="swatches"><legend>線材顏色</legend>${COLORS.map(([n, c], i) => `<label class="sw" title="${n}"><input type="radio" name="lpCol" value="${c}" ${i === 1 ? 'checked' : ''}><span style="--c:${c}"></span><small>${n}</small></label>`).join('')}</fieldset>
          <ol class="lpSteps" id="lpSteps"><li data-s="home">歸位</li><li data-s="heat">加熱噴頭和熱床</li><li data-s="print">一層一層列印</li><li data-s="done">完成，等平台降溫</li></ol>
          <p class="lpMsg" id="lpMsg" aria-live="polite"></p>
          <div class="row"><button class="btn" type="button" id="lpGo">開始列印</button><button class="btn ghost" type="button" id="lpStop" hidden>停止列印</button></div>
          <div class="shelf" id="lpShelf"></div>
        </section>
      </div></div>`;
    const svg = $('.lpSvg', el), Z = $('#lpZ', svg), H = $('#lpHead', svg), stage = $('#lpStage', el);
    let v3 = null;   // 3D 印表機（載入好之前、或用平面圖時是 null）
    const S = { mode: 'explore', phase: 'idle', dx: 0, dy: 0, tdx: 0, tdy: 0, layer: 0, lt: 0, t: 0, temp: 25, bed: 25, color: '#4f74ff', bands: [], spool: 0, fan: 0, swapT: 0, next: null, stopT: 0 };
    const pt = e => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
    // 模式切換
    const setMode = m => {
      if (S.phase !== 'idle' && S.phase !== 'done' && m !== 'print') return;
      S.mode = m;
      $$('.seg button', el).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === m)));
      $$('.lpPane', el).forEach(p => { p.hidden = p.dataset.pane !== m; });
      $('#lpHots', svg).style.display = m === 'print' ? 'none' : '';
      stage.classList.toggle('hunting', m === 'hunt');
      if (m !== 'print') { S.tdx = 0; S.tdy = 0; if (S.phase === 'done') clearPrint(); }
      if (m !== 'hunt') endHunt(false);
      tip(null); $$('.lpHot', stage).forEach(h => h.classList.remove('on'));
      if (v3) v3.setMode(m);
      fx('play', 'tap');
    };
    $('.seg', el).onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
    // 認識零件
    // 選到的零件旁邊直接標出名稱（手機上說明框在下面，看圖就知道點到什麼）
    const tip = i => {
      $$('.lpTip', svg).forEach(t => t.parentNode.removeChild(t));
      if (i == null) return;
      const [x, y] = PARTS[i].at, n = PARTS[i].n, w = [...n].reduce((a, c) => a + (/[ -~]/.test(c) ? 13 : 24), 0) + 28;
      const cx = clamp(x, 30 + w / 2, 610 - w / 2), ty = y < 60 ? y + 26 : y - 58;
      $('#lpHots', svg).insertAdjacentHTML('beforeend', `<g class="lpTip" aria-hidden="true"><rect x="${cx - w / 2}" y="${ty}" width="${w}" height="36" rx="10"/><text x="${cx}" y="${ty + 25}" text-anchor="middle">${esc(n)}</text></g>`);
    };
    const foundTxt = () => { $('#lpFound', el).textContent = `已經認識 ${G.seen.length} / ${PARTS.length} 個零件`; };
    const select = i => {
      $$('.lpHot', stage).forEach(h => h.classList.toggle('on', +h.dataset.i === i));
      $$('#lpChips .chip', el).forEach(b => b.classList.toggle('on', +b.dataset.i === i));
      $('#lpInfo', el).innerHTML = `<b>${esc(PARTS[i].n)}</b><p>${esc(PARTS[i].d)}</p>`;
      tip(i); if (v3) v3.select(i);
      if (!G.seen.includes(i)) { G.seen.push(i); save(); }
      $$('.lpHot', stage).forEach(h => h.classList.toggle('seen', G.seen.includes(+h.dataset.i)));
      foundTxt();
      fx('play', 'tap');
    };
    foundTxt();
    $$('.lpHot', stage).forEach(h => h.classList.toggle('seen', G.seen.includes(+h.dataset.i)));
    $('#lpChips', el).onclick = e => { const b = e.target.closest('[data-i]'); if (b) select(+b.dataset.i); };
    // 找零件挑戰
    let hunt = null;
    const huntBox = $('#huntBox', el);
    const huntShow = () => {
      if (!hunt) { huntBox.innerHTML = G.hunt ? `<p>你的最佳紀錄：<b>${G.hunt.toFixed(1)} 秒</b></p>` : '<p>還沒有紀錄。</p>'; return; }
      huntBox.innerHTML = `<p class="huntQ">點出：<b>${esc(PARTS[hunt.order[hunt.k]].n)}</b></p>
        <p class="huntMeta"><span>第 ${hunt.k + 1} / ${PARTS.length} 個</span><span>點錯 ${hunt.miss} 次</span><span id="huntT">0.0 秒</span></p>`;
    };
    function endHunt(won) {
      if (!hunt) return;
      const sec = (performance.now() - hunt.t0) / 1000 + hunt.miss * 2, miss = hunt.miss;
      hunt = null;
      $$('.lpHot', stage).forEach(h => h.classList.remove('got', 'bad'));
      $('#huntGo', el).textContent = '再挑戰一次';
      if (!won) { huntShow(); return; }
      const best = !G.hunt || sec < G.hunt;
      if (best) G.hunt = +sec.toFixed(1);
      save();
      huntBox.innerHTML = `<p class="huntDone">完成！<b>${sec.toFixed(1)} 秒</b>${miss ? `（含點錯 ${miss} 次，每次加 2 秒）` : '，一次都沒點錯'}</p><p>${best ? '這是你的新紀錄！' : `最佳紀錄是 ${G.hunt.toFixed(1)} 秒。`}</p>`;
      fx('play', 'pass'); fx('confetti', 90);
      sync();
    }
    $('#huntGo', el).onclick = () => {
      hunt = { order: shuffle(PARTS.map((_, i) => i)), k: 0, miss: 0, t0: performance.now() };
      $$('.lpHot', stage).forEach(h => h.classList.remove('got', 'bad', 'on'));
      $('#huntGo', el).textContent = '重新開始';
      huntShow(); fx('play', 'tap');
    };
    huntShow();
    const huntPick = (i, h) => {
      if (!hunt) return;
      if (i === hunt.order[hunt.k]) {
        h.classList.add('got'); fx('play', 'right'); if (v3) v3.flash(i, true);
        if (++hunt.k >= PARTS.length) return endHunt(true);
        huntShow();
      } else if (!h.classList.contains('got')) {
        hunt.miss++; fx('play', 'wrong'); if (v3) v3.flash(i, false);
        h.classList.remove('bad'); void (h.getBBox ? h.getBBox() : h.offsetWidth); h.classList.add('bad');
        setTimeout(() => h.classList.remove('bad'), 600);
        huntShow();
      }
    };
    const hotClick = h => { const i = +h.dataset.i; if (S.mode === 'hunt') huntPick(i, h); else if (S.mode === 'explore') select(i); };
    // 平面圖的熱點和 3D 的零件圓點都在 #lpStage 裡
    stage.addEventListener('click', e => { const h = e.target.closest('.lpHot'); if (h) hotClick(h); });
    stage.addEventListener('keydown', e => { const h = e.target.closest('.lpHot'); if (h && h.tagName !== 'BUTTON' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); hotClick(h); } });
    // 試印
    svg.addEventListener('pointermove', e => {
      if (S.mode !== 'print' || (S.phase !== 'idle' && S.phase !== 'done')) return;
      S.tdx = clamp(pt(e).x - 326, -112, 100);
    });
    const msg = t => { $('#lpMsg', el).textContent = t; };
    const steps = s => $$('#lpSteps li', el).forEach(li => {
      const order = ['home', 'heat', 'print', 'done'], k = order.indexOf(li.dataset.s), cur = order.indexOf(s === 'swap' ? 'print' : s);
      li.className = k < cur ? 'ok' : k === cur ? 'now' : '';
    });
    const drawBands = () => {
      $('#lpBands', svg).innerHTML = S.bands.map(([f, c], k) => {
        const t = k + 1 < S.bands.length ? S.bands[k + 1][0] : L + 6;
        return `<rect x="270" y="${(452 - t * LH).toFixed(2)}" width="110" height="${((t - f) * LH + .6).toFixed(2)}" fill="${c}"/>`;
      }).join('');
    };
    const shelf = () => {
      $('#lpShelf', el).innerHTML = G.shelf.length ? `<h3>我的作品架</h3><div class="shelfRow">${G.shelf.map((b, i) => vaseMini(b, i)).join('')}</div>` : '';
    };
    shelf();
    function clearPrint() {
      S.bands = []; S.layer = 0; drawBands(); $('#lpPurge', svg).innerHTML = ''; if (v3) v3.clear();
      $('#lpRim', svg).setAttribute('opacity', '0'); S.phase = 'idle'; steps('');
    }
    $$('input[name=lpCol]', el).forEach(r => r.addEventListener('change', () => {
      const c = r.value;
      if (S.phase === 'print') { S.next = c; S.phase = 'swap'; S.swapT = 0; msg('換色中：先退掉舊線材，再把新線材擠到顏色完全變過來。'); fx('play', 'beep'); }
      else if (S.phase === 'swap') S.next = c;
      else S.color = c;
      $('#lpSpoolRing', svg).setAttribute('fill', c); $('#lpTubeB', svg).setAttribute('stroke', c);
    }));
    $('#lpGo', el).onclick = () => {
      clearPrint();
      S.color = $('input[name=lpCol]:checked', el).value;
      S.bands = [[0, S.color]]; drawBands();
      S.phase = 'home'; S.t = 0;
      $('#lpGo', el).hidden = true; $('#lpStop', el).hidden = false;
      msg('歸位：噴頭回到原點，橫樑降到平台上方。'); steps('home'); fx('play', 'print');
    };
    $('#lpStop', el).onclick = () => {
      S.phase = 'idle'; S.tdy = 0; S.tdx = -100;
      $('#lpGo', el).hidden = false; $('#lpStop', el).hidden = true; $('#lpGo', el).textContent = '重新列印';
      msg('已經停止列印。真的機台也一樣：發現問題就在觸控螢幕上按停止，再清乾淨平台。');
      steps(''); fx('play', 'wrong');
    };
    function finish() {
      S.phase = 'done'; S.tdy = 0; S.tdx = -100;
      $('#lpRim', svg).setAttribute('opacity', '1'); $('#lpRimA', svg).setAttribute('fill', S.bands[S.bands.length - 1][1]);
      $('#lpGo', el).hidden = false; $('#lpStop', el).hidden = true; $('#lpGo', el).textContent = '再印一個';
      const cols = new Set(S.bands.map(b => b[1])).size;
      G.prints++; if (cols >= 3) G.rainbow = true;
      G.shelf.unshift(S.bands.map(b => [b[0], b[1]])); G.shelf = G.shelf.slice(0, 8);
      save(); shelf();
      msg(cols >= 3 ? `印好了！一個 ${cols} 色的彩虹花瓶。取件前記得等平台降溫。` : '印好了！取件前記得等平台降溫，再用刮刀往外推。');
      steps('done'); fx('play', 'pass'); fx('confetti', 100);
      sync();
    }
    // 畫面更新
    let last = performance.now(), raf = 0;
    function frame(now) {
      const dt = Math.min(.05, (now - last) / 1000); last = now;
      S.t += dt;
      if (S.phase === 'home') {
        S.tdx = -2; S.tdy = 116;
        if (Math.abs(S.dy - S.tdy) < 2 && Math.abs(S.dx - S.tdx) < 2 || S.t > 2.5) { S.phase = 'heat'; S.t = 0; steps('heat'); msg('加熱：噴頭到 220°C、熱床到 60°C。這時候不要碰噴頭和平台。'); }
      } else if (S.phase === 'heat') {
        S.temp = Math.min(220, S.temp + dt * 95); S.bed = Math.min(60, S.bed + dt * 26);
        if (S.temp >= 220 && S.bed >= 58) { S.phase = 'print'; S.lt = 0; steps('print'); msg('列印中：噴頭來回擠出塑料，印完一層，橫樑就往上抬一層。'); }
      } else if (S.phase === 'print') {
        S.lt += dt;
        const per = .22, k = S.lt / per;
        S.tdx = -2 + 30 * Math.sin(k * Math.PI * 2); S.tdy = 116 - (S.layer + k % 1) * LH;
        if (S.lt >= per) { S.lt = 0; S.layer++; if (S.layer >= L) finish(); }
        S.spool += dt * 30; S.fan += dt * 900;
      } else if (S.phase === 'swap') {
        S.swapT += dt; S.tdx = -100;
        if (S.swapT > .6 && S.swapT - dt <= .6) purge();
        if (S.swapT > 1.7) {
          const c = S.next || S.color; S.next = null;
          if (c !== S.color) { S.color = c; S.bands.push([S.layer, c]); drawBands(); }
          S.phase = 'print'; S.lt = 0; msg('換好了，繼續列印。');
        }
        S.spool += dt * 60;
      } else {
        S.temp = Math.max(25, S.temp - dt * 12); S.bed = Math.max(25, S.bed - dt * 3);
      }
      const k = still() ? 1 : Math.min(1, dt * (S.phase === 'print' ? 22 : 7));
      S.dx += (S.tdx - S.dx) * k; S.dy += (S.tdy - S.dy) * k;
      draw();
      raf = requestAnimationFrame(frame);
    }
    function purge() {
      const old = S.bands[S.bands.length - 1][1], nu = S.next || S.color;
      $('#lpPurge', svg).innerHTML = `<g stroke-linecap="round" fill="none" stroke-width="6"><path d="M214 438c5-8 12 3 17-4s10 5 15-2" stroke="${old}"/><path d="M220 446c5-7 11 3 16-3s9 4 13-2" stroke="${nu}"/></g>`;
      if (v3) v3.purge(old, nu);
    }
    function draw() {
      const dx = S.dx, dy = S.dy;
      Z.setAttribute('transform', `translate(0 ${dy.toFixed(2)})`);
      H.setAttribute('transform', `translate(${dx.toFixed(2)} 0)`);
      $('#lpTubeA', svg).setAttribute('d', `M232 100c10 60 ${90 + dx} ${50 + dy} ${92 + dx} ${128 + dy}`);
      $('#lpTubeB', svg).setAttribute('d', `M232 100c10 60 ${90 + dx} ${50 + dy} ${92 + dx} ${128 + dy}`);
      const ch = `M440 128c0 ${56 + dy * .5} -24 ${104 + dy} ${-78 + dx} ${116 + dy}`;
      $('#lpChainA', svg).setAttribute('d', ch); $('#lpChainB', svg).setAttribute('d', ch);
      const h = S.phase === 'done' ? 102 : S.phase === 'idle' && !S.bands.length ? 0 : Math.min(102, (S.layer + (S.phase === 'print' ? (S.lt / .22) : 0)) * LH);
      const rr = $('#lpRevealRect', svg); rr.setAttribute('y', (452 - h).toFixed(2)); rr.setAttribute('height', (h + 1).toFixed(2));
      $('#lpSpool', svg).setAttribute('transform', `rotate(${(S.spool % 360).toFixed(1)} 226 58)`);
      $('#lpFan', svg).setAttribute('transform', `rotate(${(S.fan % 360).toFixed(1)} 326 276)`);
      $('#lpGlow', svg).setAttribute('opacity', S.phase === 'print' ? '1' : S.phase === 'heat' ? (S.temp / 220 * .8).toFixed(2) : '0');
      const s1 = { idle: '就緒', home: '歸位中', heat: '加熱中', print: `列印中 ${Math.round(S.layer / L * 100)}%`, swap: '換色中', done: '列印完成' }[S.phase];
      const s2 = S.phase === 'print' ? `第 ${Math.min(L, S.layer + 1)} / ${L} 層` : `噴頭 ${Math.round(S.temp)}° 熱床 ${Math.round(S.bed)}°`;
      const bar = S.phase === 'done' ? 1 : S.phase === 'print' || S.phase === 'swap' ? S.layer / L : 0;
      $('#lpScr1', svg).textContent = s1; $('#lpScr2', svg).textContent = s2;
      $('#lpBar', svg).setAttribute('width', (bar * 86).toFixed(1));
      if (v3) v3.update(S, s1, s2, bar);
    }
    draw();
    raf = requestAnimationFrame(frame);
    mount3d(stage, m => m.printer(stage, {
      names: PARTS.map(p => p.n), layers: L, color: S.color, still,
      onPick: i => { const d = v3 && v3.dot(i); if (d) hotClick(d); }
    }), v => {
      v3 = v; v.setMode(S.mode);
      $$('.lpHot', stage).forEach(h => h.classList.toggle('seen', G.seen.includes(+h.dataset.i)));
      draw();
    });
    onLeave(() => cancelAnimationFrame(raf));
    return '可以玩的印表機';
  };

  /* ---------- 參數實驗室 ---------- */
  const SPEEDS = [['很慢', .55], ['慢', .78], ['標準', 1], ['快', 1.25], ['極快', 1.5]];
  const DEF_P = { lh: .2, walls: 2, infill: 15, temp: 220, speed: 3, support: false, wet: false };
  let P = Object.assign({}, DEF_P);
  // 簡化的模型：數字是示意，用來看出趨勢，不是真的切片結果
  function sim(p) {
    const sp = SPEEDS[p.speed - 1][1], V = .35 + .08 * p.walls + .006 * p.infill;
    const time = 150 * Math.pow(.2 / p.lh, .85) * V / sp * (p.support ? 1.18 : 1);
    const grams = 38 * V * (p.support ? 1.08 : 1);
    const under = p.temp < 200 + 5 * (p.speed - 3);       // 太冷又太快：擠不夠
    const sep = p.temp < 200;                              // 太冷：層和層黏不牢
    const blobs = p.temp >= 240;
    const strings = Math.min(7, Math.round(Math.max(0, (p.temp - 215) / 5) + (p.wet ? 3 : 0)));
    const ghost = p.speed >= 5 ? 2 : p.speed === 4 ? 1 : 0;
    const strength = clamp(Math.round(20 + 15 * p.walls + .3 * p.infill - (sep ? (200 - p.temp) * 2.5 + 15 : 0) - (p.wet ? 12 : 0) - (under ? 10 : 0) - (p.lh >= .28 ? 4 : 0)), 0, 100);
    const quality = clamp(Math.round(100 - (p.lh - .08) / .04 * 5 - strings * 4 - ghost * 6 - (p.support ? 4 : 25) - (under ? 15 : 0) - (p.wet ? 8 : 0) - (blobs ? 6 : 0)), 0, 100);
    const issues = [];
    if (!p.support) issues.push(['bad', '懸臂下垂', '右邊的懸臂下面沒東西托住，塑料垂下來了。懸空超過約 45° 要加支撐。']);
    if (strings) issues.push(['bad', '拉絲', `兩個模型之間有 ${strings} 條細絲。${p.temp > 215 ? `溫度 ${p.temp}°C 偏高，` : ''}${p.wet ? '線材受潮，' : ''}可以降一點溫度、把線材烘乾。`]);
    if (sep) issues.push(['bad', '層間黏不牢', '溫度太低，層和層沒有融在一起，一折就斷。PLA 照線材盒取中間偏高，例如 220°C。']);
    if (under && !sep) issues.push(['bad', '擠出不足', '速度太快、溫度跟不上，塑料來不及融化，表面有缺口。']);
    if (ghost) issues.push(['warn', '鬼影', '速度太快，機台震動在表面留下重影。']);
    if (blobs) issues.push(['warn', '表面小疙瘩', '溫度太高，塑料太稀，表面出現小顆粒。']);
    if (p.wet) issues.push(['warn', '線材受潮', '印的時候劈啪作響、表面粗糙、強度變差。照線材盒的條件烘乾再用。']);
    if (p.lh >= .28) issues.push(['warn', '層紋明顯', `層高 ${p.lh.toFixed(2)} mm 很快，但圓頂上看得到一階一階的層紋。`]);
    if (p.support) issues.push(['ok', '有支撐', '懸臂印得平整，拆掉支撐的地方會留下一點痕跡。']);
    if (p.lh <= .12) issues.push(['ok', '表面細緻', `層高 ${p.lh.toFixed(2)} mm，層紋幾乎看不到，但比較久。`]);
    if (p.walls >= 4) issues.push(['ok', '牆比較厚', `${p.walls} 圈牆，強度主要就是從這裡來。`]);
    return { time, grams, strength, quality, strings, ghost, droop: !p.support, under: under && !sep, sep, blobs, wet: p.wet, issues };
  }
  function seeded(n) { let s = n; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
  function paramsSVG(p, r) {
    const lp = p.lh * 28, base = 226, rnd = seeded(7);
    let out = '';
    // 左邊：圓頂塔，用一層一層的長方形畫，層高越大越看得到階梯
    const domeTop = 60, domeBase = 112, cx = 90, rx = 40;
    let dome = '';
    for (let y = domeBase; y > domeTop + .5; y -= lp) {
      const yt = Math.max(domeTop, y - lp), ym = (y + yt) / 2, k = (domeBase - ym) / (domeBase - domeTop);
      const w = rx * Math.sqrt(Math.max(0, 1 - k * k));
      if (w < 1) continue;
      dome += `M${(cx - w).toFixed(1)} ${yt.toFixed(1)}h${(2 * w).toFixed(1)}V${y.toFixed(1)}h${(-2 * w).toFixed(1)}z`;
    }
    const left = `M50 ${domeBase}h80V${base}H50z` + dome;
    // 右邊：L 形支架，懸臂往右伸出
    const tower = `M250 80h50v${base - 80}h-50z`;
    const arm = r.droop ? 'M300 80H382Q390 84 388 98L384 122Q378 132 370 116Q360 106 344 108Q326 110 312 102L300 104Z' : 'M300 80h82v24h-82z';
    const lines = (x, w) => { let s = ''; for (let y = base; y > domeTop; y -= Math.max(2.2, lp)) s += `M${x} ${y.toFixed(1)}h${w}`; return s; };
    out += `<rect width="420" height="272" rx="16" fill="#eef3fa"/><rect width="420" height="272" rx="16" fill="url(#dcGrid)" opacity=".55"/>`;
    if (p.support) {
      let z = ''; for (let x = 304; x <= 378; x += 8) z += `M${x} 106V${base}`;
      out += `<path d="${z}" stroke="#aab6cc" stroke-width="3"/><path d="M302 106h78M302 ${base - 2}h78" stroke="#aab6cc" stroke-width="2"/>`;
    }
    out += `<path d="${left}" fill="url(#dcPrint)"/><path d="${tower}${arm.replace(/^M/, 'M')}" fill="url(#dcPrint)"/>`;
    out += `<clipPath id="pmObj"><path d="${left}"/><path d="${tower}"/></clipPath><path d="${lines(50, 80)}${lines(250, 50)}" clip-path="url(#pmObj)" stroke="#0a1224" stroke-opacity="${(.12 + p.lh * .5).toFixed(2)}" stroke-width="1"/>`;
    if (r.ghost) out += `<path d="${left}" fill="none" stroke="#4f74ff" stroke-opacity="${.22 * r.ghost}" transform="translate(${3 * r.ghost} 0)"/><path d="${tower}" fill="none" stroke="#4f74ff" stroke-opacity="${.22 * r.ghost}" transform="translate(${3 * r.ghost} 0)"/>`;
    if (r.droop) out += `<g stroke="#7a3cf0" stroke-width="1.5" fill="none" stroke-linecap="round"><path d="M330 108q-3 10 1 18t-2 14"/><path d="M352 108q3 9-1 17t2 12"/><path d="M372 118q-2 8 2 14"/></g>`;
    for (let i = 0; i < r.strings; i++) {
      const y = 120 + i * 13 + rnd() * 6, sag = 6 + rnd() * 10;
      out += `<path d="M130 ${y.toFixed(1)}Q190 ${(y + sag).toFixed(1)} 250 ${(y + rnd() * 6 - 3).toFixed(1)}" stroke="#6b3cf0" stroke-opacity=".7" stroke-width="1.1" fill="none"/>`;
    }
    if (r.under) for (let i = 0; i < 9; i++) { const y = 130 + rnd() * 90, x = rnd() < .5 ? 54 + rnd() * 50 : 254 + rnd() * 30; out += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${(10 + rnd() * 16).toFixed(1)}" height="2.4" fill="#eef3fa"/>`; }
    if (r.sep) out += `<path d="M250 168l8 3 7-3 8 4 9-3 9 3 9-2" stroke="#0a1224" stroke-width="2.4" fill="none"/><path d="M50 182l9 3 8-3 10 3 9-2 9 3 9-2 9 2 8-2" stroke="#0a1224" stroke-width="2.4" fill="none"/>`;
    if (r.blobs || r.wet) for (let i = 0; i < (r.blobs ? 10 : 0) + (r.wet ? 14 : 0); i++) { const x = rnd() < .55 ? 54 + rnd() * 72 : 253 + rnd() * 44, y = 118 + rnd() * 104; out += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(1.2 + rnd() * 1.6).toFixed(1)}" fill="${r.wet ? '#ffffffb0' : '#c43fb0'}"/>`; }
    out += `<path d="M14 ${base}h392l-10 20H24z" fill="#121520"/><path d="M18 ${base + 2}h384l-9 16H27z" fill="url(#dcTex)"/>`;
    out += `<g font-size="12" fill="#4a586e" font-family="system-ui,'Noto Sans TC',sans-serif"><text x="90" y="${base + 37}" text-anchor="middle">圓頂：看層紋</text><text x="190" y="${base + 37}" text-anchor="middle">中間：看拉絲</text><text x="330" y="${base + 37}" text-anchor="middle">懸臂：要不要支撐</text></g>`;
    return `<svg viewBox="0 0 420 272" class="pmSide" role="img" aria-label="測試模型的側面：左邊是圓頂塔，右邊是有懸臂的 L 形支架">${out}</svg>`;
  }
  function cutSVG(p) {
    const W = 120, wall = 4.2, inner = W - 2 * (p.walls * wall + 6);
    let s = `<rect x="6" y="6" width="${W - 12}" height="${W - 12}" rx="6" fill="#fff" stroke="#d3dbe7"/>`;
    for (let i = 0; i < p.walls; i++) { const o = 8 + i * wall; s += `<rect x="${o}" y="${o}" width="${W - 2 * o}" height="${W - 2 * o}" rx="4" fill="none" stroke="url(#labHolo)" stroke-width="3"/>`; }
    if (p.infill > 0) {
      const o = 8 + p.walls * wall, gap = 3.4 / (p.infill / 100);
      let g = ''; for (let k = -W; k < W; k += gap) g += `M${o + k} ${o}l${W} ${W}M${o + k + W} ${o}l${-W} ${W}`;
      s += `<clipPath id="pmIn"><rect x="${o}" y="${o}" width="${Math.max(0, inner)}" height="${Math.max(0, inner)}"/></clipPath><path d="${g}" clip-path="url(#pmIn)" stroke="#6b3cf0" stroke-opacity=".75" stroke-width="1.6"/>`;
    }
    return `<svg viewBox="0 0 120 120" class="pmCut" role="img" aria-label="橫切面：${p.walls} 圈牆，填充 ${p.infill}%">${s}</svg>`;
  }
  PAGES.params = el => {
    el.innerHTML = head('參數實驗室', '拉動右邊的參數，左邊的測試模型會馬上變。數字是簡化過的示意，用來看出趨勢；真的列印還是以切片軟體的預覽為準。')
      + `<div class="labWrap"><div class="pmGrid">
        <div class="pmView card2"><div class="pmPics"><div id="pmSide"><div class="pm2d"></div></div><figure class="pmCutBox"><div id="pmCut"></div><figcaption>橫切面<br>牆和填充</figcaption></figure></div>
          <div class="pmMeters" id="pmMeters"></div><ul class="pmIssues" id="pmIssues"></ul></div>
        <form class="pmCtrl card2" id="pmForm" onsubmit="return false">
          <label class="rng"><span>層高 <output id="o-lh"></output></span><input type="range" id="lh" min="0.08" max="0.32" step="0.04"><small>0.2 mm 是標準。越小越細緻但越久。</small></label>
          <label class="rng"><span>牆數 <output id="o-walls"></output></span><input type="range" id="walls" min="1" max="6" step="1"><small>強度大多來自牆。</small></label>
          <label class="rng"><span>填充率 <output id="o-infill"></output></span><input type="range" id="infill" min="0" max="100" step="5"><small>打樣件 10–20% 就夠。</small></label>
          <label class="rng"><span>噴嘴溫度 <output id="o-temp"></output></span><input type="range" id="temp" min="190" max="250" step="5"><small>PLA 線材盒寫 190–230°C 的話，設 220°C。</small></label>
          <label class="rng"><span>列印速度 <output id="o-speed"></output></span><input type="range" id="speed" min="1" max="5" step="1"><small>越快越省時間，但品質會下降。</small></label>
          <label class="fxRow pmSw"><span><b>支撐</b><small>托住懸空的地方</small></span><input type="checkbox" role="switch" class="fxSw" id="support"></label>
          <label class="fxRow pmSw"><span><b>線材受潮了</b><small>放在外面好幾天沒收</small></span><input type="checkbox" role="switch" class="fxSw" id="wet"></label>
          <button class="btn ghost" type="button" id="pmReset">恢復預設</button>
        </form></div>
        <div class="pmDock" id="pmDock" aria-hidden="true"></div>
        <h2 class="pmH">任務</h2><ol class="missions" id="pmMissions"></ol>
        <p class="labNote">對應課程：<a href="#c-b4">切片參數：層高、牆、填充、支撐</a>、<a href="#c-b5">線材</a>、<a href="#c-b8">常見失敗與排除</a>。</p></div>`;
    const f = $('#pmForm', el);
    const fill = () => {
      ['lh', 'walls', 'infill', 'temp', 'speed'].forEach(k => { $('#' + k, f).value = P[k]; });
      $('#support', f).checked = P.support; $('#wet', f).checked = P.wet;
    };
    let v3 = null;   // 3D 測試模型
    const update = () => {
      const r = sim(P);
      $('#o-lh', f).textContent = P.lh.toFixed(2) + ' mm'; $('#o-walls', f).textContent = P.walls + ' 圈';
      $('#o-infill', f).textContent = P.infill + '%'; $('#o-temp', f).textContent = P.temp + '°C'; $('#o-speed', f).textContent = SPEEDS[P.speed - 1][0];
      $('#pmSide .pm2d', el).innerHTML = paramsSVG(P, r); $('#pmCut', el).innerHTML = cutSVG(P);
      if (v3) v3.update(P, r);
      const bar = (v, good) => `<span class="mBar"><i style="width:${v}%"></i></span>`;
      $('#pmMeters', el).innerHTML = [
        ['列印時間', Math.round(r.time) + ' 分鐘', ''], ['用料', r.grams.toFixed(1) + ' g', ''],
        ['強度', r.strength, bar(r.strength)], ['表面品質', r.quality, bar(r.quality)]
      ].map(([k, v, b]) => `<div class="meter2"><span>${k}</span><b>${v}</b>${b}</div>`).join('');
      $('#pmDock', el).innerHTML = `<div class="pmDockPic">${paramsSVG(P, r)}</div><dl><div><dt>時間</dt><dd>${Math.round(r.time)} 分</dd></div><div><dt>用料</dt><dd>${r.grams.toFixed(1)} g</dd></div><div><dt>強度</dt><dd>${r.strength}</dd></div><div><dt>品質</dt><dd>${r.quality}</dd></div></dl>`;
      $('#pmIssues', el).innerHTML = r.issues.map(([c, t, d]) => `<li class="${c}"><b>${t}</b>${d}</li>`).join('');
      let fresh = 0;
      $('#pmMissions', el).innerHTML = MISSIONS.map(m => {
        const ck = m.ck(r), ok = ck.every(x => x[0]);
        if (ok && !G.missions[m.id]) { G.missions[m.id] = today(); fresh++; }
        return `<li class="mission${G.missions[m.id] ? ' done' : ''}${ok ? ' now' : ''}"><div class="mHead"><b>${m.name}</b>${G.missions[m.id] ? '<span class="stamp">完成</span>' : ''}</div>
          <p>${m.goal}</p><ul>${ck.map(([y, t]) => `<li class="${y ? 'y' : 'n'}">${t}</li>`).join('')}</ul>
          <details><summary>提示</summary><p>${m.hint}</p></details></li>`;
      }).join('');
      if (fresh) { save(); fx('play', 'pass'); fx('confetti', 90); sync(); }
    };
    f.addEventListener('input', e => {
      const t = e.target, k = t.id;
      if (k === 'support' || k === 'wet') P[k] = t.checked;
      else if (k in P) P[k] = k === 'lh' ? Math.round(+t.value * 100) / 100 : +t.value;
      update();
    });
    $('#pmReset', el).onclick = () => { P = Object.assign({}, DEF_P); fill(); update(); fx('play', 'tap'); };
    fill(); update();
    mount3d($('#pmSide', el), m => m.params($('#pmSide', el), { still }), v => { v3 = v; v.update(P, sim(P)); });
    // 大預覽還在畫面上時，不用顯示下方的小預覽
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => es.forEach(e => $('#pmDock', el).classList.toggle('away', e.isIntersecting)), { threshold: .6 });
      io.observe($('#pmSide', el)); onLeave(() => io.disconnect());
    }
    return '參數實驗室';
  };

  /* ---------- 列印醫生 ---------- */
  const NAMES = ['翹曲', '拉絲', '炒麵', '層移', '大象腳', '懸空下垂', '堵料', '層紋太明顯'];
  const obj = d => `<path d="${d}" fill="url(#dcPrint)"/><path d="${d}" fill="url(#dcLayers)"/>`;
  const PLATE = '<path d="M30 198h300l-16 28H46z" fill="#121520"/><path d="M36 200h288l-13 23H49z" fill="url(#dcTex)"/>';
  function tangle() {
    const r = seeded(11); let d = 'M228 80';
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, rad = 8 + r() * 40; d += `S${(228 + Math.cos(a) * rad * 1.2).toFixed(1)} ${(132 + Math.sin(a) * rad * .9).toFixed(1)} ${(228 + Math.cos(a + 1.4) * rad).toFixed(1)} ${(134 + Math.sin(a + 1.4) * rad * .8).toFixed(1)}`; }
    return d;
  }
  const CASES = [
    { name: '翹曲', ch: 'b6', story: '長條形的作品印完拿起來，發現兩端不平。', hot: [{ c: [74, 186, 30] }, { c: [286, 186, 30] }],
      svg: () => obj('M64 158Q80 168 100 170H260Q280 168 296 158L298 174Q282 192 262 198H98Q78 192 62 174Z') + '<path d="M66 196h22M272 196h22" stroke="#0a1224" stroke-opacity=".25" stroke-width="3"/>',
      fix: ['清潔平台（不要用手摸），切片時加 brim，確認熱床溫度', '把噴嘴溫度調到 250°C', '把填充率拉到 100%', '把列印速度調到最快'],
      why: '角落從平台翹起來就是翹曲，多半是第一層附著不夠。brim 能增加接觸面積，平台上的油脂會讓塑料黏不住。' },
    { name: '拉絲', ch: 'b8', story: '兩根柱子之間，多了好多蜘蛛絲一樣的細線。', hot: [{ r: [138, 84, 84, 114] }],
      svg: () => obj('M86 84h52v114H86z') + obj('M222 84h52v114h-52z') + Array.from({ length: 8 }, (_, i) => `<path d="M138 ${96 + i * 12}q42 ${8 + (i % 3) * 5} 84 ${i % 2 ? 4 : -2}" stroke="#7a5cff" stroke-opacity=".8" stroke-width="1.2" fill="none"/>`).join(''),
      fix: ['溫度稍微調低、線材烘乾、確認回抽設定', '加支撐', '把熱床溫度調高', '多加幾圈牆'],
      why: '模型之間的細絲是拉絲：噴頭移動時噴嘴還在流出塑料。溫度太高或線材受潮都會更嚴重。' },
    { name: '炒麵', ch: 'b8', story: '回來看的時候，噴頭下面是一大團亂線，模型倒在旁邊。', hot: [{ c: [228, 130, 54] }],
      svg: () => obj('M66 174h62l4 24H62z') + `<rect x="196" y="14" width="64" height="56" rx="8" fill="#12151e"/><circle cx="228" cy="42" r="15" fill="#07080d"/><path d="M222 70h12l-4 10h-4z" fill="#b9c4d6"/><path d="${tangle()}" fill="none" stroke="url(#dcPrint)" stroke-width="2.2" stroke-linecap="round"/>`,
      fix: ['立刻在螢幕上停止列印，清乾淨再找原因', '放著等它印完', '伸手把亂線拉出來，讓它繼續印', '把速度調快，讓它早點結束'],
      why: '模型脫落後，噴頭在空中亂擠就是炒麵。放著只會浪費線材，亂線還可能纏住噴頭。機台在動的時候不要伸手進去。' },
    { name: '層移', ch: 'b8', story: '柱子印到一半，上面整段往旁邊歪了出去。', hot: [{ r: [126, 102, 114, 36] }],
      svg: () => obj('M140 120h60v78h-60z') + obj('M166 56h60v64h-60z'),
      fix: ['停止列印，在 LINE 群組通報器材長', '自己把皮帶拆下來調整', '把噴嘴溫度調高', '下次加 brim 就好'],
      why: '某一層開始整個錯位就是層移，可能撞到翹起的模型或機構卡住。機台的問題不要自己拆修。' },
    { name: '大象腳', ch: 'b8', story: '盒子的尺寸都對，只有最底下一圈比較寬，蓋子套不進去。', hot: [{ r: [116, 174, 128, 30] }],
      svg: () => obj('M144 64h72v122h-72z') + obj('M138 184H222Q232 186 236 198H124Q128 186 138 184Z'),
      fix: ['檢查第一層是不是壓太低，熱床溫度降一點', '把噴嘴溫度調高', '多加幾圈牆', '拿掉支撐'],
      why: '最底下幾層往外擴就是大象腳：第一層壓太低，或熱床太熱讓底部還沒定型就被壓扁。' },
    { name: '懸空下垂', ch: 'b7', story: '伸出去的那一段底下亂糟糟的，還垂下好幾條線。', hot: [{ r: [144, 86, 136, 66] }],
      svg: () => obj('M96 76h44v122H96z') + obj('M140 76H256Q266 80 266 92L262 118Q256 126 250 112Q240 100 222 104Q200 108 180 100Q160 94 140 98Z')
        + '<g stroke="#7a3cf0" stroke-width="1.6" fill="none" stroke-linecap="round"><path d="M190 104q-3 12 1 20t-2 14"/><path d="M226 106q3 10-1 18t2 14"/><path d="M252 116q-2 10 2 18"/></g>',
      fix: ['切片時加支撐，或換個擺放方向', '把填充率調低', '把熱床溫度調高', '換大一點的層高'],
      why: '懸空超過約 45°、下面沒有東西托住，塑料就會垂下來。切片時加支撐，或換個方向讓它不用懸空。' }
  ];
  const inHot = (h, x, y) => h.some(s => s.c ? Math.hypot(x - s.c[0], y - s.c[1]) <= s.c[2] : x >= s.r[0] && x <= s.r[0] + s.r[2] && y >= s.r[1] && y <= s.r[1] + s.r[3]);
  const hotOutline = h => h.map(s => s.c ? `<circle cx="${s.c[0]}" cy="${s.c[1]}" r="${s.c[2]}"/>` : `<rect x="${s.r[0]}" y="${s.r[1]}" width="${s.r[2]}" height="${s.r[3]}" rx="12"/>`).join('');
  PAGES.doctor = el => {
    let order = shuffle(CASES), k = 0, pts = [], step, tries, miss = 0, v3 = null;
    el.innerHTML = head('列印醫生', '每位「病人」都是一個印壞的作品。先點出哪裡出問題，再說出它叫什麼、該怎麼處理。每一步第一次就答對得 1 分，滿分 18 分。')
      + `<div class="labWrap"><div class="dcGrid"><div class="dcPic card2"><div id="dcSvg"><div class="dc2d"></div><div class="dcEndBox" hidden></div></div><p class="dcStory" id="dcStory"></p></div>
        <div class="dcSide card2" id="dcSide" aria-live="polite"></div></div>
        <p class="labNote">對應課程：<a href="#c-b6">第一層與平台附著</a>、<a href="#c-b7">為列印而設計</a>、<a href="#c-b8">常見失敗與排除</a>。</p></div>`;
    const side = $('#dcSide', el);
    const score = () => pts.reduce((n, p) => n + p.reduce((a, b) => a + b, 0), 0);
    const bar = () => `<p class="dcBar"><span>第 ${Math.min(k + 1, order.length)} / ${order.length} 位病人</span><span>得分 <b>${score()}</b></span></p>`;
    function drawCase(extra = '') {
      const c = order[k];
      $('#dcSvg .dc2d', el).innerHTML = `<svg viewBox="0 0 360 240" class="dcSvg${step === 0 ? ' aim' : ''}" role="img" aria-label="印壞的作品">
        <rect width="360" height="240" rx="18" fill="#eef3fa"/><rect width="360" height="240" rx="18" fill="url(#dcGrid)" opacity=".6"/>${PLATE}${c.svg()}${extra}</svg>`;
      $('#dcStory', el).textContent = c.story;
      const svg = $('.dcSvg', el);
      svg.onclick = e => {
        if (step !== 0) return;
        const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
        const q = p.matrixTransform(svg.getScreenCTM().inverse());
        hit(q.x, q.y);
      };
    }
    function hit(x, y) { judge(inHot(order[k].hot, x, y), x, y, null); }
    // 平面圖給 x、y；3D 給點到的位置 p
    function judge(ok, x, y, p) {
      if (step !== 0) return;
      const c = order[k];
      tries++;
      if (ok) {
        pts[k][0] = tries === 1 ? 1 : 0; fx('play', 'right');
        step = 1; tries = 0;
        drawCase(`<g class="dcRing">${hotOutline(c.hot)}</g>` + (p ? '' : `<circle class="dcMark ok" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"/>`));
        if (v3) { v3.reveal(); v3.aim(false); if (p) v3.mark(p, true); }
        ask();
      } else {
        fx('play', 'wrong');
        if (p) v3.mark(p, false);
        else $('.dcSvg', el).insertAdjacentHTML('beforeend', `<g class="dcMark no"><path d="M${x - 7} ${y - 7}l14 14M${x + 7} ${y - 7}l-14 14"/></g>`);
        $('#dcHint', el).textContent = miss++ >= 1 ? '再仔細看看，問題在比較明顯的地方。' : '不是這裡，再找找看。';
      }
    }
    function start() {
      step = 0; tries = 0; miss = 0; pts[k] = [0, 0, 0];
      $('#dcSvg', el).classList.remove('over'); $('.dcEndBox', el).hidden = true;
      drawCase();
      if (v3) { v3.show(order[k].name); v3.aim(true); }
      side.innerHTML = bar() + `<h2>哪裡出問題？</h2><p>${v3 ? '轉一轉模型，在有問題的地方點一下。' : '在圖上點一下有問題的地方。'}</p><p class="dcHint" id="dcHint"></p>
        <button class="btn ghost" type="button" id="dcGive">我找不到，告訴我</button>`;
      $('#dcGive', el).onclick = () => { step = 1; tries = 0; drawCase(`<g class="dcRing">${hotOutline(order[k].hot)}</g>`); if (v3) { v3.reveal(); v3.aim(false); } ask(); };
    }
    function ask() {
      const c = order[k];
      const opts = step === 1 ? shuffle([c.name, ...shuffle(NAMES.filter(n => n !== c.name)).slice(0, 3)]) : shuffle(c.fix);
      side.innerHTML = bar() + `<h2>${step === 1 ? '這叫什麼？' : '該怎麼處理？'}</h2><div class="dcOpts">${opts.map(o => `<button type="button" class="dcOpt">${esc(o)}</button>`).join('')}</div>`;
      side.querySelector('.dcOpts').onclick = e => {
        const b = e.target.closest('.dcOpt'); if (!b || b.disabled) return;
        const right = step === 1 ? b.textContent === c.name : b.textContent === c.fix[0];
        tries++;
        if (!right) { b.classList.add('no'); b.disabled = true; fx('play', 'wrong'); return; }
        b.classList.add('ok'); fx('play', 'right');
        pts[k][step] = tries === 1 ? 1 : 0;
        $$('.dcOpt', side).forEach(x => { x.disabled = true; });
        if (step === 1) { step = 2; tries = 0; setTimeout(ask, still() ? 200 : 600); }
        else setTimeout(explain, still() ? 200 : 500);
      };
    }
    function explain() {
      const c = order[k], got = pts[k].reduce((a, b) => a + b, 0);
      side.innerHTML = bar() + `<h2>${esc(c.name)}</h2><p class="dcGot">這位病人得 <b>${got}</b> / 3 分</p><p>${esc(c.why)}</p>
        <p class="small">正確處理：${esc(c.fix[0])}。<a href="#c-${c.ch}">複習這一章</a></p>
        <button class="btn" type="button" id="dcNext">${k + 1 < order.length ? '下一位病人 →' : '看總分'}</button>`;
      $('#dcNext', el).onclick = () => { k++; k < order.length ? start() : end(); };
      $('#dcNext', el).focus();
    }
    function end() {
      const s = score(), best = s > G.doctor;
      if (best) { G.doctor = s; save(); }
      $('#dcSvg', el).classList.add('over');
      const eb = $('.dcEndBox', el); eb.hidden = false; eb.innerHTML = `<div class="dcEnd"><b>${s}</b><span>/ 18 分</span></div>`;
      $('#dcStory', el).textContent = '';
      side.innerHTML = `<h2>${s >= 15 ? '你是合格的列印醫生！' : s >= 10 ? '很不錯，再多看幾次就會了' : '再練習一下'}</h2>
        <p>${best ? '這是你的新紀錄。' : `你的最佳紀錄是 ${G.doctor} 分。`}${s >= 15 ? '' : '拿到 15 分以上可以得到「列印醫生」徽章。'}</p>
        <div class="row"><button class="btn" type="button" id="dcAgain">再看一次診</button><a class="btn ghost" href="#c-b8">複習常見失敗</a></div>`;
      $('#dcAgain', el).onclick = () => { order = shuffle(CASES); k = 0; pts = []; start(); };
      if (s >= 15) { fx('play', 'pass'); fx('confetti', 100); }
      sync();
    }
    start();
    mount3d($('#dcSvg', el), m => m.doctor($('#dcSvg', el), { still, onPick: (ok, p) => judge(ok, 0, 0, p) }), v => {
      v3 = v;
      if (k >= order.length) return;
      v.show(order[k].name);
      if (step === 0) {
        v.aim(true);
        const t = side.querySelector('h2 + p'); if (t) t.textContent = '轉一轉模型，在有問題的地方點一下。';
      } else v.reveal();
    });
    return '列印醫生';
  };

  /* ---------- 我的成就 ---------- */
  PAGES.me = el => {
    sync();
    const s = stats(), xp = xpOf(s), lv = levelOf(xp), nx = LEVELS[lv + 1], done = s.s.done || {};
    const next = CH.find(c => !done[c.id]);
    const node = (c, i) => {
      const st = done[c.id] ? 'done' : c === next ? 'now' : 'todo';
      return `<li><a class="node ${st}" href="#c-${c.id}" aria-label="${esc(c.part.short)} 第 ${c.idx + 1} 章：${esc(c.title)}${st === 'done' ? '（已過關）' : st === 'now' ? '（下一章）' : ''}">
        <span class="dot">${st === 'done' ? '✓' : c.idx + 1}</span><span class="nm">${esc(c.title.split('：')[0])}</span>${st === 'now' ? '<span class="here">下一關</span>' : ''}</a></li>`;
    };
    const trail = p => `<div class="trailPart"><h3>${esc(p.name)}</h3><ol class="trail">${p.chapters.map(c => node(CH.find(x => x.id === c.id))).join('')}</ol></div>`;
    el.innerHTML = head('我的成就', '學習進度、經驗值和徽章。只存在這台裝置的瀏覽器裡。')
      + `<div class="labWrap"><div class="meTop">
        <div class="meLv card2">${lvIcon(lv).replace('width="38" height="43"', 'width="96" height="108"')}
          <div><p class="small">目前等級</p><h2>Lv.${lv + 1} ${LEVELS[lv][1]}</h2>
          <p class="xp"><b>${xp}</b> XP${nx ? ` · 再 ${nx[0] - xp} XP 升到 Lv.${lv + 2}「${nx[1]}」` : ' · 最高等級'}</p>
          <span class="lvlBar big" aria-hidden="true"><i style="width:${nx ? ((xp - LEVELS[lv][0]) / (nx[0] - LEVELS[lv][0]) * 100).toFixed(1) : 100}%"></i></span>
          <p class="small">每過一章 +${XP.ch}、通過結業考 +${XP.pass}、每個徽章 +${XP.badge}</p></div></div>
        <ul class="meStats">
          <li><span>章節過關</span><b>${s.n} / ${CH.length}</b></li>
          <li><span>最高連擊</span><b>${G.combo || 0}</b></li>
          <li><span>找零件最快</span><b>${G.hunt ? G.hunt.toFixed(1) + ' 秒' : '—'}</b></li>
          <li><span>列印醫生</span><b>${G.doctor ? G.doctor + ' 分' : '—'}</b></li>
        </ul></div>
        <h2 class="pmH">闖關地圖</h2>
        <div class="trails">${C.parts.map(trail).join('')}
          <div class="trailPart boss"><h3>結業考</h3><ol class="trail"><li><a class="node boss ${s.pass ? 'done' : next ? 'todo' : 'now'}" href="${s.pass ? '#license' : '#exam'}">
            <span class="dot"><i>${s.pass ? '✓' : '考'}</i></span><span class="nm">${s.pass ? '已拿到駕照' : '結業考'}</span>${!s.pass && !next ? '<span class="here">下一關</span>' : ''}</a></li></ol></div></div>
        <h2 class="pmH">徽章 <small>${Object.keys(G.badges).length} / ${BADGES.length}</small></h2>
        <ul class="badges">${BADGES.map(b => `<li class="${G.badges[b.id] ? 'got' : ''}">${badgeSVG(b, !!G.badges[b.id], 64)}<b>${b.name}</b><small>${b.how}</small>${G.badges[b.id] ? `<em>${G.badges[b.id]}</em>` : ''}</li>`).join('')}</ul>
      </div>`;
    return '我的成就';
  };

  /* ---------- 對外 ---------- */
  let cur = null, was3d = null;
  function render(h, el) {
    leave(); defs();
    const page = h.replace(/^lab-?/, '') || 'hub';
    cur = { h, el, page }; was3d = want3d();
    return (PAGES[page] || PAGES.hub)(el);
  }
  // 在介面設定開關「3D 立體場景」時，馬上換成 3D 或平面圖
  if (window.FX) FX.onChange(() => {
    const now = want3d();
    if (cur && was3d !== null && now !== was3d && /^(printer|params|doctor)$/.test(cur.page) && !cur.el.hidden) render(cur.h, cur.el);
    was3d = now;
  });
  function event(type, d = {}) {
    if (type === 'quiz') {
      if (d.combo > (G.combo || 0)) G.combo = d.combo;
      if (d.perfect) G.perfect = true;
      save();
    }
    sync();
  }
  function reset() { G = blank(); P = Object.assign({}, DEF_P); save(); }
  window.LAB = { render, leave: () => { cur = null; leave(); }, event, reset };
  const boot = () => { defs(); sync(firstRun); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
