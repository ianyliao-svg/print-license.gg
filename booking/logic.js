// 列印預約：規則與計算
// 網頁（示範模式）和 Google Apps Script（正式資料）共用這一個檔案。
// 部署時，在 Apps Script 新增一個叫「Logic」的指令碼檔案，把這個檔案的內容整個貼進去。
var Logic = (function () {
  'use strict';
  var MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR, TZ = 8 * HOUR; // 台灣時間 UTC+8，沒有日光節約時間

  var R = {
    machines: ['1', '2', '3'],
    names: { '1': '一號機', '2': '二號機', '3': '三號機' },
    slot: 30,          // 時段單位（分鐘）
    buffer: 15,        // 每筆預約後面留給取件、清平台的時間（分鐘）
    maxEst: 12 * 60,   // 切片預估時間最長 12 小時
    aheadDays: 7,      // 最多預約 7 天內
    maxOpen: 2,        // 每人同時最多 2 筆還沒完成的預約
    earlyStart: 15,    // 最早可以提前 15 分鐘按「開始列印」
    noShow: 20,        // 開始時間過了 20 分鐘還沒按「開始列印」＝沒來
    startPoints: 10,   // 每人 10 點
    suspendDays: 14,   // 點數扣完停權 14 天
    shotDays: 30,      // 截圖保存 30 天
    passScore: 80,     // 結業考及格分數（要和 course.js 的 passScore 一樣）
    requireLicense: true, // 預約時檢查學號有沒有列印駕照（接上試算表後才會檢查）
    penalties: [
      { key: 'noshow', name: '預約了沒來（開始時間過了 20 分鐘還沒按「開始列印」）', pts: 2, auto: true },
      { key: 'overtime', name: '超時（預約時間結束了還沒按「已完成」，也沒有延長）', pts: 2, auto: true },
      { key: 'mess', name: '沒取件、沒清平台或沒退料', pts: 1 },
      { key: 'filament', name: '用了不是拓竹（Bambu Lab）官方的線材', pts: 3 },
      { key: 'other', name: '其他（器材長判定）', pts: 1 }
    ]
  };
  var STATUS = { booked: '已預約', printing: '列印中', done: '已完成', cancelled: '已取消', noshow: '未到' };
  var WEEK = '日一二三四五六';

  /* ---------- 時間 ---------- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parts(ms) {
    var d = new Date(ms + TZ);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), dow: d.getUTCDay() };
  }
  function fmt(ms) { if (!ms) return ''; var p = parts(ms); return p.y + '-' + pad(p.mo) + '-' + pad(p.d) + ' ' + pad(p.h) + ':' + pad(p.mi); }
  function parse(s) {
    if (typeof s === 'number') return s;
    if (s && typeof s.getTime === 'function') return s.getTime();
    var m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?/.exec(String(s || '').trim());
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) - TZ : 0;
  }
  function dayStart(ms) { return Math.floor((ms + TZ) / DAY) * DAY - TZ; }
  function dateKey(ms) { return fmt(ms).slice(0, 10); }
  function clock(ms) { var p = parts(ms); return pad(p.h) + ':' + pad(p.mi); }
  function day(ms) { var p = parts(ms); return p.mo + '/' + p.d + '（' + WEEK[p.dow] + '）'; }
  function label(ms) { return day(ms) + ' ' + clock(ms); }
  function floorSlot(ms) { var s = R.slot * MIN; return Math.floor(ms / s) * s; }
  // 預約長度＝切片預估時間＋15 分鐘取件清理，再進位到 30 分鐘
  function lenFor(est) { return Math.ceil((est + R.buffer) / R.slot) * R.slot; }
  function hm(min) { var h = Math.floor(min / 60), m = min % 60; return ((h ? h + ' 小時' : '') + (m ? (h ? ' ' : '') + m + ' 分' : '')) || '0 分'; }

  /* ---------- 小工具 ---------- */
  function Fail(msg, extra) { this.message = msg; this.extra = extra || {}; }
  function fail(msg, extra) { throw new Fail(msg, extra); }
  function normSid(s) { return String(s || '').replace(/\s+/g, '').toUpperCase(); }
  function fresh() {
    var machines = {};
    R.machines.forEach(function (m) { machines[m] = { down: false, note: '' }; });
    return { bookings: [], people: {}, log: [], machines: machines, closed: [] };
  }
  function mc(db, m) { return (db.machines && db.machines[m]) || { down: false, note: '' }; }
  function penaltyDef(key) { for (var i = 0; i < R.penalties.length; i++) if (R.penalties[i].key === key) return R.penalties[i]; return null; }
  function pub(b) {
    return { id: b.id, machine: b.machine, start: b.start, end: b.end, est: b.est, status: b.status, startedAt: b.startedAt, doneAt: b.doneAt,
      overtime: !!b.overtime, name: b.name, tail: String(b.sid).slice(-3), shot: !!b.shot };
  }
  function full(b) { var o = pub(b); o.sid = b.sid; o.created = b.created; o.note = b.note || ''; return o; }
  function addLog(db, now, type, who, delta, note, by, b) {
    db.log.push({ t: now, sid: who ? who.sid : '', name: who ? who.name : '', type: type, delta: delta || 0, note: note || '', by: by || '學員', booking: b ? b.id : '' });
    db.dirty = true;
  }
  function person(db, sid, name, now) {
    var p = db.people[sid];
    if (!p) { p = db.people[sid] = { sid: sid, name: name || '', points: R.startPoints, until: 0, updated: now }; db.dirty = true; }
    else if (name && p.name !== name) { p.name = name; p.updated = now; db.dirty = true; }
    return p;
  }
  function suspendedMsg(p, now) {
    return now < p.until
      ? '你的點數已經扣完，停權到 ' + dateKey(p.until) + '。停權結束後要重考列印駕照結業考，再請器材組恢復點數。'
      : '你的點數已經扣完。請重考列印駕照結業考，再請器材組恢復點數。';
  }

  /* ---------- 時段與機台 ---------- */
  function closedOn(db, key) { for (var i = 0; i < db.closed.length; i++) if (db.closed[i].date === key) return db.closed[i]; return null; }
  // 預約時間不能碰到週末或不開放的日子
  function windowError(db, s, e) {
    for (var t = dayStart(s); t < e; t += DAY) {
      var p = parts(t);
      if (p.dow === 0 || p.dow === 6) return '只開放平日：預約不能碰到週六、週日，週五的預約最晚要在 24:00 前結束。';
      var c = closedOn(db, dateKey(t));
      if (c) return dateKey(t) + ' 不開放' + (c.note ? '（' + c.note + '）' : '') + '。';
    }
    return '';
  }
  // 這筆預約佔用機台的時間；已完成、已取消、未到的不佔用。超時中的至少佔到下一個時段
  function holds(b, now) {
    var s = b.startedAt && b.startedAt < b.start ? b.startedAt : b.start;
    if (b.status === 'booked') return [s, b.end];
    if (b.status === 'printing') return [s, Math.max(b.end, floorSlot(now) + R.slot * MIN)];
    return null;
  }
  function isFree(db, m, s, e, now, skipId) {
    if (mc(db, m).down) return false;
    for (var i = 0; i < db.bookings.length; i++) {
      var b = db.bookings[i];
      if (b.machine !== m || b.id === skipId) continue;
      var h = holds(b, now);
      if (h && h[0] < e && s < h[1]) return false;
    }
    return true;
  }
  // 自動分配機台：在有空的機台裡，選前一筆預約結束得最接近的，讓時段排得緊一點
  function pickMachine(db, s, e, now, skipId) {
    var best = null, gap = Infinity;
    R.machines.forEach(function (m) {
      if (!isFree(db, m, s, e, now, skipId)) return;
      var prev = 0, late = 0;
      db.bookings.forEach(function (b) {
        if (b.machine !== m || b.id === skipId) return;
        var h = holds(b, now);
        if (h && h[1] <= s && h[1] > prev) prev = h[1];
        if (b.status === 'printing' && now > b.end) late = 1e13; // 有人超時還沒印完的機台，最後才考慮
      });
      if (s - prev + late < gap) { gap = s - prev + late; best = m; }
    });
    return best;
  }
  // 從 from 開始找最近可以預約的時間（每個建議至少相隔 1 小時）
  function options(db, len, from, now, n) {
    var out = [], step = R.slot * MIN, last = now + R.aheadDays * DAY;
    for (var t = Math.max(floorSlot(now), floorSlot(from || now)); t < last && out.length < (n || 4); t += step) {
      var e = t + len * MIN;
      if (!windowError(db, t, e) && pickMachine(db, t, e, now)) { out.push(t); t += HOUR - step; }
    }
    return out;
  }

  /* ---------- 自動處理：沒來、超時、過期截圖 ---------- */
  // 前一筆超時還佔著機台時，這筆的「沒來」時間要從前一筆完成後才開始算
  function noShowAt(db, b, now) {
    if (mc(db, b.machine).down) return Infinity;
    var from = b.start;
    for (var i = 0; i < db.bookings.length; i++) {
      var y = db.bookings[i];
      if (y === b || y.machine !== b.machine) continue;
      var ys = y.startedAt && y.startedAt < y.start ? y.startedAt : y.start;
      if (ys >= b.start) continue;
      if (y.status === 'printing' && holds(y, now)[1] > b.start) return Infinity;
      if (y.status === 'done' && y.doneAt > from) from = y.doneAt;
    }
    return from + R.noShow * MIN;
  }
  function penalize(db, now, sid, key, by, b, note, pts) {
    var def = penaltyDef(key) || penaltyDef('other');
    var p = person(db, sid, b ? b.name : '', now), before = p.points;
    p.points = Math.max(0, p.points - (pts == null ? def.pts : pts));
    p.updated = now;
    if (p.points <= 0 && before > 0) p.until = now + R.suspendDays * DAY;
    addLog(db, now, '扣點', p, p.points - before, def.name + (note ? '：' + note : ''), by, b);
  }
  function sweep(db, now, io) {
    var list = db.bookings.slice().sort(function (a, b) { return a.start - b.start; });
    list.forEach(function (b) {
      if (b.status === 'booked' && now >= b.start - R.earlyStart * MIN && !isFree(db, b.machine, b.start, b.end, now, b.id)) {
        // 原本的機台被超時的人佔著或在維修：試著換到別台
        var m = pickMachine(db, b.start, b.end, now, b.id);
        if (m) { var old = b.machine; b.machine = m; addLog(db, now, '換機台', b, 0, R.names[old] + ' → ' + R.names[m] + '（原本的機台沒空）', '系統', b); }
      }
      if (b.status === 'booked' && now > noShowAt(db, b, now)) {
        b.status = 'noshow'; db.dirty = true;
        penalize(db, now, b.sid, 'noshow', '系統', b, label(b.start) + ' ' + R.names[b.machine]);
      }
      if (b.status === 'printing' && now > b.end && !b.overtime) {
        b.overtime = true; db.dirty = true;
        penalize(db, now, b.sid, 'overtime', '系統', b, label(b.start) + ' ' + R.names[b.machine]);
      }
      if (b.shot && now > b.created + R.shotDays * DAY) {
        if (io && io.deleteShot) io.deleteShot(b.shot);
        b.shot = ''; db.dirty = true;
      }
    });
  }

  /* ---------- 學員的動作 ---------- */
  function find(db, req, isAdmin) {
    var b = null;
    for (var i = 0; i < db.bookings.length; i++) if (db.bookings[i].id === req.id) b = db.bookings[i];
    if (!b) fail('找不到這筆預約。');
    if (!isAdmin && normSid(req.sid) !== b.sid) fail('學號和這筆預約對不上。');
    return b;
  }
  function state(db, req, now) {
    var from = dayStart(now) - DAY, to = now + (R.aheadDays + 1) * DAY, today = dateKey(now);
    return {
      now: now,
      rules: { names: R.names, machines: R.machines, slot: R.slot, buffer: R.buffer, maxEst: R.maxEst, aheadDays: R.aheadDays, maxOpen: R.maxOpen,
        noShow: R.noShow, earlyStart: R.earlyStart, startPoints: R.startPoints, suspendDays: R.suspendDays, shotDays: R.shotDays, penalties: R.penalties },
      machines: R.machines.map(function (m) { var c = mc(db, m); return { id: m, name: R.names[m], down: !!c.down, note: c.note || '' }; }),
      closed: db.closed.filter(function (c) { return c.date >= today; }),
      bookings: db.bookings.filter(function (b) { return b.status !== 'cancelled' && b.end > from && b.start < to; }).map(pub)
    };
  }
  function book(db, req, now, io, isAdmin) {
    var name = String(req.name || '').trim(), sid = normSid(req.sid), est = Math.round(+req.est), start = +req.start;
    if (!name || name.length > 20) fail('請填姓名（20 字以內）。');
    if (!/^[A-Z0-9]{5,12}$/.test(sid)) fail('學號格式不對：請填 5 到 12 個英文字母或數字。');
    if (!(est >= 1 && est <= R.maxEst)) fail('切片預估時間要在 1 分鐘到 12 小時之間。');
    if (!req.shot) fail('請上傳切片軟體的截圖。');
    if (!start || start % (R.slot * MIN)) fail('開始時間要選整點或半點。');
    if (start < floorSlot(now)) fail('這個開始時間已經過了，請重新選。');
    if (start >= now + R.aheadDays * DAY) fail('最多只能預約 7 天內的時段。');
    var len = lenFor(est), end = start + len * MIN;
    var w = windowError(db, start, end);
    if (w) fail(w);
    if (R.requireLicense && db.licenses && !db.licenses[sid] && !isAdmin)
      fail('這個學號（' + sid + '）還沒有列印駕照紀錄，要先通過列印駕照結業考才能預約。已經考過的人：用考試時的那台裝置打開「我的駕照」頁面就會自動登記；換了裝置的話，請器材長幫你登記。', { noLicense: true });
    var p = db.people[sid];
    if (p && p.points <= 0) fail(suspendedMsg(p, now));
    var open = db.bookings.filter(function (b) { return b.sid === sid && (b.status === 'booked' || b.status === 'printing'); }).length;
    if (open >= R.maxOpen) fail('每人同時最多 ' + R.maxOpen + ' 筆還沒完成的預約。先完成或取消其中一筆，再預約新的。');
    var m = pickMachine(db, start, end, now);
    if (!m) {
      var alt = options(db, len, start, now, 4);
      fail('這個時段三台都有人預約了。' + (alt.length ? '最近可以的時間：' + alt.map(label).join('、') + '。' : '7 天內沒有空的時段。'), { alt: alt });
    }
    var b = { id: 'B' + now.toString(36).toUpperCase() + Math.floor(Math.random() * 1296).toString(36).toUpperCase(), created: now, name: name, sid: sid,
      machine: m, start: start, end: end, est: est, status: 'booked', startedAt: 0, doneAt: 0, overtime: false, shot: '', note: '' };
    b.shot = io.saveShot(req.shot, b.id + '_' + sid + '.jpg');
    person(db, sid, name, now);
    db.bookings.push(b);
    addLog(db, now, '預約', b, 0, R.names[m] + ' ' + label(start) + '–' + clock(end), '學員', b);
    return { booking: pub(b) };
  }
  function start(db, req, now, io, isAdmin) {
    var b = find(db, req, isAdmin);
    if (b.status !== 'booked') fail('這筆預約現在不能開始（' + STATUS[b.status] + '）。');
    if (now < b.start - R.earlyStart * MIN) fail('最早可以在開始時間前 ' + R.earlyStart + ' 分鐘按「開始列印」。');
    var s = Math.min(now, b.start), moved = '';
    if (!isFree(db, b.machine, s, b.end, now, b.id)) {
      var m = pickMachine(db, s, b.end, now, b.id);
      if (!m) fail('你的機台還有人在用，其他機台也沒空。請稍等一下，或在 LINE 群組找器材組。');
      moved = R.names[b.machine] + ' → ' + R.names[m];
      addLog(db, now, '換機台', b, 0, moved + '（原本的機台沒空）', '系統', b);
      b.machine = m;
    }
    b.status = 'printing'; b.startedAt = now;
    addLog(db, now, '開始列印', b, 0, R.names[b.machine], isAdmin ? '器材組' : '學員', b);
    return { booking: pub(b), moved: moved };
  }
  function done(db, req, now, io, isAdmin) {
    var b = find(db, req, isAdmin);
    if (b.status !== 'printing') fail('只有列印中的預約可以按「已完成」。');
    b.status = 'done'; b.doneAt = now;
    addLog(db, now, '已完成', b, 0, R.names[b.machine] + (b.overtime ? '（超時）' : ''), isAdmin ? '器材組' : '學員', b);
    return { booking: pub(b) };
  }
  function extend(db, req, now, io, isAdmin) {
    var b = find(db, req, isAdmin), add = Math.round(+req.add);
    if (b.status !== 'booked' && b.status !== 'printing') fail('這筆預約不能延長（' + STATUS[b.status] + '）。');
    if (!(add > 0 && add % R.slot === 0 && add <= 240)) fail('延長時間要是 30 分鐘的倍數，一次最多 4 小時。');
    var ne = b.end + add * MIN;
    if ((ne - b.start) / MIN > lenFor(R.maxEst)) fail('單次預約最長 12 小時，沒辦法再延長。');
    var w = windowError(db, b.start, ne);
    if (w) fail(w);
    if (!isFree(db, b.machine, b.end, ne, now, b.id)) fail('後面已經有人預約這台機台，沒辦法延長。印完請按「已完成」，需要的話再重新預約。');
    b.end = ne;
    addLog(db, now, '延長', b, 0, '延長 ' + hm(add) + '，到 ' + clock(ne), isAdmin ? '器材組' : '學員', b);
    return { booking: pub(b) };
  }
  function cancel(db, req, now, io, isAdmin) {
    var b = find(db, req, isAdmin);
    if (b.status !== 'booked') fail('只有還沒開始的預約可以取消；列印中的請按「已完成」。');
    b.status = 'cancelled';
    if (b.shot && io && io.deleteShot) { io.deleteShot(b.shot); b.shot = ''; }
    addLog(db, now, '取消', b, 0, R.names[b.machine] + ' ' + label(b.start), isAdmin ? '器材組' : '學員', b);
    return { booking: pub(b) };
  }
  function me(db, req, now) {
    var sid = normSid(req.sid);
    if (!sid) fail('請填學號。');
    var p = db.people[sid];
    return {
      person: p ? { sid: sid, name: p.name, points: p.points, until: p.until } : { sid: sid, name: '', points: R.startPoints, until: 0 },
      licensed: db.licenses ? !!db.licenses[sid] : null,
      bookings: db.bookings.filter(function (b) { return b.sid === sid; }).sort(function (a, b) { return b.start - a.start; }).slice(0, 20).map(pub),
      history: db.log.filter(function (e) { return e.sid === sid && e.delta; }).slice(-30).reverse()
    };
  }
  function shot(db, req, now, io) {
    var b = find(db, req, true);
    if (!b.shot) fail('這筆預約沒有截圖（超過 ' + R.shotDays + ' 天的截圖會自動刪除）。');
    return { data: io.readShot(b.shot) };
  }

  /* ---------- 列印駕照（課程網站送來的考試結果） ---------- */
  // 證號：和課程網站 app.js 的 licCode 一樣的算法
  function licCode(name, sid, date, score) {
    var h = 0, cs = Array.from(String(name) + String(sid) + String(date) + String(score));
    for (var i = 0; i < cs.length; i++) h = (h * 31 + cs[i].codePointAt(0)) >>> 0;
    var t = h.toString(36).toUpperCase().slice(-4);
    while (t.length < 4) t = '0' + t;
    return 'PL-' + String(date).replace(/-/g, '').slice(2) + '-' + t;
  }
  function licIn(req) {
    var o = { rawSid: String(req.sid || '').trim(), name: String(req.name || '').trim(), dept: String(req.dept || '').trim().slice(0, 20),
      score: Math.round(+req.score), date: String(req.date || ''), code: String(req.code || '').toUpperCase() };
    o.sid = normSid(o.rawSid);
    if (!o.name || o.name.length > 20) fail('姓名要在 20 字以內。');
    if (!o.sid || o.sid.length > 20) fail('學號格式不對。');
    if (!(o.score >= 0 && o.score <= 100)) fail('成績要在 0 到 100 之間。');
    return o;
  }
  // 寫進駕照名單；同一個學號以最新的發照日期為準
  function grant(db, now, o, via) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(o.date) || parse(o.date + ' 00:00') > now + DAY) fail('發照日期不對。');
    if (o.score < R.passScore) fail('成績沒有到及格分數。');
    if (licCode(o.name, o.rawSid, o.date, o.score) !== o.code) fail('證號和資料對不上。');
    var old = db.licenses[o.sid];
    if (old && old.code === o.code) return old;
    if (old && old.date > o.date) return old;
    var l = db.licenses[o.sid] = { sid: o.sid, name: o.name, dept: o.dept, score: o.score, date: o.date, code: o.code, via: via, at: now, note: '' };
    db.licDirty = true;
    addLog(db, now, old ? '駕照更新' : '駕照登記', l, 0, '結業考 ' + o.score + ' 分，' + o.date + '，' + o.code + (via === '補登記' ? '（補登記）' : ''), '學員');
    return l;
  }
  function needLic(db) { if (!db.licenses) fail('示範模式沒有駕照名單。'); }
  // 交卷：記一筆考試紀錄，及格的話登記駕照
  function exam(db, req, now) {
    needLic(db);
    var o = licIn(req), pass = o.score >= R.passScore;
    db.exams = db.exams || [];
    db.exams.push({ t: now, id: String(req.id || '').slice(0, 20), sid: o.sid, name: o.name, dept: o.dept, score: o.score, pass: pass, n: Math.max(1, Math.round(+req.n) || 1) });
    db.dirty = true;
    var l = null, reason = '';
    if (pass) {
      try { l = grant(db, now, o, '考試'); } catch (e) { if (!(e instanceof Fail)) throw e; reason = e.message; }
    }
    return { licensed: !!l, reason: reason };
  }
  // 補登記：在這個功能上線前就考過的人，打開駕照頁時自動送來
  function license(db, req, now) {
    needLic(db);
    var l = grant(db, now, licIn(req), '補登記');
    return { licensed: true, date: l.date };
  }

  /* ---------- 器材組（要管理密碼） ---------- */
  function admin(db, req, now) {
    var people = Object.keys(db.people).map(function (k) { return db.people[k]; })
      .sort(function (a, b) { return a.points - b.points || String(a.sid).localeCompare(String(b.sid)); });
    var s = state(db, req, now);
    s.closed = db.closed.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    s.bookings = db.bookings.filter(function (b) { return b.end > now - 14 * DAY; }).sort(function (a, b) { return a.start - b.start; }).map(full);
    s.people = people;
    s.log = db.log.slice(-150).reverse();
    return s;
  }
  function licAdmin(db, req, now, io) {
    needLic(db);
    var seen = {}, exams = (io.readExams ? io.readExams() : []).concat(db.exams || []).filter(function (e) {
      if (!e.id) return true;
      if (seen[e.id]) return false;
      return (seen[e.id] = true);
    });
    var lic = Object.keys(db.licenses).map(function (k) { return db.licenses[k]; })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at; });
    return { licenses: lic, exams: exams, passScore: R.passScore };
  }
  function licAdd(db, req, now) {
    needLic(db);
    var sid = normSid(req.sid), name = String(req.name || '').trim();
    if (!/^[A-Z0-9]{5,12}$/.test(sid)) fail('學號格式不對：請填 5 到 12 個英文字母或數字。');
    if (!name || name.length > 20) fail('請填姓名（20 字以內）。');
    if (db.licenses[sid]) fail('這個學號已經有駕照了。');
    var l = db.licenses[sid] = { sid: sid, name: name, dept: String(req.dept || '').trim().slice(0, 20), score: '', date: dateKey(now), code: '', via: '手動', at: now, note: String(req.note || '').slice(0, 60) };
    db.licDirty = true;
    addLog(db, now, '駕照登記', l, 0, '器材組手動登記' + (l.note ? '：' + l.note : ''), '器材組');
    return { license: l };
  }
  function licRemove(db, req, now) {
    needLic(db);
    var sid = normSid(req.sid), l = db.licenses[sid];
    if (!l) fail('名單裡沒有這個學號。');
    delete db.licenses[sid];
    db.licDirty = true;
    addLog(db, now, '駕照移除', l, 0, String(req.note || '器材組移除').slice(0, 60), '器材組');
    return {};
  }
  function setMachine(db, req, now) {
    var m = String(req.machine), c = db.machines[m];
    if (!c) fail('沒有這台機台。');
    c.down = !!req.down; c.note = String(req.note || '').slice(0, 60); db.dirty = true;
    var moved = [], stuck = [];
    if (c.down) {
      db.bookings.forEach(function (b) {
        if (b.machine !== m || b.status !== 'booked' || b.end <= now) return;
        var to = pickMachine(db, b.start, b.end, now, b.id);
        if (to) { b.machine = to; moved.push(pub(b)); addLog(db, now, '換機台', b, 0, R.names[m] + ' → ' + R.names[to] + '（' + R.names[m] + '維修）', '器材組', b); }
        else stuck.push(pub(b));
      });
    }
    addLog(db, now, c.down ? '機台維修' : '機台恢復', null, 0, R.names[m] + (c.note ? '：' + c.note : ''), '器材組');
    return { moved: moved, stuck: stuck };
  }
  function closeDay(db, req, now) {
    var d = String(req.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail('日期格式要像 2026-12-25。');
    db.closed = db.closed.filter(function (c) { return c.date !== d; });
    var hit = [];
    if (req.closed) {
      db.closed.push({ date: d, note: String(req.note || '').slice(0, 40) });
      var s = parse(d), e = s + DAY;
      hit = db.bookings.filter(function (b) { return (b.status === 'booked' || b.status === 'printing') && b.start < e && s < b.end; }).map(full);
    }
    db.dirty = true;
    addLog(db, now, req.closed ? '設為不開放' : '取消不開放', null, 0, d + (req.note ? '：' + req.note : ''), '器材組');
    return { affected: hit };
  }
  function adjust(db, req, now) {
    var sid = normSid(req.sid);
    if (!sid) fail('請填學號。');
    if (req.key === 'bonus') {
      var p = person(db, sid, '', now), add = Math.max(1, Math.round(+req.pts || 1)), before = p.points;
      p.points += add; p.updated = now;
      if (before <= 0 && p.points > 0) p.until = 0;
      addLog(db, now, '加點', p, add, String(req.note || ''), '器材組');
    } else {
      if (!penaltyDef(req.key)) fail('不認得的扣點項目。');
      var pts = req.pts != null && req.pts !== '' ? Math.max(1, Math.round(+req.pts)) : null;
      penalize(db, now, sid, req.key, '器材組', null, String(req.note || ''), pts);
    }
    return { person: db.people[sid] };
  }
  function restore(db, req, now) {
    var sid = normSid(req.sid), p = db.people[sid];
    if (!p) fail('找不到這個學號。');
    var before = p.points;
    p.points = R.startPoints; p.until = 0; p.updated = now;
    addLog(db, now, '恢復點數', p, p.points - before, '恢復為 ' + R.startPoints + ' 點', '器材組');
    return { person: p };
  }
  function semester(db, req, now) {
    var n = 0;
    Object.keys(db.people).forEach(function (k) {
      var p = db.people[k];
      if (p.points !== R.startPoints || p.until) { p.points = R.startPoints; p.until = 0; p.updated = now; n++; }
    });
    addLog(db, now, '新學期', null, 0, '所有人恢復為 ' + R.startPoints + ' 點（' + n + ' 人有變動）', '器材組');
    return { changed: n };
  }
  function move(db, req, now) {
    var b = find(db, req, true), m = String(req.machine);
    if (!db.machines[m]) fail('沒有這台機台。');
    if (b.status !== 'booked' && b.status !== 'printing') fail('這筆預約不能換機台。');
    var h = holds(b, now);
    if (!isFree(db, m, h[0], h[1], now, b.id)) fail(R.names[m] + '在這個時段沒空。');
    addLog(db, now, '換機台', b, 0, R.names[b.machine] + ' → ' + R.names[m], '器材組', b);
    b.machine = m;
    return { booking: full(b) };
  }

  var PUBLIC = { state: state, book: book, start: start, done: done, extend: extend, cancel: cancel, me: me, shot: shot, exam: exam, license: license, sweep: function () { return {}; } };
  var ADMIN = { login: function () { return {}; }, admin: admin, setMachine: setMachine, closeDay: closeDay, adjust: adjust, restore: restore, semester: semester, move: move, licAdmin: licAdmin, licAdd: licAdd, licRemove: licRemove };

  // 處理一個請求；出錯時回傳 { ok: false, error }，自動處理（沒來、超時）的結果照樣保留
  function dispatch(db, req, now, io, isAdmin) {
    req = req || {};
    var act = String(req.action || 'state');
    try {
      sweep(db, now, io);
      var fn = ADMIN[act] || PUBLIC[act];
      if (!fn) fail('不認得的動作：' + act);
      if (ADMIN[act] && !isAdmin) fail('管理密碼不對。');
      var res = fn(db, req, now, io, !!isAdmin && !!req.asAdmin) || {};
      res.ok = true;
      return res;
    } catch (e) {
      if (e instanceof Fail) { var r = { ok: false, error: e.message }; for (var k in e.extra) r[k] = e.extra[k]; return r; }
      throw e;
    }
  }

  return {
    R: R, STATUS: STATUS, MIN: MIN, HOUR: HOUR, DAY: DAY,
    pad: pad, parts: parts, fmt: fmt, parse: parse, dayStart: dayStart, dateKey: dateKey, clock: clock, day: day, label: label,
    floorSlot: floorSlot, lenFor: lenFor, hm: hm, normSid: normSid, fresh: fresh, licCode: licCode,
    windowError: windowError, holds: holds, isFree: isFree, pickMachine: pickMachine, options: options, sweep: sweep, dispatch: dispatch
  };
})();
if (typeof module !== 'undefined') module.exports = Logic;
