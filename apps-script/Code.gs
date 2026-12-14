/**
 * 玥玥 & 珞珞 抓週報名 — Apps Script 後端
 *
 * 部署方式：在 Google Sheet 裡「擴充功能 → Apps Script」貼上本檔，
 * 部署為網頁應用程式：執行身分「我」、存取權「所有人」。
 * 詳細步驟見 repo 的 README.md。
 */

// ======== 設定 ========
const CLIENT_ID = '233774465903-tr2tio69ttm93rhh5bdn6bsbemtmqv8r.apps.googleusercontent.com';            // 與前端 config.js 相同
const ADMIN_EMAILS = ['REPLACE_WITH_YOUR_GMAIL'];       // 能看管理頁的 Google 帳號（小寫）
const DEADLINE = '2026-12-23T23:59:59+08:00';           // 截止後不能新增或修改
const SHEET_NAME = '回覆';
// ======================

const HEADERS = [
  'Email', 'Google 名稱', '稱呼', '出席',
  '大人', '小孩', '葷食', '素食', '兒童椅',
  '留言', '首次填寫', '最後更新',
];
const COL = {}; HEADERS.forEach((h, i) => COL[h] = i);

function doGet() {
  return json_({ ok: true, service: 'zhuazhou-rsvp' });
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const user = verifyIdToken_(req.idToken);
    switch (req.action) {
      case 'get':    out = { ok: true, ...meta_(user), response: findResponse_(user.email) }; break;
      case 'submit': out = { ok: true, ...meta_(user), response: submit_(user, req.data || {}) }; break;
      case 'admin':  out = { ok: true, ...meta_(user), ...admin_(user) }; break;
      case 'adminSave':   requireAdmin_(user); out = { ok: true, response: adminSave_(user, req.data || {}) }; break;
      case 'adminDelete': requireAdmin_(user); adminDelete_(String((req.data || {}).key || '')); out = { ok: true }; break;
      default: throw new Error('未知的操作');
    }
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return json_(out);
}

// ---------- 驗證 ----------
function verifyIdToken_(token) {
  if (!token || typeof token !== 'string') throw new Error('請先登入');
  const cache = CacheService.getScriptCache();
  const key = 'tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  const cached = cache.get(key);
  if (cached) return JSON.parse(cached);

  const res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
    { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('登入已失效，請重新登入');
  const p = JSON.parse(res.getContentText());

  if (p.aud !== CLIENT_ID) throw new Error('登入驗證失敗（aud）');
  if (p.iss !== 'accounts.google.com' && p.iss !== 'https://accounts.google.com') throw new Error('登入驗證失敗（iss）');
  const expMs = Number(p.exp) * 1000;
  if (!(expMs > Date.now())) throw new Error('登入已失效，請重新登入');
  if (String(p.email_verified) !== 'true') throw new Error('此 Google 帳號的 Email 尚未驗證');

  const user = { email: String(p.email).toLowerCase(), name: p.name || '', picture: p.picture || '' };
  const ttl = Math.min(600, Math.floor((expMs - Date.now()) / 1000));
  if (ttl > 30) cache.put(key, JSON.stringify(user), ttl);
  return user;
}

function isAdmin_(email) {
  return ADMIN_EMAILS.map(s => s.toLowerCase()).indexOf(email) !== -1;
}

function requireAdmin_(user) {
  if (!isAdmin_(user.email)) throw new Error('這個頁面只有主辦人能看');
}

function meta_(user) {
  return {
    user: { email: user.email, name: user.name },
    isAdmin: isAdmin_(user.email),
    deadline: DEADLINE,
    closed: Date.now() > new Date(DEADLINE).getTime(),
  };
}

// ---------- 資料 ----------
function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) sh = ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

const PROXY_PREFIX = '代填:';

function rowIndexByEmail_(sh, email) {
  const n = sh.getLastRow() - 1;
  if (n <= 0) return -1;
  const emails = sh.getRange(2, COL['Email'] + 1, n, 1).getValues();
  for (let i = 0; i < n; i++) {
    if (String(emails[i][0]).toLowerCase() === email) return i + 2;
  }
  return -1;
}

function rowToObj_(r) {
  const key = String(r[COL['Email']] || '');
  return {
    key: key,
    proxy: key.indexOf(PROXY_PREFIX) === 0,
    email: key.indexOf(PROXY_PREFIX) === 0 ? '' : key,
    name: r[COL['稱呼']],
    attending: r[COL['出席']] === '會出席',
    adults: Number(r[COL['大人']]) || 0,
    kids: Number(r[COL['小孩']]) || 0,
    meat: Number(r[COL['葷食']]) || 0,
    veg: Number(r[COL['素食']]) || 0,
    highChairs: Number(r[COL['兒童椅']]) || 0,
    message: r[COL['留言']] || '',
    createdAt: r[COL['首次填寫']] ? new Date(r[COL['首次填寫']]).toISOString() : '',
    updatedAt: r[COL['最後更新']] ? new Date(r[COL['最後更新']]).toISOString() : '',
  };
}

function findResponse_(email) {
  const sh = sheet_();
  const idx = rowIndexByEmail_(sh, email);
  if (idx < 0) return null;
  return rowToObj_(sh.getRange(idx, 1, 1, HEADERS.length).getValues()[0]);
}

function int_(v, min, max, label) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(label + '需介於 ' + min + '～' + max);
  return n;
}

// 避免使用者輸入被試算表當成公式
function safeText_(s, maxLen) {
  s = String(s == null ? '' : s).trim().slice(0, maxLen);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function submit_(user, d) {
  if (Date.now() > new Date(DEADLINE).getTime()) throw new Error('報名已截止，如需更改請直接聯繫我們');
  return writeRow_(user.email, safeText_(user.name, 80), d, false);
}

/** 主辦人代填／修改：沒有 key 就新增一筆代填，有 key 就更新那一筆 */
function adminSave_(user, d) {
  let key = String(d.key || '');
  if (!key) key = PROXY_PREFIX + Utilities.getUuid().slice(0, 8);
  return writeRow_(key, null, d, true, '主辦人代填（' + user.email + '）');
}

function adminDelete_(key) {
  if (!key) throw new Error('缺少要刪除的資料');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    const idx = rowIndexByEmail_(sh, key.toLowerCase());
    if (idx < 0) throw new Error('找不到這筆資料，可能已被刪除');
    sh.deleteRow(idx);
  } finally {
    lock.releaseLock();
  }
}

function writeRow_(key, googleName, d, mustExistIfKeyed, proxyLabel) {
  const name = safeText_(d.name, 40);
  if (!name) throw new Error('請填寫稱呼');
  const attending = d.attending === true;

  let adults = 0, kids = 0, meat = 0, veg = 0, highChairs = 0;
  if (attending) {
    adults = int_(d.adults, 1, 20, '大人人數');
    kids = int_(d.kids, 0, 20, '小孩人數');
    veg = int_(d.veg, 0, adults, '素食人數');
    meat = adults - veg;
    highChairs = int_(d.highChairs, 0, kids, '兒童椅');
  }
  const message = safeText_(d.message, 300);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = sheet_();
    const idx = rowIndexByEmail_(sh, key.toLowerCase());
    if (mustExistIfKeyed && d.key && idx < 0) throw new Error('找不到這筆資料，可能已被刪除');
    const now = new Date();
    const row = [];
    row[COL['Email']] = key;
    row[COL['Google 名稱']] = googleName != null ? googleName
      : (idx > 0 ? sh.getRange(idx, COL['Google 名稱'] + 1).getValue() : proxyLabel);
    row[COL['稱呼']] = name;
    row[COL['出席']] = attending ? '會出席' : '不克出席';
    row[COL['大人']] = adults;
    row[COL['小孩']] = kids;
    row[COL['葷食']] = meat;
    row[COL['素食']] = veg;
    row[COL['兒童椅']] = highChairs;
    row[COL['留言']] = message;
    row[COL['最後更新']] = now;
    if (idx < 0) {
      row[COL['首次填寫']] = now;
      sh.appendRow(row);
    } else {
      row[COL['首次填寫']] = sh.getRange(idx, COL['首次填寫'] + 1).getValue() || now;
      sh.getRange(idx, 1, 1, HEADERS.length).setValues([row]);
    }
    return rowToObj_(row);
  } finally {
    lock.releaseLock();
  }
}

function admin_(user) {
  requireAdmin_(user);
  const sh = sheet_();
  const n = sh.getLastRow() - 1;
  const rows = n > 0 ? sh.getRange(2, 1, n, HEADERS.length).getValues().map(rowToObj_) : [];
  rows.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const t = { responses: rows.length, attendingGroups: 0, declined: 0, adults: 0, kids: 0, meat: 0, veg: 0, highChairs: 0 };
  rows.forEach(r => {
    if (r.attending) {
      t.attendingGroups++; t.adults += r.adults; t.kids += r.kids;
      t.meat += r.meat; t.veg += r.veg; t.highChairs += r.highChairs;
    } else t.declined++;
  });
  t.total = t.adults + t.kids;
  return { totals: t, rows: rows, sheetUrl: SpreadsheetApp.getActiveSpreadsheet().getUrl() };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 在編輯器手動執行一次，授權並建立工作表 */
function setup() {
  sheet_();
  Logger.log('OK：工作表「' + SHEET_NAME + '」已就緒');
}
