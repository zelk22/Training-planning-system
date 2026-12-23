// שיבוץ חניכים (#301) — לוגיקה בלבד, בלי קריאות או כתיבות ל-Firebase.

const TS_BUILTIN_TYPES = {
    unavailable: { label: 'לא זמין', behavior: 'unavailable' },
    with_instr: { label: 'חובה עם מדריך', behavior: 'withInstr' },
    in_shift: { label: 'חובה במשמרת', behavior: 'inShift' },
    note: { label: 'הערה', behavior: 'note' }
};
function tsSettings(s) {
    return Object.assign({ restHours: 8, balance: true, balanceWindowDays: 30, allowPendingShifts: false }, s || {});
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
    if (_trackFinalPassed(t, ms)) {
        return _trackNoChinuch(t) ? null : { stage: 'chinuch', sub: '', role: 'mentor' };
    }
    const mainDone = !!ms[_trackMainFinalKey(t)] || _trackMaxLesson(t, 'main') >= _trackStageTarget(t, 'main');
    if (_trackStage(t, 'conv') && mainDone) return { stage: 'conv', sub: '', role: 'instructor' };
    const n = _trackMaxLesson(t, 'main');
    const sub = n < _trackTechEnd(t) ? 'tech' : (n < _trackOpEnd(t) ? 'op' : 'com');
    return { stage: 'main', sub, role: 'instructor' };
}

// מאגר המשבצות ליום מתוך רשומות schedule/. משמרת מפוצלת = שתי משבצות.
function tsInstructorPool(entries, taskDefList, hidden, settings) {
    const cfg = tsSettings(settings);
    const trip = new Set((taskDefList || []).filter(d => d.isTrip === true).map(d => d.id));
    const isHidden = name => !!hidden && (hidden.has(name) || hidden.has(_msgKey(name)));
    const list = Array.isArray(entries) ? entries : Object.entries(entries || {}).map(([id, e]) => Object.assign({ id }, e));
    const seen = new Set();
    const pool = [];
    list.forEach(e => {
        if (!e || !e.id || !e.name || e.role === 'mentor' || !trip.has(e.task) || isHidden(e.name)) return;
        const pending = e.status === 'pending';
        if (e.status !== 'approved' && !(pending && cfg.allowPendingShifts)) return;
        const std = (e.shift !== 'custom' && SHIFT_HOURS[e.shift]) || {};
        const start = e.startTime || std.s, end = e.endTime || std.e;
        if (!start || !end || seen.has(e.id)) return;
        seen.add(e.id);
        const slot = { entryId: e.id, instr: e.name, start, end, overnight: end < start,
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
        if (!rec || (rec.cat !== 'morning' && rec.cat !== 'evening')) return;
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
        const slot = bySlot[rec.entryId];
        if (!slot || slot.instr !== rec.instr || slot.start !== rec.start || slot.end !== rec.end) {
            if (rec.role !== 'mentor') out.push({ traineeKey: key, type: 'instrChanged' });
        }
        tsConstraintsOn(ctx.constraints, key, date, ctx.types).forEach(c => {
            const bad = c.behavior === 'unavailable' ||
                        (c.behavior === 'withInstr' && c.instr !== rec.instr) ||
                        (c.behavior === 'inShift' && c.cat !== rec.cat);
            if (bad) out.push({ traineeKey: key, type: 'constraint', constraintId: c.id });
        });
        const rest = tsRestCheck(date, rec, (ctx.prev || {})[key], (ctx.next || {})[key], ctx.settings);
        if (!rest.ok) out.push({ traineeKey: key, type: 'rest', hours: rest.hours });
    });
    return out;
}
