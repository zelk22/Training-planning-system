// שיבוץ חניכים (#301) — לוגיקה בלבד, בלי קריאות או כתיבות ל-Firebase.

const TS_BUILTIN_TYPES = {
    unavailable: { label: 'לא זמין', behavior: 'unavailable' },
    with_instr: { label: 'חובה עם מדריך', behavior: 'withInstr' },
    in_shift: { label: 'חובה במשמרת', behavior: 'inShift' },
    note: { label: 'הערה', behavior: 'note' }
};
function tsSettings(s) {
    return Object.assign({ restHours: 8, balance: true, balanceWindowDays: 30, allowPendingShifts: false, maxPerInstr: 6 }, s || {});
}
// קודי סידור לדף החניכים (#328): קוד ← שעות וצבע. נשמר ב-settings/codes.
const TS_DEFAULT_CODES = {
    DD1: { start: '05:00', end: '13:30', color: '#ffff4d' },
    DD2: { start: '06:00', end: '14:30', color: '#ffff4d' },
    DD3: { start: '08:00', end: '16:30', color: '#ffff4d' },
    DD4: { start: '07:00', end: '15:30', color: '#ffff4d' },
    DD5: { start: '09:00', end: '17:30', color: '#29abe8' },
    DD6: { start: '13:30', end: '22:00', color: '#29abe8' }
};
function tsShiftCodes(settings) {
    const c = settings && settings.codes;
    return c && Object.keys(c).length ? c : TS_DEFAULT_CODES;
}
// הקוד ששעותיו זהות בדיוק, או '' אם אין.
function tsCodeFor(codes, start, end) {
    const hit = Object.keys(codes).find(k => _toMin(codes[k].start) === _toMin(start) && _toMin(codes[k].end) === _toMin(end));
    return hit || '';
}
// ── משמרת שנבחרה לחניך (#332): own = השעות של החניך ולא של המדריך, locked = אילוץ על השעות ──
// הרשומה בלי השיוך למדריך. משמרת שנבחרה נשארת.
function tsBare(rec) {
    const out = Object.assign({}, rec, rec.prev || {}, { own: true, src: 'manual' });
    ['instr', 'entryId', 'pending', 'run', 'link', 'prev', 'restOverride'].forEach(f => delete out[f]);
    if (!out.overnight) delete out.overnight;
    return out;
}
function _tsSpan(r) {
    const a = _toMin(r.start);
    let b = _toMin(r.end);
    if (b <= a) b += 1440;
    return [a, b];
}
// 2 = אותן שעות, 1 = משמרת המדריך מכסה את שעות החניך, 0 = לא מתאים
function tsHoursMatch(slot, rec) {
    if (typeof _tsdFlexHours === 'function' && _tsdFlexHours(slot.entryId)) return 0;
    const [a, b] = _tsSpan(slot), [c, d] = _tsSpan(rec);
    if (a === c && b === d) return 2;
    return a <= c && b >= d ? 1 : 0;
}
function tsConstraintTypes(settings) {
    const out = Object.assign({}, TS_BUILTIN_TYPES, (settings && settings.constraintTypes) || {});
    return out;
}
function _tsBehavior(c, types) { return ((types || TS_BUILTIN_TYPES)[c.typeId] || {}).behavior || 'note'; }

function tsAddDays(date, n) {
    const [y, m, d] = date.split('-').map(Number);
    return _localDateStr(new Date(y, m - 1, d + n));
}

// שלב החניך בתכנון, או null אם אינו נכנס לתכנון. msEntry = סימוני אבני הדרך שלו.
function tsStageOf(t, msEntry) {
    if (!t || t.archived || t.postStage) return null;
    const ms = msEntry || {};
    // #340: מי שסיים את ההכשרה (כולל שלב חניכה) לא נכנס לסידור; בחניכה המשמרות נקבעות במחלקת נהגים.
    if (_trackFinalPassed(t, ms)) return null;
    const mainDone = !!ms[_trackMainFinalKey(t)] || _trackMaxLesson(t, 'main') >= _trackStageTarget(t, 'main');
    if (_trackStage(t, 'conv') && mainDone) return { stage: 'conv', sub: '', role: 'instructor' };
    const n = _trackMaxLesson(t, 'main');
    const sub = n < _trackTechEnd(t) ? 'tech' : (n < _trackOpEnd(t) ? 'op' : 'com');
    return { stage: 'main', sub, role: 'instructor' };
}

function tsIsChinuch(t, msEntry) {
    return !!t && _trackFinalPassed(t, msEntry || {}) && !_trackNoChinuch(t);
}

// מאגר המשבצות ליום מתוך רשומות schedule/. משמרת מפוצלת = שתי משבצות.
function tsInstructorPool(entries, taskDefList, hidden, settings) {
    const trip = new Set((taskDefList || []).filter(d => d.isTrip === true).map(d => d.id));
    // #316: כל משמרת מדריך, לא רק נסיעה. trip = משימת נסיעה (רק אליה מגיעה הצעה אוטומטית).
    return _tsSlots(entries, hidden, settings, e => e.role !== 'mentor' && !_tsAway(e))
        .map(s => Object.assign(s, { trip: trip.has(s.task) }));
}
// משבצות החונכים (#310): כל משמרת חונך מאושרת, חוץ ממשימת "מנוחה".
function tsMentorPool(entries, hidden, settings) {
    return _tsSlots(entries, hidden, settings, e => e.role === 'mentor' && !_tsAway(e))
        .map(s => Object.assign(s, { role: 'mentor' }));
}
// #316: מנוחה וחופש — המדריך/חונך לא נמצא. משמרת גמישה נשארת (רק השעות מותאמות).
function _tsAway(e) {
    return e.task === 'rest' || (typeof _isVacationShiftKey === 'function' && _isVacationShiftKey(e.shift));
}
function _tsSlots(entries, hidden, settings, accept) {
    const cfg = tsSettings(settings);
    const isHidden = name => !!hidden && (hidden.has(name) || hidden.has(_msgKey(name)));
    const list = Array.isArray(entries) ? entries : Object.entries(entries || {}).map(([id, e]) => Object.assign({ id }, e));
    const seen = new Set();
    const pool = [];
    list.forEach(e => {
        if (!e || !e.id || !e.name || !accept(e) || isHidden(e.name)) return;
        const pending = e.status === 'pending';
        if (e.status !== 'approved' && !(pending && cfg.allowPendingShifts)) return;
        const std = (e.shift !== 'custom' && SHIFT_HOURS[e.shift]) || {};
        const start = e.startTime || std.s, end = e.endTime || std.e;
        if (!start || !end || seen.has(e.id)) return;
        seen.add(e.id);
        const slot = { entryId: e.id, instr: e.name, task: e.task, start, end, overnight: end < start,
                       cat: _entryShiftCategory(Object.assign({}, e, { startTime: start, endTime: end })) };
        if (pending) slot.pending = true;
        pool.push(slot);
    });
    return pool.sort((a, b) => a.start.localeCompare(b.start) || a.instr.localeCompare(b.instr, 'he'));
}

function _tsDateTime(date, hhmm) {
    const [y, m, d] = date.split('-').map(Number);
    const [h, mi] = hhmm.split(':').map(Number);
    return new Date(y, m - 1, d, h, mi);
}
function _tsStartOf(date, rec) { return _tsDateTime(date, rec.start); }
function _tsEndOf(date, rec) {
    const end = _tsDateTime(date, rec.end);
    if (rec.overnight || rec.end < rec.start) end.setDate(end.getDate() + 1);
    return end;
}
// בדיקת מנוחה מול היום הקודם והיום הבא. מחזיר {ok, hours} (hours = המנוחה הקצרה).
function tsRestCheck(date, rec, prevRec, nextRec, settings) {
    const need = tsSettings(settings).restHours;
    // #317: למשמרת "שעות מותאמות" אין שעות ידועות — לא בודקים מולה מנוחה
    const flex = r => !!r && !r.own && typeof _tsdFlexHours === 'function' && _tsdFlexHours(r.entryId);
    if (flex(rec)) return { ok: true, hours: null };
    if (flex(prevRec)) prevRec = null;
    if (flex(nextRec)) nextRec = null;
    const gaps = [];
    if (prevRec && prevRec.end) gaps.push((_tsStartOf(date, rec) - _tsEndOf(tsAddDays(date, -1), prevRec)) / 36e5);
    if (nextRec && nextRec.start) gaps.push((_tsStartOf(tsAddDays(date, 1), nextRec) - _tsEndOf(date, rec)) / 36e5);
    if (!gaps.length) return { ok: true, hours: null };
    const hours = Math.round(Math.min(...gaps) * 100) / 100;
    return { ok: hours >= need, hours };
}

// אילוצים שחלים על חניך ביום.
function tsConstraintsOn(constraints, traineeKey, date, types) {
    return Object.entries(constraints || {})
        .filter(([, c]) => c && c.traineeKey === traineeKey && c.from <= date && date <= c.to)
        .map(([id, c]) => Object.assign({ id, behavior: _tsBehavior(c, types) }, c));
}
// אילוץ מחייב אחר של אותו חניך שחופף בתאריכים (הערות יכולות לחפוף).
function tsConstraintOverlap(c, constraints, types, ignoreId) {
    if (_tsBehavior(c, types) === 'note') return null;
    const hit = Object.entries(constraints || {}).find(([id, o]) =>
        o && id !== ignoreId && o.traineeKey === c.traineeKey && _tsBehavior(o, types) !== 'note' &&
        o.from <= c.to && c.from <= o.to);
    return hit ? Object.assign({ id: hit[0] }, hit[1]) : null;
}
// פיצול אילוץ: לפני / החלק שנערך / אחרי.
function tsSplitParts(c, from, to, change) {
    if (!c || from > to || from < c.from || to > c.to) return null;
    const parts = [];
    if (c.from < from) parts.push(Object.assign({}, c, { to: tsAddDays(from, -1) }));
    if (change) parts.push(Object.assign({}, c, change, { traineeKey: c.traineeKey, from, to }));
    if (to < c.to) parts.push(Object.assign({}, c, { from: tsAddDays(to, 1) }));
    return parts;
}
function tsCanDeleteConstraintType(typeId, constraints, today) {
    return !Object.values(constraints || {}).some(c => c && c.typeId === typeId && c.to >= today);
}

// מונה בוקר/ערב לכל חניך: ימים שפורסמו בחלון שלפני היום, ועוד ימים שנקבעו באותה ריצה.
// days: {YM:{date:{pub}}}, inRun: {date:{traineeKey:rec}}.
function tsBalanceCounts(days, today, settings, inRun) {
    const start = tsAddDays(today, -tsSettings(settings).balanceWindowDays);
    const out = {};
    const add = (key, rec) => {
        if (!rec || rec.role === 'mentor' || (rec.cat !== 'morning' && rec.cat !== 'evening')) return;
        const row = out[key] || (out[key] = { morning: 0, evening: 0 });
        row[rec.cat]++;
    };
    Object.values(days || {}).forEach(month => Object.entries(month || {}).forEach(([date, day]) => {
        if (date < start || date >= today || (inRun && inRun[date])) return;
        Object.entries((day && day.pub) || {}).forEach(([k, r]) => add(k, r));
    }));
    Object.values(inRun || {}).forEach(day => Object.entries(day || {}).forEach(([k, r]) => add(k, r)));
    return out;
}

// התרעות על שיבוצי יום. ctx: {pool, constraints, types, prev, next, settings}.
function tsConflicts(date, assigns, ctx) {
    const out = [];
    const bySlot = {};
    (ctx.pool || []).forEach(s => { bySlot[s.entryId] = s; });
    Object.entries(assigns || {}).forEach(([key, rec]) => {
        if (!rec) return;
        if (rec.instr) {
            const slot = bySlot[rec.entryId];
            if (!slot) out.push({ traineeKey: key, type: 'noShift', instr: rec.instr });
            else if (slot.instr !== rec.instr) out.push({ traineeKey: key, type: 'instrChanged' });
            else if (rec.own) {
                if (!tsHoursMatch(slot, rec)) out.push({ traineeKey: key, type: 'hours' });
            } else if (slot.start !== rec.start || slot.end !== rec.end) out.push({ traineeKey: key, type: 'instrChanged' });
            if (slot && slot.trip === false && rec.role !== 'mentor') out.push({ traineeKey: key, type: 'notTrip', instr: rec.instr });
        }
        tsConstraintsOn(ctx.constraints, key, date, ctx.types).forEach(c => {
            const bad = c.behavior === 'unavailable' ||
                        (c.behavior === 'withInstr' && rec.instr && c.instr !== rec.instr) ||
                        (c.behavior === 'inShift' && c.cat !== rec.cat);
            if (bad) out.push({ traineeKey: key, type: 'constraint', constraintId: c.id });
        });
        if (rec.role === 'mentor') return;   // #310: בחניכה אין כלל מנוחה
        const rest = tsRestCheck(date, rec, (ctx.prev || {})[key], (ctx.next || {})[key], ctx.settings);
        if (!rest.ok) out.push({ traineeKey: key, type: 'rest', hours: rest.hours });
    });
    return out;
}

// משבצות מדריך עם יותר מ-maxPerInstr חניכים (#310) — התרעה בלבד: {entryId: מספר}.
function tsOverloaded(assigns, settings) {
    const max = tsSettings(settings).maxPerInstr, n = {}, out = {};
    Object.values(assigns || {}).forEach(r => { if (r && r.entryId && r.role !== 'mentor') n[r.entryId] = (n[r.entryId] || 0) + 1; });
    Object.entries(n).forEach(([id, c]) => { if (c > max) out[id] = c; });
    return out;
}

// ── הצעה אוטומטית ליום (#310) ──
function tsConstraintAllows(c, slot) {
    return !(c.behavior === 'unavailable' || (c.behavior === 'withInstr' && c.instr !== slot.instr) ||
             (c.behavior === 'inShift' && c.cat !== slot.cat));
}
// משלים רק חניכים בלי מדריך. משמרת שנבחרה ידנית: נעולה — רק מדריך שמתאים לשעות. מדריכים: חלוקה שווה, מנוחה, אילוצים, איזון בוקר/ערב.
// חונכים: חניך אחד למשבצת, בלי מנוחה ואיזון; עדיפות למי שקיבל פחות ימי חניכה.
// input: {date, trainees:[{key,courseId,stage,role}], pool, mentorPool, assigns, constraints,
//         types, prev, next, settings, balance, mentorDays:{key:n}, mentorPairs:{key:{instr:n}}}
function tsSuggestDay(input) {
    const cfg = tsSettings(input.settings);
    const assigns = input.assigns || {};
    const pool = input.pool || [], mentors = input.mentorPool || [];
    const changes = {}, unassigned = [];
    const load = {};
    Object.values(assigns).forEach(r => { if (r && r.entryId) load[r.entryId] = (load[r.entryId] || 0) + 1; });
    const cons = t => tsConstraintsOn(input.constraints, t.key, input.date, input.types);
    const record = (t, slot, role) => {
        const rec = { courseId: t.courseId, role, instr: slot.instr, entryId: slot.entryId,
                      start: slot.start, end: slot.end, cat: slot.cat, stage: t.stage, src: 'auto' };
        if (slot.overnight) rec.overnight = true;
        const mine = assigns[t.key];   // משמרת שנבחרה בלי מדריך
        if (mine) {
            if (mine.locked || tsHoursMatch(slot, mine)) {
                Object.assign(rec, { start: mine.start, end: mine.end, cat: mine.cat, own: true });
                if (mine.overnight) rec.overnight = true; else delete rec.overnight;
                if (mine.locked) rec.locked = true;
            } else rec.prev = { start: mine.start, end: mine.end, cat: mine.cat, overnight: mine.overnight || false };
        }
        changes[t.key] = rec;
        load[slot.entryId] = (load[slot.entryId] || 0) + 1;
    };
    const miss = (t, reason) => unassigned.push({ key: t.key, reason });
    const open = (input.trainees || []).filter(t => !(assigns[t.key] && assigns[t.key].instr));
    // משבצות שמתאימות לשעות של המשמרת שנבחרה (אם יש)
    const byHours = (t, list) => {
        const mine = assigns[t.key];
        if (!mine) return list;
        const best = Math.max(0, ...list.map(s => tsHoursMatch(s, mine)));
        if (best) return list.filter(s => tsHoursMatch(s, mine) === best);
        return mine.locked ? [] : list;
    };
    const rec = (t, s) => (assigns[t.key] && (assigns[t.key].locked || tsHoursMatch(s, assigns[t.key]))) ? assigns[t.key] : s;

    // מדריכים: קודם מי שיש לו הכי פחות משמרות אפשריות (מנוחה/אילוץ), ואז מי שהאיזון שלו הכי לא שווה
    const counts = input.balance || {};
    const skew = t => { const c = counts[t.key] || {}; return Math.abs((c.morning || 0) - (c.evening || 0)); };
    const fits = t => {
        const list = cons(t);
        return byHours(t, pool).filter(s => list.every(c => tsConstraintAllows(c, s)) &&
            tsRestCheck(input.date, rec(t, s), (input.prev || {})[t.key], (input.next || {})[t.key], input.settings).ok).length;
    };
    const regular = open.filter(t => t.role !== 'mentor')
        .sort((a, b) => fits(a) - fits(b) || skew(b) - skew(a) || String(a.key).localeCompare(String(b.key)));
    const total = regular.length + pool.reduce((n, s) => n + (load[s.entryId] || 0), 0);
    const base = pool.length ? Math.floor(total / pool.length) : 0;
    const extra = pool.length ? total % pool.length : 0;
    const hasRoom = slot => {
        const n = load[slot.entryId] || 0;
        return n < base || (n === base && pool.filter(s => (load[s.entryId] || 0) > base).length < extra);
    };
    regular.forEach(t => {
        const list = cons(t);
        if (list.some(c => c.behavior === 'unavailable')) return miss(t, 'constraint');
        if (!pool.length) return miss(t, 'noInstr');
        const allowed = pool.filter(s => list.every(c => tsConstraintAllows(c, s)));
        if (!allowed.length) return miss(t, 'constraint');
        const timed = byHours(t, allowed);
        if (!timed.length) return miss(t, 'hours');
        const rested = timed.filter(s => tsRestCheck(input.date, rec(t, s), (input.prev || {})[t.key],
            (input.next || {})[t.key], input.settings).ok);
        if (!rested.length) return miss(t, 'rest');
        const withRoom = rested.filter(hasRoom);
        const mine = counts[t.key] || {};
        const bal = s => (cfg.balance && (s.cat === 'morning' || s.cat === 'evening')) ? (mine[s.cat] || 0) : Infinity;
        const n = s => load[s.entryId] || 0;
        const best = (withRoom.length ? withRoom : rested).slice().sort((a, b) =>
            (withRoom.length ? 0 : n(a) - n(b)) || (bal(a) === bal(b) ? 0 : bal(a) - bal(b)) || n(a) - n(b))[0];
        record(t, best, 'instructor');
    });

    const days = input.mentorDays || {};
    const pairs = input.mentorPairs || {};
    open.filter(t => t.role === 'mentor')
        .sort((a, b) => (days[a.key] || 0) - (days[b.key] || 0) || String(a.key).localeCompare(String(b.key)))
        .forEach(t => {
            const list = cons(t);
            if (list.some(c => c.behavior === 'unavailable')) return miss(t, 'constraint');
            const free = mentors.filter(s => !load[s.entryId]);
            if (!free.length) return miss(t, 'noMentor');
            const allowed = free.filter(s => list.every(c => tsConstraintAllows(c, s)));
            if (!allowed.length) return miss(t, 'constraint');
            const timed = byHours(t, allowed);
            if (!timed.length) return miss(t, 'hours');
            const mine = pairs[t.key] || {};
            record(t, timed.slice().sort((a, b) => (mine[a.instr] || 0) - (mine[b.instr] || 0))[0], 'mentor');
        });
    return { changes, unassigned };
}
// ימי חניכה לכל חניך, וכמה פעמים עם כל חונך, בחלון שלפני התאריך (לפי הטיוטה).
function tsMentorHistory(days, date, settings) {
    const start = tsAddDays(date, -tsSettings(settings).balanceWindowDays);
    const count = {}, pairs = {};
    Object.values(days || {}).forEach(month => Object.entries(month || {}).forEach(([d, day]) => {
        if (d < start || d >= date) return;
        Object.entries((day && day.a) || {}).forEach(([k, r]) => {
            if (!r || r.role !== 'mentor') return;
            count[k] = (count[k] || 0) + 1;
            if (!r.instr) return;
            (pairs[k] || (pairs[k] = {}))[r.instr] = (pairs[k][r.instr] || 0) + 1;
        });
    }));
    return { mentorDays: count, mentorPairs: pairs };
}
