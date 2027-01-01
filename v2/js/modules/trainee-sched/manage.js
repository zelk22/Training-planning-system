// שיבוץ חניכים (#311, שלב 7ב) — חלון אילוצים, הגדרות ומורשים.
// מורשה (מדריך) רואה אילוצים בלבד. כל הכתיבות עוברות דרך data.js.

let _tsmTab = 'constraints';
let _tsmEdit = null;      // מזהה האילוץ בעריכה
let _tsmPast = false;

const _TSM_CATS = { morning: 'בוקר', evening: 'ערב', night: 'לילה' };
const _TSM_BEHAVIORS = { unavailable: 'לא משבצים', withInstr: 'רק עם מדריך מסוים', inShift: 'רק במשמרת מסוימת', note: 'הערה בלבד' };
const _TSM_ERRORS = { demo: 'לא זמין במצב הדגמה', offline: 'אין חיבור', invalid: 'הפרטים או התאריכים אינם תקינים',
    overlap: 'חופף לאילוץ אחר של החניך', 'in-use': 'יש אילוצים פעילים מהסוג הזה' };

function tsmClose() { const m = document.getElementById('tsmModal'); if (m) m.remove(); _tsmEdit = null; }

async function tsmOpen() {
    if (!tsCanSchedule() || _tsBlocked()) return;
    _tsdEnsureSync(currentDate);
    await tsdLoadTrainees(true);
    tsmClose();
    const modal = _tsvEl('div', 'tsd-overlay');
    modal.id = 'tsmModal';
    modal.onclick = e => { if (e.target === modal) tsmClose(); };
    modal.appendChild(_tsvEl('div', 'tsd-modal tsm-modal'));
    document.body.appendChild(modal);
    _tsmRender();
}

function _tsmRender() {
    const box = document.querySelector('#tsmModal .tsm-modal');
    if (!box) return;
    const admin = currentRole === 'admin';
    if (!admin) _tsmTab = 'constraints';
    box.textContent = '';
    const head = _tsvEl('div', 'tsd-head');
    head.append(_tsvEl('b', '', '⚙️ שיבוץ חניכים'), _tsvButton('✕', tsmClose));
    box.appendChild(head);
    if (admin) {
        const tabs = _tsvEl('div', 'tsm-tabs');
        [['constraints', 'אילוצים'], ['settings', 'הגדרות'], ['managers', 'מורשים']].forEach(([id, label]) =>
            tabs.appendChild(_tsvButton(label, () => { _tsmTab = id; _tsmEdit = null; _tsmRender(); }, _tsmTab === id ? 'tsm-on' : '')));
        box.appendChild(tabs);
    }
    const body = _tsvEl('div', 'tsm-body');
    box.appendChild(body);
    ({ constraints: _tsmConstraints, settings: _tsmSettings, managers: _tsmManagers })[_tsmTab](body);
}

// ── עזרים ──
function _tsmField(label, input) {
    const l = _tsvEl('label', 'tsm-field');
    l.append(_tsvEl('span', '', label), input);
    return l;
}
function _tsmSelect(options, value) {
    const s = _tsvEl('select');
    options.forEach(([v, text]) => { const o = _tsvEl('option', '', text); o.value = v; s.appendChild(o); });
    if (value !== undefined && options.some(o => o[0] === value)) s.value = value;
    return s;
}
function _tsmInput(type, value) {
    const i = _tsvEl('input');
    i.type = type;
    if (type === 'checkbox') i.checked = !!value; else i.value = value === undefined ? '' : value;
    return i;
}
async function _tsmRun(promise, okText) {
    const res = await promise.catch(e => ({ ok: false, reason: e.message }));
    if (res.ok) showToast(okText, 'success');
    else showToast('❌ ' + (_TSM_ERRORS[res.reason] || 'השמירה נכשלה'), 'warning');
    tsvRefresh();
    tsdDecorate();
    return res.ok;
}
function _tsmInstrNames() {
    const all = (typeof _instrNames !== 'undefined' && _instrNames) || [];
    return all.filter(n => !(_hiddenInstrs && (_hiddenInstrs.has(n) || _hiddenInstrs.has(_msgKey(n)))));
}
function _tsmDate(d) { return d.split('-').reverse().join('/'); }
// סוגי אילוץ פעילים. current נשאר ברשימה גם אם נמחק (לעריכת אילוץ ישן).
function _tsmTypes(current) {
    return Object.entries(tsConstraintTypes(tsState().settings))
        .filter(([id, t]) => t && (!t.deleted || id === current));
}

// ── אילוצים ──
function _tsmConstraints(body) {
    const state = tsState();
    const all = state.constraints || {};
    const types = tsConstraintTypes(state.settings);
    const today = _localDateStr(new Date());
    const editing = _tsmEdit && all[_tsmEdit];
    const cur = editing || {};

    const form = _tsvEl('div', 'tsm-form');
    const trainees = [..._tsdTrainees.values()].filter(i => _tsdStage(i))
        .sort((a, b) => a.courseName.localeCompare(b.courseName, 'he') || a.t.name.localeCompare(b.t.name, 'he'));
    const trainee = _tsmSelect([['', 'בחר חניך']].concat(trainees.map(i => [i.key, `${i.t.name} · ${i.courseName}`])), cur.traineeKey);
    const type = _tsmSelect(_tsmTypes(cur.typeId).map(([id, t]) => [id, t.label]), cur.typeId);
    const from = _tsmInput('date', cur.from || today), to = _tsmInput('date', cur.to || today);
    from.onchange = () => { if (to.value < from.value) to.value = from.value; };
    const instr = _tsmSelect([['', 'בחר מדריך']].concat([...new Set(_tsmInstrNames().concat(cur.instr || []))].map(n => [n, n])), cur.instr);
    const cat = _tsmSelect(Object.entries(_TSM_CATS), cur.cat);
    const note = _tsmInput('text', cur.note || '');
    const instrField = _tsmField('מדריך', instr), catField = _tsmField('משמרת', cat);
    const behavior = () => (types[type.value] || {}).behavior;
    const sync = () => {
        instrField.style.display = behavior() === 'withInstr' ? '' : 'none';
        catField.style.display = behavior() === 'inShift' ? '' : 'none';
    };
    type.onchange = sync;
    sync();
    if (editing) {
        trainee.disabled = true;
        form.appendChild(_tsvEl('b', '', `עריכת ${_tsdName(cur.traineeKey)} (${_tsmDate(cur.from)}–${_tsmDate(cur.to)}). אפשר לצמצם את התאריכים ולשנות רק חלק.`));
    }
    form.append(_tsmField('חניך', trainee), _tsmField('סוג', type), _tsmField('מתאריך', from), _tsmField('עד תאריך', to),
                instrField, catField, _tsmField('הערה', note));

    const values = () => ({ typeId: type.value, instr: behavior() === 'withInstr' ? instr.value : '',
                            cat: behavior() === 'inShift' ? cat.value : '', note: note.value.trim() });
    const actions = _tsvEl('div', 'tsm-actions');
    const save = _tsvButton(editing ? '💾 שמור' : '➕ הוסף אילוץ', async () => {
        const v = values();
        const info = _tsdTrainees.get(trainee.value);
        if (!editing && !info) { showToast('בחר חניך', 'warning'); return; }
        if (behavior() === 'withInstr' && !v.instr) { showToast('בחר מדריך', 'warning'); return; }
        if (!from.value || !to.value) { showToast('בחר תאריכים', 'warning'); return; }
        save.disabled = true;
        const job = editing ? tsSplitConstraint(_tsmEdit, from.value, to.value, v)
            : tsAddConstraint(Object.assign({ traineeKey: trainee.value, courseId: info.courseId, from: from.value, to: to.value }, v));
        if (await _tsmRun(job, '✅ האילוץ נשמר')) { _tsmEdit = null; _tsmRender(); } else save.disabled = false;
    }, 'tsm-primary');
    actions.appendChild(save);
    if (editing) {
        actions.appendChild(_tsvButton('✂️ מחק את התאריכים האלה', async () => {
            if (!confirm(`למחוק את האילוץ בתאריכים ${_tsmDate(from.value)}–${_tsmDate(to.value)}?`)) return;
            if (await _tsmRun(tsSplitConstraint(_tsmEdit, from.value, to.value, null), '🗑️ נמחק')) { _tsmEdit = null; _tsmRender(); }
        }));
        actions.appendChild(_tsvButton('ביטול', () => { _tsmEdit = null; _tsmRender(); }));
    }
    form.appendChild(actions);
    body.appendChild(form);

    const pastBox = _tsmInput('checkbox', _tsmPast);
    pastBox.onchange = () => { _tsmPast = pastBox.checked; _tsmRender(); };
    const pastRow = _tsvEl('label', 'tsd-linkrow');
    pastRow.append(pastBox, _tsvEl('span', '', 'הצג גם אילוצים שהסתיימו'));
    body.appendChild(pastRow);

    const list = Object.entries(all).filter(([, c]) => c && (_tsmPast || c.to >= today))
        .sort((a, b) => a[1].from.localeCompare(b[1].from));
    if (!list.length) body.appendChild(_tsvEl('div', 'tsd-empty', 'אין אילוצים'));
    list.forEach(([id, c]) => {
        const row = _tsvEl('div', 'tsm-row');
        const text = _tsvEl('div', 'tsm-text');
        const extra = [c.instr, _TSM_CATS[c.cat], c.note].filter(Boolean).join(' · ');
        text.append(_tsvEl('b', '', _tsdName(c.traineeKey)),
            _tsvEl('span', '', `${(types[c.typeId] || {}).label || 'אילוץ'} · ${_tsmDate(c.from)}–${_tsmDate(c.to)}${extra ? ' · ' + extra : ''}`));
        row.append(text,
            _tsvButton('✏️', () => { _tsmEdit = id; _tsmRender(); }),
            _tsvButton('🗑️', async () => {
                if (!confirm(`למחוק את האילוץ של ${_tsdName(c.traineeKey)}?`)) return;
                if (await _tsmRun(tsDeleteConstraint(id), '🗑️ נמחק')) { if (_tsmEdit === id) _tsmEdit = null; _tsmRender(); }
            }));
        body.appendChild(row);
    });
}

// ── הגדרות (מנהל) ──
function _tsmSettings(body) {
    const cfg = tsSettings(tsState().settings);
    const rest = _tsmInput('number', cfg.restHours), days = _tsmInput('number', cfg.balanceWindowDays),
          max = _tsmInput('number', cfg.maxPerInstr);
    const balance = _tsmInput('checkbox', cfg.balance), pending = _tsmInput('checkbox', cfg.allowPendingShifts);
    const check = (label, box) => { const l = _tsvEl('label', 'tsd-linkrow'); l.append(box, _tsvEl('span', '', label)); return l; };
    const form = _tsvEl('div', 'tsm-form');
    form.append(_tsmField('שעות מנוחה מינימליות', rest), _tsmField('מקסימום חניכים למדריך במשמרת', max),
        check('איזון בוקר/ערב', balance), _tsmField('חלון האיזון (ימים)', days),
        check('לשבץ גם למשמרות שממתינות לאישור', pending));
    form.appendChild(_tsvButton('💾 שמור הגדרות', async () => {
        const patch = { restHours: Number(rest.value), maxPerInstr: Number(max.value), balanceWindowDays: Number(days.value),
                        balance: balance.checked, allowPendingShifts: pending.checked };
        if (!(patch.restHours >= 0 && patch.restHours <= 24 && patch.maxPerInstr >= 1 && patch.balanceWindowDays >= 1 && patch.balanceWindowDays <= 90)) {
            showToast('ערך לא תקין (מנוחה 0–24, חניכים 1 ומעלה, חלון 1–90)', 'warning');
            return;
        }
        if (await _tsmRun(tsSaveSettings(patch), '✅ ההגדרות נשמרו')) _tsmRender();
    }, 'tsm-primary'));
    body.appendChild(form);

    _tsmCodes(body);

    body.appendChild(_tsvEl('b', '', 'סוגי אילוצים'));
    const typeRow = (id, t) => {
        const row = _tsvEl('div', 'tsm-row');
        const label = _tsmInput('text', t ? t.label : '');
        label.placeholder = 'שם סוג חדש';
        const beh = _tsmSelect(Object.entries(_TSM_BEHAVIORS), t ? t.behavior : 'unavailable');
        if (t) beh.disabled = true;   // שינוי התנהגות היה משנה אילוצים קיימים
        row.append(label, beh, _tsvButton(t ? '💾' : '➕', async () => {
            if (!label.value.trim()) { showToast('כתוב שם לסוג', 'warning'); return; }
            const typeId = id || 'c' + Date.now();
            if (await _tsmRun(tsSaveConstraintType(typeId, { label: label.value.trim(), behavior: beh.value }), '✅ נשמר')) _tsmRender();
        }));
        if (t) row.appendChild(_tsvButton('🗑️', async () => {
            if (!confirm(`למחוק את סוג האילוץ "${t.label}"?`)) return;
            if (await _tsmRun(tsSaveConstraintType(id, null), '🗑️ נמחק')) _tsmRender();
        }));
        body.appendChild(row);
    };
    _tsmTypes().forEach(([id, t]) => typeRow(id, t));
    typeRow(null, null);
}

// ── קודי סידור (מנהל) ──
function _tsmCodes(body) {
    body.appendChild(_tsvEl('b', '', 'קודי סידור (לדף החניכים)'));
    const list = _tsvEl('div', 'tsm-body');
    const rows = [];
    const addRow = (code, c) => {
        const row = _tsvEl('div', 'tsm-row tsm-code');
        const name = _tsmInput('text', code), start = _tsmInput('text', c.start), end = _tsmInput('text', c.end),
              color = _tsmInput('color', c.color);
        name.placeholder = 'קוד';
        name.classList.add('tsm-codename');
        // שדה טקסט ולא time: בדפדפן בפורמט 12 שעות השעה נחתכת.
        [[start, 'התחלה'], [end, 'סיום']].forEach(([i, ph]) => { i.placeholder = ph; i.dir = 'ltr'; i.inputMode = 'numeric'; });
        const rec = { name, start, end, color };
        rows.push(rec);
        row.append(name, start, end, color, _tsvButton('🗑️', () => { rows.splice(rows.indexOf(rec), 1); row.remove(); }));
        list.appendChild(row);
    };
    Object.entries(tsShiftCodes(tsState().settings)).sort((a, b) => a[0].localeCompare(b[0], 'he', { numeric: true }))
        .forEach(([code, c]) => addRow(code, c));
    const actions = _tsvEl('div', 'tsm-actions');
    actions.append(_tsvButton('➕ קוד', () => addRow('', { start: '', end: '', color: '#ffff4d' })),
        _tsvButton('💾 שמור קודים', async () => {
            const codes = {};
            for (const r of rows) {
                const k = r.name.value.trim();
                const hm = v => { const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v.trim()); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };
                const start = hm(r.start.value), end = hm(r.end.value);
                if (!_tsIsKey(k) || codes[k] || !start || !end) {
                    showToast('לכל קוד צריך שם ייחודי (בלי . / # $ [ ]) ושעות בצורה 06:00', 'warning');
                    return;
                }
                codes[k] = { start, end, color: r.color.value };
            }
            if (!rows.length) { showToast('צריך לפחות קוד אחד', 'warning'); return; }
            if (await _tsmRun(tsSaveSettings({ codes }), '✅ הקודים נשמרו')) _tsmRender();
        }));
    body.append(list, actions);
}

// ── מורשים (מנהל) ──
function _tsmManagers(body) {
    const managers = tsState().managers || {};
    body.appendChild(_tsvEl('div', 'tsv-note', 'מדריך מורשה יכול לשבץ חניכים ולנהל אילוצים. הגדרות ומורשים נשארים אצל המנהל.'));
    const names = [...new Set(_tsmInstrNames().concat(Object.values(managers).map(m => m && m.name).filter(Boolean)))];
    if (!names.length) body.appendChild(_tsvEl('div', 'tsd-empty', 'אין מדריכים ברשימה'));
    names.forEach(name => {
        const box = _tsmInput('checkbox', !!managers[_msgKey(name)]);
        box.onchange = async () => {
            box.disabled = true;
            await _tsmRun(tsSetManager(name, box.checked), box.checked ? `✅ ${name} מורשה` : `${name} הוסר`);
            _tsmRender();
        };
        const row = _tsvEl('label', 'tsd-linkrow');
        row.append(box, _tsvEl('span', '', name));
        body.appendChild(row);
    });
}
