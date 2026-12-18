/**
 * 列印預約的後端：Google Apps Script，綁在一份 Google 試算表上。
 * 安裝步驟見網站 README 的「預約網站」一節。
 * 這個專案還需要另一個指令碼檔案「Logic」，內容是網站的 booking/logic.js。
 */

// 管理密碼：只存在這裡，網站原始碼看不到。貼上後請改成你要的密碼（前後保留單引號）。
const ADMIN_PASSWORD = '請改成管理密碼';
const PLACEHOLDER_PW = '請改成管理密碼';
const SHOT_FOLDER = '列印預約截圖';     // 截圖存在雲端硬碟的這個資料夾
const ARCHIVE_DAYS = 60;                // 結束超過 60 天的預約搬到「預約封存」

const TABS = {
  bookings: { name: '預約', cols: ['編號', '建立時間', '姓名', '學號', '機台', '開始', '結束', '預估分鐘', '狀態', '實際開始', '完成時間', '超時', '截圖ID', '備註'] },
  archive: { name: '預約封存', cols: ['編號', '建立時間', '姓名', '學號', '機台', '開始', '結束', '預估分鐘', '狀態', '實際開始', '完成時間', '超時', '截圖ID', '備註'] },
  people: { name: '點數', cols: ['學號', '姓名', '點數', '停權到', '更新時間'] },
  log: { name: '紀錄', cols: ['時間', '學號', '姓名', '項目', '點數變化', '說明', '操作者', '預約編號'] },
  settings: { name: '設定', cols: ['項目', '內容'] },
  licenses: { name: '駕照', cols: ['學號', '姓名', '系級', '分數', '發照日期', '證號', '登記方式', '登記時間', '備註'] },
  exams: { name: '考試紀錄', cols: ['時間', '學號', '姓名', '系級', '分數', '結果', '第幾次', '編號'] }
};
const EXAM_ROWS = 3000;                 // 管理頁最多讀最近 3000 筆考試紀錄

/* ---------- 網站呼叫的入口 ---------- */
function doGet(e) { return handle_((e && e.parameter) || {}); }
function doPost(e) {
  let req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: '請求格式不對。' }); }
  return handle_(req);
}
function handle_(req) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return json_({ ok: false, error: '現在使用的人太多，請稍後再試一次。' });
  try {
    check_();
    const db = load_();
    const pw = String(ADMIN_PASSWORD);
    const isAdmin = pw !== PLACEHOLDER_PW && pw !== '' && String(req.pw || '') === pw;
    const res = Logic.dispatch(db, req, Date.now(), IO, isAdmin);
    if (db.dirty) save_(db);
    return json_(res);
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}
// 常見的安裝錯誤，給看得懂的訊息
function check_() {
  if (typeof Logic === 'undefined') throw new Error('找不到 Logic：請新增一個叫 Logic 的指令碼檔案，把網站的 booking/logic.js 整個貼進去（取代原本的內容，不要貼在 myFunction 裡面），存檔後重新部署。');
  ss_();
}
function ss_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('找不到試算表：請從試算表上方的「擴充功能 → Apps Script」打開專案再貼程式，不要在 script.google.com 另外新增專案。');
  return ss;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

/* ---------- 第一次安裝時手動執行一次 ---------- */
function setup() {
  if (String(ADMIN_PASSWORD) === PLACEHOLDER_PW) throw new Error('請先把最上面的 ADMIN_PASSWORD 改成你的管理密碼，存檔後再執行一次 setup。');
  check_();
  const ss = ss_();
  Object.keys(TABS).forEach(k => tab_(ss, k));
  const first = ss.getSheetByName('工作表1') || ss.getSheetByName('Sheet1');
  if (first && first.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(first);
  folder_();
  // 每 10 分鐘自動處理一次「沒來」「超時」和過期的截圖（沒有人開網頁時也會處理）
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'tick').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(10).create();
  handle_({ action: 'sweep' });
}
function tick() { handle_({ action: 'sweep' }); }

/* ---------- 截圖（雲端硬碟） ---------- */
const IO = {
  saveShot(dataUrl, name) {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw new Error('截圖格式不對，請重新選一張圖片。');
    const bytes = Utilities.base64Decode(m[2]);
    if (bytes.length > 5 * 1024 * 1024) throw new Error('截圖太大了（超過 5 MB）。');
    return folder_().createFile(Utilities.newBlob(bytes, m[1], name)).getId();
  },
  readShot(id) {
    const b = DriveApp.getFileById(id).getBlob();
    return 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes());
  },
  deleteShot(id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { } },
  readExams() {
    const sh = tab_(ss_(), 'exams');
    return rows_(sh, 8, sh.getLastRow() - EXAM_ROWS + 1).filter(r => r[1] !== '').map(r => ({
      t: t_(r[0]), sid: Logic.normSid(r[1]), name: String(r[2]), dept: String(r[3]), score: Number(r[4]) || 0,
      pass: String(r[5]) === '通過', n: Number(r[6]) || 1, id: String(r[7] || '')
    }));
  }
};
function folder_() {
  const it = DriveApp.getFoldersByName(SHOT_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(SHOT_FOLDER);
}

/* ---------- 讀寫試算表 ---------- */
// 所有儲存格都用純文字格式，日期才不會被試算表自動改掉
function tab_(ss, key) {
  const T = TABS[key];
  let sh = ss.getSheetByName(T.name);
  if (!sh) {
    sh = ss.insertSheet(T.name);
    sh.getRange(1, 1, sh.getMaxRows(), T.cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, T.cols.length).setValues([T.cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function rows_(sh, width, from) {
  const last = sh.getLastRow();
  from = Math.max(2, from || 2);
  return last < from ? [] : sh.getRange(from, 1, last - from + 1, width).getValues();
}
function writeRows_(sh, startRow, rows, width) {
  if (!rows.length) return;
  const need = startRow + rows.length - 1;
  if (need > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  sh.getRange(startRow, 1, rows.length, width).setNumberFormat('@').setValues(rows.map(r => r.map(v => v == null ? '' : String(v))));
}
function rewrite_(sh, rows, width) {
  const last = sh.getLastRow();
  if (last >= 2) sh.getRange(2, 1, last - 1, width).clearContent();
  writeRows_(sh, 2, rows, width);
}

const t_ = v => Logic.parse(v);
const f_ = ms => ms ? Logic.fmt(ms) : '';
function machineId_(v) { const s = String(v); for (const k in Logic.R.names) if (Logic.R.names[k] === s || k === s) return k; return s; }
function statusId_(v) { const s = String(v); for (const k in Logic.STATUS) if (Logic.STATUS[k] === s || k === s) return k; return s; }
function bookingRow_(b) {
  return [b.id, f_(b.created), b.name, b.sid, Logic.R.names[b.machine] || b.machine, f_(b.start), f_(b.end), b.est,
    Logic.STATUS[b.status] || b.status, f_(b.startedAt), f_(b.doneAt), b.overtime ? '是' : '', b.shot || '', b.note || ''];
}

function load_() {
  const ss = ss_(), db = Logic.fresh();
  db.bookings = rows_(tab_(ss, 'bookings'), 14).filter(r => r[0] !== '').map(r => ({
    id: String(r[0]), created: t_(r[1]), name: String(r[2]), sid: Logic.normSid(r[3]), machine: machineId_(r[4]),
    start: t_(r[5]), end: t_(r[6]), est: Number(r[7]) || 0, status: statusId_(r[8]), startedAt: t_(r[9]), doneAt: t_(r[10]),
    overtime: String(r[11]) === '是', shot: String(r[12] || ''), note: String(r[13] || '')
  }));
  rows_(tab_(ss, 'people'), 5).filter(r => r[0] !== '').forEach(r => {
    const sid = Logic.normSid(r[0]);
    db.people[sid] = { sid: sid, name: String(r[1]), points: r[2] === '' ? Logic.R.startPoints : Number(r[2]), until: t_(r[3]), updated: t_(r[4]) };
  });
  // 設定：一號機｜正常 或 維修中：原因；不開放｜2026-12-25 原因
  rows_(tab_(ss, 'settings'), 2).forEach(r => {
    const k = String(r[0]).trim(), v = String(r[1]).trim(), m = machineId_(k);
    if (db.machines[m]) {
      const down = v.indexOf('維修') === 0;
      db.machines[m] = { down: down, note: down ? v.replace(/^維修中?[：:]?\s*/, '') : '' };
    } else if (k === '不開放') {
      const d = /^(\d{4}-\d{2}-\d{2})\s*(.*)$/.exec(v);
      if (d) db.closed.push({ date: d[1], note: d[2] });
    }
  });
  db.licenses = {};
  rows_(tab_(ss, 'licenses'), 9).filter(r => r[0] !== '').forEach(r => {
    const sid = Logic.normSid(r[0]);
    db.licenses[sid] = { sid: sid, name: String(r[1]), dept: String(r[2]), score: r[3] === '' ? '' : Number(r[3]), date: String(r[4]).slice(0, 10),
      code: String(r[5]), via: String(r[6]), at: t_(r[7]), note: String(r[8] || '') };
  });
  db.exams = [];
  const lsh = tab_(ss, 'log'), last = lsh.getLastRow();
  db.log = rows_(lsh, 8, last - 1999).map(r => ({
    t: t_(r[0]), sid: Logic.normSid(r[1]), name: String(r[2]), type: String(r[3]), delta: Number(r[4]) || 0, note: String(r[5]), by: String(r[6]), booking: String(r[7])
  }));
  db.logBase = db.log.length;
  db.dirty = false;
  return db;
}

function save_(db) {
  const ss = ss_(), now = Date.now();
  const old = b => b.end < now - ARCHIVE_DAYS * Logic.DAY && ['done', 'cancelled', 'noshow'].indexOf(b.status) >= 0;
  const keep = db.bookings.filter(b => !old(b)), gone = db.bookings.filter(old);
  if (gone.length) { const a = tab_(ss, 'archive'); writeRows_(a, a.getLastRow() + 1, gone.map(bookingRow_), 14); }
  rewrite_(tab_(ss, 'bookings'), keep.sort((a, b) => a.start - b.start).map(bookingRow_), 14);
  rewrite_(tab_(ss, 'people'), Object.keys(db.people).sort().map(k => {
    const p = db.people[k];
    return [p.sid, p.name, p.points, f_(p.until), f_(p.updated)];
  }), 5);
  const settings = Logic.R.machines.map(m => [Logic.R.names[m], db.machines[m].down ? '維修中' + (db.machines[m].note ? '：' + db.machines[m].note : '') : '正常'])
    .concat(db.closed.slice().sort((a, b) => a.date < b.date ? -1 : 1).map(c => ['不開放', (c.date + ' ' + (c.note || '')).trim()]));
  rewrite_(tab_(ss, 'settings'), settings, 2);
  if (db.licDirty) {
    rewrite_(tab_(ss, 'licenses'), Object.keys(db.licenses).map(k => db.licenses[k]).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at)
      .map(l => [l.sid, l.name, l.dept, l.score, l.date, l.code, l.via, f_(l.at), l.note]), 9);
  }
  if (db.exams.length) {
    const esh = tab_(ss, 'exams');
    writeRows_(esh, esh.getLastRow() + 1, db.exams.map(e => [f_(e.t), e.sid, e.name, e.dept, e.score, e.pass ? '通過' : '未通過', e.n, e.id]), 8);
  }
  const lsh = tab_(ss, 'log'), add = db.log.slice(db.logBase || 0);
  writeRows_(lsh, lsh.getLastRow() + 1, add.map(e => [f_(e.t), e.sid, e.name, e.type, e.delta || '', e.note, e.by, e.booking]), 8);
}
