const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const webDir = path.resolve(__dirname, 'web');
const dataDir = path.resolve(__dirname, 'data');
const dbFile = path.join(dataDir, 'onas-qc-shared-db.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const VALID_STATUSES = new Set(['قيد الإصلاح', 'تم الإصلاح', 'تالف', 'مرفوض']);
const VALID_SEVERITIES = new Set(['حرج', 'متوسط', 'منخفض']);
const VALID_CLASSIFICATIONS = new Set(['تغيير', 'إصلاح', 'مشكلة']);
const VALID_ROLES = new Set(['engineer', 'worker']);

const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const sessions = new Map(); // sha256(token) -> { userId, user, expiresAt }

const ENV_ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const ENV_ADMIN_PASSCODE = String(process.env.ADMIN_PASSCODE || '').trim();
const HAS_ENV_ADMIN = ENV_ADMIN_PASSCODE.length >= 6;

const ALLOWED_ORIGINS_SET = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean)
);

function normalizeDigits(str) {
  return String(str == null ? '' : str)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

function normSerial(sn) {
  return normalizeDigits(sn || '').trim().toLowerCase();
}

function serialCanonicalKey(sn) {
  const n = normSerial(sn);
  if (!n) return '';
  if (/^\d+$/.test(n)) return 'num_' + String(parseInt(n, 10));
  return n;
}

function serialEquals(a, b) {
  const na = normSerial(a);
  const nb = normSerial(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (/^\d+$/.test(na) && /^\d+$/.test(nb)) {
    return parseInt(na, 10) === parseInt(nb, 10);
  }
  return false;
}

function formatTime12h(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes} ${ampm}`;
}

function formatDateEn(dateInput) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput || Date.now());
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function nowFormatted() {
  const d = new Date();
  return `${formatDateEn(d)} ${formatTime12h(d)}`;
}

// Password hashing (crypto.scrypt + random per-user salt + timingSafeEqual)
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password, salt, expectedHex) {
  try {
    const derived = crypto.scryptSync(String(password), String(salt), 64);
    const expected = Buffer.from(String(expectedHex), 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch (_) {
    return false;
  }
}

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    email: u.email || '',
    name: u.name,
    role: u.role,
    badge: u.badge || (u.role === 'engineer' ? '👨‍💼' : '👷‍♀️'),
    createdAt: u.createdAt || ''
  };
}

function createSession(user) {
  const token = crypto.randomBytes(32).toString('base64url');
  const key = hashToken(token);
  const expiresAt = Date.now() + SESSION_TTL_MS;
  const pub = publicUser(user);
  sessions.set(key, { userId: pub.id, user: pub, expiresAt });
  return { token, expiresAt, user: pub };
}

function getSessionFromReq(req) {
  const authHeader = String(req.headers.authorization || '');
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  const key = hashToken(token);
  const sess = sessions.get(key);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    sessions.delete(key);
    return null;
  }
  return { key, ...sess };
}

function cleanupExpiredSessions() {
  const now = Date.now();
  for (const [k, s] of sessions.entries()) {
    if (now > s.expiresAt) sessions.delete(k);
  }
}
setInterval(cleanupExpiredSessions, 15 * 60 * 1000).unref();

// Zero-Seed clean DB structure
function createEmptyDb(preserveUsers = []) {
  return {
    revision: 1,
    updatedAt: nowFormatted(),
    updatedAtMs: Date.now(),
    users: Array.isArray(preserveUsers) ? preserveUsers : [],
    imbBoards: {},
    localBoards: [],
    localWorkLogs: [],
    localProjects: [],
    localDispatches: [],
    customDatasheets: [],
    customPartsByModel: {}
  };
}

function normalizeLoadedDb(parsed) {
  if (!parsed || typeof parsed !== 'object') return createEmptyDb();
  return {
    revision: typeof parsed.revision === 'number' ? parsed.revision : 1,
    updatedAt: parsed.updatedAt || nowFormatted(),
    updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
    users: Array.isArray(parsed.users) ? parsed.users : [],
    imbBoards: parsed.imbBoards && typeof parsed.imbBoards === 'object' && !Array.isArray(parsed.imbBoards) ? parsed.imbBoards : {},
    localBoards: Array.isArray(parsed.localBoards) ? parsed.localBoards : [],
    localWorkLogs: Array.isArray(parsed.localWorkLogs) ? parsed.localWorkLogs : [],
    localProjects: Array.isArray(parsed.localProjects) ? parsed.localProjects : [],
    localDispatches: Array.isArray(parsed.localDispatches) ? parsed.localDispatches : [],
    customDatasheets: Array.isArray(parsed.customDatasheets) ? parsed.customDatasheets : [],
    customPartsByModel: parsed.customPartsByModel && typeof parsed.customPartsByModel === 'object' && !Array.isArray(parsed.customPartsByModel) ? parsed.customPartsByModel : {}
  };
}

// Optional Neon/Postgres adapter (activates only when DATABASE_URL is set and `pg` is installed)
let pgPool = null;
let storageBackend = 'json-file';

function tryInitPostgres() {
  const connStr = String(process.env.DATABASE_URL || '').trim();
  if (!connStr) return null;
  try {
    const { Pool } = require('pg');
    const pool = new Pool({
      connectionString: connStr,
      ssl: connStr.includes('localhost') || connStr.includes('127.0.0.1') ? false : { rejectUnauthorized: false },
      max: 5
    });
    storageBackend = 'postgres';
    return pool;
  } catch (err) {
    console.warn('DATABASE_URL is set but pg package is not installed; falling back to local JSON file:', err.message);
    storageBackend = 'json-file';
    return null;
  }
}

async function ensurePostgresMetaTable() {
  if (!pgPool) return;
  await pgPool.query(`
    CREATE TABLE IF NOT EXISTS qc_state_meta (
      key TEXT PRIMARY KEY,
      revision BIGINT NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      updated_at_ms BIGINT NOT NULL,
      snapshot_json JSONB NOT NULL DEFAULT '{}'::jsonb
    )
  `);
}

function loadDbFromFile() {
  try {
    if (!fs.existsSync(dbFile)) {
      const initial = createEmptyDb();
      saveDbToFileAtomic(initial);
      return initial;
    }
    const raw = fs.readFileSync(dbFile, 'utf8');
    return normalizeLoadedDb(JSON.parse(raw));
  } catch (err) {
    console.warn('Failed to read shared DB, starting clean:', err.message);
    return createEmptyDb();
  }
}

function saveDbToFileAtomic(state) {
  const tmpFile = dbFile + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpFile, dbFile);
}

let dbState = loadDbFromFile();
pgPool = tryInitPostgres();

async function hydrateFromPostgresIfConfigured() {
  if (!pgPool) return;
  try {
    await ensurePostgresMetaTable();
    const res = await pgPool.query('SELECT snapshot_json FROM qc_state_meta WHERE key = $1', ['primary']);
    if (res.rows && res.rows[0] && res.rows[0].snapshot_json) {
      dbState = normalizeLoadedDb(res.rows[0].snapshot_json);
    } else {
      await persistDbAsync(dbState);
    }
    console.log('ONAS QC hydrated shared state from PostgreSQL (revision ' + dbState.revision + ')');
  } catch (err) {
    console.warn('PostgreSQL hydration failed, continuing with local JSON:', err.message);
    storageBackend = 'json-file';
    pgPool = null;
  }
}

async function persistDbAsync(state) {
  // Always persist atomically to JSON for fast local fallback when running non-Postgres
  if (!pgPool) {
    saveDbToFileAtomic(state);
    return;
  }
  try {
    await pgPool.query(
      `INSERT INTO qc_state_meta (key, revision, updated_at, updated_at_ms, snapshot_json)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       ON CONFLICT (key) DO UPDATE SET
         revision = EXCLUDED.revision,
         updated_at = EXCLUDED.updated_at,
         updated_at_ms = EXCLUDED.updated_at_ms,
         snapshot_json = EXCLUDED.snapshot_json`,
      ['primary', state.revision, state.updatedAt, state.updatedAtMs, JSON.stringify(state)]
    );
  } catch (err) {
    console.error('PostgreSQL save failed, falling back to JSON file:', err.message);
    saveDbToFileAtomic(state);
  }
}

// Strict Origin-Checked CORS (no wildcard `*` with authenticated routes)
function buildCorsHeaders(req) {
  const origin = String(req.headers.origin || '').trim().replace(/\/+$/, '');
  const host = String(req.headers.host || '').trim();
  const headers = {
    'Vary': 'Origin',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  };
  if (!origin) return headers;

  let isAllowed = false;
  try {
    const parsed = new URL(origin);
    if (host && parsed.host === host) isAllowed = true;
    if (parsed.hostname === 'onas-qc.local') isAllowed = true;
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') isAllowed = true;
    if (ALLOWED_ORIGINS_SET.has(origin)) isAllowed = true;
  } catch (_) {}

  if (isAllowed) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

function sendJson(req, res, statusCode, bodyObj) {
  const json = JSON.stringify(bodyObj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...buildCorsHeaders(req)
  });
  res.end(json);
}

function readJsonBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const txt = Buffer.concat(chunks).toString('utf8').trim();
        resolve(txt ? JSON.parse(txt) : {});
      } catch (_) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function stripPrivateFields(state) {
  // Never expose users/password hashes in state snapshots
  return {
    revision: state.revision,
    updatedAt: state.updatedAt,
    updatedAtMs: state.updatedAtMs,
    storageBackend,
    imbBoards: state.imbBoards,
    localBoards: state.localBoards,
    localWorkLogs: state.localWorkLogs,
    localProjects: state.localProjects,
    localDispatches: state.localDispatches,
    customDatasheets: state.customDatasheets,
    customPartsByModel: state.customPartsByModel
  };
}

function findImbBoardKey(sn) {
  const clean = normalizeDigits(sn || '').trim();
  if (!clean) return '';
  if (dbState.imbBoards[clean]) return clean;
  const matched = Object.keys(dbState.imbBoards).find((k) => serialEquals(k, clean));
  return matched || clean;
}

function consolidateLogsArray(list) {
  const map = new Map();
  const loose = [];
  (list || []).forEach((entry) => {
    if (!entry || typeof entry !== 'object') return;
    const sn = normalizeDigits(entry.boardSerial || '').trim();
    if (!sn || sn === '-') {
      loose.push(entry);
      return;
    }
    const key = serialCanonicalKey(sn);
    if (!map.has(key)) {
      const hist = Array.isArray(entry.history) && entry.history.length
        ? entry.history.slice()
        : (entry.details ? String(entry.details).split('\n').filter(Boolean) : []);
      map.set(key, { ...entry, boardSerial: sn, history: hist });
    } else {
      const prev = map.get(key);
      const entryHist = Array.isArray(entry.history) ? entry.history : (entry.details ? String(entry.details).split('\n').filter(Boolean) : []);
      const mergedHist = [...entryHist, ...(prev.history || [])]
        .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
        .slice(0, 30);
      const preferredSerial = (/^\d+$/.test(sn) && /^\d+$/.test(prev.boardSerial) && sn.length >= prev.boardSerial.length) ? sn : (prev.boardSerial || sn);
      if ((entry.timestamp || 0) >= (prev.timestamp || 0)) {
        map.set(key, {
          ...entry,
          boardSerial: preferredSerial,
          productName: entry.productName || prev.productName,
          history: mergedHist,
          details: mergedHist.join('\n')
        });
      } else {
        prev.boardSerial = preferredSerial;
        prev.history = mergedHist;
        prev.details = mergedHist.join('\n');
      }
    }
  });
  return [...map.values(), ...loose].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
}

function appendWorkLog({ actionType, boardSerial, productName, projectName, technicianName, details, classification }) {
  const cleanSerial = normalizeDigits(boardSerial || '').trim();
  const now = new Date();
  const timeStr = formatTime12h(now);
  const dateStr = formatDateEn(now);
  const clsTag = classification ? `[${classification}] ` : '';
  const bulletLine = `• [${timeStr} - ${technicianName}] ${clsTag}${actionType}: ${details}`;

  const existing = {
    actionType,
    boardSerial: cleanSerial || '-',
    productName: productName || 'IMB-142',
    projectName: projectName || 'فحص البوردات 3D',
    technicianName,
    classification: classification || '',
    history: [bulletLine],
    details: bulletLine,
    timeStr,
    dateStr,
    timestamp: now.getTime()
  };

  dbState.localWorkLogs = consolidateLogsArray([existing, ...(dbState.localWorkLogs || [])]).slice(0, 500);
}

function validateAndNormalizeDefect(raw, sessionUser) {
  const boardModel = String(raw.boardModel || raw.model || '').trim();
  const boardSerial = normalizeDigits(raw.boardSerial || '').trim();
  const componentId = String(raw.componentId || raw.componentRef || '').trim();
  const componentRef = String(raw.componentRef || raw.componentId || '').trim();
  const componentName = String(raw.componentName || componentRef || componentId).trim();
  const channelMode = String(raw.channelMode || raw.channelType || '').trim();
  const defectAction = String(raw.defectAction || '').trim();
  const notes = String(raw.notes || '').trim();
  const status = String(raw.status || 'قيد الإصلاح').trim();
  const severity = String(raw.severity || 'متوسط').trim();
  const classificationRaw = String(raw.classification || '').trim();
  let classification = VALID_CLASSIFICATIONS.has(classificationRaw) ? classificationRaw : '';
  if (!classification) {
    if (/تغيير|استبدال|replace/i.test(defectAction)) classification = 'تغيير';
    else if (/إعادة لحام|إصلاح|re-solder|repair|fix/i.test(defectAction)) classification = 'إصلاح';
    else classification = 'مشكلة';
  }
  const updatedBy = sessionUser ? sessionUser.name : String(raw.updatedBy || raw.loggedBy || '').trim();
  const section = String(raw.section || '').trim();
  const voiceNote = String(raw.voiceNote || '').trim();

  if (!boardModel) return { error: 'يرجى تحديد موديل البوردة (boardModel).' };
  if (!boardSerial) return { error: 'يرجى تحديد سيريال البوردة (boardSerial).' };
  if (!componentId && !componentRef) return { error: 'يرجى تحديد المكون أو الروزيتة (componentRef).' };
  if (!defectAction) return { error: 'يرجى تحديد وصف العطل أو الإجراء (defectAction).' };
  if (!updatedBy) return { error: 'يرجى تحديد اسم الفني أو المهندس (updatedBy).' };
  if (!VALID_STATUSES.has(status)) return { error: `حالة غير صالحة (${status}).` };
  if (!VALID_SEVERITIES.has(severity)) return { error: `درجة أهمية غير صالحة (${severity}).` };

  const tsMs = typeof raw.updatedAtMs === 'number' && raw.updatedAtMs > 0 ? raw.updatedAtMs : Date.now();
  const tsStr = nowFormatted();
  const id = String(raw.id || ('def_' + tsMs + '_' + crypto.randomBytes(3).toString('hex'))).trim();

  return {
    record: {
      id,
      boardSerial,
      boardModel,
      model: boardModel,
      componentId: componentId || componentRef,
      componentRef: componentRef || componentId,
      componentName,
      section,
      channelMode,
      channelType: channelMode,
      classification,
      defectAction,
      notes,
      voiceNote,
      severity,
      status,
      loggedBy: String(raw.loggedBy || updatedBy),
      loggedAt: String(raw.loggedAt || tsStr),
      updatedBy,
      updatedAt: tsStr,
      updatedAtMs: tsMs,
      repairedBy: status === 'تم الإصلاح' ? String(raw.repairedBy || updatedBy) : '',
      repairedAt: status === 'تم الإصلاح' ? String(raw.repairedAt || tsStr) : '',
      repairedNotes: status === 'تم الإصلاح' ? String(raw.repairedNotes || notes || defectAction) : ''
    }
  };
}

function requireAuth(req, res) {
  const sess = getSessionFromReq(req);
  if (!sess) {
    sendJson(req, res, 401, { ok: false, error: 'يجب تسجيل الدخول أولاً.' });
    return null;
  }
  return sess;
}

function requireEngineer(req, res) {
  const sess = requireAuth(req, res);
  if (!sess) return null;
  if (sess.user.role !== 'engineer') {
    sendJson(req, res, 403, { ok: false, error: 'هذه الصلاحية مخصصة للمهندس / مدير الجودة فقط.' });
    return null;
  }
  return sess;
}

async function handleApiRequest(req, res, reqPath, urlObj) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, buildCorsHeaders(req));
    return res.end();
  }

  // Minimal public health endpoint (zero user data exposed)
  if (reqPath === '/api/qc/health' && req.method === 'GET') {
    return sendJson(req, res, 200, {
      ok: true,
      storageBackend,
      authRequired: true
    });
  }

  // Public auth status endpoint (only indicates whether first-run setup is needed)
  if (reqPath === '/api/qc/auth/status' && req.method === 'GET') {
    const userCount = (dbState.users || []).length;
    const needsSetup = userCount === 0 && !HAS_ENV_ADMIN;
    return sendJson(req, res, 200, {
      ok: true,
      needsSetup,
      userCount,
      hasAdminEnv: HAS_ENV_ADMIN,
      storageBackend
    });
  }

  // One-time first-run admin setup (locked automatically once any user exists OR ADMIN_PASSCODE env is set)
  if (reqPath === '/api/qc/auth/setup' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (HAS_ENV_ADMIN || (dbState.users || []).length > 0) {
        return sendJson(req, res, 403, { ok: false, error: 'تم إعداد حساب الإدارة مسبقاً. يرجى تسجيل الدخول.' });
      }
      const identifier = String(body.username || body.email || '').trim().toLowerCase();
      const name = String(body.name || 'المهندس / مدير الجودة').trim();
      const password = String(body.password || '');

      if (!identifier || identifier.length < 3) {
        return sendJson(req, res, 400, { ok: false, error: 'أدخل اسم مستخدم أو بريد إلكتروني صحيح (3 أحرف على الأقل).' });
      }
      if (password.length < 6) {
        return sendJson(req, res, 400, { ok: false, error: 'كلمة المرور يجب ألا تقل عن 6 أحرف أو أرقام.' });
      }

      const { salt, hash } = hashPassword(password);
      const adminUser = {
        id: 'usr_' + crypto.randomBytes(6).toString('hex'),
        username: identifier,
        email: identifier.includes('@') ? identifier : '',
        name,
        role: 'engineer',
        badge: '👨‍💼',
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: nowFormatted()
      };
      dbState.users = [adminUser];
      dbState.revision += 1;
      dbState.updatedAt = nowFormatted();
      dbState.updatedAtMs = Date.now();
      await persistDbAsync(dbState);

      const sess = createSession(adminUser);
      return sendJson(req, res, 200, { ok: true, token: sess.token, expiresAt: sess.expiresAt, user: sess.user, storageBackend });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  // Login endpoint (checks env admin OR salted scrypt DB users)
  if (reqPath === '/api/qc/auth/login' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const identifier = String(body.username || body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!identifier || !password) {
        return sendJson(req, res, 400, { ok: false, error: 'يرجى إدخال اسم المستخدم/البريد وكلمة المرور.' });
      }

      // Check optional environment bootstrap admin
      if (HAS_ENV_ADMIN) {
        const expectedId = ENV_ADMIN_EMAIL || 'admin';
        const passMatches = (() => {
          const a = Buffer.from(password);
          const b = Buffer.from(ENV_ADMIN_PASSCODE);
          return a.length === b.length && crypto.timingSafeEqual(a, b);
        })();
        if (identifier === expectedId && passMatches) {
          const envUser = {
            id: 'usr_env_admin',
            username: expectedId,
            email: expectedId.includes('@') ? expectedId : '',
            name: 'المهندس / مشرف قسم الجودة',
            role: 'engineer',
            badge: '👨‍💼',
            createdAt: ''
          };
          const sess = createSession(envUser);
          return sendJson(req, res, 200, { ok: true, token: sess.token, expiresAt: sess.expiresAt, user: sess.user, storageBackend });
        }
      }

      const found = (dbState.users || []).find(
        (u) => (u.username && u.username.toLowerCase() === identifier) || (u.email && u.email.toLowerCase() === identifier)
      );
      if (!found || !verifyPassword(password, found.passwordSalt, found.passwordHash)) {
        return sendJson(req, res, 401, { ok: false, error: 'بيانات الدخول غير صحيحة.' });
      }

      const sess = createSession(found);
      return sendJson(req, res, 200, { ok: true, token: sess.token, expiresAt: sess.expiresAt, user: sess.user, storageBackend });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  if (reqPath === '/api/qc/auth/me' && req.method === 'GET') {
    const sess = requireAuth(req, res);
    if (!sess) return;
    return sendJson(req, res, 200, { ok: true, user: sess.user, storageBackend });
  }

  if (reqPath === '/api/qc/auth/logout' && req.method === 'POST') {
    const sess = getSessionFromReq(req);
    if (sess) sessions.delete(sess.key);
    return sendJson(req, res, 200, { ok: true });
  }

  // Team Account Management (Engineer/Admin only)
  if (reqPath === '/api/qc/users' && req.method === 'GET') {
    const sess = requireEngineer(req, res);
    if (!sess) return;
    return sendJson(req, res, 200, {
      ok: true,
      users: (dbState.users || []).map(publicUser)
    });
  }

  if (reqPath === '/api/qc/users' && req.method === 'POST') {
    const sess = requireEngineer(req, res);
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const username = String(body.username || body.email || '').trim().toLowerCase();
      const name = String(body.name || '').trim();
      const role = VALID_ROLES.has(body.role) ? body.role : 'worker';
      const password = String(body.password || '');
      const badge = String(body.badge || (role === 'engineer' ? '👨‍💼' : '👷‍♀️')).trim();

      if (!username || username.length < 2) {
        return sendJson(req, res, 400, { ok: false, error: 'أدخل اسم مستخدم أو بريد إلكتروني صحيح.' });
      }
      if (!name) {
        return sendJson(req, res, 400, { ok: false, error: 'أدخل الاسم المعروض للمستخدم.' });
      }
      if (password.length < 6) {
        return sendJson(req, res, 400, { ok: false, error: 'كلمة المرور يجب ألا تقل عن 6 أحرف أو أرقام.' });
      }

      const exists = (dbState.users || []).some(
        (u) => (u.username && u.username.toLowerCase() === username) || (u.email && u.email.toLowerCase() === username)
      );
      if (exists) {
        return sendJson(req, res, 400, { ok: false, error: 'اسم المستخدم أو البريد مسجل بالفعل.' });
      }

      const { salt, hash } = hashPassword(password);
      const newUser = {
        id: 'usr_' + crypto.randomBytes(6).toString('hex'),
        username,
        email: username.includes('@') ? username : '',
        name,
        role,
        badge,
        passwordSalt: salt,
        passwordHash: hash,
        createdAt: nowFormatted()
      };
      dbState.users = [...(dbState.users || []), newUser];
      await persistDbAsync(dbState);
      return sendJson(req, res, 200, { ok: true, user: publicUser(newUser), users: dbState.users.map(publicUser) });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  if (reqPath.startsWith('/api/qc/users/') && req.method === 'DELETE') {
    const sess = requireEngineer(req, res);
    if (!sess) return;
    const targetId = decodeURIComponent(reqPath.slice('/api/qc/users/'.length)).trim();
    if (!targetId) return sendJson(req, res, 400, { ok: false, error: 'معرف المستخدم غير صالح.' });
    if (targetId === sess.user.id) {
      return sendJson(req, res, 400, { ok: false, error: 'لا يمكنك حذف حسابك النشط حالياً.' });
    }
    const target = (dbState.users || []).find((u) => u.id === targetId);
    if (!target) return sendJson(req, res, 404, { ok: false, error: 'المستخدم غير موجود.' });
    const remainingEngineers = (dbState.users || []).filter((u) => u.id !== targetId && u.role === 'engineer').length;
    if (target.role === 'engineer' && remainingEngineers === 0 && !HAS_ENV_ADMIN) {
      return sendJson(req, res, 400, { ok: false, error: 'لا يمكن حذف آخر حساب مهندس/مدير.' });
    }
    dbState.users = (dbState.users || []).filter((u) => u.id !== targetId);
    for (const [k, s] of sessions.entries()) {
      if (s.userId === targetId) sessions.delete(k);
    }
    await persistDbAsync(dbState);
    return sendJson(req, res, 200, { ok: true, users: dbState.users.map(publicUser) });
  }

  // Protected State & Operations (Require Valid Bearer Session)
  if (reqPath === '/api/qc/state' && req.method === 'GET') {
    const sess = requireAuth(req, res);
    if (!sess) return;
    const sinceRev = parseInt(urlObj.searchParams.get('sinceRev') || '0', 10) || 0;
    if (sinceRev > 0 && sinceRev >= dbState.revision) {
      return sendJson(req, res, 200, {
        ok: true,
        changed: false,
        revision: dbState.revision,
        updatedAt: dbState.updatedAt,
        updatedAtMs: dbState.updatedAtMs,
        storageBackend
      });
    }
    return sendJson(req, res, 200, {
      ok: true,
      changed: true,
      ...stripPrivateFields(dbState)
    });
  }

  if (reqPath === '/api/qc/defect' && req.method === 'POST') {
    const sess = requireAuth(req, res);
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const { error, record } = validateAndNormalizeDefect(body, sess.user);
      if (error) return sendJson(req, res, 400, { ok: false, error });

      const key = findImbBoardKey(record.boardSerial) || record.boardSerial;
      record.boardSerial = key;
      const nowStr = record.updatedAt || nowFormatted();
      const nowMs = record.updatedAtMs || Date.now();

      if (!dbState.imbBoards[key]) {
        dbState.imbBoards[key] = {
          boardSerial: key,
          model: record.boardModel,
          status: 'قيد الإصلاح',
          createdAt: nowStr,
          updatedAt: nowStr,
          updatedAtMs: nowMs,
          defects: []
        };
      } else {
        dbState.imbBoards[key].model = record.boardModel || dbState.imbBoards[key].model;
      }

      const board = dbState.imbBoards[key];
      const dupIdx = (board.defects || []).findIndex((d) => d.id === record.id);
      if (dupIdx >= 0) board.defects[dupIdx] = record;
      else board.defects.unshift(record);

      const anyOpen = board.defects.some((d) => d.status !== 'تم الإصلاح');
      board.status = anyOpen ? 'قيد الإصلاح' : 'تم الإصلاح';
      board.updatedAt = nowStr;
      board.updatedAtMs = nowMs;

      const lbIdx = dbState.localBoards.findIndex((b) => serialEquals(b.boardSerial, key));
      if (lbIdx >= 0) {
        dbState.localBoards[lbIdx].inspectionStatus = board.status;
        dbState.localBoards[lbIdx].modifiedTimeStr = nowStr;
        dbState.localBoards[lbIdx].exitTimeStr = anyOpen ? 'قيد الإصلاح' : nowStr;
        dbState.localBoards[lbIdx].timestamp = nowMs;
      }

      appendWorkLog({
        actionType: record.status === 'تم الإصلاح' ? 'إصلاح وتأكيد الصيانة' : 'عطل فحص (مُرسل للصيانة)',
        boardSerial: key,
        productName: record.boardModel,
        projectName: record.status === 'تم الإصلاح' ? 'صفحة الصيانة' : 'فحص البوردات 3D',
        technicianName: sess.user.name,
        classification: record.classification,
        details: `المكون: ${record.componentName} (${record.componentRef})${record.channelMode ? ' | الوضع: ' + record.channelMode : ''} | التصنيف: ${record.classification} | الأهمية: ${record.severity} | ${record.defectAction}${record.notes ? ' | ملاحظة: ' + record.notes : ''} | الحالة: ${record.status}`
      });

      dbState.revision += 1;
      dbState.updatedAt = nowStr;
      dbState.updatedAtMs = nowMs;
      await persistDbAsync(dbState);

      return sendJson(req, res, 200, {
        ok: true,
        revision: dbState.revision,
        updatedAt: dbState.updatedAt,
        defect: record,
        board,
        storageBackend
      });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  if (reqPath === '/api/qc/repair' && req.method === 'POST') {
    const sess = requireAuth(req, res);
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const rawSerial = normalizeDigits(body.boardSerial || '').trim();
      const defectId = String(body.defectId || '').trim();
      const componentId = String(body.componentId || '').trim();
      const updatedBy = sess.user.name;
      const repairNotes = String(body.repairNotes || body.notes || '').trim();

      if (!rawSerial) return sendJson(req, res, 400, { ok: false, error: 'يرجى تحديد سيريال البوردة.' });
      if (!defectId && !componentId) return sendJson(req, res, 400, { ok: false, error: 'يرجى تحديد العطل أو المكون المراد إصلاحه.' });

      const key = findImbBoardKey(rawSerial);
      const board = dbState.imbBoards[key];
      if (!board) return sendJson(req, res, 404, { ok: false, error: `البوردة (${rawSerial}) غير موجودة في السجل المشترك.` });

      const fixedTime = nowFormatted();
      const fixedMs = Date.now();
      const targets = [];

      board.defects = (board.defects || []).map((d) => {
        const matchById = defectId && defectId !== 'ALL_FOR_COMP' && d.id === defectId;
        const matchAllComp = (defectId === 'ALL_FOR_COMP' || !defectId) && componentId && d.componentId === componentId && d.status !== 'تم الإصلاح';
        if (matchById || matchAllComp) {
          targets.push(`${d.componentName} - ${d.defectAction}`);
          return {
            ...d,
            status: 'تم الإصلاح',
            repairedBy: updatedBy,
            repairedAt: fixedTime,
            repairedNotes: repairNotes || d.repairedNotes || 'تم الإصلاح ✔',
            updatedBy,
            updatedAt: fixedTime,
            updatedAtMs: fixedMs
          };
        }
        return d;
      });

      const stillOpen = board.defects.some((d) => d.status !== 'تم الإصلاح');
      board.status = stillOpen ? 'قيد الإصلاح' : 'تم الإصلاح';
      board.updatedAt = fixedTime;
      board.updatedAtMs = fixedMs;

      const lbIdx = dbState.localBoards.findIndex((b) => serialEquals(b.boardSerial, key));
      if (lbIdx >= 0) {
        dbState.localBoards[lbIdx].inspectionStatus = board.status;
        dbState.localBoards[lbIdx].modifiedTimeStr = fixedTime;
        dbState.localBoards[lbIdx].exitTimeStr = stillOpen ? 'قيد الإصلاح' : fixedTime;
        dbState.localBoards[lbIdx].history = [
          `[${fixedTime} - ${updatedBy}] إصلاح الصيانة (${targets.join('، ') || componentId})${repairNotes ? ' — ' + repairNotes : ''} → ${board.status}`,
          ...(dbState.localBoards[lbIdx].history || [])
        ].slice(0, 20);
        dbState.localBoards[lbIdx].timestamp = fixedMs;
      }

      if (targets.length > 0) {
        appendWorkLog({
          actionType: 'إصلاح وتأكيد الصيانة',
          boardSerial: key,
          productName: board.model || 'IMB-142',
          projectName: 'صفحة الصيانة',
          technicianName: updatedBy,
          classification: 'إصلاح',
          details: `تم الإصلاح: ${targets.join(' | ')}${repairNotes ? ' (' + repairNotes + ')' : ''} | النتيجة: ${board.status}`
        });
      }

      dbState.revision += 1;
      dbState.updatedAt = fixedTime;
      dbState.updatedAtMs = fixedMs;
      await persistDbAsync(dbState);

      return sendJson(req, res, 200, {
        ok: true,
        revision: dbState.revision,
        updatedAt: dbState.updatedAt,
        repairedCount: targets.length,
        board,
        storageBackend
      });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  if (reqPath === '/api/qc/sync' && req.method === 'POST') {
    const sess = requireAuth(req, res);
    if (!sess) return;
    try {
      const body = await readJsonBody(req);
      const nowStr = nowFormatted();
      const nowMs = Date.now();

      if (body.imbBoards && typeof body.imbBoards === 'object' && !Array.isArray(body.imbBoards)) {
        Object.entries(body.imbBoards).forEach(([rawSn, incoming]) => {
          if (!incoming || typeof incoming !== 'object') return;
          const key = findImbBoardKey(rawSn) || rawSn;
          if (!dbState.imbBoards[key]) {
            dbState.imbBoards[key] = incoming;
          } else {
            const cur = dbState.imbBoards[key];
            const byId = new Map();
            [...(cur.defects || []), ...(incoming.defects || [])].forEach((d) => {
              if (!d || !d.id) return;
              const prev = byId.get(d.id);
              if (!prev) byId.set(d.id, d);
              else {
                const prevFixed = prev.status === 'تم الإصلاح';
                const nextFixed = d.status === 'تم الإصلاح';
                if ((nextFixed && !prevFixed) || ((d.updatedAtMs || 0) > (prev.updatedAtMs || 0))) {
                  byId.set(d.id, d);
                }
              }
            });
            const mergedDefs = Array.from(byId.values());
            const anyOpen = mergedDefs.some((d) => d.status !== 'تم الإصلاح');
            dbState.imbBoards[key] = {
              ...cur,
              ...incoming,
              boardSerial: key,
              defects: mergedDefs,
              status: mergedDefs.length ? (anyOpen ? 'قيد الإصلاح' : 'تم الإصلاح') : (incoming.status || cur.status),
              updatedAt: (incoming.updatedAtMs || 0) >= (cur.updatedAtMs || 0) ? (incoming.updatedAt || nowStr) : cur.updatedAt,
              updatedAtMs: Math.max(cur.updatedAtMs || 0, incoming.updatedAtMs || 0)
            };
          }
        });
      }

      if (Array.isArray(body.localBoards)) {
        const byKey = new Map();
        [...(dbState.localBoards || []), ...body.localBoards].forEach((b) => {
          if (!b || !b.boardSerial) return;
          const k = serialCanonicalKey(b.boardSerial) || b.id;
          const prev = byKey.get(k);
          if (!prev || (b.timestamp || 0) >= (prev.timestamp || 0)) {
            byKey.set(k, {
              ...b,
              issueNotes: b.issueNotes || (prev && prev.issueNotes) || '',
              issueConfirmed: Boolean(b.issueConfirmed || (prev && prev.issueConfirmed))
            });
          }
        });
        dbState.localBoards = Array.from(byKey.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
      }

      if (Array.isArray(body.localProjects)) {
        const byId = new Map();
        [...(dbState.localProjects || []), ...body.localProjects].forEach((p) => {
          if (p && p.id) byId.set(p.id, p);
        });
        dbState.localProjects = Array.from(byId.values());
      }

      if (Array.isArray(body.localDispatches)) {
        if (body.replaceDispatches) {
          dbState.localDispatches = body.localDispatches;
        } else {
          const byId = new Map();
          [...(dbState.localDispatches || []), ...body.localDispatches].forEach((d) => {
            if (d && d.id) byId.set(d.id, d);
          });
          dbState.localDispatches = Array.from(byId.values()).sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        }
      }

      if (Array.isArray(body.localWorkLogs)) {
        dbState.localWorkLogs = consolidateLogsArray([...(body.localWorkLogs || []), ...(dbState.localWorkLogs || [])]).slice(0, 500);
      }

      if (Array.isArray(body.customDatasheets)) {
        if (body.replaceDatasheets) dbState.customDatasheets = body.customDatasheets.slice(0, 250);
        else {
          const byId = new Map();
          [...(body.customDatasheets || []), ...(dbState.customDatasheets || [])].forEach((d) => {
            if (d && d.id) byId.set(d.id, d);
          });
          dbState.customDatasheets = Array.from(byId.values()).slice(0, 250);
        }
      }

      if (body.customPartsByModel && typeof body.customPartsByModel === 'object' && !Array.isArray(body.customPartsByModel)) {
        if (body.replaceCustomParts) {
          dbState.customPartsByModel = body.customPartsByModel;
        } else {
          Object.entries(body.customPartsByModel).forEach(([model, parts]) => {
            if (!Array.isArray(parts)) return;
            const byId = new Map();
            [...(dbState.customPartsByModel[model] || []), ...parts].forEach((p) => {
              if (p && p.id) byId.set(p.id, p);
            });
            dbState.customPartsByModel[model] = Array.from(byId.values());
          });
        }
      }

      dbState.revision += 1;
      dbState.updatedAt = nowStr;
      dbState.updatedAtMs = nowMs;
      await persistDbAsync(dbState);

      return sendJson(req, res, 200, {
        ok: true,
        ...stripPrivateFields(dbState)
      });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  if (reqPath === '/api/qc/reset' && req.method === 'POST') {
    const sess = requireEngineer(req, res);
    if (!sess) return;
    try {
      const nextRev = dbState.revision + 1;
      const keepUsers = Array.isArray(dbState.users) ? dbState.users : [];
      const keepDatasheets = Array.isArray(dbState.customDatasheets) ? dbState.customDatasheets : [];
      const keepCustomParts = dbState.customPartsByModel && typeof dbState.customPartsByModel === 'object' ? dbState.customPartsByModel : {};
      dbState = createEmptyDb(keepUsers);
      dbState.revision = nextRev;
      dbState.customDatasheets = keepDatasheets;
      dbState.customPartsByModel = keepCustomParts;
      await persistDbAsync(dbState);
      return sendJson(req, res, 200, { ok: true, ...stripPrivateFields(dbState) });
    } catch (err) {
      return sendJson(req, res, 400, { ok: false, error: err.message });
    }
  }

  return sendJson(req, res, 404, { ok: false, error: 'Not Found' });
}

const server = http.createServer((req, res) => {
  const urlObj = new URL(req.url, 'http://localhost');
  let reqPath = decodeURI(urlObj.pathname);

  if (reqPath.startsWith('/api/qc/')) {
    return handleApiRequest(req, res, reqPath, urlObj);
  }

  if (reqPath === '/inspection-3d' || reqPath === '/inspection-3d/' || reqPath === '/onas-qc/inspection-3d') {
    res.writeHead(302, { Location: '/onas-qc/inspection-3d.html' });
    return res.end();
  }
  if (reqPath === '/pcb-3d' || reqPath === '/onas-qc') {
    res.writeHead(301, { Location: reqPath + '/' });
    return res.end();
  }
  if (reqPath === '/' || reqPath === '') reqPath = '/index.html';
  else if (reqPath.endsWith('/')) reqPath = reqPath + 'index.html';
  const filePath = path.join(webDir, reqPath);

  if (!filePath.startsWith(webDir)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (!err && stats.isDirectory()) {
      res.writeHead(301, { Location: reqPath + '/' });
      return res.end();
    }
    if (err || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('File Not Found');
    }

    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.webmanifest': 'application/manifest+json; charset=utf-8',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.svg': 'image/svg+xml',
      '.apk': 'application/vnd.android.package-archive'
    };

    const contentType = mimeTypes[ext] || 'application/octet-stream';
    const headers = {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      ...buildCorsHeaders(req)
    };
    if (ext === '.apk') {
      headers['Content-Disposition'] = 'attachment; filename="ONAS_TECH_QC.apk"';
      headers['Cache-Control'] = 'no-store';
    } else if (ext === '.html' || ext === '.webmanifest' || ext === '.json' || reqPath.endsWith('/sw.js')) {
      headers['Cache-Control'] = 'no-cache';
    }
    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
});

hydrateFromPostgresIfConfigured().finally(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`ONAS QC server (${storageBackend}) & authenticated API listening on port ${PORT}`);
  });
});
