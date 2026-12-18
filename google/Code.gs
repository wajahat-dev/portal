/**
 * Mera Portal ka backend. Yeh tracking sheet ke andar (Extensions > Apps Script) chalta hai.
 * Data "Portal ..." naam ke naye tabs mein jata hai. "Sheet1" sirf parhi jati hai, badli nahi jati.
 */
const TABS = {
  jobs: ['Portal Jobs', ['id', 'company', 'role', 'status', 'country', 'applied', 'followUp', 'match', 'emailed', 'link', 'notes', 'created', 'updated', 'deleted']],
  unis: ['Portal University', ['id', 'name', 'program', 'status', 'country', 'deadline', 'scholarship', 'docs', 'link', 'notes', 'created', 'updated', 'deleted']],
  goals: ['Portal Goals', ['id', 'title', 'target', 'done', 'steps', 'notes', 'order', 'created', 'updated', 'deleted']],
  tasks: ['Portal Tasks', ['id', 'title', 'area', 'done', 'due', 'priority', 'notes', 'doneAt', 'created', 'updated', 'deleted']]
};
const JSON_FIELDS = ['docs', 'steps'];
const BOOL_FIELDS = ['emailed', 'done', 'priority', 'deleted'];
const OLD_SHEET = 'Sheet1';
const SESSION_DAYS = 30;
const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

/* ---------- Sheet menu ---------- */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Portal').addItem('Email aur password set karein', 'showLoginDialog').addToUi();
}
function showLoginDialog() {
  const html = '<style>body{font:15px Arial}label{display:block;margin:0 0 12px}input{width:100%;box-sizing:border-box;padding:8px;margin-top:4px}button{padding:9px 16px}</style>' +
    '<form onsubmit="event.preventDefault();m.textContent=\'Save ho raha hai...\';google.script.run.withSuccessHandler(function(){m.textContent=\'Save ho gaya. Ab portal mein login karein.\';p.value=\'\'}).withFailureHandler(function(e){m.textContent=e.message}).saveLogin(e.value,p.value)">' +
    '<label>Email<input id="e" type="email" required></label><label>Password (kam az kam 10 huroof)<input id="p" type="password" minlength="10" autocomplete="new-password" required></label><button>Save</button><p id="m"></p></form>' +
    '<script>var e=document.getElementById("e"),p=document.getElementById("p"),m=document.getElementById("m")</script>';
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(html).setWidth(360).setHeight(290), 'Portal login');
}
function saveLogin(email, password) {
  // Public Web App is function ko call nahi kar sakti: doPost mein iska koi rasta nahi.
  email = String(email || '').trim().toLowerCase();
  password = String(password || '');
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Email theek nahi.');
  if (password.length < 10) throw new Error('Password kam az kam 10 huroof ka ho.');
  const salt = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperties({ email: email, salt: salt, hash: hashPassword_(password, salt), sessions: '{}', fails: '0', lockedUntil: '0' });
}

/* ---------- Web App ---------- */
function doGet() { return reply_({ ok: true, name: 'Mera Portal' }); }
function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    if (req.action === 'login') return reply_(login_(req));
    checkToken_(req.token);
    if (req.action === 'load') return reply_({ ok: true, data: loadAll_() });
    if (req.action === 'save') return reply_(saveChanges_(req.changes));
    if (req.action === 'logout') { dropSession_(req.token); return reply_({ ok: true }); }
    throw fail_('bad', 'Na-maloom request');
  } catch (err) {
    if (!err.code) console.error(err);
    return reply_({ ok: false, code: err.code || 'server', error: err.code ? err.message : 'Server mein masla aya.' });
  }
}
function reply_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(code, msg) { const e = new Error(msg); e.code = code; return e; }

/* ---------- Login ---------- */
function hashPassword_(password, salt) {
  let h = Utilities.computeHmacSha256Signature(password, salt);
  const key = Utilities.newBlob(password).getBytes();
  for (let i = 0; i < 1500; i++) h = Utilities.computeHmacSha256Signature(h, key);
  return Utilities.base64Encode(h);
}
function sha_(s) { return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s)); }
function same_(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
function withLock_(fn) { const l = LockService.getScriptLock(); l.waitLock(20000); try { return fn(); } finally { l.releaseLock(); } }
function login_(req) {
  const token = withLock_(function () {
    const p = PropertiesService.getScriptProperties(), all = p.getProperties(), now = Date.now();
    if (!all.hash) throw fail_('setup', 'Pehle Google Sheet mein Portal menu se email aur password set karein.');
    if (Number(all.lockedUntil || 0) > now) throw fail_('locked', 'Bohat ghalat koshishein. ' + LOCK_MINUTES + ' minute baad try karein.');
    const good = same_(hashPassword_(String(req.password || '').slice(0, 200) || ' ', all.salt), all.hash) && String(req.email || '').trim().toLowerCase() === all.email;
    if (!good) {
      const n = Number(all.fails || 0) + 1, lock = n >= MAX_FAILS;
      p.setProperties({ fails: lock ? '0' : String(n), lockedUntil: lock ? String(now + LOCK_MINUTES * 60000) : '0' });
      throw fail_('login', 'Email ya password ghalat hai.');
    }
    const t = Utilities.getUuid() + Utilities.getUuid(), s = JSON.parse(all.sessions || '{}');
    Object.keys(s).forEach(function (k) { if (s[k] < now) delete s[k]; });
    Object.keys(s).sort(function (a, b) { return s[b] - s[a]; }).slice(9).forEach(function (k) { delete s[k]; });
    s[sha_(t)] = now + SESSION_DAYS * 864e5;
    p.setProperties({ sessions: JSON.stringify(s), fails: '0', lockedUntil: '0' });
    return t;
  });
  return { ok: true, token: token, data: loadAll_() };
}
function checkToken_(t) {
  const s = JSON.parse(PropertiesService.getScriptProperties().getProperty('sessions') || '{}');
  if (!t || !(s[sha_(String(t))] > Date.now())) throw fail_('auth', 'Dobara login karein.');
}
function dropSession_(t) {
  withLock_(function () { const p = PropertiesService.getScriptProperties(), s = JSON.parse(p.getProperty('sessions') || '{}'); delete s[sha_(String(t))]; p.setProperty('sessions', JSON.stringify(s)); });
}

/* ---------- Data ---------- */
function tab_(kind) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), name = TABS[kind][0], cols = TABS[kind][1];
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name, ss.getSheets().length);
    sh.getRange(1, 1, sh.getMaxRows(), cols.length).setNumberFormat('@');
    sh.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function readTab_(kind) {
  const sh = tab_(kind), cols = TABS[kind][1], last = sh.getLastRow();
  if (last < 2) return [];
  return sh.getRange(2, 1, last - 1, cols.length).getValues().map(function (r) {
    const o = {};
    cols.forEach(function (c, i) {
      let v = r[i];
      if (v instanceof Date) v = Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      if (JSON_FIELDS.indexOf(c) >= 0) { try { v = JSON.parse(v || '[]'); } catch (e) { v = []; } }
      else if (BOOL_FIELDS.indexOf(c) >= 0) v = v === true || /^(true|yes)$/i.test(String(v));
      else v = String(v);
      o[c] = v;
    });
    return o;
  });
}
function cell_(c, v) {
  if (JSON_FIELDS.indexOf(c) >= 0) v = JSON.stringify(Array.isArray(v) ? v : []);
  else if (BOOL_FIELDS.indexOf(c) >= 0) v = v ? 'TRUE' : '';
  v = String(v === undefined || v === null ? '' : v).slice(0, 45000);
  return /^[=+\-@']/.test(v) ? "'" + v : v; // formula na ban jaye
}
function writeRow_(sh, row, cols, item) {
  if (row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 100);
  sh.getRange(row, 1, 1, cols.length).setNumberFormat('@').setValues([cols.map(function (c) { return cell_(c, item[c]); })]);
}
function saveChanges_(changes) {
  if (!Array.isArray(changes) || changes.length > 200) throw fail_('bad', 'Ghalat data');
  changes.forEach(function (c) { if (!c || !Object.prototype.hasOwnProperty.call(TABS, c.kind) || !c.id) throw fail_('bad', 'Ghalat data'); });
  withLock_(function () {
    Object.keys(TABS).forEach(function (kind) {
      const mine = changes.filter(function (c) { return c.kind === kind; });
      if (!mine.length) return;
      const sh = tab_(kind), cols = TABS[kind][1], rows = {}, old = {};
      readTab_(kind).forEach(function (o, i) { rows[o.id] = i + 2; old[o.id] = o; });
      let next = sh.getLastRow() + 1;
      mine.forEach(function (c) {
        const id = String(c.id);
        if (!c.item && !rows[id]) return;
        const item = Object.assign({}, c.item || old[id], { id: id, deleted: !c.item });
        if (!rows[id]) rows[id] = next++;
        writeRow_(sh, rows[id], cols, item);
      });
    });
  });
  return { ok: true };
}
function loadAll_() {
  return withLock_(function () {
    importOldJobs_();
    const out = {};
    Object.keys(TABS).forEach(function (k) {
      out[k] = readTab_(k).filter(function (o) { return o.id && !o.deleted; }).map(function (o) { delete o.deleted; return o; });
    });
    return out;
  });
}
function bareLink_(u) { return String(u || '').trim().split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase(); }
/** Sheet1 mein jo nayi job link daalein (Applied | link | Status | Match | | received email), woh portal mein aa jati hai. */
function importOldJobs_() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(OLD_SHEET);
  if (!sh || sh.getLastRow() < 2) return;
  const v = sh.getRange(1, 1, sh.getLastRow(), 6).getDisplayValues();
  const h = v.findIndex(function (r) { return /^applied$/i.test(r[0].trim()); });
  if (h < 0) return;
  const rows = v.slice(h + 1).filter(function (r) { return /^https?:\/\//i.test(r[1].trim()); });
  if (!rows.length) return;
  const seen = {}; readTab_('jobs').forEach(function (j) { if (j.link) seen[bareLink_(j.link)] = true; });
  const tab = tab_('jobs'), cols = TABS.jobs[1];
  rows.forEach(function (r) {
    const key = bareLink_(r[1]); if (seen[key]) return; seen[key] = true;
    const host = key.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    writeRow_(tab, tab.getLastRow() + 1, cols, {
      id: 's' + sha_(key).replace(/\W/g, '').slice(0, 14), company: host + ' job', status: /^yes$/i.test(r[0].trim()) ? 'applied' : 'todo',
      match: (r[3] || r[4]).replace(/[^\d.]/g, ''), emailed: /^yes$/i.test(r[5].trim()), link: r[1].trim(), notes: r[2].trim(), created: Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')
    });
  });
}
