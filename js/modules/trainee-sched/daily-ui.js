// שיבוץ חניכים (#304) — "הוסף חניך" בלוז היומי, והצעה בחלון "שיוך חניכים לנסיעה".
// הכתיבה עוברת רק דרך data.js (traineeSched/). בשלב זה הממשק למנהל בלבד.

let _tsdMonth = null;
let _tsdTrainees = null;   // Map: traineeKey -> {key, id, t, courseId, courseName, group}
let _tsdLoading = null;

function _tsdKey(id) { return String(id).replace(/[.#$/\[\]]/g, '_'); }
function _tsdCanEdit() { return tsCanSchedule() && !_tsBlocked(); }
// מדריך: ההרשאה מגיעה מהשרת, ולכן המסכים מתעדכנים כשהיא משתנה.
function tsdWatchPerm() {
    if (currentRole !== 'instructor') return;
    tsWatchManagers(() => {
        if (typeof _applyTraineeSubViewVisibility === 'function') _applyTraineeSubViewVisibility();
        if (!tsCanSchedule() && typeof tsmClose === 'function') tsmClose();
        tsvRefresh();
        tsdDecorate();
    });
}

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
            map.set(_tsdKey(t.id), { key: _tsdKey(t.id), id: String(t.id), t, courseId: c.id, courseName: c.name, courseDate: c.startDate || '', group: (c.resourceGroups || {})[_tsdKey(t.id)] || '' });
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
// #340: רשומות שיבוץ של חניכים בשלב חניכה (או אצל חונך) לא מוצגות ולא מתפרסמות בדף. הנתונים נשארים.
function tsVisible(assigns) {
    return Object.fromEntries(Object.entries(assigns || {}).filter(([key, r]) => {
        const info = _tsdTrainees && _tsdTrainees.get(key);
        return r && r.role !== 'mentor' && !(info && tsIsChinuch(info.t, (window._milestonePassMap || {})[key]));
    }));
}
function _tsdStageLabel(st) {
    if (!st) return '';
    if (st.stage === 'conv') return 'הסבה';
    if (st.stage === 'chinuch') return 'חניכה';
    return { tech: 'תחזוקה', op: 'תפעול', com: 'נוסעים' }[st.sub] || '';
}
function _tsdName(key) {
    const info = _tsdTrainees && _tsdTrainees.get(key);
    return info ? info.t.name : 'חניך לא מזוהה';
}
// משבצות מדריכים וחונכים (לחונכים role:'mentor')
// #317: משמרת גמישה בלי שעות משלה — מציגים "שעות מותאמות" ולא את שעות ברירת המחדל
function _tsdFlexHours(entryId) {
    return Object.values(schedData).some(list => Object.values(list || {}).some(e =>
        e && e.id === entryId && e.shift !== 'custom' && !e.startTime && _isFlexShift(e.shift)));
}
function _tsdPool(date, settings) {
    const cfg = settings || tsState().settings;
    return tsInstructorPool(schedData[date] || [], taskDefs, _hiddenInstrs, cfg);   // #340: בלי משבצות חונכים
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
    if (w.type === 'noShift') return `ל${w.instr} אין משמרת מאושרת`;
    if (w.type === 'hours') return 'שעות שונות מהמדריך';
    if (w.type === 'notTrip') return `${w.instr} לא בקורס מעשי`;
    return 'התרעה';
}

function _tsdEnsureSync(date) {
    const month = date.slice(0, 7);
    if (_tsRefs.length && _tsdMonth === month) return;
    _tsdMonth = month;
    const [y, m] = month.split('-').map(Number);
    tsStartSync(y, m - 1, () => { tsdDecorate(); if (typeof tsvRefresh === 'function') tsvRefresh(); });
}

function _tsdChip(date, key, rec, warns) {
    const chip = document.createElement('span');
    chip.className = 'tsd-chip' + (warns.length ? ' tsd-warn' : '') + (rec.pending ? ' tsd-pending' : '');
    chip.title = (rec.pending ? ['הצעה — ממתינה לאישור'] : []).concat(warns.map(_tsdWarnText)).join(' · ');
    chip.innerHTML = `${warns.length ? '⚠️ ' : ''}${_esc(_tsdName(key))} <button type="button" title="הסר">✕</button>`;
    chip.querySelector('button').onclick = () => tsdRemove(date, key);
    return chip;
}

// הנסיעות של משמרת. למדריך עם שתי משמרות ביום — לפי שעת היציאה.
function _tsdSlotTrips(slot, pool, list) {
    const mine = (list || trips).filter(t => t.name === slot.instr && t.timeline && t.timeline.length);
    let own = pool.filter(s => s.instr === slot.instr);
    // #316: כשיש למדריך משמרת נסיעה — הנסיעות שייכות רק לה
    if (own.some(s => s.trip)) {
        if (!slot.trip) return [];
        own = own.filter(s => s.trip);
    }
    if (own.length < 2) return mine;
    const dist = (s, m) => {
        const a = timeToMin(s.start), b = timeToMin(s.end) + (s.overnight ? 1440 : 0);
        return Math.min(...[m, m + 1440].map(x => x < a ? a - x : (x > b ? x - b : 0)));
    };
    return mine.filter(t => {
        const m = t.timeline[0].startMin % 1440;
        return own.reduce((best, s) => dist(s, m) < dist(best, m) ? s : best) === slot;
    });
}

// "🚇 N נסיעות · שעות" ו-"🎓 N" (חניכים משויכים לנסיעות). בלי נסיעות — לא מוצג דבר.
function _tsdTripInfo(list) {
    return list.map(t => {
        const info = document.createElement('span');
        info.className = 'tsd-trips';
        info.textContent = `🚇 ${minToHHMM(t.timeline[0].startMin)}–${minToHHMM(t.timeline[t.timeline.length - 1].endMin)}`; // אותו כיוון כמו עמודת השעות
        return info;
    });
}
// משויך לנסיעה של המשמרת אבל לא משובץ אצל המדריך בלוז — תגית אפורה, עם ➕ להוספה
function _tsdLooseChips(date, slot, list, assigns, canAdd) {
    const ids = [...new Set(list.flatMap(t => (t.assignedTrainees || []).map(String)))];
    return ids.map(id => {
        const key = _tsdKey(id);
        const rec = assigns[key];
        if (rec && rec.instr === slot.instr) return null;
        const at = rec && rec.instr;
        const info = _tsdTrainees.get(key);
        const st = info && _tsdStage(info);
        const chip = document.createElement('span');
        chip.className = 'tsd-chip tsd-loose';
        chip.title = at ? `משויך לנסיעה, בלוז משובץ אצל ${at}` : 'משויך לנסיעה ולא משובץ בלוז';
        chip.textContent = _tsdName(key);
        if (canAdd && st && st.role === 'instructor') {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = '➕';
            b.title = 'הוסף ללוז';
            b.onclick = () => tsdAdd(date, slot.entryId, key, true);
            chip.appendChild(b);
        }
        return chip;
    }).filter(Boolean);
}
function _tsdOverChip(n) {
    const chip = document.createElement('span');
    chip.className = 'tsd-chip tsd-warn tsd-over';
    chip.textContent = `⚠️ ${n} חניכים למדריך`;
    return chip;
}
function tsdDecorate() {
    const wrap = document.getElementById('dailyScheduleSummary');
    if (!wrap) return;
    wrap.querySelectorAll('.tsd-box').forEach(n => n.remove());
    tsdWatchPerm();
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

    // חיווי נסיעות מוצג גם למשמרת ממתינה; "➕ חניך" רק למאושרת
    const view = _tsdPool(date, { allowPendingShifts: true });

    wrap.querySelectorAll('.daily-plan-entry[data-entry]').forEach(row => {
        const entryId = row.getAttribute('data-entry');
        const slot = view.find(s => s.entryId === entryId);
        if (!slot) return;
        const mkBox = () => {
            const box = document.createElement('div');
            box.className = 'tsd-box';
            box.onclick = e => e.stopPropagation();
            return box;
        };
        const box = mkBox(), tripBox = mkBox();
        Object.entries(assigns).forEach(([key, rec]) => {
            if (rec.entryId !== entryId) return;
            shown.add(key);
            box.appendChild(_tsdChip(date, key, rec, warnsBy[key] || []));
        });
        const isMentor = slot.role === 'mentor';
        const list = isMentor ? [] : _tsdSlotTrips(slot, view.filter(s => s.role !== 'mentor'));
        const canAdd = slots.has(entryId);
        if (!isMentor) box.append(..._tsdLooseChips(date, slot, list, assigns, canAdd));
        if (canAdd) {
            const add = document.createElement('button');
            add.type = 'button';
            add.className = 'tsd-add';
            add.textContent = '➕ חניך';
            add.title = 'הוסף שיוך';
            add.onclick = () => tsdOpenPicker(date, entryId);
            box.appendChild(add);
        }
        const over = tsOverloaded(assigns, ctx.settings)[entryId];
        if (over) box.appendChild(_tsdOverChip(over));
        tripBox.append(..._tsdTripInfo(list));
        const cell = sel => row.querySelector(sel);
        if (box.childElementCount && cell('.dp-trainees')) cell('.dp-trainees').appendChild(box);
        if (tripBox.childElementCount && cell('.dp-trips')) cell('.dp-trips').appendChild(tripBox);
    });

    const orphans = Object.entries(assigns).filter(([key, rec]) => !shown.has(key) && rec.instr);
    const meta = day.meta || {};
    const waiting = Object.values(assigns).filter(r => r.pending).length;
    if (!orphans.length && !meta.dirty && !meta.pubAt) return;
    const bar = document.createElement('div');
    bar.className = 'tsd-box tsd-bar';
    if (orphans.length) {
        const label = document.createElement('span');
        label.textContent = '⚠️ המשמרת נמחקה או אינה מאושרת:';
        bar.appendChild(label);
        orphans.forEach(([key, rec]) => bar.appendChild(_tsdChip(date, key, rec, [{ type: 'instrChanged' }])));
    }
    const approved = Object.values(assigns).length - waiting;
    if (meta.dirty && (meta.pubAt || approved)) {
        const pub = document.createElement('button');
        pub.type = 'button';
        pub.className = 'tsd-publish';
        pub.textContent = '📤 פרסם שיבוץ חניכים ליום זה';
        pub.onclick = () => tsdPublish(date);
        bar.appendChild(pub);
    } else if (meta.pubAt && !waiting) {
        const ok = document.createElement('span');
        ok.textContent = '✓ שיבוץ החניכים פורסם';
        bar.appendChild(ok);
    }
    if (waiting) bar.appendChild(Object.assign(document.createElement('span'),
        { textContent: `${waiting} הצעות ממתינות לאישור ב"חניכים ← 📅 שיבוץ"` }));
    if (bar.childElementCount) wrap.appendChild(bar);
}

function tsdClosePicker() { const m = document.getElementById('tsdPicker'); if (m) m.remove(); }

async function tsdOpenPicker(date, entryId) {
    const slot = _tsdPool(date).find(s => s.entryId === entryId);
    if (!slot) { showToast('אפשר לשבץ חניך רק למשמרת מאושרת', 'warning'); return; }
    const map = await tsdLoadTrainees(true);
    tsdClosePicker();
    const assigns = tsDay(date).a || {};
    const state = tsState();
    const types = tsConstraintTypes(state.settings);
    // אילוץ שלא מאפשר את המשמרת הזו — החניך אפור, בסוף הרשימה ולא לחיץ (#316)
    const blockOf = key => tsConstraintsOn(state.constraints, key, date, types).find(c => !tsConstraintAllows(c, slot));
    const list = [...map.values()]
        .map(info => Object.assign({ st: _tsdStage(info), block: blockOf(info.key) }, info))
        .filter(i => i.st && i.st.role === (slot.role || 'instructor') && !(assigns[i.key] && assigns[i.key].entryId === entryId))
        .sort((a, b) => !!a.block - !!b.block || a.courseName.localeCompare(b.courseName, 'he') || a.t.name.localeCompare(b.t.name, 'he'));
    // #317: סינון לפי כמה קורסים — החדשים ראשונים, 3 האחרונים מסומנים מראש
    const courses = [...new Map(list.map(i => [i.courseId, i])).values()]
        .sort((a, b) => (b.courseDate || '').localeCompare(a.courseDate || '') || String(b.courseId).localeCompare(String(a.courseId)));
    const picked = new Set(courses.slice(0, 3).map(c => c.courseId));
    const modal = document.createElement('div');
    modal.id = 'tsdPicker';
    modal.className = 'tsd-overlay';
    modal.innerHTML = `<div class="tsd-modal">
        <div class="tsd-head"><b>➕ חניך אצל ${_esc(slot.instr)} (${_tsdFlexHours(slot.entryId) ? 'שעות מותאמות' : `${slot.start}–${slot.end}`})</b><button type="button" class="tsd-x">✕</button></div>
        <input type="search" class="tsd-search" placeholder="חיפוש לפי שם או קורס">
        <div class="tsd-courses"></div>
        <label class="tsd-linkrow"${slot.role === 'mentor' ? ' style="display:none;"' : ''}><input type="checkbox" class="tsd-link" checked> שייך גם לנסיעות המדריך</label>
        <div class="tsd-list">${list.length ? '' : '<div class="tsd-empty">אין חניכים זמינים לשיבוץ</div>'}</div></div>`;
    const box = modal.querySelector('.tsd-list');
    list.forEach(i => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const busy = assigns[i.key];
        btn.className = 'tsd-item' + (i.block ? ' tsd-blocked' : (busy ? ' tsd-busy' : ''));
        const lesson = i.st.stage === 'chinuch' ? 0 : _trackMaxLesson(i.t, i.st.stage === 'conv' ? 'conv' : 'main');
        const blockText = i.block ? ' · 🚫 ' + _esc((types[i.block.typeId] || {}).label || 'אילוץ') : '';
        btn.innerHTML = `<b>${_esc(i.t.name)}</b><span>${_esc(i.courseName)} · ${_tsdStageLabel(i.st)}${lesson ? ' · שיעור ' + lesson : ''}${busy ? ' · משובץ אצל ' + _esc(busy.instr) : ''}${blockText}</span>`;
        btn.disabled = !!i.block;
        btn.dataset.course = i.courseId;
        btn.onclick = () => tsdAdd(date, entryId, i.key, modal.querySelector('.tsd-link').checked);
        box.appendChild(btn);
    });
    modal.querySelector('.tsd-x').onclick = tsdClosePicker;
    modal.onclick = e => { if (e.target === modal) tsdClosePicker(); };
    const search = modal.querySelector('.tsd-search');
    const none = document.createElement('div');
    none.className = 'tsd-empty';
    none.textContent = 'אין התאמה בקורסים שנבחרו';
    box.appendChild(none);
    const filter = () => {
        const q = search.value.trim();
        let shown = 0;
        box.querySelectorAll('.tsd-item').forEach(b => {
            const on = (courses.length < 2 || picked.has(b.dataset.course)) && b.textContent.includes(q);
            b.style.display = on ? '' : 'none';
            if (on) shown++;
        });
        none.style.display = list.length && !shown ? '' : 'none';
    };
    search.oninput = filter;
    const bar = modal.querySelector('.tsd-courses');
    const draw = all => {
        bar.innerHTML = '';
        if (courses.length < 2) return;
        (all ? courses : courses.slice(0, 3)).forEach(c => {
            const chip = document.createElement('button');
            chip.type = 'button';
            const paint = () => {
                const on = picked.has(c.courseId);
                chip.className = 'tsd-course' + (on ? ' tsd-on' : '');
                chip.setAttribute('aria-pressed', on);
                chip.textContent = (on ? '✓ ' : '') + c.courseName;
            };
            chip.onclick = () => { picked.has(c.courseId) ? picked.delete(c.courseId) : picked.add(c.courseId); paint(); filter(); };
            paint();
            bar.appendChild(chip);
        });
        if (!all && courses.length > 3) {
            const more = document.createElement('button');
            more.type = 'button';
            more.className = 'tsd-course';
            more.textContent = `עוד ${courses.length - 3} ▾`;
            more.onclick = () => draw(true);
            bar.appendChild(more);
        }
    };
    draw(false);
    filter();
    document.body.appendChild(modal);
}

// נסיעות של תאריך כלשהו (#310: גם לא של היום המוצג)
async function _tsdTripsOn(date) {
    return date === currentDate ? trips : loadTripsForDate(date);
}
// שיוך/ביטול שיוך של חניך לנסיעות. לא משנה את סוג הנסיעה.
// בתאריך אחר נכתב רק השדה assignedTrainees של כל נסיעה.
async function _tsdLink(date, list, id, on) {
    const changed = [];
    list.forEach(t => {
        const cur = (t.assignedTrainees || []).map(String);
        if (cur.includes(id) === on) return;
        t.assignedTrainees = on ? cur.concat(id) : cur.filter(x => x !== id);
        changed.push(t);
    });
    if (!changed.length) return 0;
    const admin = currentRole === 'admin';
    if (date === currentDate && admin) { saveToStorage(); renderLog(); }
    else if (!_tsBlocked() && window._fbDb) {
        for (const t of changed) await _fbRef(_db, `trips/${date}/${t.id}`).update({ assignedTrainees: t.assignedTrainees });
        if (date === currentDate) renderLog();
    }
    return changed.length;
}
// הנסיעות של רשומת שיבוץ. אם המשמרת כבר לא קיימת — כל נסיעות המדריך.
async function _tsdRecTrips(date, rec) {
    if (rec.role === 'mentor') return [];
    if (!rec.instr) return [];
    const list = await _tsdTripsOn(date);
    const pool = _tsdPool(date).filter(s => s.role !== 'mentor');
    const slot = pool.find(s => s.entryId === rec.entryId);
    return slot ? _tsdSlotTrips(slot, pool, list) : list.filter(t => t.name === rec.instr);
}

// משבץ חניך למשמרת (כולל התרעות והעברה ממדריך אחר). מחזיר true אם נשמר.
async function _tsdAssign(date, slot, key, link) {
    const info = _tsdTrainees && _tsdTrainees.get(key);
    if (!slot || !info) return false;
    const st = _tsdStage(info);
    const mentor = slot.role === 'mentor';
    if (mentor) {
        const day = (await _tsRead(`${traineeSchedDayPath(date)}/a`)) || {};
        const other = Object.entries(day).find(([k, r]) => k !== key && r && r.entryId === slot.entryId);
        if (other) { showToast(`ל${slot.instr} כבר משובץ ${_tsdName(other[0])} — חניך אחד לחונך במשמרת`, 'warning'); return false; }
        link = false;
    }
    const rec = {
        courseId: info.courseId, role: mentor ? 'mentor' : 'instructor', instr: slot.instr, entryId: slot.entryId,
        start: slot.start, end: slot.end, overnight: slot.overnight || null, cat: slot.cat,
        stage: st ? (st.sub ? `${st.stage}-${st.sub}` : st.stage) : null, src: 'manual', link: (link || mentor) ? null : false
    };
    const ctx = _tsdCtx(date);
    const lines = [];
    const busy = ((await _tsRead(`${traineeSchedDayPath(date)}/a`)) || {})[key];
    const moved = !!(busy && busy.instr && (busy.instr !== slot.instr || busy.entryId !== slot.entryId));
    if (moved) lines.push(`כבר משובץ ביום זה אצל ${busy.instr} — השיבוץ והנסיעות יועברו.`);
    // #332: משמרת שנבחרה לחניך נשמרת; השעות שלה ולא של המדריך
    if (busy && busy.own) {
        Object.assign(rec, { start: busy.start, end: busy.end, cat: busy.cat, overnight: busy.overnight || null,
                             own: true, locked: busy.locked || null });
        if (slot.entryId && !tsHoursMatch(slot, rec)) lines.push('שעות המשמרת של החניך שונות משעות המדריך.');
    }
    if (!rec.start) { showToast(`ל${slot.instr} אין משמרת ביום זה — בחר קודם משמרת לחניך`, 'warning'); return false; }
    if (!slot.entryId) lines.push(`ל${slot.instr} אין משמרת ביום זה.`);
    else if (slot.pending) lines.push(`המשמרת של ${slot.instr} ממתינה לאישור.`);
    if (slot.trip === false && !mentor) lines.push(`${slot.instr} לא בקורס מעשי ביום זה.`);
    tsConstraintsOn(ctx.constraints, key, date, ctx.types).forEach(c => {
        const bad = c.behavior === 'unavailable' || (c.behavior === 'withInstr' && c.instr !== rec.instr) ||
                    (c.behavior === 'inShift' && c.cat !== rec.cat);
        const label = (ctx.types[c.typeId] || {}).label || 'אילוץ';
        if (bad || c.behavior === 'note') lines.push(`${label}${c.note ? ': ' + c.note : ''}`);
    });
    const rest = mentor ? { ok: true } : tsRestCheck(date, rec, (ctx.prev || {})[key], (ctx.next || {})[key], ctx.settings);
    if (!rest.ok) { lines.push(`מנוחה של ${rest.hours} שעות בלבד.`); rec.restOverride = rest.hours; }
    if (lines.length && !confirm(`${info.t.name}:\n${lines.join('\n')}\n\nלשבץ בכל זאת?`)) return false;
    const res = await tsWriteAssign(date, key, rec).catch(e => ({ ok: false, reason: e.message }));
    if (!res.ok) { showToast('❌ שמירת השיבוץ נכשלה', 'warning'); return false; }
    if (moved) await _tsdLink(date, await _tsdRecTrips(date, busy), info.id, false);
    if (link) await _tsdLink(date, await _tsdRecTrips(date, rec), info.id, true);
    return true;
}

async function tsdAdd(date, entryId, key, link) {
    const slot = _tsdPool(date).find(s => s.entryId === entryId);
    if (!slot) { showToast('השיבוץ השתנה — נסה שוב', 'warning'); tsdClosePicker(); return; }
    tsdClosePicker();
    if (await _tsdAssign(date, slot, key, link)) showToast(`✅ ${_tsdName(key)} שובץ אצל ${slot.instr}`, 'success');
    tsdDecorate();
}

async function tsdRemove(date, key) {
    const rec = (tsDay(date).a || {})[key];
    const info = _tsdTrainees && _tsdTrainees.get(key);
    const mine = rec && info
        ? (await _tsdRecTrips(date, rec)).filter(t => (t.assignedTrainees || []).map(String).includes(info.id)) : [];
    const times = mine.map(t => `${minToHHMM(t.timeline[0].startMin)}–${minToHHMM(t.timeline[t.timeline.length - 1].endMin)}`).join(', ');
    const more = mine.length
        ? `\nהוא יוסר גם ${mine.length === 1 ? 'מהנסיעה' : `מ-${mine.length} הנסיעות`} שלו אצל ${rec.instr} (${times}). הנסיעה עצמה נשארת.` : '';
    const day = date.split('-').reverse().join('/');
    const keep = rec && rec.own ? tsBare(rec) : null;
    if (!confirm(`החניך ${_tsdName(key)} יוסר מהשיבוץ ליום ${day}.${more}${keep ? '\nהמשמרת שנבחרה לו נשארת.' : ''}`)) return;
    const res = await tsWriteAssign(date, key, keep).catch(e => ({ ok: false, reason: e.message }));
    if (!res.ok) { showToast('❌ ההסרה נכשלה', 'warning'); return; }
    if (mine.length) await _tsdLink(date, mine, info.id, false);
    tsdDecorate();
}

// מחלון "שיוך חניכים לנסיעה" (מנהל): חניך שנוסף לנסיעה נכנס גם ללוז אצל מדריך הנסיעה.
// מחזיר את רשימת המזהים לשמירה — בלי מי שהמנהל ביטל.
async function tsdSyncFromTrip(date, trip, selected, added) {
    if (!_tsdCanEdit() || !added.length) return selected;
    _tsdEnsureSync(date);
    await tsdLoadTrainees();
    const day = (await _tsRead(`${traineeSchedDayPath(date)}/a`)) || {};
    const pool = _tsdPool(date).filter(s => s.role !== 'mentor');
    const own = pool.filter(s => s.instr === trip.name);
    const slot = own.length > 1 ? own.find(s => _tsdSlotTrips(s, pool).some(t => String(t.id) === String(trip.id))) : own[0];
    let out = selected;
    for (const id of added) {
        const key = _tsdKey(id);
        const info = _tsdTrainees.get(key);
        const st = info && _tsdStage(info);
        if (!st || st.role !== 'instructor') continue;
        // הוספה ידנית לנסיעה של מי שרק הוצע — מאשרת אותו (#314)
        if (day[key] && day[key].instr === trip.name && !day[key].pending) continue;
        if (!slot) { showToast(`${info.t.name} שויך לנסיעה בלבד — ל${trip.name} אין משמרת מאושרת`, 'warning'); continue; }
        if (!(await _tsdAssign(date, slot, key, true))) out = out.filter(x => x !== id);
    }
    tsdDecorate();
    return out;
}

// נסיעות חדשות מקבלות את החניכים שכבר משובצים אצל המדריך. מחזיר כמה נסיעות עודכנו.
async function tsdAttachNewTrips(date, newTrips, allTrips) {
    try {
        if (_tsBlocked() || !newTrips.length) return 0;
        const a = await _tsRead(`${traineeSchedDayPath(date)}/a`);
        if (!a) return 0;
        await tsdLoadTrainees();
        const pool = _tsdPool(date).filter(s => s.role !== 'mentor');
        const changed = new Set();
        Object.entries(a).forEach(([key, rec]) => {
            if (!rec || rec.role === 'mentor' || rec.link === false || rec.pending) return;
            const slot = pool.find(s => s.entryId === rec.entryId);
            const info = _tsdTrainees.get(key);
            if (!slot || !info) return;
            _tsdSlotTrips(slot, pool, allTrips).filter(t => newTrips.includes(t)).forEach(t => {
                const cur = (t.assignedTrainees || []).map(String);
                if (!cur.includes(info.id)) { t.assignedTrainees = cur.concat(info.id); changed.add(t); }
            });
        });
        return changed.size;
    } catch (e) { console.warn('tsdAttachNewTrips:', e); return 0; }
}
// לנסיעות של היום המוצג, אחרי שכבר נשמרו.
async function tsdLinkCurrent(ids) {
    const want = new Set(ids.map(String));
    const fresh = trips.filter(t => want.has(String(t.id)));
    if (await tsdAttachNewTrips(currentDate, fresh, trips)) { saveToStorage(); renderLog(); }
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
        const keys = new Set(Object.entries(a).filter(([, r]) => r && r.instr === instr && r.role !== 'mentor' && !r.pending).map(([k]) => k));
        return courses.flatMap(c => c.trainees || []).filter(t => keys.has(_tsdKey(t.id))).map(t => String(t.id));
    } catch (e) { console.warn('tsdSuggestedIds:', e); return []; }
}
