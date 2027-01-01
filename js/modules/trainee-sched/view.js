// שיבוץ חניכים (#310, שלב 7א; המבטים ב-view-grid.js) — לשונית "📅 שיבוץ" בחניכים: יום / שבוע / חודש, הצעה אוטומטית ועריכה ידנית.
// טיוטה בלבד. הכתיבה עוברת דרך data.js, וההוספה/ההסרה הידנית דרך daily-ui.js.

let _tsvMode = 'week';
let _tsvDate = null;
let _tsvOff = null;          // Set של courseId שבוטלו בבחירה
let _tsvTimer = null;
let _tsvBusy = false;
let _tsvMore = false;        // תפריט "⋯ עוד" פתוח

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
const _TSV_REASONS = { noInstr: 'אין מדריך בשיבוץ', noMentor: 'אין חונך פנוי', constraint: 'אילוץ', rest: 'מנוחה', hours: 'אין מדריך בשעות הנעולות' };

function _tsvInput(date, trainees, extra) {
    const ctx = _tsdCtx(date);
    return Object.assign({
        date, trainees,
        pool: ctx.pool.filter(s => s.role !== 'mentor' && s.trip), mentorPool: ctx.pool.filter(s => s.role === 'mentor'),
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
    const away = !range.includes(today);
    const back = _tsvButton(away ? `⤺ חזור ל${unit === 'יום' ? 'היום' : unit + ' הנוכחי'}` : 'היום',
        () => { _tsvDate = _tsvClamp(today); tsvRender(); }, 'tsv-btn' + (away ? ' cal-away' : ''));
    nav.append(_tsvButton(`‹ ${unit} קודם`, () => _tsvShift(-1), 'tsv-btn'), _tsvEl('b', 'tsv-label' + (away ? ' cal-away' : ''), label),
               _tsvButton(`${unit} הבא ›`, () => _tsvShift(1), 'tsv-btn'),
               back);
    const suggest = _tsvButton(_tsvBusy ? '⏳ משבץ...' : '✨ הצע שיבוץ', tsvSuggest, 'tsv-suggest');
    suggest.disabled = _tsvBusy;
    bar.append(modes, nav, suggest);
    // #322: כפתור ראשי אחד — אישור ההצעה (כולל פרסום), ואם אין הצעה — פרסום מה שממתין
    const waiting = _tsvPendingCount();
    const toPub = _tsvToPublish();
    if (waiting) {
        const ok = _tsvButton(`✅ אשר ופרסם (${waiting})`, tsvApprove, 'tsv-approve');
        ok.title = 'מאשר את ההצעה, משייך לנסיעות ומפרסם';
        ok.disabled = _tsvBusy;
        bar.appendChild(ok);
    } else if (toPub.length) {
        const pub = _tsvButton(_tsvMode === 'day' ? '📤 פרסם' : `📤 פרסם (${toPub.length === 1 ? 'יום אחד' : toPub.length + ' ימים'})`, tsvPublishRange, 'tsv-approve');
        pub.disabled = _tsvBusy;
        bar.appendChild(pub);
    }
    // #330: כל הפעולות כפתורים גלויים בשורה (בלי "⋯ עוד")
    const item = (text, run, disabled) => {
        const b = _tsvButton(text, run, 'tsv-btn');
        b.disabled = !!disabled;
        bar.appendChild(b);
    };
    item('↩ בטל הצעה', tsvUndo, _tsvBusy);
    item(currentRole === 'admin' ? '⚙️ אילוצים והגדרות' : '⚙️ אילוצים', tsmOpen);
    // #331: פעולות נדירות תחת "⋯ עוד", כדי שהכל יישאר בשורה אחת
    const more = _tsvEl('details', 'tsv-more');
    more.open = _tsvMore;
    more.ontoggle = () => { _tsvMore = more.open; };
    const menu = _tsvEl('div', 'tsv-menu');
    const rare = (text, run, disabled) => {
        const b = _tsvButton(text, () => { _tsvMore = false; more.open = false; run(); }, 'tsv-btn');
        b.disabled = !!disabled;
        menu.appendChild(b);
    };
    if (tsBoardAvailable()) rare('🔗 דף החניכים', tsBoardOpen); // #332
    rare('📊 ייצוא ל-Excel', tsvExport);
    rare('🖨️ הדפסה', tsvPrint);
    if (_tsvMode === 'day') rare('🗑️ איפוס יום', tsvResetDay, _tsvBusy || _tsvDate < today || !Object.keys(tsDay(_tsvDate).a || {}).length);
    more.append(_tsvEl('summary', '', '⋯ עוד'), menu);
    bar.appendChild(more);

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
    _tsvFltMount(wrap, [...new Set(trainees.map(t => t.key).concat(range.flatMap(d => Object.keys(tsDay(d).a || {}).filter(_tsvSelectedCourse))))]);   // #338
    wrap.appendChild(_tsvEl('div', 'tsv-note', 'החניכים יראו רק ימים שפורסמו (בדף החניכים: השבוע ושבוע הבא). ביום שפורסם, שינוי ידני מתעדכן מייד.'));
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
    const only = _tsvFltActive().length ? `⚠️ סינון פעיל: משובצים רק החניכים המוצגים (${_tsvFltSummary()}).\n` : '';   // #338
    if (!confirm(`להציע שיבוץ ל-${what}?\n${only}משובצים רק חניכים בלי מדריך. שיבוצים קיימים ומשמרות נעולות לא משתנים.`)) return;
    _tsvBusy = true;
    tsvRender();
    let added = 0, overDays = 0;
    const run = { id: 'r' + Date.now(), dates: [] };   // לביטול (#311)
    try {
        await tsdLoadTrainees(true);
        const trainees = _tsvTrainees().filter(t => _tsvMatch(t.key));   // #338
        const state = tsState();
        const inRun = {};
        for (const date of dates) {
            const read = async d => inRun[d] || tsVisible(await _tsRead(`${traineeSchedDayPath(d)}/a`));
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
            // הצעה: לא משויכת לנסיעות ולא מתפרסמת עד "אשר" (#314)
            keys.forEach(k => { res.changes[k].run = run.id; res.changes[k].pending = true; });
            const saved = await tsWriteDay(date, res.changes);
            if (!saved.ok) throw new Error(saved.reason);
            run.dates.push(date);
            added += keys.length;
        }
        const max = tsSettings(state.settings).maxPerInstr;
        showToast((added ? `✨ הוצעו ${added} שיבוצים — לחץ "אשר" כדי לשייך לנסיעות ולפרסם` : 'אין מה להוסיף')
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
// מסיר רק הצעות שטרם אושרו (pending, #314), מהיום והלאה. הצעות לא שויכו לנסיעות,
// ולכן אין מה להסיר מהן. שינוי ידני מחליף את הרשומה ואינו הצעה.
async function tsvUndo() {
    if (_tsvBusy || !tsCanSchedule()) return;
    const run = _tsvLastRun();
    _tsvBusy = true;
    tsvRender();
    let removed = 0;
    try {
        const today = _localDateStr(new Date());
        // קודם ההצעה האחרונה שנשמרה בדפדפן; אם אין — כל ההצעות שבתצוגה
        let plan = run ? await _tsvPendingPlan(run.dates, r => r.run === run.id) : [];
        const saved = plan.length > 0;
        if (!saved) plan = await _tsvPendingPlan(_tsvRange());
        const total = plan.reduce((n, p) => n + p.keys.length, 0);
        if (!total) { _tsvSaveRun(null); showToast('אין בתצוגה הצעות שממתינות לאישור', 'warning'); }
        else if (confirm(`${saved ? 'לבטל את ההצעה האחרונה?' : 'לבטל את ההצעות שבתצוגה?'}\nיוסרו ${total} שיבוצים שטרם אושרו, ב-${plan.length} ימים. שיבוצים ידניים ומאושרים נשארים.`)) {
            for (const p of plan) {
                // משמרת שנבחרה ידנית חוזרת להיות בלי מדריך; הצעה מאפס נמחקת
                const res = await tsWriteDay(p.date, Object.fromEntries(p.keys.map(k =>
                    [k, p.a[k].own || p.a[k].prev ? tsBare(p.a[k]) : null])));
                if (!res.ok) throw new Error(res.reason);
                removed += p.keys.length;
            }
            _tsvSaveRun(null);
            showToast(`↩ בוטלו ${removed} הצעות`, 'success');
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
async function _tsvLinkDay(date, changes) {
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
        mine.forEach(t => touched.add(String(t.id)));
    }
    return touched.size;
}
