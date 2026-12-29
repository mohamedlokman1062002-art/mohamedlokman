const http = require('http');
const fs = require('fs');
const path = require('path');

const webDir = path.resolve(__dirname, 'web');
const dataDir = path.resolve(__dirname, 'data');
const dbFile = path.join(dataDir, 'onas-qc-shared-db.json');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const VALID_STATUSES = new Set(['قيد الإصلاح', 'تم الإصلاح', 'تالف', 'مرفوض']);
const VALID_SEVERITIES = new Set(['حرج', 'متوسط', 'منخفض']);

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

function nowFormatted() {
  const d = new Date();
  return d.toLocaleDateString('en-GB') + ' ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

function createEmptyDb() {
  return {
    revision: 1,
    updatedAt: nowFormatted(),
    updatedAtMs: Date.now(),
    imbBoards: {},
    localBoards: [],
    localWorkLogs: [],
    localProjects: [],
    localDispatches: [],
    customDatasheets: [],
    customPartsByModel: {}
  };
}

function loadDb() {
  try {
    if (!fs.existsSync(dbFile)) {
      const initial = createEmptyDb();
      saveDbAtomic(initial);
      return initial;
    }
    const raw = fs.readFileSync(dbFile, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      revision: typeof parsed.revision === 'number' ? parsed.revision : 1,
      updatedAt: parsed.updatedAt || nowFormatted(),
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
      imbBoards: parsed.imbBoards && typeof parsed.imbBoards === 'object' && !Array.isArray(parsed.imbBoards) ? parsed.imbBoards : {},
      localBoards: Array.isArray(parsed.localBoards) ? parsed.localBoards : [],
      localWorkLogs: Array.isArray(parsed.localWorkLogs) ? parsed.localWorkLogs : [],
      localProjects: Array.isArray(parsed.localProjects) ? parsed.localProjects : [],
      localDispatches: Array.isArray(parsed.localDispatches) ? parsed.localDispatches : [],
      customDatasheets: Array.isArray(parsed.customDatasheets) ? parsed.customDatasheets : [],
      customPartsByModel: parsed.customPartsByModel && typeof parsed.customPartsByModel === 'object' && !Array.isArray(parsed.customPartsByModel) ? parsed.customPartsByModel : {}
    };
  } catch (err) {
    console.warn('Failed to read shared DB, starting clean:', err.message);
    return createEmptyDb();
  }
}

function saveDbAtomic(dbState) {
  const tmpFile = dbFile + '.tmp';
  fs.writeFileSync(tmpFile, JSON.stringify(dbState, null, 2), 'utf8');
  fs.renameSync(tmpFile, dbFile);
}

let dbState = loadDb();
const sseClients = new Set();

function broadcastStateUpdate(actor, eventKind) {
  const payload = JSON.stringify({
    type: 'state_updated',
    eventKind: eventKind || 'sync',
    revision: dbState.revision,
    updatedAt: dbState.updatedAt,
    updatedAtMs: dbState.updatedAtMs,
    actor: actor || 'system'
  });
  for (const client of sseClients) {
    try {
      client.write(`event: state_updated\ndata: ${payload}\n\n`);
    } catch (_) {
      sseClients.delete(client);
    }
  }
}

setInterval(() => {
  for (const client of sseClients) {
    try {
      client.write(': ping\n\n');
    } catch (_) {
      sseClients.delete(client);
    }
  }
}, 25000);

function sendJson(res, statusCode, bodyObj) {
  const json = JSON.stringify(bodyObj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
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
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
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
      const mergedHist = [...(prev.history || []), ...entryHist]
        .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
        .slice(0, 20);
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

function appendWorkLog({ actionType, boardSerial, productName, projectName, technicianName, details }) {
  const cleanSerial = normalizeDigits(boardSerial || '').trim();
  const timeStr = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  const dateStr = new Date().toLocaleDateString('ar-EG');
  const bulletLine = `• [${timeStr} - ${technicianName}] ${actionType}: ${details}`;

  const existing = {
    actionType,
    boardSerial: cleanSerial || '-',
    productName: productName || 'IMB-142',
    projectName: projectName || 'فحص البوردات 3D',
    technicianName,
    history: [bulletLine],
    details: bulletLine,
    timeStr,
    dateStr,
    timestamp: Date.now()
  };

  dbState.localWorkLogs = consolidateLogsArray([existing, ...(dbState.localWorkLogs || [])]).slice(0, 500);
}

function validateAndNormalizeDefect(raw) {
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
  const updatedBy = String(raw.updatedBy || raw.loggedBy || '').trim();
  const section = String(raw.section || '').trim();
  const voiceNote = String(raw.voiceNote || '').trim();

  if (!boardModel) return { error: 'يرجى تحديد موديل البوردة (boardModel).' };
  if (!boardSerial) return { error: 'يرجى تحديد سيريال البوردة (boardSerial).' };
  if (!componentId && !componentRef) return { error: 'يرجى تحديد المكون أو الروزيتة (componentRef).' };
  if (!defectAction) return { error: 'يرجى تحديد وصف العطل أو الإجراء (defectAction).' };
  if (!updatedBy) return { error: 'يرجى تحديد اسم الفني أو المهندس (updatedBy).' };
  if (!VALID_STATUSES.has(status)) return { error: `حالة غير صالحة (${status}). المسموح: قيد الإصلاح، تم الإصلاح، تالف، مرفوض.` };
  if (!VALID_SEVERITIES.has(severity)) return { error: `درجة أهمية غير صالحة (${severity}). المسموح: حرج، متوسط، منخفض.` };

  const tsMs = typeof raw.updatedAtMs === 'number' && raw.updatedAtMs > 0 ? raw.updatedAtMs : Date.now();
  const tsStr = String(raw.updatedAt || raw.loggedAt || nowFormatted()).trim();
  const id = String(raw.id || ('def_' + tsMs + '_' + Math.floor(Math.random() * 1000))).trim();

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

function handleApiRequest(req, res, reqPath, urlObj) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    return res.end();
  }

  if (reqPath === '/api/qc/health' && req.method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      revision: dbState.revision,
      updatedAt: dbState.updatedAt,
      updatedAtMs: dbState.updatedAtMs,
      boardsCount: Object.keys(dbState.imbBoards || {}).length,
      logsCount: (dbState.localWorkLogs || []).length,
      dispatchesCount: (dbState.localDispatches || []).length
    });
  }

  if (reqPath === '/api/qc/state' && req.method === 'GET') {
    const sinceRev = parseInt(urlObj.searchParams.get('sinceRev') || '0', 10) || 0;
    if (sinceRev > 0 && sinceRev >= dbState.revision) {
      return sendJson(res, 200, {
        ok: true,
        changed: false,
        revision: dbState.revision,
        updatedAt: dbState.updatedAt,
        updatedAtMs: dbState.updatedAtMs
      });
    }
    return sendJson(res, 200, {
      ok: true,
      changed: true,
      ...dbState
    });
  }

  if (reqPath === '/api/qc/events' && req.method === 'GET') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*'
    });
    const hello = JSON.stringify({
      type: 'connected',
      revision: dbState.revision,
      updatedAt: dbState.updatedAt,
      updatedAtMs: dbState.updatedAtMs
    });
    res.write(`event: connected\ndata: ${hello}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  if (reqPath === '/api/qc/defect' && req.method === 'POST') {
    readJsonBody(req)
      .then((body) => {
        const { error, record } = validateAndNormalizeDefect(body);
        if (error) {
          return sendJson(res, 400, { ok: false, error });
        }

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
        if (dupIdx >= 0) {
          board.defects[dupIdx] = record;
        } else {
          board.defects.unshift(record);
        }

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
          technicianName: record.updatedBy,
          details: `المكون: ${record.componentName}${record.channelMode ? ' (' + record.channelMode + ')' : ''} | الأهمية: ${record.severity} | ${record.defectAction}${record.notes ? ' | ملاحظة: ' + record.notes : ''} | الحالة: ${record.status}`
        });

        dbState.revision += 1;
        dbState.updatedAt = nowStr;
        dbState.updatedAtMs = nowMs;
        saveDbAtomic(dbState);
        broadcastStateUpdate(record.updatedBy, 'defect');

        return sendJson(res, 200, {
          ok: true,
          revision: dbState.revision,
          updatedAt: dbState.updatedAt,
          defect: record,
          board
        });
      })
      .catch((err) => sendJson(res, 400, { ok: false, error: err.message }));
    return;
  }

  if (reqPath === '/api/qc/repair' && req.method === 'POST') {
    readJsonBody(req)
      .then((body) => {
        const rawSerial = normalizeDigits(body.boardSerial || '').trim();
        const defectId = String(body.defectId || '').trim();
        const componentId = String(body.componentId || '').trim();
        const updatedBy = String(body.updatedBy || body.repairedBy || '').trim();
        const repairNotes = String(body.repairNotes || body.notes || '').trim();

        if (!rawSerial) return sendJson(res, 400, { ok: false, error: 'يرجى تحديد سيريال البوردة.' });
        if (!defectId && !componentId) return sendJson(res, 400, { ok: false, error: 'يرجى تحديد العطل أو المكون المراد إصلاحه.' });
        if (!updatedBy) return sendJson(res, 400, { ok: false, error: 'يرجى تحديد اسم القائم بالإصلاح.' });

        const key = findImbBoardKey(rawSerial);
        const board = dbState.imbBoards[key];
        if (!board) return sendJson(res, 404, { ok: false, error: `البوردة (${rawSerial}) غير موجودة في السجل المشترك.` });

        const fixedTime = String(body.updatedAt || nowFormatted()).trim();
        const fixedMs = typeof body.updatedAtMs === 'number' && body.updatedAtMs > 0 ? body.updatedAtMs : Date.now();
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
          ].slice(0, 15);
          dbState.localBoards[lbIdx].timestamp = fixedMs;
        }

        if (targets.length > 0) {
          appendWorkLog({
            actionType: 'إصلاح وتأكيد الصيانة',
            boardSerial: key,
            productName: board.model || 'IMB-142',
            projectName: 'صفحة الصيانة',
            technicianName: updatedBy,
            details: `تم الإصلاح: ${targets.join(' | ')}${repairNotes ? ' (' + repairNotes + ')' : ''} | النتيجة: ${board.status}`
          });
        }

        dbState.revision += 1;
        dbState.updatedAt = fixedTime;
        dbState.updatedAtMs = fixedMs;
        saveDbAtomic(dbState);
        broadcastStateUpdate(updatedBy, 'repair');

        return sendJson(res, 200, {
          ok: true,
          revision: dbState.revision,
          updatedAt: dbState.updatedAt,
          repairedCount: targets.length,
          board
        });
      })
      .catch((err) => sendJson(res, 400, { ok: false, error: err.message }));
    return;
  }

  if (reqPath === '/api/qc/sync' && req.method === 'POST') {
    readJsonBody(req)
      .then((body) => {
        const actor = String(body.actor || 'user').trim();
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
                if (!prev) {
                  byId.set(d.id, d);
                } else {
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
              byKey.set(k, b);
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
          if (body.replaceDatasheets) {
            dbState.customDatasheets = body.customDatasheets.slice(0, 250);
          } else {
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
        saveDbAtomic(dbState);
        broadcastStateUpdate(actor, 'sync');

        return sendJson(res, 200, {
          ok: true,
          ...dbState
        });
      })
      .catch((err) => sendJson(res, 400, { ok: false, error: err.message }));
    return;
  }

  if (reqPath === '/api/qc/reset' && req.method === 'POST') {
    readJsonBody(req)
      .then((body) => {
        const actor = String(body.actor || 'user').trim();
        const nextRev = dbState.revision + 1;
        dbState = {
          revision: nextRev,
          updatedAt: nowFormatted(),
          updatedAtMs: Date.now(),
          imbBoards: {},
          localBoards: [],
          localWorkLogs: [],
          localProjects: [],
          localDispatches: [],
          customDatasheets: dbState.customDatasheets || [],
          customPartsByModel: dbState.customPartsByModel || {}
        };
        saveDbAtomic(dbState);
        broadcastStateUpdate(actor, 'reset');
        return sendJson(res, 200, { ok: true, ...dbState });
      })
      .catch((err) => sendJson(res, 400, { ok: false, error: err.message }));
    return;
  }

  return sendJson(res, 404, { ok: false, error: 'Not Found' });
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
      'Access-Control-Allow-Origin': '*'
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

server.listen(3000, '0.0.0.0', () => {
  console.log('ONAS QC server & shared sync API listening on port 3000');
});
