// שיבוץ חניכים (#332, #333) — הלוח השבועי: מצב תצוגה (כרטיסים, לחיצה פותחת חלונית) ומצב עריכה
// (משמרת, נעילה ומדריך בכל תא), ושורת "מדריכים זמינים" לכל יום. כל הכתיבה עוברת דרך data.js ו-daily-ui.js.

let _tsvCustom = null;   // {date, key} — תא שבו פתוחות שעות מותאמות
let _tsvEditing = false; // #333: מצב עריכה מלא בלוח השבועי
let _tsvPop = null;      // #333: {date, key} — חלונית עריכה של תא אחד במצב תצוגה

// יציאה מהלשונית
function tsvLeave() { _tsvEditing = false; _tsvPop = null; _tsvCustom = null; }
function _tsvClosePop() {
    if (!_tsvPop) return;
    _tsvPop = null;
    _tsvCustom = null;
    tsvRender();
}
document.addEventListener('pointerdown', e => {
    if (_tsvPop && !e.target.closest('.tsv-pop, .tsv-matrix td[data-key], .tsv-flt-btn, .tsv-flt-pop')) _tsvClosePop();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') _tsvClosePop(); });

function _tsvEditToggle() {
    return _tsvButton(_tsvEditing ? '✓ סיום עריכה' : '✏️ עריכה', () => {
        _tsvEditing = !_tsvEditing;
        _tsvPop = null;
        _tsvCustom = null;
        tsvRender();
    }, 'tsv-editbtn' + (_tsvEditing ? ' tsv-on' : ''));
}

function _tsvTraineeRole(key) {
    const i = _tsdTrainees.get(key);
    const st = i && _tsdStage(i);
    return st ? st.role : 'instructor';
}
// כל משמרות היום, כולל ממתינות — לבחירה ידנית
function _tsvAllSlots(date) {
    return _tsdPool(date, Object.assign({}, tsState().settings, { allowPendingShifts: true }));
}
function _tsvTaskName(id) {
    const d = (taskDefs || []).find(t => t.id === id);
    return d ? d.label : (id || '');
}
function _tsvSlotNote(s) {
    if (s.role === 'mentor') return 'חונך';
    return (s.trip ? (_TSV_CATS[s.cat] || 'אחר') : _tsvTaskName(s.task)) + (s.pending ? ', ממתינה' : '');
}
// רשומה חדשה או מעודכנת עם משמרת שנבחרה לחניך
function _tsvShiftRec(key, rec, start, end) {
    const i = _tsdTrainees.get(key);
    const st = i && _tsdStage(i);
    const base = rec ? Object.assign({}, rec) : {
        courseId: i.courseId, role: _tsvTraineeRole(key),
        stage: st ? (st.sub ? `${st.stage}-${st.sub}` : st.stage) : null
    };
    delete base.prev;
    delete base.restOverride;
    const overnight = end < start;
    return Object.assign(base, {
        start, end, overnight: overnight || null, own: true, src: 'manual',
        cat: _entryShiftCategory({ shift: 'custom', startTime: start, endTime: end })
    });
}
async function _tsvSaveRec(date, key, value) {
    const res = await tsWriteAssign(date, key, value).catch(e => ({ ok: false, reason: e.message }));
    if (!res.ok) showToast('❌ השמירה נכשלה', 'warning');
    tsvRender();
    tsdDecorate();
}

// value: "" = בלי משמרת משלו, "custom" = שעות מותאמות, אחרת "start|end"
async function _tsvSetShift(date, key, value) {
    const rec = (tsDay(date).a || {})[key];
    if (value === 'custom') { _tsvCustom = { date, key }; tsvRender(); return; }
    _tsvCustom = null;
    if (value) {
        const [start, end] = value.split('|');
        return _tsvSaveRec(date, key, _tsvShiftRec(key, rec, start, end));
    }
    if (!rec) { tsvRender(); return; }
    if (!rec.instr) return _tsvSaveRec(date, key, null);
    // יש מדריך: השעות חוזרות להיות של המשמרת שלו
    const slot = _tsvAllSlots(date).find(s => s.entryId === rec.entryId);
    if (!slot) { showToast(`ל${rec.instr} אין משמרת ביום זה — בחר משמרת אחרת או הסר את המדריך`, 'warning'); tsvRender(); return; }
    const next = Object.assign({}, rec, { start: slot.start, end: slot.end, cat: slot.cat, overnight: slot.overnight || null });
    delete next.own;
    delete next.locked;
    delete next.prev;
    return _tsvSaveRec(date, key, next);
}
function _tsvToggleLock(date, key) {
    const rec = (tsDay(date).a || {})[key];
    if (!rec) return;
    const next = Object.assign({}, rec);
    if (rec.locked) delete next.locked;
    else Object.assign(next, { locked: true, own: true });
    return _tsvSaveRec(date, key, next);
}
// value: "" = בלי מדריך, "name:<שם>" = מדריך בלי משמרת ביום זה, אחרת entryId
async function _tsvSetInstr(date, key, value) {
    const rec = (tsDay(date).a || {})[key];
    try {
        if (!value) { if (rec && rec.instr) await tsdRemove(date, key); }
        else {
            const slot = value.startsWith('name:') ? { instr: value.slice(5), role: 'instructor' }
                : _tsvAllSlots(date).find(s => s.entryId === value);
            if (!slot) showToast('השיבוץ השתנה — נסה שוב', 'warning');
            else if (await _tsdAssign(date, slot, key, !rec || rec.link !== false))
                showToast(`✅ ${_tsdName(key)} שובץ אצל ${slot.instr}`, 'success');
        }
    } catch (e) {
        console.warn('_tsvSetInstr:', e);
        showToast('❌ העדכון נכשל', 'warning');
    }
    tsvRender();
    tsdDecorate();
}

function _tsvOption(value, text, selected) {
    const o = _tsvEl('option', '', text);
    o.value = value;
    o.selected = !!selected;
    return o;
}
function _tsvShiftSelect(date, key, rec) {
    const sel = _tsvEl('select', 'tsv-pick');
    sel.setAttribute('aria-label', 'משמרת לחניך');
    const codes = tsShiftCodes(tsState().settings);
    const value = rec ? `${rec.start}|${rec.end}` : '';
    sel.appendChild(_tsvOption('', '— משמרת —', !rec));
    let found = false;
    Object.entries(codes).forEach(([code, c]) => {
        const v = `${c.start}|${c.end}`;
        const on = !found && !!rec && tsCodeFor(codes, rec.start, rec.end) === code;
        found = found || on;
        sel.appendChild(_tsvOption(on ? value : v, `${code} · \u2066${c.start}–${c.end}\u2069`, on));
    });
    if (rec && !found) sel.appendChild(_tsvOption(value, _tsvHours(rec), true));
    sel.appendChild(_tsvOption('custom', 'מותאם…', false));
    if (rec) _tsvPaint(sel, _tsvCatStyle(rec.cat));
    sel.onchange = () => _tsvSetShift(date, key, sel.value);
    return sel;
}
function _tsvInstrSelect(date, key, rec) {
    const sel = _tsvEl('select', 'tsv-pick');
    sel.setAttribute('aria-label', 'מדריך משובץ');
    const mentor = _tsvTraineeRole(key) === 'mentor';
    const slots = _tsvAllSlots(date).filter(s => (s.role === 'mentor') === mentor)
        .sort((a, b) => !!b.trip - !!a.trip || a.instr.localeCompare(b.instr, 'he') || a.start.localeCompare(b.start));
    const current = rec && rec.instr ? (slots.some(s => s.entryId === rec.entryId) ? rec.entryId : `name:${rec.instr}`) : '';
    sel.appendChild(_tsvOption('', mentor ? '— חונך —' : '— מדריך —', !current));
    slots.forEach(s => sel.appendChild(_tsvOption(s.entryId, `${s.instr} (${_tsvSlotNote(s)})`, s.entryId === current)));
    if (!mentor) {
        const busy = new Set(slots.map(s => s.instr));
        const rest = [...new Set(_tsmInstrNames())].filter(n => !busy.has(n));
        if (rest.length) {
            const group = document.createElement('optgroup');
            group.label = 'ללא משמרת ביום זה';
            rest.forEach(n => group.appendChild(_tsvOption(`name:${n}`, n, current === `name:${n}`)));
            sel.appendChild(group);
        }
    }
    if (current && ![...sel.options].some(o => o.value === current)) sel.appendChild(_tsvOption(current, rec.instr, true));
    sel.value = current;
    sel.onchange = () => _tsvSetInstr(date, key, sel.value);
    return sel;
}
function _tsvCustomForm(date, key, rec) {
    const box = _tsvEl('div', 'tsv-custom');
    const input = (label, value) => {
        const el = _tsvEl('input');
        el.type = 'time';
        el.value = value;
        el.setAttribute('aria-label', label);
        return el;
    };
    const from = input('שעת התחלה', rec ? rec.start : ''), to = input('שעת סיום', rec ? rec.end : '');
    box.append(from, _tsvEl('span', '', 'עד'), to,
        _tsvButton('שמור', () => {
            if (!from.value || !to.value || from.value === to.value) { showToast('מלא שעת התחלה ושעת סיום', 'warning'); return; }
            _tsvCustom = null;
            _tsvSaveRec(date, key, _tsvShiftRec(key, (tsDay(date).a || {})[key], from.value, to.value));
        }, 'tsv-btn tsv-save'),
        _tsvButton('ביטול', () => { _tsvCustom = null; tsvRender(); }, 'tsv-btn'));
    return box;
}

function _tsvLockButton(date, key, rec, label) {
    const lock = _tsvButton((rec.locked ? '🔒' : '🔓') + (label ? (rec.locked ? ' שחרר נעילה' : ' נעל משמרת') : ''),
        () => _tsvToggleLock(date, key), 'tsv-lock' + (rec.locked ? ' tsv-on' : ''));
    lock.title = rec.locked ? 'משמרת נעולה — לחיצה משחררת' : 'נעל משמרת: "הצע שיבוץ" לא ישנה את השעות';
    lock.setAttribute('aria-pressed', !!rec.locked);
    return lock;
}
function _tsvCustomOpen(date, key) { return !!_tsvCustom && _tsvCustom.date === date && _tsvCustom.key === key; }

// בתוך הלוח הרשימה הסגורה מציגה רק את העיקר; בפתיחה חוזר הטקסט המלא
function _tsvShortLabel(sel, text) {
    const o = sel.options[sel.selectedIndex];
    if (!o) return;
    const full = o.textContent;
    const set = t => () => { o.textContent = t; };
    sel.addEventListener('pointerdown', set(full));
    sel.addEventListener('focus', set(full));
    sel.addEventListener('blur', set(text));
    o.textContent = text;
}

// תא במצב עריכה
function _tsvEditCell(td, date, key, rec, ctx, warns, marks) {
    if (warns.length) td.classList.add('tsv-cell-warn');
    if (!_tsdTrainees.has(key)) { td.textContent = rec ? _tsvHours(rec) : '—'; return; }
    const unit = _tsvEl('div', 'tsv-unit' + (rec ? '' : ' tsv-blank') + (rec && rec.pending ? ' tsv-cell-pending' : ''));
    const line = _tsvEl('div', 'tsv-pickline');
    const shift = _tsvShiftSelect(date, key, rec);
    _tsvShortLabel(shift, rec ? _tsvHours(rec) : 'משמרת'); shift.style.background = ''; // הרקע על השורה; אחרת החץ נעלם
    line.appendChild(shift);
    if (rec) {
        _tsvPaint(line, _tsvCatStyle(rec.cat));
        line.appendChild(_tsvLockButton(date, key, rec));
    }
    unit.appendChild(line);
    if (_tsvCustomOpen(date, key)) unit.appendChild(_tsvCustomForm(date, key, rec));
    const instr = _tsvInstrSelect(date, key, rec);
    _tsvShortLabel(instr, rec && rec.instr ? rec.instr : (_tsvTraineeRole(key) === 'mentor' ? 'חונך' : 'מדריך'));
    if (!(rec && rec.instr)) instr.classList.add('tsv-noinstr');
    unit.appendChild(instr);
    td.appendChild(unit);
    const notes = [marks, ...warns.map(w => `⚠️ ${_tsdWarnText(w)}`)].filter(Boolean);
    if (notes.length) td.appendChild(_tsvEl('div', 'tsv-cellnote', notes.join(' · ')));
}

// תא במצב תצוגה: כרטיס בצבע המשמרת
function _tsvViewCell(td, key, rec, warns, marks) {
    if (!rec) td.appendChild(_tsvEl('div', 'tsv-add', '+'));
    else {
        const st = _tsvCatStyle(rec.cat);
        const card = _tsvEl('div', 'tsv-wcard' + (rec.pending ? ' tsv-cell-pending' : ''));
        card.style.background = st.bg;
        card.style.borderInlineStartColor = st.border;
        const top = _tsvEl('div', 'tsv-wtop');
        const hours = _tsvEl('b', '', _tsvHours(rec));
        hours.style.color = st.text;
        const icons = _tsvEl('span', '', rec.locked ? '🔒' : '');
        if (warns.length) icons.appendChild(_tsvEl('i', 'tsv-wdot', '!'));
        top.append(hours, icons);
        card.append(top, _tsvEl('div', 'tsv-wname' + (rec.instr ? '' : ' tsv-none-yet'),
            rec.instr ? `${rec.role === 'mentor' ? '🎓 ' : ''}${rec.instr}` : 'ללא מדריך'));
        td.appendChild(card);
    }
    if (marks) td.appendChild(_tsvEl('div', 'tsv-wmarks', marks));
}

// חלונית עריכה לתא אחד. ממוקמת ליד התא אחרי שהלוח בדף.
function _tsvPopover(box) {
    const { date, key } = _tsvPop;
    const rec = (tsDay(date).a || {})[key];
    const ctx = _tsdCtx(date);
    const warns = tsConflicts(date, tsDay(date).a || {}, ctx).filter(w => w.traineeKey === key);
    const pop = _tsvEl('div', 'tsv-pop');
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'עריכת שיבוץ');
    const head = _tsvEl('div', 'tsv-pophead');
    const close = _tsvButton('✕', _tsvClosePop, 'tsv-popclose');
    close.setAttribute('aria-label', 'סגור');
    head.append(_tsvEl('b', '', `${_tsdName(key)} · ${_tsvDayHead(date)}`), close);
    pop.append(head, _tsvEl('small', '', 'משמרת'), _tsvShiftSelect(date, key, rec));
    if (_tsvCustomOpen(date, key)) pop.appendChild(_tsvCustomForm(date, key, rec));
    pop.append(_tsvEl('small', '', 'מדריך'), _tsvInstrSelect(date, key, rec));
    if (rec && rec.pending) pop.appendChild(_tsvEl('div', 'tsv-popwarn', 'הצעה — ממתינה לאישור'));
    warns.forEach(w => pop.appendChild(_tsvEl('div', 'tsv-popwarn', `⚠️ ${_tsdWarnText(w)}`)));
    tsConstraintsOn(ctx.constraints, key, date, ctx.types)
        .forEach(c => pop.appendChild(_tsvEl('div', 'tsv-popnote', _tsvConstraintText(c, ctx.types))));
    const actions = _tsvEl('div', 'tsv-popactions');
    if (rec) actions.appendChild(_tsvLockButton(date, key, rec, true));
    actions.appendChild(_tsvButton('אילוץ ופרטים', () => { _tsvSel = { key, date }; _tsvPop = null; tsvRender(); }, 'tsv-btn'));
    if (rec) actions.appendChild(_tsvButton('הסר', async () => {
        const slotOnly = !rec.instr;
        if (slotOnly && !confirm(`להסיר את המשמרת של ${_tsdName(key)} ביום זה?`)) return;
        if (slotOnly) return _tsvSaveRec(date, key, null);
        await tsdRemove(date, key);
        tsvRender();
    }, 'tsv-btn tsv-remove-btn'));
    pop.appendChild(actions);
    box.appendChild(pop);
    requestAnimationFrame(() => {
        const td = box.querySelector(`td[data-key="${CSS.escape(key)}"][data-date="${date}"]`);
        if (!td) return;
        const b = box.getBoundingClientRect(), c = td.getBoundingClientRect();
        let left = c.left - b.left - pop.offsetWidth - 4;
        if (left < 0) left = c.right - b.left + 4;
        pop.style.left = `${Math.max(0, Math.min(left, b.width - pop.offsetWidth))}px`;
        pop.style.top = `${Math.max(0, c.top - b.top - 8)}px`;
        pop.style.visibility = 'visible';
        pop.scrollIntoView({ block: 'nearest' });
    });
}

// מי זמין בכל יום ומה המשימה שלו — לתצוגה בלבד
function _tsvAvailRow(body, dates, ctxByDate) {
    const tr = body.insertRow();
    tr.className = 'tsv-availrow';
    const head = tr.insertCell();
    head.className = 'tsv-name';
    head.textContent = 'מדריכים זמינים';
    const order = ['morning', 'evening', 'night', 'other'];
    dates.forEach(date => {
        const td = tr.insertCell();
        ctxByDate[date].pool.filter(s => s.role !== 'mentor')
            .sort((a, b) => order.indexOf(a.cat) - order.indexOf(b.cat) || a.start.localeCompare(b.start) || a.instr.localeCompare(b.instr, 'he'))
            .forEach(s => {
                const st = _tsvCatStyle(s.cat);
                const chip = _tsvEl('div', 'tsv-ins');
                chip.style.background = st.bg;
                chip.style.borderInlineStartColor = st.border;
                const name = _tsvEl('b', '', s.instr);
                name.style.color = st.text;
                const task = (_tsvTaskName(s.task) || _TSV_CATS[s.cat] || 'אחר') + (s.pending ? ' · ממתינה' : '');
                chip.append(name, _tsvEl('span', '', task));
                chip.title = `${_TSV_CATS[s.cat] || 'אחר'} ${_tsvHours(s)}`;
                td.appendChild(chip);
            });
        if (!td.childElementCount) td.textContent = '—';
    });
}
