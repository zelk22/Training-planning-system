// שיבוץ חניכים (#304) — "הוסף חניך" בלוז היומי, והצעה בחלון "שיוך חניכים לנסיעה".
// הכתיבה עוברת רק דרך data.js (traineeSched/). בשלב זה הממשק למנהל בלבד.

let _tsdMonth = null;
let _tsdTrainees = null;   // Map: traineeKey -> {key, id, t, courseId, courseName}
let _tsdLoading = null;

function _tsdKey(id) { return String(id).replace(/[.#$/\[\]]/g, '_'); }
function _tsdCanEdit() { return currentRole === 'admin' && !_tsBlocked(); }

// טוען חניכים, אבני דרך והגדרות מסלולים גם אם טאב החניכים לא נפתח.
function tsdLoadTrainees(force) {
    if (_tsdLoading) return _tsdLoading;
    if (_tsdTrainees && !force) return Promise.resolve(_tsdTrainees);
    _tsdLoading = (async () => {
        if (typeof TraineeSystem !== 'undefined' && !TraineeSystem.settings) {
            if (!TraineeSystem.settingsRef) TraineeSystem.initFirebase();
            await TraineeSystem.loadSettings();
        }
        await _loadMilestonePassMap();
        const map = new Map();
        (await _loadCoursesForAssignAsync()).forEach(c => (c.trainees || []).forEach(t => {
            if (!t || t.id === undefined) return;
            map.set(_tsdKey(t.id), { key: _tsdKey(t.id), id: String(t.id), t, courseId: c.id, courseName: c.name });
        }));
        _tsdTrainees = map;
        return map;
    })().catch(e => { console.warn('tsdLoadTrainees:', e); return _tsdTrainees || new Map(); })
        .finally(() => { _tsdLoading = null; });
    return _tsdLoading;
}

function _tsdStage(info) {
    return tsStageOf(info.t, (window._milestonePassMap || {})[info.key]);
}
function _tsdStageLabel(st) {
    if (!st) return '';
    if (st.stage === 'conv') return 'הסבה';
    if (st.stage === 'chinuch') return 'חניכה';
    return { tech: 'טכני', op: 'תפעולי', com: 'מסחרי' }[st.sub] || '';
}
function _tsdName(key) {
    const info = _tsdTrainees && _tsdTrainees.get(key);
    return info ? info.t.name : 'חניך לא מזוהה';
}
function _tsdPool(date) {
    return tsInstructorPool(schedData[date] || [], taskDefs, _hiddenInstrs, tsState().settings);
}
function _tsdCtx(date) {
    const state = tsState();
    return {
        pool: _tsdPool(date), constraints: state.constraints, types: tsConstraintTypes(state.settings),
        prev: tsDay(tsAddDays(date, -1)).a, next: tsDay(tsAddDays(date, 1)).a, settings: state.settings
    };
}
function _tsdWarnText(w) {
    if (w.type === 'rest') return `מנוחה קצרה (${w.hours} שעות)`;
    if (w.type === 'constraint') return 'מתנגש עם אילוץ';
    if (w.type === 'instrChanged') return 'המשמרת של המדריך השתנתה';
    return 'התרעה';
}

function _tsdEnsureSync(date) {
    const month = date.slice(0, 7);
    if (_tsRefs.length && _tsdMonth === month) return;
    _tsdMonth = month;
    const [y, m] = month.split('-').map(Number);
    tsStartSync(y, m - 1, () => tsdDecorate());
}

function _tsdChip(date, key, rec, warns) {
    const chip = document.createElement('span');
    chip.className = 'tsd-chip' + (warns.length ? ' tsd-warn' : '');
    chip.title = warns.map(_tsdWarnText).join(' · ');
    chip.innerHTML = `${warns.length ? '⚠️ ' : ''}${_esc(_tsdName(key))} <button type="button" title="הסר">✕</button>`;
    chip.querySelector('button').onclick = () => tsdRemove(date, key);
    return chip;
}

// מוסיף לשורות הלוז היומי את החניכים ואת כפתור ההוספה. אפשר לקרוא שוב ושוב.
function tsdDecorate() {
    const wrap = document.getElementById('dailyScheduleSummary');
    if (!wrap) return;
    wrap.querySelectorAll('.tsd-box').forEach(n => n.remove());
    if (!_tsdCanEdit()) return;
    const date = currentDate;
    _tsdEnsureSync(date);
    if (!_tsdTrainees) { tsdLoadTrainees().then(() => { if (_tsdTrainees) tsdDecorate(); }); return; }
    wrap.querySelectorAll('.tsd-box').forEach(n => n.remove()); // מאזין יכול לרוץ תוך כדי

    const day = tsDay(date);
    const assigns = day.a || {};
    const ctx = _tsdCtx(date);
    const warnsBy = {};
    tsConflicts(date, assigns, ctx).forEach(w => (warnsBy[w.traineeKey] || (warnsBy[w.traineeKey] = [])).push(w));
    const shown = new Set();
    const slots = new Set(ctx.pool.map(s => s.entryId));

    wrap.querySelectorAll('.daily-plan-entry[data-entry]').forEach(row => {
        const entryId = row.getAttribute('data-entry');
        if (!slots.has(entryId)) return;
        const box = document.createElement('div');
        box.className = 'tsd-box';
        box.onclick = e => e.stopPropagation();
        Object.entries(assigns).forEach(([key, rec]) => {
            if (rec.entryId !== entryId) return;
            shown.add(key);
            box.appendChild(_tsdChip(date, key, rec, warnsBy[key] || []));
        });
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'tsd-add';
        add.textContent = '➕ חניך';
        add.onclick = () => tsdOpenPicker(date, entryId);
        box.appendChild(add);
        row.appendChild(box);
    });

    const orphans = Object.entries(assigns).filter(([key]) => !shown.has(key));
    const meta = day.meta || {};
    if (!orphans.length && !meta.dirty && !meta.pubAt) return;
    const bar = document.createElement('div');
    bar.className = 'tsd-box tsd-bar';
    if (orphans.length) {
        const label = document.createElement('span');
        label.textContent = '⚠️ המשמרת נמחקה או אינה מאושרת:';
        bar.appendChild(label);
        orphans.forEach(([key, rec]) => bar.appendChild(_tsdChip(date, key, rec, [{ type: 'instrChanged' }])));
    }
    if (meta.dirty) {
        const pub = document.createElement('button');
        pub.type = 'button';
        pub.className = 'tsd-publish';
        pub.textContent = '📤 פרסם שיבוץ חניכים ליום זה';
        pub.onclick = () => tsdPublish(date);
        bar.appendChild(pub);
    } else if (meta.pubAt) {
        const ok = document.createElement('span');
        ok.textContent = '✓ שיבוץ החניכים פורסם';
        bar.appendChild(ok);
    }
    wrap.appendChild(bar);
}

function tsdClosePicker() { const m = document.getElementById('tsdPicker'); if (m) m.remove(); }

async function tsdOpenPicker(date, entryId) {
    const slot = _tsdPool(date).find(s => s.entryId === entryId);
    if (!slot) { showToast('אפשר לשבץ חניך רק למשמרת מאושרת', 'warning'); return; }
    const map = await tsdLoadTrainees(true);
    tsdClosePicker();
    const assigns = tsDay(date).a || {};
    const list = [...map.values()]
        .map(info => Object.assign({ st: _tsdStage(info) }, info))
        .filter(i => i.st && i.st.role === 'instructor' && !(assigns[i.key] && assigns[i.key].entryId === entryId))
        .sort((a, b) => a.courseName.localeCompare(b.courseName, 'he') || a.t.name.localeCompare(b.t.name, 'he'));
    const modal = document.createElement('div');
    modal.id = 'tsdPicker';
    modal.className = 'tsd-overlay';
    modal.innerHTML = `<div class="tsd-modal">
        <div class="tsd-head"><b>➕ חניך אצל ${_esc(slot.instr)} (${slot.start}–${slot.end})</b><button type="button" class="tsd-x">✕</button></div>
        <input type="search" class="tsd-search" placeholder="חיפוש לפי שם או קורס">
        <div class="tsd-list">${list.length ? '' : '<div class="tsd-empty">אין חניכים זמינים לשיבוץ</div>'}</div></div>`;
    const box = modal.querySelector('.tsd-list');
    list.forEach(i => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tsd-item';
        const busy = assigns[i.key];
        btn.innerHTML = `<b>${_esc(i.t.name)}</b><span>${_esc(i.courseName)} · ${_tsdStageLabel(i.st)}${busy ? ' · משובץ אצל ' + _esc(busy.instr) : ''}</span>`;
        btn.onclick = () => tsdAdd(date, entryId, i.key);
        box.appendChild(btn);
    });
    modal.querySelector('.tsd-x').onclick = tsdClosePicker;
    modal.onclick = e => { if (e.target === modal) tsdClosePicker(); };
    modal.querySelector('.tsd-search').oninput = e => {
        const q = e.target.value.trim();
        box.querySelectorAll('.tsd-item').forEach(b => { b.style.display = b.textContent.includes(q) ? '' : 'none'; });
    };
    document.body.appendChild(modal);
}

async function tsdAdd(date, entryId, key) {
    const slot = _tsdPool(date).find(s => s.entryId === entryId);
    const info = _tsdTrainees && _tsdTrainees.get(key);
    if (!slot || !info) { showToast('השיבוץ השתנה — נסה שוב', 'warning'); tsdClosePicker(); return; }
    const st = _tsdStage(info);
    const rec = {
        courseId: info.courseId, role: 'instructor', instr: slot.instr, entryId,
        start: slot.start, end: slot.end, overnight: slot.overnight || null, cat: slot.cat,
        stage: st ? (st.sub ? `${st.stage}-${st.sub}` : st.stage) : null, src: 'manual'
    };
    const ctx = _tsdCtx(date);
    const lines = [];
    const busy = (tsDay(date).a || {})[key];
    if (busy) lines.push(`כבר משובץ ביום זה אצל ${busy.instr} — השיבוץ יועבר.`);
    tsConstraintsOn(ctx.constraints, key, date, ctx.types).forEach(c => {
        const bad = c.behavior === 'unavailable' || (c.behavior === 'withInstr' && c.instr !== rec.instr) ||
                    (c.behavior === 'inShift' && c.cat !== rec.cat);
        const label = (ctx.types[c.typeId] || {}).label || 'אילוץ';
        if (bad || c.behavior === 'note') lines.push(`${label}${c.note ? ': ' + c.note : ''}`);
    });
    const rest = tsRestCheck(date, rec, (ctx.prev || {})[key], (ctx.next || {})[key], ctx.settings);
    if (!rest.ok) { lines.push(`מנוחה של ${rest.hours} שעות בלבד.`); rec.restOverride = rest.hours; }
    if (lines.length && !confirm(`${info.t.name}:\n${lines.join('\n')}\n\nלשבץ בכל זאת?`)) return;
    tsdClosePicker();
    const res = await tsWriteAssign(date, key, rec).catch(e => ({ ok: false, reason: e.message }));
    if (!res.ok) { showToast('❌ שמירת השיבוץ נכשלה', 'warning'); return; }
    showToast(`✅ ${info.t.name} שובץ אצל ${slot.instr}`, 'success');
    tsdDecorate();
}

async function tsdRemove(date, key) {
    if (!confirm(`להסיר את ${_tsdName(key)} מהשיבוץ ביום זה?`)) return;
    const res = await tsWriteAssign(date, key, null).catch(e => ({ ok: false, reason: e.message }));
    if (!res.ok) { showToast('❌ ההסרה נכשלה', 'warning'); return; }
    tsdDecorate();
}

async function tsdPublish(date) {
    const res = await tsPublish([date]).catch(e => ({ ok: false, reason: e.message }));
    if (!res.ok) { showToast('❌ הפרסום נכשל', 'warning'); return; }
    showToast('✅ שיבוץ החניכים פורסם', 'success');
    tsdDecorate();
}

// מזהי החניכים ששובצו (בטיוטה) אצל המדריך ביום — להצעה בחלון השיוך לנסיעה.
async function tsdSuggestedIds(date, instr, courses) {
    if (_tsBlocked()) return [];
    try {
        const a = await _tsRead(`${traineeSchedDayPath(date)}/a`) || {};
        const keys = new Set(Object.entries(a).filter(([, r]) => r && r.instr === instr && r.role !== 'mentor').map(([k]) => k));
        return courses.flatMap(c => c.trainees || []).filter(t => keys.has(_tsdKey(t.id))).map(t => String(t.id));
    } catch (e) { console.warn('tsdSuggestedIds:', e); return []; }
}
