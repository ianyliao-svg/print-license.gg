/* 互動實驗室的 3D 場景：可以玩的印表機、參數實驗室、列印醫生。
   lab.js 需要時才載入這個檔案（動態 import）。瀏覽器不支援 WebGL2、載入失敗，
   或介面設定關掉「3D 立體場景」時，lab.js 會改用原本的平面圖。
   Three.js 只打包用到的部分，放在 vendor/three.lab.js（怎麼重新打包見 README）。 */
import * as THREE from './vendor/three.lab.js';

const PRINT = ['#36c4f5', '#4f74ff', '#8b4cf0', '#c43fb0'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const V2 = (x, y) => new THREE.Vector2(x, y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const seeded = n => { let s = n; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- 材質 ---------- */
const std = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: .55, metalness: .08 }, o));
// 全息漸層的方向：左上冰藍、右下粉紅（和平面圖的 dcPrint 一樣）
const gradFor = (x0, x1, y0, y1) => { const lo = x0 * .6 - y1, hi = x1 * .6 - y0, k = 1 / (hi - lo); return [.6, -1, k, -lo * k]; };
// 列印件的材質：全息漸層＋一條一條的層紋。層紋照世界座標的高度畫，所以任何形狀都能用。
function printMat({ lh = .25, grad = [.6, -1, .06, .5], color = '#4f74ff', side, clip, rough = .42 } = {}) {
  const m = std(grad ? '#ffffff' : color, { roughness: rough, metalness: .04 });
  if (side) m.side = side;
  if (clip) m.clippingPlanes = clip;
  const u = {
    uLH: { value: lh }, uGr: { value: grad ? 1 : 0 },
    uG: { value: new THREE.Vector4(...(grad || [0, 0, 0, 0])) }, uC: { value: PRINT.map(c => new THREE.Color(c)) }
  };
  m.userData.u = u;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vWP;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wp3 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp3 = instanceMatrix * wp3;
      #endif
      vWP = (modelMatrix * wp3).xyz;`);
    sh.fragmentShader = 'varying vec3 vWP;\nuniform float uLH;\nuniform float uGr;\nuniform vec4 uG;\nuniform vec3 uC[4];\n'
      + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      if (uGr > .5) {
        float t = clamp((vWP.x * uG.x + vWP.y * uG.y) * uG.z + uG.w, 0., 1.) * 3.;
        diffuseColor.rgb = t < 1. ? mix(uC[0], uC[1], t) : t < 2. ? mix(uC[1], uC[2], t - 1.) : mix(uC[2], uC[3], t - 2.);
      }
      float lf = fract(vWP.y / uLH);
      diffuseColor.rgb *= mix(.74, 1., smoothstep(0., .2, lf) * smoothstep(1., .8, lf));`);
  };
  m.customProgramCacheKey = () => 'printMat';
  return m;
}
function canvasTex(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const redraw = (...a) => { draw(ctx, w, h, ...a); tex.needsUpdate = true; };
  redraw();
  return { tex, redraw };
}
// 列印平台的黑色紋理
const peiTex = () => {
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#272c3a'; g.fillRect(0, 0, w, h);
    const r = seeded(5);
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < .5 ? '#363d52' : '#1d2230'; g.fillRect(r() * w, r() * h, 1.6, 1.6); }
  }).tex;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4);
  return t;
};

/* ---------- 共用的舞台：渲染器、燈光、拖曳旋轉、標記、清理 ---------- */
function stage(host, o) {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;

  const wrap = document.createElement('div');
  wrap.className = 'v3';
  wrap.style.aspectRatio = o.aspect;
  canvas.className = 'v3c'; canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', o.label + '。可以拖曳旋轉，也可以用方向鍵。');
  const over = document.createElement('div'); over.className = 'v3over';
  const bar = document.createElement('div'); bar.className = 'v3bar';
  bar.innerHTML = (o.tools || []).map((t, i) => `<button type="button" class="v3tool" data-t="${i}" aria-pressed="false" title="${esc(t.title || '')}">${esc(t.label)}</button>`).join('')
    + '<button type="button" data-z="in" aria-label="放大" title="放大">＋</button><button type="button" data-z="out" aria-label="縮小" title="縮小">－</button><button type="button" data-z="reset" aria-label="回到原來的角度" title="回到原來的角度">⟲</button>';
  const hint = document.createElement('p'); hint.className = 'v3hint';
  hint.textContent = matchMedia('(pointer:coarse)').matches ? '左右滑動可以轉動模型' : '拖曳可以轉動模型';
  wrap.append(canvas, over, bar, hint);
  host.appendChild(wrap);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new THREE.RoomEnvironment(), envRT = pmrem.fromScene(room, .04);
  if (room.dispose) room.dispose();
  scene.environment = envRT.texture; scene.environmentIntensity = .5;
  const camera = new THREE.PerspectiveCamera(o.fov || 30, 1, .1, 3000);
  const S = o.shadow, T = V(...o.target), homeT = T.clone(), goalT = T.clone();
  scene.add(new THREE.HemisphereLight(0xf2f6ff, 0x9aa8c4, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(T.x - S * .8, S * 2.2, T.z + S * 1.3); key.target.position.set(T.x, 0, T.z);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 1, far: S * 7 });
  key.shadow.bias = -.0004; key.shadow.normalBias = .02 * S / 12;
  scene.add(key, key.target);
  const rimA = new THREE.DirectionalLight(0x5fdcff, 1.3); rimA.position.set(T.x - S * 2, S, T.z - S * 2);
  const rimB = new THREE.DirectionalLight(0xff8ad8, 1.05); rimB.position.set(T.x + S * 2, S * .8, T.z - S * 1.6);
  scene.add(rimA, rimB);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(S * 8, S * 8), new THREE.ShadowMaterial({ color: 0x1c2a6b, opacity: .2 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(T.x, 0, T.z); ground.receiveShadow = true; scene.add(ground);
  const glow = canvasTex(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(155,92,255,.26)'); gr.addColorStop(.45, 'rgba(40,215,255,.16)'); gr.addColorStop(1, 'rgba(40,215,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(o.disc, 64), new THREE.MeshBasicMaterial({ map: glow.tex, transparent: true, depthWrite: false, toneMapped: false }));
  disc.rotation.x = -Math.PI / 2; disc.position.set(T.x, .01, T.z); disc.renderOrder = -1; scene.add(disc);

  /* 相機：繞著目標轉 */
  const minP = o.minPitch ?? .04, maxP = o.maxPitch ?? 1.25, minD = o.dist * .5, maxD = o.dist * 1.6;
  const home = { yaw: o.yaw, pitch: o.pitch, dist: o.dist };
  const goal = Object.assign({}, home), cam = Object.assign({}, home);
  if (!o.still()) { cam.yaw -= .8; cam.dist *= 1.18; cam.pitch += .12; }
  const place = () => {
    const cp = Math.cos(cam.pitch);
    camera.position.set(T.x + cam.dist * cp * Math.sin(cam.yaw), T.y + cam.dist * Math.sin(cam.pitch), T.z + cam.dist * cp * Math.cos(cam.yaw));
    camera.lookAt(T);
  };
  place();
  function stepCam(dt) {
    const k = o.still() ? 1 : 1 - Math.exp(-dt * 9);
    let moving = false;
    for (const n of ['yaw', 'pitch', 'dist']) {
      const d = goal[n] - cam[n];
      if (Math.abs(d) > 1e-4 * (n === 'dist' ? o.dist : 1)) { cam[n] += d * k; moving = true; } else cam[n] = goal[n];
    }
    if (T.distanceTo(goalT) > 1e-3) { T.lerp(goalT, k); moving = true; } else T.copy(goalT);
    if (moving) place();
    return moving;
  }
  const zoom = f => { goal.dist = clamp(goal.dist * f, minD, maxD); kick(); };
  const reset = () => { Object.assign(goal, home); goalT.copy(homeT); kick(); };
  const focus = (t, dist, pitch) => { goalT.set(...t); goal.dist = dist; if (pitch != null) goal.pitch = pitch; kick(); };

  /* 畫面更新：有變化才畫，省電 */
  let raf = 0, dirty = true, alive = true, shown = true, last = performance.now();
  const ticks = [], items = [], cleanups = [];
  function loop(now) {
    raf = 0; if (!alive) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    let busy = stepCam(dt);
    for (const f of ticks) if (f(dt, now / 1000)) busy = true;
    if (dirty || busy) { renderer.render(scene, camera); dirty = false; overlay(now); }
    if (busy) request();
  }
  function request() { if (!raf && alive && shown) raf = requestAnimationFrame(loop); }
  function kick() { dirty = true; request(); }

  function size() {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); kick();
  }
  const ro = new ResizeObserver(size); ro.observe(wrap); size();
  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver(es => { shown = es[0].isIntersecting; if (shown) kick(); });
    io.observe(wrap);
  }

  /* 疊在畫面上的 HTML 標記（零件圓點、點過的記號），跟著 3D 位置移動 */
  const tmp = V(), rc = new THREE.Raycaster(), ndc = V2(0, 0);
  let occT = 0, occLater = 0;
  const api = { occluders: [] };
  function occluded(p, part) {
    const dir = tmp.copy(p).sub(camera.position), far = dir.length();
    rc.set(camera.position, dir.normalize()); rc.far = far - .6;
    const hit = rc.intersectObjects(api.occluders, false)[0];
    rc.far = Infinity;
    return !!hit && hit.object.userData.part !== part;
  }
  function overlay(now) {
    const w = canvas.clientWidth, h = canvas.clientHeight, doOcc = now - occT > 140;
    if (doOcc) occT = now;
    for (const it of items) {
      if (it.hidden && it.hidden()) { it.el.style.display = 'none'; continue; }
      const p = it.at();
      tmp.copy(p).project(camera);
      if (tmp.z > 1) { it.el.style.display = 'none'; continue; }
      const sy = (1 - tmp.y) / 2 * h;
      it.el.style.display = '';
      it.el.style.transform = `translate(${((tmp.x + 1) / 2 * w).toFixed(1)}px,${sy.toFixed(1)}px)`;
      it.el.classList.toggle('low', sy < 64);   // 太靠上面時，名稱標籤改放在圓點下方
      if (it.part != null && doOcc) it.el.classList.toggle('back', occluded(p, it.part));
    }
    // 圓點有沒有被擋住，最多每 0.14 秒算一次；停下來之後再補算一次
    if (!doOcc && !occLater && items.some(it => it.part != null)) occLater = setTimeout(() => { occLater = 0; kick(); }, 150);
  }

  /* 拖曳旋轉、雙指縮放、點選 */
  const ptrs = new Map();
  let drag = null, pinch = 0;
  const rayFrom = e => {
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    rc.setFromCamera(ndc, camera); return rc;
  };
  const gap = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  canvas.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, moved: false };
    else { drag = null; pinch = gap(); }
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { }
  });
  canvas.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) { if (api.onHover && e.pointerType === 'mouse') api.onHover(rayFrom(e), e); return; }
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    if (ptrs.size >= 2) { const d = gap(); if (pinch && d) zoom(pinch / d); pinch = d; return; }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    if (!drag.moved) { drag.moved = true; wrap.classList.add('used', 'dragging'); }
    drag.x = e.clientX; drag.y = e.clientY;
    goal.yaw -= dx * .0085; goal.pitch = clamp(goal.pitch + dy * .006, minP, maxP);
    kick();
  });
  const up = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (e.type === 'pointerup' && drag && !drag.moved && !ptrs.size && api.onPick) api.onPick(rayFrom(e), e);
    if (!ptrs.size) { drag = null; pinch = 0; wrap.classList.remove('dragging'); }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', e => { if (!ptrs.size && api.onLeave) api.onLeave(e); });
  canvas.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); zoom(Math.exp(e.deltaY * .01)); }, { passive: false });
  canvas.addEventListener('keydown', e => {
    const m = { ArrowLeft: [.22, 0], ArrowRight: [-.22, 0], ArrowUp: [0, .12], ArrowDown: [0, -.12] }[e.key];
    if (m) { e.preventDefault(); goal.yaw += m[0]; goal.pitch = clamp(goal.pitch + m[1], minP, maxP); wrap.classList.add('used'); kick(); }
    else if (e.key === '+' || e.key === '=') zoom(.85);
    else if (e.key === '-') zoom(1.18);
  });
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.z === 'in') zoom(.82); else if (b.dataset.z === 'out') zoom(1.22); else if (b.dataset.z === 'reset') reset();
    else if (b.dataset.t != null) {
      const t = o.tools[+b.dataset.t], on = b.getAttribute('aria-pressed') !== 'true';
      b.setAttribute('aria-pressed', String(on)); t.fn(on);
    }
  });
  canvas.addEventListener('webglcontextlost', e => e.preventDefault());

  function dispose() {
    alive = false; cancelAnimationFrame(raf); clearTimeout(occLater); ro.disconnect(); if (io) io.disconnect();
    cleanups.forEach(f => { try { f(); } catch (_) { } });
    scene.traverse(ob => {
      if (ob.geometry) ob.geometry.dispose();
      const ms = Array.isArray(ob.material) ? ob.material : ob.material ? [ob.material] : [];
      ms.forEach(m => { Object.values(m).forEach(v => { if (v && v.isTexture) v.dispose(); }); m.dispose(); });
    });
    envRT.dispose(); pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss();
    wrap.remove();
  }
  api.project = p => { const r = canvas.getBoundingClientRect(); tmp.copy(p).project(camera); return { x: r.left + (tmp.x + 1) / 2 * r.width, y: r.top + (1 - tmp.y) / 2 * r.height }; };
  wrap.__v3 = api;
  return Object.assign(api, {
    scene, camera, renderer, wrap, canvas, over, kick, rayFrom, reset, focus, dispose,
    tick: f => ticks.push(f), item: it => items.push(it), items, cleanup: f => cleanups.push(f),
    setHome: h => { Object.assign(home, h); }, still: o.still
  });
}
function clearGroup(g) {
  g.traverse(ob => { if (ob.geometry) ob.geometry.dispose(); const ms = Array.isArray(ob.material) ? ob.material : ob.material ? [ob.material] : []; ms.forEach(m => m.dispose()); });
  while (g.children.length) g.remove(g.children[0]);
}

/* =========================================================
   可以玩的印表機
   ========================================================= */
// 花瓶的輪廓（和平面圖一樣）：[高度比例, 半徑]
const VASE_R = [[0, 37], [.1, 41.5], [.22, 43.5], [.45, 39.5], [.68, 33.5], [.88, 29], [.96, 29.2], [1, 30.5]];
function vaseR(t) {
  t = clamp(t, 0, 1);
  let i = 0; while (i < VASE_R.length - 2 && t > VASE_R[i + 1][0]) i++;
  const [t0, r0] = VASE_R[i], [t1, r1] = VASE_R[i + 1], f = (t - t0) / (t1 - t0);
  return (r0 + (r1 - r0) * (1 - Math.cos(f * Math.PI)) / 2) * .118;
}
export function printer(host, o) {
  const st = stage(host, { label: '可以旋轉的 3D 印表機', aspect: '1 / 1', target: [0, 31.5, 0], dist: 166, yaw: .55, pitch: .2, fov: 28, shadow: 44, disc: 46, still: o.still });
  const scene = st.scene, root = new THREE.Group(); scene.add(root);
  const NL = o.layers, VH = 12, LH = VH / NL, WALL = .45, SEG = 64;
  const BASE = 9.8, BED = 10.6, VC = V(0, BED, -1);
  const pick = [], partMats = Array.from({ length: o.names.length }, () => []);
  const mesh = (geo, mat, x, y, z, part, parent = root) => {
    const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    if (part != null) { m.userData.part = part; pick.push(m); }
    parent.add(m); return m;
  };
  const pm = (i, color, opt) => { const m = std(color, opt); partMats[i].push(m); return m; };
  const RB = (w, h, d, r = .5, s = 3) => new THREE.RoundedBoxGeometry(w, h, d, s, r);
  const BOX = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const CYL = (r1, r2, h, s = 32, open = false) => new THREE.CylinderGeometry(r1, r2, h, s, 1, open);
  const zCyl = (...a) => CYL(...a).rotateX(Math.PI / 2);
  const mFrame = std('#1b1f2b', { roughness: .4, metalness: .35 }), mAlu = () => std('#3a4257', { roughness: .32, metalness: .65 });
  const mSteel = std('#b4bcc8', { roughness: .25, metalness: .9 }), mBlack = std('#0b0d14', { roughness: .7 });

  // 底座、腳
  mesh(RB(44, 9, 46, .9), mFrame, 0, 5.3, 0);
  mesh(BOX(41, .14, .1), std('#3c4560'), 0, 8.9, 23.02);
  [[-19, -20], [19, -20], [-19, 20], [19, 20]].forEach(([x, z]) => mesh(CYL(1.5, 1.7, .8, 20), mBlack, x, .4, z));
  // 觸控螢幕（畫面用 canvas 即時畫）
  mesh(RB(13.2, 7.4, .5, .25, 2), pm(7, '#07080d', { roughness: .3 }), 0, 5.3, 23.1, 7);
  const scr = canvasTex(320, 180, (g, w, h, s1 = '就緒', s2 = '噴頭 25° 熱床 25°', bar = 0) => {
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#36b4ff'); gr.addColorStop(.6, '#3f5cf0'); gr.addColorStop(1, '#7a45ea');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(219,232,255,.3)'; g.fillRect(14, 14, 30, h - 28);
    g.fillStyle = '#dbe8ff'; [40, 72, 104, 136].forEach(y => { g.beginPath(); g.arc(29, y, 6, 0, 7); g.fill(); });
    g.textAlign = 'center'; g.fillStyle = '#fff';
    g.font = "700 34px system-ui,'Noto Sans TC',sans-serif"; g.fillText(s1, 182, 70);
    g.font = "24px system-ui,'Noto Sans TC',sans-serif"; g.fillStyle = '#e6eeff'; g.fillText(s2, 182, 108);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(84, 132, 196, 12);
    g.fillStyle = '#fff'; g.fillRect(84, 132, 196 * bar, 12);
  });
  mesh(new THREE.PlaneGeometry(11.9, 6.3), new THREE.MeshBasicMaterial({ map: scr.tex, toneMapped: false }), 0, 5.3, 23.37, 7);
  // 高溫警示貼紙
  const stk = canvasTex(128, 116, g => {
    g.lineJoin = 'round'; g.fillStyle = '#f2c200'; g.strokeStyle = '#111'; g.lineWidth = 8;
    g.beginPath(); g.moveTo(64, 8); g.lineTo(122, 108); g.lineTo(6, 108); g.closePath(); g.fill(); g.stroke();
    g.lineWidth = 5; g.beginPath();
    [44, 64, 84].forEach(x => { g.moveTo(x, 86); g.bezierCurveTo(x - 8, 74, x + 8, 64, x, 50); });
    g.stroke(); g.fillStyle = '#111'; g.fillRect(36, 92, 56, 6);
  });
  mesh(new THREE.PlaneGeometry(2.9, 2.6), pm(6, '#ffffff', { map: stk.tex, transparent: true, alphaTest: .4, roughness: .5 }), 16.4, 7.2, 23.03, 6);
  // USB 插孔（底座左側）和插著的隨身碟
  mesh(BOX(.3, 1.1, 2.6), pm(8, '#4f74ff', { emissive: '#1d3cff', emissiveIntensity: .15 }), -22.05, 4.6, 16.5, 8);
  mesh(RB(3.2, .85, 1.8, .22, 2), pm(8, '#d62f45', { roughness: .45 }), -23.5, 4.6, 16.5, 8);
  // 列印平台（熱床）
  mesh(BOX(34, .5, 34), pm(5, '#30384b', { roughness: .35, metalness: .6 }), 0, 10.05, -1, 5);
  mesh(RB(33, .32, 33, .12, 2), pm(5, '#ffffff', { map: peiTex(), roughness: .85, metalness: .12 }), 0, 10.45, -1, 5);

  // 機架：四根柱子、螺桿、上框
  [-21, 21].forEach(x => [-21.5, 18.5].forEach(z => mesh(BOX(2, 44.2, 2), mFrame, x, BASE + 22.1, z)));
  [-19.6, 19.6].forEach(x => mesh(CYL(.3, .3, 43, 12), mSteel, x, BASE + 22, -21.5));
  [-21.5, 18.5].forEach(z => mesh(BOX(44, 1.8, 2), mFrame, 0, 54.9, z));
  [-21, 21].forEach(x => mesh(BOX(2, 1.8, 38), mFrame, x, 54.9, -1.5));
  // 料盤
  mesh(BOX(.9, 6.4, .9), mFrame, -7, 59, -23.6);
  mesh(zCyl(.35, .35, 5.2, 12), mSteel, -7, 61.7, -21.4);
  const spool = new THREE.Group(); spool.position.set(-7, 61.7, -21.5); root.add(spool);
  const mFlange = pm(0, '#1d2230', { roughness: .3, metalness: .1 });
  [-1.65, 1.65].forEach(z => mesh(zCyl(5.6, 5.6, .3, 48), mFlange, 0, 0, z, 0, spool));
  const windTex = canvasTex(32, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.4); }).tex;
  windTex.colorSpace = THREE.NoColorSpace; windTex.wrapS = windTex.wrapT = THREE.RepeatWrapping;
  const mFil = pm(0, o.color || '#4f74ff', { map: windTex, roughness: .32 });
  mesh(zCyl(4.8, 4.8, 3.0, 48), mFil, 0, 0, 0, 0, spool);
  mesh(zCyl(1.7, 1.7, 3.4, 32), pm(0, '#d6dde8', { roughness: .4 }), 0, 0, 0, 0, spool);
  [0, 2.09, 4.19].forEach(a => mesh(zCyl(.42, .42, .1, 16), pm(0, '#eef3fa'), Math.cos(a) * 3.2, Math.sin(a) * 3.2, 1.82, 0, spool));

  // 會動的部分：橫樑整組上下（gZ）、橫樑前後（gY）、工具頭左右（head）
  const gZ = new THREE.Group(), gY = new THREE.Group(), head = new THREE.Group();
  root.add(gZ); gZ.add(gY); gY.add(head);
  const mBeam = pm(3, '#3a4257', { roughness: .32, metalness: .65 }), mBeamDark = pm(3, '#161a24', { roughness: .45, metalness: .3 });
  [-19.6, 19.6].forEach(x => mesh(BOX(1.2, 1.6, 40), mBeam, x, 5.4, -1.5, 3, gZ));
  [-21, 21].forEach(x => [-21.5, 18.5].forEach(z => mesh(RB(3, 2.6, 3, .3, 2), mBeamDark, x, 5.4, z, 3, gZ)));
  mesh(BOX(38, 2.4, 2.2), mBeam, 0, 5.4, -2.7, 3, gY);
  mesh(BOX(36, .8, .1), pm(3, '#6a3f2c', { roughness: .8 }), 0, 5.4, -1.56, 3, gY);
  mesh(BOX(36, .45, .9), pm(3, '#b4bcc8', { roughness: .25, metalness: .9 }), 0, 6.82, -2.7, 3, gY);
  [-19.6, 19.6].forEach(x => mesh(RB(2, 3, 3.2, .3, 2), mBeamDark, x, 5.4, -2.7, 3, gY));
  const mHead = pm(2, '#12151e', { roughness: .45, metalness: .2 });
  mesh(RB(4.8, 6.2, 4.4, .55), mHead, 0, 4.3, 0, 2, head);
  mesh(RB(4.6, .9, 4.2, .3, 2), pm(2, '#232838'), 0, 7.6, 0, 2, head);
  mesh(zCyl(1.75, 1.75, .3, 32), pm(2, '#07080d'), 0, 4.4, 2.25, 2, head);
  const rotor = new THREE.Group(); rotor.position.set(0, 4.4, 2.45); head.add(rotor);
  const mBlade = pm(2, '#2c3245');
  for (let i = 0; i < 5; i++) { const b = mesh(BOX(.55, 1.4, .06), mBlade, 0, 0, 0, 2, rotor); const a = i / 5 * Math.PI * 2; b.position.set(Math.sin(a) * .78, Math.cos(a) * .78, 0); b.rotation.z = -a + .5; }
  mesh(zCyl(.42, .42, .12, 16), pm(2, '#232838'), 0, 0, .04, 2, rotor);
  mesh(BOX(.25, 1.8, .5), std('#28d7ff', { emissive: '#28d7ff', emissiveIntensity: 1.6 }), 2.42, 4.6, 1.3, 2, head);
  mesh(BOX(1.7, .9, 1.5), pm(2, '#9aa3b2', { roughness: .3, metalness: .8 }), 0, 1.25, 0, 2, head);
  const mNoz = std('#c9a227', { roughness: .25, metalness: .9, emissive: '#ff6a1a', emissiveIntensity: 0 });
  mesh(CYL(.5, .08, 1, 16), mNoz, 0, .5, 0, 2, head);
  const hot = new THREE.PointLight(0xffa24a, 0, 9, 1.6); hot.position.set(0, .25, 0); head.add(hot);

  // 導料管（白色半透明，裡面是線材）和拖鏈：跟著工具頭重畫
  const mTube = std('#ffffff', { roughness: .15, transparent: true, opacity: .55, depthWrite: false });
  const mTubeFil = pm(1, o.color || '#4f74ff', { roughness: .3 });
  partMats[1].push(mTube);
  const tube = mesh(new THREE.BufferGeometry(), mTube, 0, 0, 0, 1), tubeFil = mesh(new THREE.BufferGeometry(), mTubeFil, 0, 0, 0, 1);
  tube.castShadow = false;
  const LINKS = 80, mChain = pm(4, '#171a24', { roughness: .55 });
  const chain = new THREE.InstancedMesh(BOX(1, .75, 1.35), mChain, LINKS);
  chain.castShadow = chain.receiveShadow = true; chain.userData.part = 4; pick.push(chain); root.add(chain);
  let tubeCurve = null, chainCurve = null;
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), X = V(1, 0, 0), ONE = V(1, 1, 1);
  function cables(hx, ty, hz) {
    tubeCurve = new THREE.CatmullRomCurve3([V(-7, 56.4, -19.6), V(-7, 56.2, -15), V((-7 + hx) / 2, Math.max(56, ty + 8) - (56 - ty) * .25 + 4, (-15 + hz) / 2), V(hx, ty + 12, hz), V(hx, ty + 8.05, hz)], false, 'centripetal');
    tube.geometry.dispose(); tube.geometry = new THREE.TubeGeometry(tubeCurve, 64, .34, 8);
    tubeFil.geometry.dispose(); tubeFil.geometry = new THREE.TubeGeometry(tubeCurve, 64, .13, 6);
    const A = V(19.6, 53.9, -9), B = V(hx + 2.5, ty + 6.6, hz - 1.2);
    chainCurve = new THREE.CatmullRomCurve3([A, V(18.6, 51, -8.2), A.clone().lerp(B, .5).add(V(2.5, 1.5, .5)), V(hx + 4.5, ty + 8.6, hz - 1.5), B], false, 'centripetal');
    const n = clamp(Math.round(chainCurve.getLength() / .95), 6, LINKS);
    chain.count = n;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), p = chainCurve.getPointAt(u), t = chainCurve.getTangentAt(u);
      Q.setFromUnitVectors(X, t); M4.compose(p, Q, ONE); chain.setMatrixAt(i, M4);
    }
    chain.instanceMatrix.needsUpdate = true; chain.computeBoundingSphere();
  }

  // 花瓶：每一層是一圈有弧度的薄牆，所以看得到一條一條的層紋
  const vase = new THREE.Group(); vase.position.copy(VC); root.add(vase);
  const layers = [];
  for (let k = 0; k < NL; k++) {
    const r = vaseR((k + .5) / NL), y0 = k * LH, y1 = y0 + LH;
    const pts = [V2(r - WALL, y0 + .004), V2(r - .05, y0 + .004), V2(r + .03, y0 + LH * .5), V2(r - .05, y1 - .004), V2(r - WALL, y1 - .004), V2(r - WALL, y0 + .004)];
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, SEG), mBlack);
    m.visible = false; m.castShadow = m.receiveShadow = true; m.userData.c = null;
    vase.add(m); layers.push(m);
  }
  const vaseMats = new Map();
  const vaseMat = c => {
    if (!vaseMats.has(c)) { const m = std(c, { roughness: .5, metalness: 0, side: THREE.DoubleSide }); m.color.multiplyScalar(.8); vaseMats.set(c, m); }
    return vaseMats.get(c);
  };
  const purgeG = new THREE.Group(); purgeG.position.set(-14.5, BED, -15.5); root.add(purgeG);

  // 零件圓點（HTML 按鈕，鍵盤也能用）
  const cur = { hx: -8, hz: 3, ty: BED + 24 };
  const anchors = [
    () => V(-7, 61.7, -19.6),
    () => tubeCurve.getPoint(.5),
    () => V(cur.hx, cur.ty + 5.4, cur.hz + 2.3),
    () => V(cur.hx > 0 ? -9 : 9, cur.ty + 5.4, cur.hz - 1.5),
    () => chainCurve.getPointAt(.42),
    () => V(11, BED + .1, 10),
    () => V(16.4, 7.2, 23.1),
    () => V(0, 5.3, 23.45),
    () => V(-23.6, 4.6, 16.5)
  ];
  let mode = 'explore';
  const dots = o.names.map((n, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lpHot lp3Dot'; b.dataset.i = i; b.setAttribute('aria-label', n);
    b.innerHTML = `<span class="lp3Lbl">${esc(n)}</span>`;
    st.over.appendChild(b);
    st.item({ el: b, at: anchors[i], part: i, hidden: () => mode === 'print' });
    return b;
  });
  st.occluders = pick;

  // 滑鼠移到零件上會亮；選到的零件一直亮著
  let sel = -1, hov = -1;
  const flashes = new Map();
  function glow() {
    partMats.forEach((ms, i) => {
      const f = flashes.get(i), v = f ? f.v : i === sel ? .55 : i === hov ? .32 : 0, c = f ? f.c : '#4f74ff';
      ms.forEach(m => { m.emissive.set(c); m.emissiveIntensity = v; });
    });
    st.kick();
  }
  st.tick(() => {
    if (!flashes.size) return false;
    const now = performance.now();
    let changed = false;
    flashes.forEach((f, i) => { if (now > f.until) { flashes.delete(i); changed = true; } });
    if (changed) glow();
    return flashes.size > 0;
  });
  const partAt = ray => { const h = ray.intersectObjects(pick, false)[0]; return h ? h.object.userData.part : -1; };
  let hoverBed = null;
  const bedPlane = new THREE.Plane(V(0, 1, 0), -BED), hitP = V();
  st.onHover = ray => {
    if (mode === 'print') {
      hoverBed = ray.ray.intersectPlane(bedPlane, hitP) ? V(clamp(hitP.x, -15, 15), 0, clamp(hitP.z, -15, 13)) : null;
      st.canvas.style.cursor = '';
      return;
    }
    const p = partAt(ray);
    st.canvas.style.cursor = p >= 0 ? 'pointer' : '';
    if (p !== hov) { hov = p; glow(); }
  };
  st.onLeave = () => { hoverBed = null; if (hov !== -1) { hov = -1; glow(); } };
  st.onPick = ray => { if (mode === 'print') return; const p = partAt(ray); if (p >= 0) o.onPick(p); };

  // 每一格畫面由 lab.js 呼叫：照遊戲狀態擺好機台
  const purge = (old, nu) => {
    clearGroup(purgeG);
    [[old, 0], [nu, 1.6]].forEach(([c, z]) => {
      const pts = []; for (let i = 0; i <= 14; i++) pts.push(V(i * .45, .25 + Math.abs(Math.sin(i * 1.3)) * .35, z + Math.sin(i * 1.9) * .5));
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 60, .28, 8), vaseMat(c).clone());
      m.castShadow = true; purgeG.add(m);
    });
    st.kick();
  };
  let lastU = performance.now(), sig = '', tubeAt = '', scrTxt = '', lastCol = '';
  function update(S, s1, s2, bar) {
    const now = performance.now(), dt = Math.min(.05, (now - lastU) / 1000); lastU = now;
    const t = { hx: -8, hz: 3, ty: BED + (S.layer ? Math.max(S.layer * LH + 7, 24) : 24) };
    let snap = false;
    const r0 = vaseR(.5 / NL) - WALL / 2;
    if (S.phase === 'home' || S.phase === 'heat') { t.hx = VC.x; t.hz = VC.z + r0; t.ty = BED + LH + .02; }
    else if (S.phase === 'print') {
      const k = Math.min(S.layer, NL - 1), f = clamp(S.lt / .22, 0, 1), a = f * Math.PI * 2, r = vaseR((k + .5) / NL) - WALL / 2;
      t.hx = VC.x + Math.sin(a) * r; t.hz = VC.z + Math.cos(a) * r; t.ty = BED + (k + 1) * LH + .02;
      snap = Math.hypot(cur.hx - t.hx, cur.hz - t.hz) < 2.5 && Math.abs(cur.ty - t.ty) < 1;
    } else if (S.phase === 'swap') { t.hx = -14.5; t.hz = -15.5; t.ty = BED + Math.max(2, (S.layer + 1) * LH + 1.5); }
    else if (mode === 'print' && hoverBed) { t.hx = hoverBed.x; t.hz = hoverBed.z; t.ty = BED + (S.layer ? S.layer * LH + 3 : 2.5); }
    const k = o.still() || snap ? 1 : 1 - Math.exp(-dt * (S.phase === 'print' ? 14 : 6));
    cur.hx += (t.hx - cur.hx) * k; cur.hz += (t.hz - cur.hz) * k; cur.ty += (t.ty - cur.ty) * k;
    gZ.position.y = cur.ty; gY.position.z = cur.hz; head.position.x = cur.hx;
    spool.rotation.z = -S.spool * Math.PI / 180; rotor.rotation.z = -S.fan * Math.PI / 180;
    const heat = S.phase === 'print' ? 1 : S.phase === 'heat' ? S.temp / 220 * .8 : Math.max(0, (S.temp - 40) / 180) * .6;
    mNoz.emissiveIntensity = heat * 2.2; hot.intensity = heat * 5;
    // 花瓶的每一層：顏色、看得到幾層、正在印的那一層畫到哪裡
    const shown = S.phase === 'done' ? NL : S.bands.length ? Math.min(NL, S.layer) : 0;
    const part = S.phase === 'print' && S.layer < NL ? Math.floor(clamp(S.lt / .22, 0, 1) * SEG) : 0;
    let vis = '';
    layers.forEach((m, i) => {
      const on = i < shown || (i === shown && part > 0);
      m.visible = on;
      if (!on) return;
      let c = S.bands.length ? S.bands[0][1] : '#4f74ff';
      for (const b of S.bands) if (b[0] <= i) c = b[1];
      if (m.userData.c !== c) { m.material = vaseMat(c); m.userData.c = c; }
      m.geometry.setDrawRange(0, i < shown ? Infinity : part * 6 * 5);
    });
    vis = shown + ':' + part + ':' + S.bands.length;
    const col = S.next || S.color;
    if (col !== lastCol) { lastCol = col; mFil.color.set(col); mTubeFil.color.set(col); }
    const txt = s1 + '|' + s2 + '|' + bar.toFixed(3);
    if (txt !== scrTxt) { scrTxt = txt; scr.redraw(s1, s2, bar); }
    const pos = [cur.hx, cur.ty, cur.hz].map(v => v.toFixed(2)).join(',');
    if (pos !== tubeAt) { tubeAt = pos; cables(cur.hx, cur.ty, cur.hz); }
    const s = [pos, (S.spool % 360).toFixed(1), (S.fan % 360).toFixed(0), heat.toFixed(2), vis, txt, col].join('|');
    if (s !== sig) { sig = s; st.kick(); }
  }
  cables(cur.hx, cur.ty, cur.hz);
  gZ.position.y = cur.ty; gY.position.z = cur.hz; head.position.x = cur.hx;

  return {
    update,
    setMode(m) { mode = m; sel = -1; hov = -1; hoverBed = null; st.canvas.style.cursor = ''; glow(); },
    select(i) { sel = i; glow(); },
    flash(i, ok) { flashes.set(i, { c: ok ? '#19c27a' : '#ff4d6d', v: .9, until: performance.now() + 650 }); glow(); },
    purge, clear() { clearGroup(purgeG); st.kick(); },
    dot: i => dots[i],
    dispose: st.dispose
  };
}

/* =========================================================
   參數實驗室：測試模型（圓頂塔＋L 形懸臂）
   ========================================================= */
const mx = x2 => (x2 - 220) * .07, my = y2 => (226 - y2) * .07;
export function params(host, o) {
  let cut = false, lastP = null, lastR = null;
  const st = stage(host, {
    label: '3D 測試模型', aspect: '420 / 272', target: [0, 4.8, 0], dist: 37, yaw: .42, pitch: .3, fov: 30, shadow: 16, disc: 18, still: o.still,
    tools: [{ label: '剖開看內部', title: '把左邊的圓頂塔切開，看裡面的牆和填充', fn: on => { cut = on; if (on) st.focus([CX + .6, YCUT - 1, 0], 17, .95); else st.reset(); if (lastP) update(lastP, lastR); } }]
  });
  const plate = new THREE.Mesh(new THREE.RoundedBoxGeometry(27.5, .8, 12, 2, .25), std('#ffffff', { map: peiTex(), roughness: .85, metalness: .12 }));
  plate.position.y = -.4; plate.receiveShadow = true; st.scene.add(plate);
  const g = new THREE.Group(); st.scene.add(g);
  const GR = gradFor(-12, 12, 0, 12);
  const CX = mx(90), R = 40 * .07, H0 = my(112), H1 = my(60);
  // 剖開：把圓頂塔從中間高度橫切，從上面往下看得到一圈一圈的牆和裡面的填充
  const YCUT = H0 * .62, clipZ = [new THREE.Plane(V(0, -1, 0), YCUT)];

  function update(P, r) {
    lastP = P; lastR = r;
    clearGroup(g);
    const rnd = seeded(7), lp = P.lh * 1.96;
    const add = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
    // 圓頂塔：一層一層疊起來，層高越大越看得到階梯
    const radAt = y => y <= H0 ? R : R * Math.sqrt(Math.max(0, 1 - ((y - H0) / (H1 - H0)) ** 2));
    const bad = new Set();
    if (r.under) for (let i = 0; i < 6; i++) bad.add(Math.floor(rnd() * (H0 / lp)));
    const crack = r.sep ? Math.round(3.1 / lp) : -1;
    const pts = [V2(0, 0)];
    let n = 0;
    for (let y = 0; y < H1 - 1e-4; y += lp, n++) {
      const y1 = Math.min(H1, y + lp), ym = (y + y1) / 2;
      let rr = radAt(ym);
      if (rr < .12) break;
      if (bad.has(n)) rr -= .14;
      if (n === crack) rr -= .3;
      const b = Math.min(.07, lp * .2);
      pts.push(V2(rr - b, y + .002), V2(rr, ym), V2(rr - b, y1 - .002));
    }
    pts.push(V2(0, pts[pts.length - 1].y));
    const domeMat = printMat({ lh: lp, grad: GR, side: cut ? THREE.DoubleSide : THREE.FrontSide, clip: cut ? clipZ : null });
    add(new THREE.LatheGeometry(pts, 72), domeMat, CX, 0, 0);
    // L 形支架（懸臂下垂時改成垂下來的形狀）
    const s = new THREE.Shape();
    s.moveTo(mx(250), my(226)); s.lineTo(mx(250), my(80)); s.lineTo(mx(382), my(80));
    if (r.droop) {
      s.quadraticCurveTo(mx(390), my(84), mx(388), my(98)); s.lineTo(mx(384), my(122));
      s.quadraticCurveTo(mx(378), my(132), mx(370), my(116)); s.quadraticCurveTo(mx(360), my(106), mx(344), my(108));
      s.quadraticCurveTo(mx(326), my(110), mx(312), my(102)); s.lineTo(mx(300), my(104));
    } else { s.lineTo(mx(382), my(104)); s.lineTo(mx(300), my(104)); }
    s.lineTo(mx(300), my(226)); s.closePath();
    const lGeo = new THREE.ExtrudeGeometry(s, { depth: 3.3, bevelEnabled: true, bevelThickness: .1, bevelSize: .08, bevelSegments: 2, curveSegments: 18 });
    lGeo.translate(0, 0, -1.65);
    add(lGeo, printMat({ lh: lp, grad: GR }));
    // 鬼影：往旁邊偏一點的半透明重影
    if (r.ghost) {
      const gm = new THREE.MeshBasicMaterial({ color: '#4f74ff', transparent: true, opacity: .16 * r.ghost, depthWrite: false });
      add(new THREE.LatheGeometry(pts, 48), gm, CX + .2 * r.ghost, 0, 0, false);
      add(lGeo.clone(), gm, .2 * r.ghost, 0, 0, false);
    }
    // 支撐
    if (P.support) {
      const ms = std('#b3bfd2', { roughness: .85 }), top = my(106), xs = [];
      for (let x2 = 304; x2 <= 378; x2 += 8) xs.push(mx(x2));
      const zs = [-1.3, -.43, .43, 1.3], im = new THREE.InstancedMesh(new THREE.BoxGeometry(.2, top, .2), ms, xs.length * zs.length);
      let i = 0; xs.forEach(x => zs.forEach(z => { M.makeTranslation(x, top / 2, z); im.setMatrixAt(i++, M); }));
      im.castShadow = true; g.add(im);
      add(new THREE.BoxGeometry(mx(380) - mx(302), .16, 3.1), ms, (mx(380) + mx(302)) / 2, top + .06, 0);
    }
    // 拉絲：兩個模型之間的細絲
    const mStr = std('#6b3cf0', { roughness: .4, transparent: true, opacity: .8 });
    for (let i = 0; i < r.strings; i++) {
      const y = my(120 + i * 13 + rnd() * 6), sag = (6 + rnd() * 10) * .07, z = (rnd() - .5) * 2.2;
      const c = new THREE.CatmullRomCurve3([V(CX + R - .05, y, z * .6), V((CX + R + mx(250)) / 2, y - sag, z), V(mx(250) + .02, y + (rnd() - .5) * .4, z * .8)]);
      add(new THREE.TubeGeometry(c, 24, .035, 5), mStr, 0, 0, 0, false);
    }
    // 懸臂垂下來的線
    if (r.droop) [[330, 1.3], [352, 1.1], [372, .9]].forEach(([x2, d], i) => {
      const x = mx(x2), y = my(i === 2 ? 118 : 108);
      const c = new THREE.CatmullRomCurve3([V(x, y + .1, .3 - i * .4), V(x - .15, y - d * .5, .35 - i * .4), V(x + .1, y - d, .2 - i * .4)]);
      add(new THREE.TubeGeometry(c, 16, .06, 6), std('#7a3cf0', { roughness: .4 }), 0, 0, 0, false);
    });
    const mDark = std('#0a1224', { roughness: .8, transparent: true, opacity: .55 });
    // 擠出不足：支架正面也有缺口
    if (r.under) for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(.5 + rnd() * 1.2, .12, .06), mDark, mx(254) + rnd() * 2, 1 + rnd() * 8.5, 1.72, false);
    // 層間黏不牢：裂開的一圈
    if (r.sep) {
      const y = my(168);
      [[0, 1.73, 3.5, .1], [0, -1.73, 3.5, .1]].forEach(([dx, z, w]) => add(new THREE.BoxGeometry(w, .12, .1), mDark, (mx(250) + mx(300)) / 2 + dx, y, z, false));
      [mx(250) - .02, mx(300) + .02].forEach(x => add(new THREE.BoxGeometry(.1, .12, 3.4), mDark, x, y, 0, false));
    }
    // 小疙瘩（溫度太高）和受潮的氣泡
    const nb = (r.blobs ? 10 : 0) + (r.wet ? 14 : 0);
    for (let i = 0; i < nb; i++) {
      const wet = r.wet && (!r.blobs || i >= 10), rad = .07 + rnd() * .11;
      const mat = wet ? std('#ffffff', { roughness: .2, transparent: true, opacity: .8 }) : std('#c43fb0', { roughness: .35 });
      if (rnd() < .55) { const a = (rnd() - .5) * 2.2; add(new THREE.SphereGeometry(rad, 10, 8), mat, CX + Math.sin(a) * R, .8 + rnd() * 6.8, Math.cos(a) * R, false); }
      else add(new THREE.SphereGeometry(rad, 10, 8), mat, mx(253) + rnd() * 3.1, .8 + rnd() * 8.6, 1.72, false);
    }
    // 剖開：看得到每一圈牆和裡面的填充
    if (cut) {
      const wt = .28, h = H0 - .25;
      const mIn = std('#8b6cff', { roughness: .5, clippingPlanes: clipZ, side: THREE.DoubleSide });
      for (let i = 1; i < P.walls; i++) {
        const rr = R - i * wt;
        add(new THREE.CylinderGeometry(rr, rr, h, 56, 1, true), printMat({ lh: lp, grad: GR, side: THREE.DoubleSide, clip: clipZ }), CX, h / 2 + .05, 0, false);
      }
      // 切面上的每一圈牆
      const mFace = new THREE.MeshBasicMaterial({ color: '#28d7ff', toneMapped: false, side: THREE.DoubleSide });
      for (let i = 0; i < P.walls; i++) {
        const ring = new THREE.RingGeometry(R - (i + 1) * wt + .035, R - i * wt - .035, 64).rotateX(-Math.PI / 2);
        add(ring, mFace, CX, YCUT + .004, 0, false);
      }
      const rin = R - P.walls * wt - .03;
      add(new THREE.CylinderGeometry(rin + .02, rin + .02, .3, 48), std('#e6ebf5', { roughness: .8 }), CX, .15, 0, false);
      if (P.infill > 0 && rin > .2) {
        const sp = clamp(.5 / (P.infill / 100), .4, 6), list = [];
        [1, -1].forEach(sg => { for (let d = -rin + sp / 2; d < rin; d += sp) { const half = Math.sqrt(Math.max(0, rin * rin - d * d)); if (half > .05) list.push([sg, d, half]); } });
        const n = Math.max(1, list.length), q = new THREE.Quaternion();
        const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, .07), mIn, n);
        // 填充在切面上的線（和旁邊的平面橫切圖一樣是斜格子）
        const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(1, .03, .1), new THREE.MeshBasicMaterial({ color: '#ff6fcf', toneMapped: false }), n);
        list.forEach(([sg, d, half], i) => {
          const a = sg * Math.PI / 4, nx = Math.cos(a + Math.PI / 2), nz = -Math.sin(a + Math.PI / 2);
          q.setFromAxisAngle(V(0, 1, 0), a);
          M.compose(V(CX + nx * d, H0 / 2, nz * d), q, V(half * 2, H0 - .6, 1)); im.setMatrixAt(i, M);
          M.compose(V(CX + nx * d, YCUT + .008, nz * d), q, V(half * 2, 1, 1)); cap.setMatrixAt(i, M);
        });
        im.count = cap.count = list.length; g.add(im, cap);
      }
    }
    st.kick();
  }
  const M = new THREE.Matrix4();
  return { update, dispose: st.dispose };
}

/* =========================================================
   列印醫生：6 位病人
   ========================================================= */
const dx6 = x2 => (x2 - 180) * .066, dy6 = y2 => (198 - y2) * .066;
const CASE3 = {
  '翹曲': (add, pm) => {
    const geo = new THREE.BoxGeometry(15, 1.5, 3.6, 72, 2, 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), a = Math.max(0, Math.abs(x) - 4.6); p.setY(i, p.getY(i) + a * a * .075); }
    geo.computeVertexNormals();
    add(geo, pm(), 0, .75, 0);
    return [[-6.4, .9, 0, 3.4, 2.6, 4.6], [6.4, .9, 0, 3.4, 2.6, 4.6]];
  },
  '拉絲': (add, pm) => {
    [-4.6, 4.6].forEach(x => add(new THREE.RoundedBoxGeometry(2.4, 7.6, 2.4, 2, .15), pm(), x, 3.8, 0));
    const r = seeded(3), m = std('#7a5cff', { roughness: .4, transparent: true, opacity: .85 });
    for (let i = 0; i < 9; i++) {
      const y = 1.1 + i * .72, z = (r() - .5) * 1.6, sag = .25 + (i % 3) * .18;
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(-3.42, y, z), V(0, y - sag, z + (r() - .5) * .5), V(3.42, y + (r() - .5) * .3, z * .7)]), 24, .03, 5), m, 0, 0, 0, false);
    }
    return [[0, 3.9, 0, 6.9, 7.2, 2.6]];
  },
  '炒麵': (add, pm) => {
    add(new THREE.RoundedBoxGeometry(3, 1.4, 2.4, 2, .12), pm(), -6, .7, 1.4).rotation.y = .45;
    const hd = std('#12151e', { roughness: .45, metalness: .2 });
    add(new THREE.RoundedBoxGeometry(3.4, 3.8, 3, 2, .35), hd, 2.2, 8.6, 0);
    add(new THREE.CylinderGeometry(.9, .9, .2, 24).rotateX(Math.PI / 2), std('#07080d'), 2.2, 8.7, 1.52);
    add(new THREE.CylinderGeometry(.35, .07, .8, 14), std('#c9a227', { roughness: .25, metalness: .9 }), 2.2, 6.3, 0);
    const r = seeded(11), pts = [V(2.2, 5.9, 0)];
    for (let i = 0; i < 70; i++) { const a = r() * 6.283, b = r() * 6.283, rad = .6 + r() * 2.2; pts.push(V(2.2 + Math.cos(a) * rad * 1.15, Math.max(.15, 2.4 + Math.sin(b) * rad * .85), Math.sin(a) * rad * .8)); }
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', .35), 900, .075, 5), pm(), 0, 0, 0);
    return [[2.2, 2.6, 0, 6.2, 5.6, 5]];
  },
  '層移': (add, pm) => {
    add(new THREE.BoxGeometry(4, 5.4, 4), pm(), -1.1, 2.7, 0);
    add(new THREE.BoxGeometry(4, 4.4, 4), pm(), 1.5, 5.4 + 2.2, 0);
    return [[.2, 5.4, 0, 8.2, 2.8, 4.8]];
  },
  '大象腳': (add, pm) => {
    add(new THREE.BoxGeometry(5, 8, 4), pm(), 0, 4.8, 0);
    const geo = new THREE.BoxGeometry(5, .8, 4, 1, 2, 1), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = p.getY(i) < 0 ? 1.13 : p.getY(i) < .1 ? 1.08 : 1.02; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    geo.computeVertexNormals();
    add(geo, pm(), 0, .4, 0);
    return [[0, .8, 0, 7, 1.9, 5.8]];
  },
  '懸空下垂': (add, pm) => {
    const s = new THREE.Shape();
    s.moveTo(dx6(96), dy6(198)); s.lineTo(dx6(96), dy6(76)); s.lineTo(dx6(256), dy6(76));
    s.quadraticCurveTo(dx6(266), dy6(80), dx6(266), dy6(92)); s.lineTo(dx6(262), dy6(118));
    s.quadraticCurveTo(dx6(256), dy6(126), dx6(250), dy6(112)); s.quadraticCurveTo(dx6(240), dy6(100), dx6(222), dy6(104));
    s.quadraticCurveTo(dx6(200), dy6(108), dx6(180), dy6(100)); s.quadraticCurveTo(dx6(160), dy6(94), dx6(140), dy6(98));
    s.lineTo(dx6(140), dy6(198)); s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 2.8, bevelEnabled: true, bevelThickness: .08, bevelSize: .07, bevelSegments: 2, curveSegments: 18 });
    geo.translate(0, 0, -1.4);
    add(geo, pm(), 0, 0, 0);
    const m = std('#7a3cf0', { roughness: .4 });
    [[190, 104, 1.4, .5], [226, 106, 1.3, -.2], [252, 116, 1.1, .7]].forEach(([x2, y2, d, z]) => {
      const x = dx6(x2), y = dy6(y2);
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(x, y + .1, z), V(x - .18, y - d * .5, z + .1), V(x + .12, y - d, z - .05)]), 16, .06, 6), m, 0, 0, 0, false);
    });
    return [[dx6(203), dy6(100), 0, dx6(270) - dx6(136), 3.3, 3.6]];
  }
};
export function doctor(host, o) {
  const st = stage(host, { label: '印壞的作品，可以旋轉', aspect: '3 / 2', target: [0, 3.6, 0], dist: 28, yaw: .45, pitch: .3, fov: 30, shadow: 13, disc: 14, still: o.still });
  const plate = new THREE.Mesh(new THREE.RoundedBoxGeometry(19, .8, 10, 2, .25), std('#ffffff', { map: peiTex(), roughness: .85, metalness: .12 }));
  plate.position.y = -.4; plate.receiveShadow = true; st.scene.add(plate);
  const g = new THREE.Group(); st.scene.add(g);
  const GR = gradFor(-8, 8, 0, 9);
  const hidden = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false });
  const shown = new THREE.MeshBasicMaterial({ color: '#4f74ff', transparent: true, opacity: .14, depthWrite: false });
  const edge = new THREE.LineBasicMaterial({ color: '#28d7ff' });
  let proxies = [], solids = [], aim = false;
  const marks = [];
  function clearMarks() { marks.forEach(m => m.el.remove()); marks.length = 0; st.items.length = 0; }
  function show(name) {
    clearGroup(g); clearMarks(); proxies = []; solids = [];
    const add = (geo, mat, x = 0, y = 0, z = 0, cast = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; g.add(m); solids.push(m); return m; };
    const pm = () => printMat({ lh: .24, grad: GR });
    const hot = (CASE3[name] || CASE3['層移'])(add, pm);
    hot.forEach(([x, y, z, sx, sy, sz]) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), hidden); p.position.set(x, y, z); p.renderOrder = 2;
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(p.geometry), edge); e.visible = false; p.add(e);
      g.add(p); proxies.push(p);
    });
    st.reset(); st.kick();
  }
  function mark(p, ok) {
    const el = document.createElement('span');
    el.className = 'dc3Mark ' + (ok ? 'ok' : 'no'); el.setAttribute('aria-hidden', 'true');
    st.over.appendChild(el);
    const it = { el, at: () => p }; marks.push(it); st.item(it); st.kick();
  }
  st.onHover = ray => { st.canvas.style.cursor = aim ? 'crosshair' : ''; };
  st.onPick = ray => {
    if (!aim) return;
    const h = ray.intersectObjects([...proxies, ...solids, plate], false)[0];
    if (!h) return;
    o.onPick(proxies.includes(h.object), h.point.clone());
  };
  st.hot = () => proxies.map(p => p.position.clone());
  return {
    show, mark,
    aim(on) { aim = on; st.canvas.style.cursor = on ? 'crosshair' : ''; },
    reveal() { proxies.forEach(p => { p.material = shown; p.children[0].visible = true; }); st.kick(); },
    dispose: st.dispose
  };
}
