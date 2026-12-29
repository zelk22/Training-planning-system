// שיבוץ חניכים (#301) — שכבת הנתונים: נתיבים, קריאה וכתיבה לצומת traineeSched/.
// כל הכתיבות עוברות כאן, ב-.update() על נתיבים מדויקים בלבד. במצב הדגמה לא נכתב דבר.
// מבנה: days/{YM}/{date}/{a|pub|meta}, constraints/, roster/, settings/, managers/.

const TS_ROOT = 'traineeSched';
let _tsState = { days: {}, constraints: {}, settings: {}, managers: {}, roster: {} };
let _tsRefs = [];

function traineeSchedDayPath(date) { return `${TS_ROOT}/days/${String(date).slice(0, 7)}/${date}`; }
function _tsIsDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(String(d)); }
function _tsIsKey(k) { return typeof k === 'string' && k.length > 0 && !/[.#$\[\]\/]/.test(k); }
function _tsUser() { return (typeof currentUserName !== 'undefined' && currentUserName) || '—'; }
function _tsLog(type, details) { if (typeof _logAction === 'function') _logAction(type, details); }
// מחזיר סיבה אם אסור לכתוב, או null.
function _tsBlocked() {
    if (typeof _isDemoMode === 'function' && _isDemoMode()) return 'demo';
    if (!window._db) return 'offline';
    return null;
}
async function _tsUpdate(updates) {
    const reason = _tsBlocked();
    if (reason) return { ok: false, reason };
    if (Object.keys(updates).length) await window._db.ref().update(updates);
    return { ok: true };
}
async function _tsRead(path) {
    const snap = await window._db.ref(path).once('value');
    return snap.val();
}

// ── מאזינים ──
function tsStartSync(centerYear, centerMonth, onChange) {
    tsResetListeners();
    if (_tsBlocked()) return;
    const listen = (ref, key) => {
        const cb = ref.on('value', snap => {
            _tsState[key] = snap.val() || {};
            if (typeof onChange === 'function') onChange(key);
        }, err => console.warn('traineeSched sync', key, err));
        _tsRefs.push({ ref, cb });
    };
    const { startKey, endKey } = _schedRangeKeys(centerYear, centerMonth);
    listen(window._db.ref(`${TS_ROOT}/days`).orderByKey().startAt(startKey).endAt(endKey), 'days');
    ['constraints', 'settings', 'managers', 'roster'].forEach(k => listen(window._db.ref(`${TS_ROOT}/${k}`), k));
}
function tsResetListeners() {
    _tsRefs.forEach(({ ref, cb }) => { try { ref.off('value', cb); } catch (e) {} });
    _tsRefs = [];
    _tsState = { days: {}, constraints: {}, settings: {}, managers: {}, roster: {} };
}
function tsState() { return _tsState; }
function tsDay(date) { return ((_tsState.days[String(date).slice(0, 7)] || {})[date]) || {}; }

// ── הרשאת שיבוץ (#311): מנהל, או מדריך שסומן כמורשה ──
// מאזין נפרד מ-tsStartSync כדי שההרשאה לא תתאפס בהחלפת חודש. ההגבלה היא בממשק בלבד.
let _tsMgr = {}, _tsMgrOn = false;
function tsWatchManagers(onChange) {
    if (_tsMgrOn || _tsBlocked()) return;
    _tsMgrOn = true;
    window._db.ref(`${TS_ROOT}/managers`).on('value', snap => {
        _tsMgr = snap.val() || {};
        if (typeof onChange === 'function') onChange();
    }, err => { _tsMgrOn = false; console.warn('traineeSched managers', err); });
}
function tsCanSchedule() {
    if (typeof currentRole === 'undefined') return false;
    if (currentRole === 'admin') return true;
    if (currentRole !== 'instructor' || !currentUserName || _tsBlocked()) return false;
    return !!_tsMgr[_msgKey(currentUserName)];
}

// ── שיבוץ יומי (טיוטה) ──
// changes: { traineeKey: record | null }. null מוחק את השיבוץ של אותו חניך בלבד.
async function tsWriteDay(date, changes) {
    if (!_tsIsDate(date)) return { ok: false, reason: 'bad-date' };
    const keys = Object.keys(changes || {});
    if (!keys.length) return { ok: true };
    if (!keys.every(_tsIsKey)) return { ok: false, reason: 'bad-key' };
    const base = traineeSchedDayPath(date);
    const updates = {};
    keys.forEach(k => {
        const rec = changes[k];
        if (!rec) { updates[`${base}/a/${k}`] = null; return; }
        const clean = {};
        Object.entries(rec).forEach(([f, v]) => { if (v !== undefined && v !== null && v !== '') clean[f] = v; });
        updates[`${base}/a/${k}`] = Object.assign(clean, { by: _tsUser(), at: Date.now() });
    });
    updates[`${base}/meta/dirty`] = true;
    const res = await _tsUpdate(updates);
    if (res.ok) _tsLog('trainee_sched_save', `${date} · ${keys.length} חניכים`);
    return res;
}
function tsWriteAssign(date, traineeKey, rec) { return tsWriteDay(date, { [traineeKey]: rec }); }

// ── פרסום: a/ → pub/, מקריאה טרייה מהשרת ──
async function tsPublish(dates) {
    const reason = _tsBlocked();
    if (reason) return { ok: false, reason };
    const list = (dates || []).filter(_tsIsDate);
    const fresh = {};
    for (const d of list) fresh[d] = await _tsRead(`${traineeSchedDayPath(d)}/a`);
    const updates = {};
    list.forEach(d => {
        const base = traineeSchedDayPath(d);
        // הצעה שטרם אושרה (#314) לא מתפרסמת
        const ok = Object.entries(fresh[d] || {}).filter(([, r]) => r && !r.pending);
        updates[`${base}/pub`] = ok.length ? Object.fromEntries(ok) : null;
        updates[`${base}/meta/pubAt`] = Date.now();
        updates[`${base}/meta/pubBy`] = _tsUser();
        updates[`${base}/meta/dirty`] = false;
    });
    const res = await _tsUpdate(updates);
    if (!res.ok) return res;
    // אם מישהו ערך בין הקריאה לכתיבה, היום נשאר מסומן לפרסום.
    const again = {};
    for (const d of list) {
        const now = await _tsRead(`${traineeSchedDayPath(d)}/a`);
        if (_tsStable(now) !== _tsStable(fresh[d])) again[`${traineeSchedDayPath(d)}/meta/dirty`] = true;
    }
    await _tsUpdate(again);
    _tsLog('trainee_sched_publish', list.join(', '));
    return { ok: true, changedDuringPublish: Object.keys(again).length };
}
function _tsStable(v) {
    if (v === undefined) v = null;
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + _tsStable(v[k])).join(',') + '}';
}

// ── אילוצים ──
function _tsCleanConstraint(c) {
    const out = { traineeKey: c.traineeKey, courseId: c.courseId, typeId: c.typeId, from: c.from, to: c.to,
                  by: _tsUser(), at: Date.now() };
    ['instr', 'cat', 'note'].forEach(f => { if (c[f]) out[f] = c[f]; });
    return out;
}
function _tsValidConstraint(c) {
    return !!(c && _tsIsKey(c.traineeKey) && c.typeId && _tsIsDate(c.from) && _tsIsDate(c.to) && c.from <= c.to);
}
function _tsNewId() { return window._db.ref(`${TS_ROOT}/constraints`).push().key; }

async function tsAddConstraint(c) {
    const reason = _tsBlocked();
    if (reason) return { ok: false, reason };
    if (!_tsValidConstraint(c)) return { ok: false, reason: 'invalid' };
    const all = (await _tsRead(`${TS_ROOT}/constraints`)) || {};
    const clash = tsConstraintOverlap(c, all, tsConstraintTypes(_tsState.settings));
    if (clash) return { ok: false, reason: 'overlap', clash };
    const id = _tsNewId();
    const res = await _tsUpdate({ [`${TS_ROOT}/constraints/${id}`]: _tsCleanConstraint(c) });
    if (res.ok) _tsLog('trainee_sched_constraint', `נוסף ${c.typeId} ${c.from}–${c.to}`);
    return Object.assign(res, { id });
}
// עריכת חלק מטווח: מפצל לעד 3 רשומות בכתיבה אחת. change=null מוחק את החלק.
async function tsSplitConstraint(id, from, to, change) {
    const reason = _tsBlocked();
    if (reason) return { ok: false, reason };
    const all = (await _tsRead(`${TS_ROOT}/constraints`)) || {};
    const parts = tsSplitParts(all[id], from, to, change);
    if (!parts) return { ok: false, reason: 'invalid' };
    const others = Object.assign({}, all);
    delete others[id];
    const types = tsConstraintTypes(_tsState.settings);
    for (const p of parts) {
        const clash = tsConstraintOverlap(p, others, types);
        if (clash) return { ok: false, reason: 'overlap', clash };
    }
    const updates = { [`${TS_ROOT}/constraints/${id}`]: null };
    parts.forEach(p => { updates[`${TS_ROOT}/constraints/${_tsNewId()}`] = _tsCleanConstraint(p); });
    const res = await _tsUpdate(updates);
    if (res.ok) _tsLog('trainee_sched_constraint', `עודכן ${from}–${to}`);
    return res;
}
async function tsDeleteConstraint(id) {
    if (!_tsIsKey(id)) return { ok: false, reason: 'bad-key' };
    const res = await _tsUpdate({ [`${TS_ROOT}/constraints/${id}`]: null });
    if (res.ok) _tsLog('trainee_sched_constraint', 'נמחק');
    return res;
}

// ── הגדרות ומורשים ──
async function tsSaveSettings(patch) {
    const updates = {};
    Object.entries(patch || {}).forEach(([k, v]) => {
        if (k !== 'constraintTypes' && _tsIsKey(k)) updates[`${TS_ROOT}/settings/${k}`] = v;
    });
    const res = await _tsUpdate(updates);
    if (res.ok) _tsLog('trainee_sched_settings', Object.keys(patch || {}).join(', '));
    return res;
}
// type = {label, behavior} לשמירה; null = מחיקה (נחסמת כשיש אילוצים פעילים).
async function tsSaveConstraintType(typeId, type, today) {
    const reason = _tsBlocked();
    if (reason) return { ok: false, reason };
    if (!_tsIsKey(typeId)) return { ok: false, reason: 'bad-key' };
    let value = type;
    if (!type) {
        const all = (await _tsRead(`${TS_ROOT}/constraints`)) || {};
        if (!tsCanDeleteConstraintType(typeId, all, today || _localDateStr(new Date())))
            return { ok: false, reason: 'in-use' };
        value = TS_BUILTIN_TYPES[typeId] ? Object.assign({}, TS_BUILTIN_TYPES[typeId], { deleted: true }) : null;
    }
    const res = await _tsUpdate({ [`${TS_ROOT}/settings/constraintTypes/${typeId}`]: value });
    if (res.ok) _tsLog('trainee_sched_settings', `סוג אילוץ ${typeId}`);
    return res;
}
async function tsSetManager(name, on) {
    if (!name) return { ok: false, reason: 'invalid' };
    const res = await _tsUpdate({ [`${TS_ROOT}/managers/${_msgKey(name)}`]: on ? { name, by: _tsUser(), at: Date.now() } : null });
    if (res.ok) _tsLog('trainee_sched_manager', `${name}: ${on ? 'נוסף' : 'הוסר'}`);
    return res;
}

// ── שינוי שם מדריך (#72): instr ב-a/, pub/, באילוצים, והמפתח ב-managers/ ──
async function tsRenameInstructor(oldName, newName) {
    if (_tsBlocked()) return 0;
    const root = (await _tsRead(TS_ROOT)) || {};
    const updates = {};
    let count = 0;
    Object.entries(root.days || {}).forEach(([ym, days]) => {
        Object.entries(days || {}).forEach(([date, day]) => {
            ['a', 'pub'].forEach(part => {
                Object.entries((day && day[part]) || {}).forEach(([key, rec]) => {
                    if (rec && rec.instr === oldName) { updates[`${TS_ROOT}/days/${ym}/${date}/${part}/${key}/instr`] = newName; count++; }
                });
            });
        });
    });
    Object.entries(root.constraints || {}).forEach(([id, c]) => {
        if (c && c.instr === oldName) { updates[`${TS_ROOT}/constraints/${id}/instr`] = newName; count++; }
    });
    const m = root.managers || {};
    const oldKey = _msgKey(oldName), newKey = _msgKey(newName);
    if (m[oldKey]) {
        const rec = Object.assign({}, typeof m[oldKey] === 'object' ? m[oldKey] : {}, { name: newName });
        if (oldKey === newKey) updates[`${TS_ROOT}/managers/${newKey}`] = rec;
        else { updates[`${TS_ROOT}/managers/${oldKey}`] = null; updates[`${TS_ROOT}/managers/${newKey}`] = rec; }
    }
    await _tsUpdate(updates);
    return count;
}
