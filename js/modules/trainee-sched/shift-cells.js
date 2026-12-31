// שיבוץ חניכים (#332) — עריכה ישירה בלוח השבועי: משמרת לחניך, נעילה ומדריך בכל תא,
// ושורת "מדריכים זמינים" לכל יום. כל הכתיבה עוברת דרך data.js ו-daily-ui.js.

let _tsvCustom = null;   // {date, key} — תא שבו פתוחות שעות מותאמות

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

function _tsvCell(td, date, key, rec, ctx, warns, marks) {
    if (rec && rec.pending) td.classList.add('tsv-cell-pending');
    if (warns.length) td.classList.add('tsv-cell-warn');
    if (!_tsdTrainees.has(key)) { td.textContent = rec ? _tsvHours(rec) : '—'; return; }
    const line = _tsvEl('div', 'tsv-pickline');
    line.appendChild(_tsvShiftSelect(date, key, rec));
    if (rec) {
        const lock = _tsvButton(rec.locked ? '🔒' : '🔓', () => _tsvToggleLock(date, key), 'tsv-lock' + (rec.locked ? ' tsv-on' : ''));
        lock.title = rec.locked ? 'משמרת נעולה — לחיצה משחררת' : 'נעל משמרת: "הצע שיבוץ" לא ישנה את השעות';
        lock.setAttribute('aria-pressed', !!rec.locked);
        line.appendChild(lock);
    }
    td.appendChild(line);
    if (_tsvCustom && _tsvCustom.date === date && _tsvCustom.key === key) td.appendChild(_tsvCustomForm(date, key, rec));
    td.appendChild(_tsvInstrSelect(date, key, rec));
    const notes = [rec && rec.pending ? 'הצעה' : '', marks, ...warns.map(w => `⚠️ ${_tsdWarnText(w)}`)].filter(Boolean);
    if (notes.length) td.appendChild(_tsvEl('div', 'tsv-cellnote', notes.join(' · ')));
}

// מי זמין בכל יום, בלי קשר למשימה — לתצוגה בלבד
function _tsvAvailRow(body, dates, ctxByDate) {
    const tr = body.insertRow();
    tr.className = 'tsv-availrow';
    const head = tr.insertCell();
    head.className = 'tsv-name';
    head.textContent = 'מדריכים זמינים';
    dates.forEach(date => {
        const td = tr.insertCell();
        ctxByDate[date].pool.filter(s => s.role !== 'mentor')
            .sort((a, b) => !!b.trip - !!a.trip || a.start.localeCompare(b.start) || a.instr.localeCompare(b.instr, 'he'))
            .forEach(s => td.appendChild(_tsvEl('div', '', `${s.instr} (${_tsvSlotNote(s)})`)));
        if (!td.childElementCount) td.textContent = '—';
    });
}
