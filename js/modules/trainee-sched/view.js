// שיבוץ חניכים (#310, שלב 7א; המבטים ב-view-grid.js) — לשונית "📅 שיבוץ" בחניכים: יום / שבוע / חודש, הצעה אוטומטית ועריכה ידנית.
// טיוטה בלבד. הכתיבה עוברת דרך data.js, וההוספה/ההסרה הידנית דרך daily-ui.js.

let _tsvMode = 'week';
let _tsvDate = null;
let _tsvOff = null;          // Set של courseId שבוטלו בבחירה
let _tsvTimer = null;
let _tsvBusy = false;

function _tsvVisible() {
    return window._traineeActiveSubView === 'sched' && tsCanSchedule();
}
function tsvRefresh() {
    if (!_tsvVisible()) return;
    clearTimeout(_tsvTimer);
    _tsvTimer = setTimeout(tsvRender, 80);
}
function _tsvOffSet() {
    if (!_tsvOff) {
        try { _tsvOff = new Set(JSON.parse(localStorage.getItem('v100_tsv_off') || '[]')); } catch (e) { _tsvOff = new Set(); }
    }
    return _tsvOff;
}
// טווח החודשים שנטען (שיבוצים ושיבוץ חניכים)
function _tsvBounds() {
    const [y, m] = currentDate.split('-').map(Number);
    const { startKey, endKey } = _schedRangeKeys(y, m - 1);
    const [ey, em] = endKey.split('-').map(Number);
    return { min: `${startKey}-01`, max: _localDateStr(new Date(ey, em, 0)) };
}
function _tsvClamp(date) {
    const b = _tsvBounds();
    return date < b.min ? b.min : (date > b.max ? b.max : date);
}
function _tsvRange() {
    const [y, m, d] = _tsvDate.split('-').map(Number);
    if (_tsvMode === 'day') return [_tsvDate];
    if (_tsvMode === 'week') {
        const sunday = tsAddDays(_tsvDate, -new Date(y, m - 1, d).getDay());
        return Array.from({ length: 7 }, (_, i) => tsAddDays(sunday, i));
    }
    const n = new Date(y, m, 0).getDate();
    return Array.from({ length: n }, (_, i) => `${_tsvDate.slice(0, 7)}-${String(i + 1).padStart(2, '0')}`);
}
function _tsvShift(dir) {
    if (_tsvMode === 'month') {
        const [y, m] = _tsvDate.split('-').map(Number);
        _tsvDate = _tsvClamp(_localDateStr(new Date(y, m - 1 + dir, 1)));
    } else _tsvDate = _tsvClamp(tsAddDays(_tsvDate, dir * (_tsvMode === 'week' ? 7 : 1)));
    tsvRender();
}
function _tsvDayName(date) {
    const [y, m, d] = date.split('-').map(Number);
    return `יום ${['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'שבת'][new Date(y, m - 1, d).getDay()]} ${d}/${m}`;
}
// החניכים שנכנסים לתכנון, מהקורסים שנבחרו
function _tsvTrainees() {
    const off = _tsvOffSet();
    return [..._tsdTrainees.values()]
        .map(i => ({ info: i, st: _tsdStage(i) }))
        .filter(x => x.st && !off.has(x.info.courseId))
        .map(x => ({ key: x.info.key, courseId: x.info.courseId, role: x.st.role,
                     stage: x.st.sub ? `${x.st.stage}-${x.st.sub}` : x.st.stage }));
}
const _TSV_REASONS = { noInstr: 'אין מדריך בשיבוץ', noMentor: 'אין חונך פנוי', constraint: 'אילוץ', rest: 'מנוחה' };

function _tsvInput(date, trainees, extra) {
    const ctx = _tsdCtx(date);
    return Object.assign({
        date, trainees,
        pool: ctx.pool.filter(s => s.role !== 'mentor'), mentorPool: ctx.pool.filter(s => s.role === 'mentor'),
        assigns: tsDay(date).a || {}, constraints: ctx.constraints, types: ctx.types,
        prev: ctx.prev, next: ctx.next, settings: ctx.settings
    }, extra || {});
}

function _tsvEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
}
function _tsvButton(text, onclick, cls) {
    const b = _tsvEl('button', cls, text);
    b.type = 'button';
    b.onclick = onclick;
    return b;
}

function _tsvToolbar(courses) {
    const bar = _tsvEl('div', 'tsv-toolbar');
    const modes = _tsvEl('div', 'tsv-group');
    [['day', 'יום'], ['week', 'שבוע'], ['month', 'חודש']].forEach(([id, label]) =>
        modes.appendChild(_tsvButton(label, () => { _tsvMode = id; tsvRender(); }, 'tsv-btn' + (_tsvMode === id ? ' tsv-on' : ''))));
    const range = _tsvRange();
    const unit = { day: 'יום', week: 'שבוע', month: 'חודש' }[_tsvMode];
    const today = _localDateStr(new Date());
    const label = _tsvMode === 'day' ? _tsvDayHead(_tsvDate) + (_tsvDate === today ? ' (היום)' : '')
        : _tsvMode === 'week' ? `${_tsvDayHead(range[0])} – ${_tsvDayHead(range[6])}`
        : `${_TSV_MONTHS[+_tsvDate.slice(5, 7) - 1]} ${_tsvDate.slice(0, 4)}`;
    const nav = _tsvEl('div', 'tsv-group');
    nav.append(_tsvButton(`‹ ${unit} קודם`, () => _tsvShift(-1), 'tsv-btn'), _tsvEl('b', 'tsv-label', label),
               _tsvButton(`${unit} הבא ›`, () => _tsvShift(1), 'tsv-btn'),
               _tsvButton('היום', () => { _tsvDate = _tsvClamp(today); tsvRender(); }, 'tsv-btn'));
    const suggest = _tsvButton(_tsvBusy ? '⏳ משבץ...' : '✨ הצע שיבוץ', tsvSuggest, 'tsv-suggest');
    suggest.disabled = _tsvBusy;
    bar.append(modes, nav, suggest);
    const undo = _tsvButton('↩ בטל הצעה', tsvUndo, 'tsv-btn');
    undo.disabled = _tsvBusy;
    bar.appendChild(undo);
    if (_tsvMode === 'day') {
        const reset = _tsvButton('🗑️ איפוס יום', tsvResetDay, 'tsv-btn');
        reset.disabled = _tsvBusy || _tsvDate < today || !Object.keys(tsDay(_tsvDate).a || {}).length;
        bar.appendChild(reset);
    }
    bar.appendChild(_tsvButton(currentRole === 'admin' ? '⚙️ אילוצים והגדרות' : '⚙️ אילוצים', tsmOpen, 'tsv-btn'));

    const list = _tsvEl('div', 'tsv-courses');
    courses.forEach(([id, name]) => {
        const on = !_tsvOffSet().has(id);
        const chip = _tsvButton(name, () => {
            if (on) _tsvOffSet().add(id); else _tsvOffSet().delete(id);
            try { localStorage.setItem('v100_tsv_off', JSON.stringify([..._tsvOffSet()])); } catch (e) {}
            tsvRender();
        }, 'tsv-chip' + (on ? ' tsv-on' : ''));
        chip.setAttribute('aria-pressed', on);
        list.appendChild(chip);
    });
    bar.appendChild(list);
    return bar;
}

async function tsvRender() {
    const wrap = document.getElementById('trainee-sched-view');
    if (!wrap || !_tsvVisible()) return;
    if (_tsBlocked()) { wrap.textContent = 'שיבוץ חניכים אינו זמין במצב הדגמה או ללא חיבור.'; return; }
    _tsvDate = _tsvClamp(_tsvDate || _localDateStr(new Date()));
    _tsdEnsureSync(currentDate);
    if (!_tsdTrainees) {
        wrap.textContent = '⏳ טוען חניכים...';
        await tsdLoadTrainees();
        if (!_tsdTrainees || !_tsvVisible()) return;
    }
    const courses = [...new Map([..._tsdTrainees.values()].filter(i => _tsdStage(i))
        .map(i => [i.courseId, i.courseName])).entries()];
    const trainees = _tsvTrainees();
    const range = _tsvRange();
    const rangeKey = `${_tsvMode}:${range[0]}`;
    const old = wrap.querySelector('.tsv-scroll');
    if (old) _tsvScroll = { range: old.dataset.range, left: old.scrollLeft };
    wrap.textContent = '';
    wrap.appendChild(_tsvToolbar(courses));
    wrap.appendChild(_tsvMode === 'day' ? _tsvDayView(_tsvDate, trainees) : _tsvMatrixView(range, trainees));
    const bar = _tsvEl('div', 'tsv-exportbar');
    bar.append(_tsvButton('📊 ייצוא ל-Excel', tsvExport, 'tsv-btn'), _tsvButton('🖨️ הדפסה', tsvPrint, 'tsv-btn'));
    wrap.appendChild(bar);
    wrap.appendChild(_tsvEl('div', 'tsv-note', 'השיבוץ נשמר כטיוטה. החניכים לא רואים אותו.'));
    const scroll = wrap.querySelector('.tsv-scroll');
    if (scroll) {
        scroll.dataset.range = rangeKey;
        if (_tsvScroll && _tsvScroll.range === rangeKey) scroll.scrollLeft = _tsvScroll.left;
        else {   // פתיחה ראשונה של הטווח: גלילה אל היום
            const th = scroll.querySelector('th.tsv-today');
            if (th) scroll.scrollLeft = th.getBoundingClientRect().right - scroll.getBoundingClientRect().right + 170;
        }
    }
}

// משלים שיבוץ לימים מהיום והלאה בטווח המוצג. לא משנה שיבוצים קיימים.
async function tsvSuggest() {
    if (_tsvBusy || !tsCanSchedule()) return;
    const today = _localDateStr(new Date());
    const dates = _tsvRange().filter(d => d >= today);
    if (!dates.length) { showToast('אין ימים מהיום והלאה בטווח הזה', 'warning'); return; }
    const what = dates.length === 1 ? _tsvDayName(dates[0]) : `${dates.length} ימים`;
    if (!confirm(`להציע שיבוץ ל-${what}?\nמשובצים רק חניכים בלי שיבוץ. שיבוצים קיימים לא משתנים.`)) return;
    _tsvBusy = true;
    tsvRender();
    let added = 0, linked = 0, overDays = 0;
    const run = { id: 'r' + Date.now(), dates: [], links: [] };   // לביטול (#311)
    try {
        await tsdLoadTrainees(true);
        const trainees = _tsvTrainees();
        const state = tsState();
        const inRun = {};
        for (const date of dates) {
            const read = async d => inRun[d] || (await _tsRead(`${traineeSchedDayPath(d)}/a`)) || {};
            const assigns = await read(date);
            // היסטוריה לאיזון ולחלוקת החונכים: מה שנטען, ומעליו מה שנקבע בריצה הזו
            const merged = {};
            Object.entries(state.days).forEach(([ym, days]) => { merged[ym] = Object.assign({}, days); });
            Object.entries(inRun).forEach(([d, a]) => {
                const ym = d.slice(0, 7);
                (merged[ym] || (merged[ym] = {}))[d] = Object.assign({}, merged[ym][d], { a });
            });
            const res = tsSuggestDay(_tsvInput(date, trainees, Object.assign({
                assigns, prev: await read(tsAddDays(date, -1)), next: await read(tsAddDays(date, 1)),
                balance: tsBalanceCounts(state.days, today, state.settings, inRun)
            }, tsMentorHistory(merged, date, state.settings))));
            const keys = Object.keys(res.changes);
            inRun[date] = Object.assign({}, assigns, res.changes);
            if (Object.keys(tsOverloaded(inRun[date], state.settings)).length) overDays++;
            if (!keys.length) continue;
            keys.forEach(k => { res.changes[k].run = run.id; });
            const saved = await tsWriteDay(date, res.changes);
            if (!saved.ok) throw new Error(saved.reason);
            run.dates.push(date);
            added += keys.length;
            linked += await _tsvLinkDay(date, res.changes, run.links);
        }
        const max = tsSettings(state.settings).maxPerInstr;
        showToast((added ? `✅ שובצו ${added} שיבוצים${linked ? ` · עודכנו ${linked} נסיעות` : ''}` : 'אין מה להוסיף')
                  + (overDays ? ` · ⚠️ ב-${overDays} ימים יש מדריך עם יותר מ-${max} חניכים` : ''),
                  added && !overDays ? 'success' : 'warning');
    } catch (e) {
        console.warn('tsvSuggest:', e);
        showToast('❌ השיבוץ נכשל' + (added ? ` (נשמרו ${added})` : ''), 'warning');
    }
    if (run.dates.length) _tsvSaveRun(run);
    _tsvBusy = false;
    tsvRender();
    tsdDecorate();
}

// ── ביטול ההצעה האחרונה (#311) — נשמר בדפדפן, כך ששורד רענון ──
function _tsvLastRun() {
    try { return JSON.parse(localStorage.getItem('v100_tsv_run') || 'null'); } catch (e) { return null; }
}
function _tsvSaveRun(run) {
    try {
        if (run) localStorage.setItem('v100_tsv_run', JSON.stringify(run));
        else localStorage.removeItem('v100_tsv_run');
    } catch (e) { console.warn('_tsvSaveRun:', e); }
}
// מסיר רק שיבוצים שעדיין נושאים את מזהה הריצה (שינוי ידני מחליף את הרשומה),
// ומהיום והלאה בלבד. שיוך לנסיעות מוסר רק מהנסיעות שהריצה הוסיפה אליהן.
async function tsvUndo() {
    if (_tsvBusy || !tsCanSchedule()) return;
    const run = _tsvLastRun();
    _tsvBusy = true;
    tsvRender();
    let removed = 0;
    try {
        const today = _localDateStr(new Date());
        const plan = [];
        // קודם ההצעה האחרונה שנשמרה בדפדפן; אם אין — כל השיבוצים האוטומטיים בתצוגה (#312)
        const collect = async (dates, match) => {
            for (const date of dates.filter(d => d >= today)) {
                const a = (await _tsRead(`${traineeSchedDayPath(date)}/a`)) || {};
                const keys = Object.keys(a).filter(k => a[k] && match(a[k]));
                if (keys.length) plan.push({ date, keys, a });
            }
        };
        if (run) await collect(run.dates, r => r.run === run.id);
        const saved = plan.length > 0;
        if (!saved) await collect(_tsvRange(), r => r.src === 'auto');
        const total = plan.reduce((n, p) => n + p.keys.length, 0);
        const ask = saved
            ? `לבטל את ההצעה האחרונה?\nיוסרו ${total} שיבוצים ב-${plan.length} ימים. שינויים ידניים נשארים.`
            : `אין בדפדפן הזה הצעה אחרונה שמורה.\nלהסיר את כל השיבוצים האוטומטיים בתצוגה? ${total} שיבוצים ב-${plan.length} ימים, מהיום והלאה, כולל השיוך שלהם לנסיעות. שיבוצים ידניים נשארים.`;
        if (!total) { _tsvSaveRun(null); showToast('אין בתצוגה שיבוצים אוטומטיים לביטול', 'warning'); }
        else if (confirm(ask)) {
            await tsdLoadTrainees();
            for (const p of plan) {
                // בלי רשומת ריצה: מאתרים את נסיעות המשמרת לפני מחיקת השיבוץ (כמו ב-✕)
                const links = saved ? run.links.filter(l => l.date === p.date && p.keys.includes(l.key)) : [];
                if (!saved) for (const key of p.keys) {
                    const rec = p.a[key], info = _tsdTrainees.get(key);
                    if (!info || rec.role === 'mentor') continue;
                    const mine = (await _tsdRecTrips(p.date, rec)).filter(t => (t.assignedTrainees || []).map(String).includes(info.id));
                    if (mine.length) links.push({ id: info.id, trips: mine.map(t => String(t.id)) });
                }
                const res = await tsWriteDay(p.date, Object.fromEntries(p.keys.map(k => [k, null])));
                if (!res.ok) throw new Error(res.reason);
                removed += p.keys.length;
                const list = await _tsdTripsOn(p.date);
                for (const l of links) {
                    await _tsdLink(p.date, list.filter(t => l.trips.includes(String(t.id))), l.id, false);
                }
            }
            _tsvSaveRun(null);
            showToast(`↩ בוטלו ${removed} שיבוצים`, 'success');
        }
    } catch (e) {
        console.warn('tsvUndo:', e);
        showToast('❌ הביטול נכשל' + (removed ? ` (הוסרו ${removed})` : ''), 'warning');
    }
    _tsvBusy = false;
    tsvRender();
    tsdDecorate();
}
// חניכים ששובצו למדריך משויכים לנסיעות המשמרת. מחזיר כמה נסיעות עודכנו.
async function _tsvLinkDay(date, changes, links) {
    const list = await _tsdTripsOn(date);
    const pool = _tsdPool(date).filter(s => s.role !== 'mentor');
    const touched = new Set();
    for (const [key, rec] of Object.entries(changes)) {
        const slot = rec.role !== 'mentor' && pool.find(s => s.entryId === rec.entryId);
        const info = _tsdTrainees.get(key);
        if (!slot || !info) continue;
        const mine = _tsdSlotTrips(slot, pool, list)
            .filter(t => !(t.assignedTrainees || []).map(String).includes(info.id));
        if (!mine.length) continue;
        await _tsdLink(date, mine, info.id, true);
        if (links) links.push({ date, key, id: info.id, trips: mine.map(t => String(t.id)) });
        mine.forEach(t => touched.add(String(t.id)));
    }
    return touched.size;
}
