// שיבוץ חניכים — מבטי התצוגה (#313), לפי הפרוטוטייפ: יומי = טבלה לפי משמרת ← מדריך,
// שבועי/חודשי = טבלת חניך × יום. כולל פרטי תא, ייצוא Excel והדפסה.

let _tsvSel = null;      // {key, date} — התא שנבחר בטבלה
let _tsvScroll = null;   // {range, left} — מיקום הגלילה האופקית

const _TSV_CATS = { morning: 'בוקר', evening: 'ערב', night: 'לילה', other: 'אחר' };
const _TSV_ICONS = { unavailable: '🔒', withInstr: '📌', inShift: '🌗', note: '📝' };
const _TSV_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const _TSV_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const _TSV_DAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function _tsvDayHead(date, short) {
    const [y, m, d] = date.split('-').map(Number);
    return `${(short ? _TSV_DAYS_SHORT : _TSV_DAYS)[new Date(y, m - 1, d).getDay()]} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}
// טווח שעות נשאר משמאל לימין גם בתוך טקסט עברי
function _tsvHours(r) { return _tsdFlexHours(r.entryId) ? 'שעות מותאמות' : `\u2066${r.start}–${r.end}\u2069`; }
function _tsvCatStyle(cat) { return _catStyleMap()[cat] || _catStyleMap().other; }
function _tsvPaint(el, st) { el.style.background = st.bg; el.style.borderColor = st.border; el.style.color = st.text; }
function _tsvCourseName(key) {
    const i = _tsdTrainees.get(key);
    return i ? i.courseName : '';
}
function _tsvStageText(key) {
    const i = _tsdTrainees.get(key);
    return i ? _tsdStageLabel(_tsdStage(i)) : '';
}
// חניכים מקורס שבוטל בבחירה עדיין מוצגים (מעומעמים) אם הם משובצים
function _tsvSelectedCourse(key) {
    const i = _tsdTrainees.get(key);
    return !i || !_tsvOffSet().has(i.courseId);
}
function _tsvByName(a, b) {
    return _tsvCourseName(a).localeCompare(_tsvCourseName(b), 'he') || _tsdName(a).localeCompare(_tsdName(b), 'he');
}

// ── הצעות שממתינות לאישור (#314) ──
function _tsvPendingCount() {
    const today = _localDateStr(new Date());
    return _tsvRange().filter(d => d >= today)
        .reduce((n, d) => n + Object.values(tsDay(d).a || {}).filter(r => r.pending).length, 0);
}
// קריאה טרייה מהשרת: [{date, keys, a}] של ההצעות מהיום והלאה
async function _tsvPendingPlan(dates, match) {
    const today = _localDateStr(new Date());
    const plan = [];
    for (const date of dates.filter(d => d >= today)) {
        const a = (await _tsRead(`${traineeSchedDayPath(date)}/a`)) || {};
        const keys = Object.keys(a).filter(k => a[k] && a[k].pending && (!match || match(a[k])));
        if (keys.length) plan.push({ date, keys, a });
    }
    return plan;
}
// אישור: שיוך לנסיעות, סימון כמאושר ופרסום. קודם השיוך — אם נכשל, ההצעה נשארת וניתן לנסות שוב.
async function tsvApprove() {
    if (_tsvBusy || !tsCanSchedule()) return;
    _tsvBusy = true;
    tsvRender();
    let done = 0, linked = 0, skipped = 0;
    try {
        const plan = await _tsvPendingPlan(_tsvRange());
        const total = plan.reduce((n, p) => n + p.keys.length, 0);
        const warns = plan.reduce((n, p) => n + tsConflicts(p.date, p.a, _tsdCtx(p.date)).filter(w => p.keys.includes(w.traineeKey)).length, 0);
        if (!total) showToast('אין הצעות שממתינות לאישור', 'warning');
        else if (confirm(`לאשר ${total} שיבוצים מוצעים ${plan.length === 1 ? 'ביום אחד' : `ב-${plan.length} ימים`} (כולל קורסים שאינם מסומנים)?\nהחניכים ישויכו לנסיעות המדריכים והשיבוץ יפורסם.${warns ? `\n⚠️ יש ${warns} התרעות (אילוץ / מנוחה / שינוי משמרת).` : ''}`)) {
            await tsdLoadTrainees(true);
            for (const p of plan) {
                const pool = new Set(_tsdPool(p.date).map(s => s.entryId));
                const changes = {};
                p.keys.forEach(k => {
                    if (!pool.has(p.a[k].entryId)) { skipped++; return; }   // המשמרת כבר לא מאושרת
                    changes[k] = Object.assign({}, p.a[k], { pending: null });
                });
                if (!Object.keys(changes).length) continue;
                linked += await _tsvLinkDay(p.date, Object.fromEntries(Object.entries(changes).filter(([, r]) => r.link !== false)));
                const res = await tsWriteDay(p.date, changes);
                if (!res.ok) throw new Error(res.reason);
                done += Object.keys(changes).length;
                const pub = await tsPublish([p.date]);
                if (!pub.ok) throw new Error(pub.reason);
            }
            showToast(`✅ אושרו ${done} שיבוצים${linked ? ` · עודכנו ${linked} נסיעות` : ''}${skipped ? ` · ${skipped} לא אושרו (המשמרת אינה מאושרת)` : ''}`,
                      skipped ? 'warning' : 'success');
        }
    } catch (e) {
        console.warn('tsvApprove:', e);
        showToast('❌ האישור נכשל' + (done ? ` (אושרו ${done})` : ''), 'warning');
    }
    _tsvBusy = false;
    tsvRender();
    tsdDecorate();
}

// ── מצב פרסום ליום ופרסום הטווח המוצג (7ג) ──
const _TSV_PUB = {
    published: ['✓ פורסם', 'שינוי ידני ביום זה מתעדכן מייד'],
    changed:   ['● שינויים לא פורסמו', 'יש שינויים שהחניכים עוד לא רואים'],
    draft:     ['● לא פורסם', 'החניכים לא רואים את היום הזה']
};
function _tsvDayStatus(date) {
    const day = tsDay(date), meta = day.meta || {};
    if (meta.pubAt) return meta.dirty ? 'changed' : 'published';
    return Object.values(day.a || {}).some(r => !r.pending) ? 'draft' : '';
}
function _tsvPubBadge(date) {
    const st = _tsvDayStatus(date);
    if (!st) return null;
    const el = _tsvEl('span', `tsv-pub tsv-pub-${st}`, _TSV_PUB[st][0]);
    el.title = _TSV_PUB[st][1];
    return el;
}
function _tsvToPublish() { return _tsvRange().filter(d => ['draft', 'changed'].includes(_tsvDayStatus(d))); }
async function tsvPublishRange() {
    if (_tsvBusy || !tsCanSchedule()) return;
    const dates = _tsvToPublish();
    if (!dates.length) return;
    const what = dates.length === 1 ? _tsvDayName(dates[0]) : `${dates.length} ימים`;
    if (!confirm(`לפרסם לחניכים את השיבוץ של ${what} (כל הקורסים)?\nהצעות שלא אושרו לא מתפרסמות. אחרי הפרסום, שינוי ידני בימים האלה מתעדכן מייד.`)) return;
    _tsvBusy = true;
    tsvRender();
    const res = await tsPublish(dates).catch(e => ({ ok: false, reason: e.message }));
    _tsvBusy = false;
    if (res.ok) showToast(res.published === 1 ? '📤 פורסם יום אחד' : `📤 פורסמו ${res.published} ימים`, 'success');
    else { console.warn('tsvPublishRange:', res.reason); showToast('❌ הפרסום נכשל', 'warning'); }
    tsvRender();
    tsdDecorate();
}

// ── שינוי שיבוץ מהרשימה הנפתחת ──
async function _tsvChange(date, key, entryId) {
    const rec = (tsDay(date).a || {})[key];
    if (!entryId) await tsdRemove(date, key);
    else {
        const slot = _tsdPool(date).find(s => s.entryId === entryId);
        if (!slot) showToast('השיבוץ השתנה — נסה שוב', 'warning');
        else if (await _tsdAssign(date, slot, key, !rec || rec.link !== false)) showToast(`✅ ${_tsdName(key)} שובץ אצל ${slot.instr}`, 'success');
        tsdDecorate();
    }
    tsvRender();
}
function _tsvSlotSelect(date, key, rec, pool) {
    const info = _tsdTrainees.get(key);
    const st = info && _tsdStage(info);
    const role = rec ? (rec.role || 'instructor') : (st && st.role);
    const sel = _tsvEl('select', 'tsv-select');
    sel.add(new Option('— לא משובץ —', ''));
    const slots = pool.filter(s => (s.role || 'instructor') === role);
    slots.forEach(s => sel.add(new Option(`${s.role === 'mentor' ? '🎓 ' : ''}${s.instr} (${_TSV_CATS[s.cat] || ''} ${_tsvHours(s)})`, s.entryId)));
    if (rec && !slots.some(s => s.entryId === rec.entryId)) {
        const o = new Option(`⚠️ ${rec.instr} (${_tsvHours(rec)})`, rec.entryId);
        o.disabled = true;
        sel.add(o);
    }
    sel.value = rec ? rec.entryId : '';
    if (!info) sel.disabled = true;
    sel.onchange = () => { sel.disabled = true; _tsvChange(date, key, sel.value); };
    return sel;
}

// ── עומס לפי מדריך: לחיצה קופצת לחניכים שלו ──
function _tsvInstrStrip(pool, assigns, over) {
    const strip = _tsvEl('div', 'tsv-instrs');
    const order = Object.keys(_TSV_CATS);
    const rank = s => (order.indexOf(s.cat) + 1) || order.length;
    [...pool].sort((a, b) => rank(a) - rank(b) || (a.role === 'mentor') - (b.role === 'mentor') || a.start.localeCompare(b.start) || a.instr.localeCompare(b.instr, 'he'))
        .forEach(slot => {
            const n = Object.values(assigns).filter(r => r.entryId === slot.entryId).length;
            const chip = _tsvButton(`${slot.role === 'mentor' ? '🎓 ' : ''}${slot.instr}${pool.filter(s => s.instr === slot.instr).length > 1 ? ` (${_TSV_CATS[slot.cat] || 'אחר'})` : ''} · ${n}${over[slot.entryId] ? ' ⚠️' : ''}`, () => {
                const head = [...document.querySelectorAll('#trainee-sched-view td.tsv-slot')].find(td => td.dataset.entry === slot.entryId);
                if (head) head.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, 'tsv-instr');
            _tsvPaint(chip, _tsvCatStyle(slot.cat));
            chip.title = `${_TSV_CATS[slot.cat] || 'אחר'} ${_tsvHours(slot)} — ${n} חניכים`;
            strip.appendChild(chip);
        });
    return strip;
}

// ── איפוס יום: מסיר את כל השיבוצים של היום, גם ידניים ──
async function tsvResetDay() {
    if (_tsvBusy || !tsCanSchedule()) return;
    const date = _tsvDate;
    if (date < _localDateStr(new Date())) return;
    _tsvBusy = true;
    tsvRender();
    let done = false;
    try {
        const a = (await _tsRead(`${traineeSchedDayPath(date)}/a`)) || {};
        const keys = Object.keys(a).filter(k => a[k]);
        if (!keys.length) showToast('אין שיבוצים ביום זה', 'warning');
        else if (confirm(`לאפס את ${_tsvDayHead(date)}?\nיוסרו כל ${keys.length} השיבוצים, כולל ידניים וכולל קורסים שאינם מסומנים, ושיוכם לנסיעות של המדריך שאליו שובצו. אין ביטול.`)) {
            await tsdLoadTrainees();
            const links = [];   // מאתרים את הנסיעות לפני המחיקה, כמו ב-✕
            for (const key of keys) {
                const info = _tsdTrainees.get(key);
                if (!info) continue;
                const mine = (await _tsdRecTrips(date, a[key])).filter(t => (t.assignedTrainees || []).map(String).includes(info.id));
                if (mine.length) links.push({ id: info.id, trips: mine.map(t => String(t.id)) });
            }
            const res = await tsWriteDay(date, Object.fromEntries(keys.map(k => [k, null])));
            if (!res.ok) throw new Error(res.reason);
            done = true;
            const list = await _tsdTripsOn(date);
            for (const l of links) await _tsdLink(date, list.filter(t => l.trips.includes(String(t.id))), l.id, false);
            showToast(`🗑️ הוסרו ${keys.length} שיבוצים`, 'success');
        }
    } catch (e) {
        console.warn('tsvResetDay:', e);
        showToast(done ? '❌ השיבוצים נמחקו, אך עדכון הנסיעות נכשל' : '❌ האיפוס נכשל', 'warning');
    }
    _tsvBusy = false;
    tsvRender();
    tsdDecorate();
}

// ── מבט יומי ──
function _tsvDayView(date, trainees) {
    const assigns = tsDay(date).a || {};
    const ctx = _tsdCtx(date);
    const warns = {};
    tsConflicts(date, assigns, ctx).forEach(w => (warns[w.traineeKey] || (warns[w.traineeKey] = [])).push(w));
    const missing = trainees.filter(t => !assigns[t.key]);
    const trial = tsSuggestDay(_tsvInput(date, trainees));
    const reasons = {};
    trial.unassigned.forEach(u => { reasons[u.key] = _TSV_REASONS[u.reason]; });
    const over = tsOverloaded(assigns, ctx.settings);

    const box = _tsvEl('div', 'tsv-dayview');
    const sum = _tsvEl('div', 'tsv-summary');
    [[trainees.length - missing.length, 'משובצים'], [missing.length, 'לא משובצים'], [ctx.pool.length, 'משמרות מאושרות']].forEach(([n, label]) => {
        const card = _tsvEl('div', 'tsv-stat');
        card.append(_tsvEl('b', '', String(n)), _tsvEl('span', '', label));
        sum.appendChild(card);
    });
    const pubBadge = _tsvPubBadge(date);
    if (pubBadge) sum.appendChild(pubBadge);
    if (ctx.pool.length) sum.appendChild(_tsvInstrStrip(ctx.pool, assigns, over));
    box.appendChild(sum);
    const table = _tsvEl('table', 'tsv-table');
    const body = table.createTBody();
    const fullRow = (cls, text, st) => {
        const td = body.insertRow().insertCell();
        td.colSpan = 4;
        td.className = cls;
        td.textContent = text;
        if (st) st(td);
        return td;
    };
    const colRow = () => {
        const tr = body.insertRow();
        tr.className = 'tsv-cols';
        ['חניך', 'קורס', 'שלב נוכחי', 'מדריך משובץ'].forEach(t => { tr.insertCell().textContent = t; });
    };
    const traineeRow = (key, rec) => {
        const tr = body.insertRow();
        tr.className = 'tsv-trainee' + (_tsvSelectedCourse(key) ? '' : ' tsv-other');
        tr.dataset.key = key;
        const name = tr.insertCell();
        name.appendChild(_tsvEl('span', '', _tsdName(key)));
        if (rec && rec.pending) name.appendChild(_tsvEl('span', 'tsv-mark tsv-proposed', 'הצעה'));
        tsConstraintsOn(ctx.constraints, key, date, ctx.types).forEach(c => {
            const label = (ctx.types[c.typeId] || {}).label || 'אילוץ';
            name.appendChild(_tsvEl('span', 'tsv-mark', `${_TSV_ICONS[c.behavior] || '📝'} ${label}`));
        });
        (warns[key] || []).forEach(w => name.appendChild(_tsvEl('span', 'tsv-mark tsv-bad', `⚠️ ${_tsdWarnText(w)}`)));
        if (!rec && reasons[key]) name.appendChild(_tsvEl('span', 'tsv-mark', reasons[key]));
        const course = tr.insertCell();
        if (_tsvCourseName(key)) course.appendChild(_tsvEl('span', 'tsv-badge', _tsvCourseName(key)));
        tr.insertCell().textContent = _tsvStageText(key);
        tr.insertCell().appendChild(_tsvSlotSelect(date, key, rec, ctx.pool));
    };

    const shown = new Set();
    ['morning', 'evening', 'night', 'other'].forEach(cat => {
        const slots = ctx.pool.filter(s => (_TSV_CATS[s.cat] ? s.cat : 'other') === cat)
            .sort((a, b) => (a.role === 'mentor') - (b.role === 'mentor') || a.start.localeCompare(b.start) || a.instr.localeCompare(b.instr, 'he'));
        if (!slots.length) return;
        const st = _tsvCatStyle(cat);
        const ids = new Set(slots.map(s => s.entryId));
        const n = Object.values(assigns).filter(r => ids.has(r.entryId)).length;
        fullRow('tsv-cat', `${_TSV_CATS[cat]} — ${n} חניכים`, td => { td.style.background = st.border; td.style.color = '#1c2b38'; });
        slots.forEach(slot => {
            const keys = Object.keys(assigns).filter(k => assigns[k].entryId === slot.entryId).sort(_tsvByName);
            const head = fullRow('tsv-slot', '', td => { _tsvPaint(td, st); td.dataset.entry = slot.entryId; });
            const line = _tsvEl('div', 'tsv-slotline');
            line.appendChild(_tsvEl('b', '', `${slot.role === 'mentor' ? '🎓 חונך' : 'מדריך'}: ${slot.instr} · ${_tsvHours(slot)}`));
            line.appendChild(_tsvEl('span', '', `${keys.length} חניכים`));
            if (over[slot.entryId]) line.appendChild(_tsdOverChip(over[slot.entryId]));
            line.appendChild(_tsvButton('➕ חניך', () => tsdOpenPicker(date, slot.entryId), 'tsd-add'));
            head.appendChild(line);
            if (keys.length) colRow();
            keys.forEach(k => { shown.add(k); traineeRow(k, assigns[k]); });
        });
    });
    const orphans = Object.keys(assigns).filter(k => !shown.has(k)).sort(_tsvByName);
    if (orphans.length) {
        fullRow('tsv-cat tsv-none', '⚠️ המשמרת נמחקה או אינה מאושרת');
        colRow();
        orphans.forEach(k => traineeRow(k, assigns[k]));
    }
    if (missing.length) {
        fullRow('tsv-cat tsv-none', `לא משובץ — ${missing.length} חניכים`);
        colRow();
        missing.map(t => t.key).sort(_tsvByName).forEach(k => traineeRow(k, null));
    }
    if (!ctx.pool.length && !orphans.length) box.appendChild(_tsvEl('div', 'tsd-empty', 'אין משמרות מאושרות ביום זה'));
    box.appendChild(table);
    return box;
}

// ── מבט שבועי / חודשי ──
// מקרא הסמלים. סוגי אילוץ שהוגדרו בהגדרות מקבלים את הסמל לפי אופן ההשפעה שלהם.
function _tsvLegend() {
    const box = _tsvEl('div', 'tsv-legend');
    box.appendChild(_tsvEl('b', '', 'מקרא:'));
    [['🔒', 'לא זמין'], ['📌', 'רק עם מדריך מסוים'], ['🌗', 'רק במשמרת מסוימת'], ['📝', 'הערה'],
     ['🎓', 'אצל חונך'], ['⚠️', 'התנגשות (אילוץ / מנוחה / שינוי משמרת)']].forEach(([icon, label]) =>
        box.appendChild(_tsvEl('span', '', `${icon} ${label}`)));
    const proposed = _tsvEl('span', '');
    proposed.append(_tsvEl('i', 'tsv-shift tsv-pending', ''), ' הצעה שטרם אושרה');
    box.appendChild(proposed);
    return box;
}
// טקסט הריחוף של אילוץ: סוג, מדריך / משמרת והערה
function _tsvConstraintText(c, types) {
    return [`${_TSV_ICONS[c.behavior] || '📝'} ${(types[c.typeId] || {}).label || 'אילוץ'}`, c.instr, _TSV_CATS[c.cat], c.note]
        .filter(Boolean).join(' · ');
}
function _tsvMatrixKeys(dates, trainees) {
    const keys = new Set(trainees.map(t => t.key));
    dates.forEach(d => Object.keys(tsDay(d).a || {}).forEach(k => { if (_tsvSelectedCourse(k)) keys.add(k); }));
    return [...keys].sort(_tsvByName);
}
function _tsvGoDay(date) { _tsvDate = date; _tsvMode = 'day'; _tsvSel = null; tsvRender(); }

function _tsvMatrixView(dates, trainees) {
    const box = _tsvEl('div', 'tsv-matrixview');
    const keys = _tsvMatrixKeys(dates, trainees);
    if (!keys.length) { box.appendChild(_tsvEl('div', 'tsd-empty', 'אין חניכים בקורסים שנבחרו')); return box; }
    box.appendChild(_tsvEl('div', 'tsv-hint', 'לחיצה על תא — פרטים ואילוץ מהיר. לחיצה על כותרת יום — מעבר למבט היומי.'));
    box.appendChild(_tsvLegend());
    const wrap = _tsvEl('div', 'tsv-scroll');
    const table = _tsvEl('table', 'tsv-matrix');
    const today = _localDateStr(new Date());
    const head = table.createTHead().insertRow();
    head.appendChild(_tsvEl('th', 'tsv-name', 'חניך'));
    const warnByDate = {}, ctxByDate = {};
    dates.forEach(date => {
        const th = _tsvEl('th', date === today ? 'tsv-today' : '');
        th.appendChild(_tsvButton(_tsvDayHead(date, _tsvMode === 'month') + (date === today ? ' (היום)' : ''), () => _tsvGoDay(date), 'tsv-headbtn'));
        const badge = _tsvPubBadge(date);
        if (badge) th.appendChild(badge);
        head.appendChild(th);
        const ctx = ctxByDate[date] = _tsdCtx(date);
        const w = warnByDate[date] = {};
        tsConflicts(date, tsDay(date).a || {}, ctx).forEach(x => (w[x.traineeKey] || (w[x.traineeKey] = [])).push(x));
    });
    const body = table.createTBody();
    keys.forEach(key => {
        const tr = body.insertRow();
        const name = tr.insertCell();
        name.className = 'tsv-name';
        name.textContent = _tsdName(key);
        name.title = _tsvCourseName(key);
        dates.forEach(date => {
            const rec = (tsDay(date).a || {})[key];
            const ctx = ctxByDate[date];
            const active = tsConstraintsOn(ctx.constraints, key, date, ctx.types);
            const marks = [...new Set(active.map(c => _TSV_ICONS[c.behavior] || '📝'))].join('');
            const warns = warnByDate[date][key] || [];
            const td = tr.insertCell();
            td.dataset.key = key;
            td.dataset.date = date;
            if (_tsvSel && _tsvSel.key === key && _tsvSel.date === date) td.className = 'tsv-picked';
            td.title = active.map(c => _tsvConstraintText(c, ctx.types))
                .concat(warns.map(w => `⚠️ ${_tsdWarnText(w)}`), rec && rec.role === 'mentor' ? [`🎓 אצל חונך: ${rec.instr}`] : []).join('\n');
            let chip;
            if (rec) {
                chip = _tsvEl('span', 'tsv-shift', `${warns.length ? '⚠️ ' : ''}${rec.role === 'mentor' ? '🎓 ' : ''}${_TSV_CATS[rec.cat] || 'אחר'} ${_tsvHours(rec)}${marks ? ' ' + marks : ''}`);
                _tsvPaint(chip, _tsvCatStyle(rec.cat));
                if (rec.pending) { chip.classList.add('tsv-pending'); td.title = ['הצעה — ממתינה לאישור', td.title].filter(Boolean).join('\n'); }
            } else chip = _tsvEl('span', marks ? 'tsv-shift' : 'tsv-empty', marks || '—');
            td.appendChild(chip);
            td.onclick = () => { _tsvSel = { key, date }; tsvRender(); };
        });
    });
    wrap.appendChild(table);
    box.appendChild(wrap);
    if (_tsvSel && keys.includes(_tsvSel.key) && dates.includes(_tsvSel.date)) box.appendChild(_tsvDetail(_tsvSel.key, _tsvSel.date));
    return box;
}

// פרטי תא + אילוץ מהיר
function _tsvDetail(key, date) {
    const ctx = _tsdCtx(date);
    const rec = (tsDay(date).a || {})[key];
    const info = _tsdTrainees.get(key);
    const panel = _tsvEl('div', 'tsv-detail');
    const head = _tsvEl('div', 'tsv-slotline');
    head.append(_tsvEl('b', '', `${_tsdName(key)} · ${_tsvDayHead(date)}`),
        _tsvButton('📅 למבט היומי', () => _tsvGoDay(date), 'tsv-btn'),
        _tsvButton('✕ סגור', () => { _tsvSel = null; tsvRender(); }, 'tsv-btn'));
    panel.appendChild(head);
    panel.appendChild(_tsvEl('div', '', rec
        ? `${rec.role === 'mentor' ? 'חונך' : 'מדריך'}: ${rec.instr} · ${_TSV_CATS[rec.cat] || 'אחר'} ${_tsvHours(rec)}${rec.pending ? ' · הצעה, ממתינה לאישור' : ''}`
        : 'לא משובץ ביום זה'));

    tsConstraintsOn(ctx.constraints, key, date, ctx.types).forEach(c => {
        const row = _tsvEl('div', 'tsv-slotline');
        const extra = [c.instr, _TSV_CATS[c.cat], c.note].filter(Boolean).join(' · ');
        row.append(_tsvEl('span', '', `${_TSV_ICONS[c.behavior] || '📝'} ${(ctx.types[c.typeId] || {}).label || 'אילוץ'} ${_tsmDate(c.from)}–${_tsmDate(c.to)}${extra ? ' · ' + extra : ''}`),
            _tsvButton('✏️ ערוך', async () => { await tsmOpen(); _tsmTab = 'constraints'; _tsmEdit = c.id; _tsmRender(); }, 'tsv-btn'),
            _tsvButton('🗑️ מחק', async () => {
                if (!confirm(`למחוק את האילוץ של ${_tsdName(key)} (כל התאריכים ${_tsmDate(c.from)}–${_tsmDate(c.to)})?`)) return;
                await _tsmRun(tsDeleteConstraint(c.id), '🗑️ נמחק');
                tsvRender();
            }, 'tsv-btn'));
        panel.appendChild(row);
    });
    if (!info) return panel;

    const types = ctx.types;
    const form = _tsvEl('div', 'tsv-quick');
    const type = _tsmSelect(_tsmTypes().map(([id, t]) => [id, t.label]));
    const to = _tsmInput('date', date);
    to.min = date;
    const instr = _tsmSelect([['', 'בחר מדריך']].concat([...new Set(_tsmInstrNames())].map(n => [n, n])), rec ? rec.instr : '');
    const cat = _tsmSelect(Object.entries(_TSM_CATS));
    const note = _tsmInput('text', '');
    const instrField = _tsmField('מדריך', instr), catField = _tsmField('משמרת', cat);
    const behavior = () => (types[type.value] || {}).behavior;
    const sync = () => {
        instrField.style.display = behavior() === 'withInstr' ? '' : 'none';
        catField.style.display = behavior() === 'inShift' ? '' : 'none';
    };
    type.onchange = sync;
    sync();
    const save = _tsvButton('➕ הוסף אילוץ', async () => {
        if (behavior() === 'withInstr' && !instr.value) { showToast('בחר מדריך', 'warning'); return; }
        save.disabled = true;
        await _tsmRun(tsAddConstraint({
            traineeKey: key, courseId: info.courseId, from: date, to: to.value > date ? to.value : date, typeId: type.value,
            instr: behavior() === 'withInstr' ? instr.value : '', cat: behavior() === 'inShift' ? cat.value : '', note: note.value.trim()
        }), '✅ האילוץ נשמר');
        tsvRender();
    }, 'tsv-btn');
    form.append(_tsmField('סוג אילוץ', type), _tsmField('עד תאריך', to), instrField, catField, _tsmField('הערה', note), save);
    panel.appendChild(form);
    return panel;
}

// ── ייצוא והדפסה ──
function _tsvExportRows(dates, trainees) {
    if (_tsvMode === 'day') {
        const date = dates[0], assigns = tsDay(date).a || {};
        const keys = [...new Set(trainees.map(t => t.key).concat(Object.keys(assigns).filter(_tsvSelectedCourse)))].sort(_tsvByName);
        return [['חניך', 'קורס', 'שלב נוכחי', 'מדריך משובץ', 'סוג משמרת', 'שעות']].concat(keys.map(k => {
            const r = assigns[k];
            return [_tsdName(k), _tsvCourseName(k), _tsvStageText(k), r ? r.instr + (r.pending ? ' (הצעה)' : '') : 'לא משובץ',
                    r ? (_TSV_CATS[r.cat] || 'אחר') : '', r ? `${_tsvHours(r)}` : ''];
        }));
    }
    return [['חניך', 'קורס'].concat(dates.map(d => _tsvDayHead(d)))].concat(_tsvMatrixKeys(dates, trainees).map(k =>
        [_tsdName(k), _tsvCourseName(k)].concat(dates.map(d => {
            const r = (tsDay(d).a || {})[k];
            return r ? `${_TSV_CATS[r.cat] || 'אחר'} ${_tsvHours(r)}${r.pending ? ' (הצעה)' : ''}` : '';
        }))));
}
function tsvExport() {
    if (typeof XLSX === 'undefined') { showToast('ספריית הייצוא לא נטענה — נסה שוב', 'warning'); return; }
    const dates = _tsvRange();
    const rows = _tsvExportRows(dates, _tsvTrainees());
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((_, i) => ({ wch: i < 2 ? 18 : 16 }));
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, 'שיבוץ חניכים');
    XLSX.writeFile(wb, `שיבוץ-חניכים-${dates[0]}${dates.length > 1 ? '-עד-' + dates[dates.length - 1] : ''}.xlsx`);
}
// מדפיס עותק של הטבלה בלבד, לרוחב; רשימות נפתחות הופכות לטקסט
function tsvPrint() {
    const src = document.querySelector('#trainee-sched-view .tsv-table, #trainee-sched-view .tsv-matrix');
    if (!src) return;
    const copy = src.cloneNode(true);
    const values = [...src.querySelectorAll('select')].map(s => s.value ? s.selectedOptions[0].text : '—');
    copy.querySelectorAll('select').forEach((s, i) => s.replaceWith(document.createTextNode(values[i])));
    copy.querySelectorAll('.tsd-add').forEach(b => b.remove());
    const range = _tsvRange();
    const area = _tsvEl('div', '');
    area.id = 'tsvPrint';
    area.appendChild(_tsvEl('h3', '', `שיבוץ חניכים · ${_tsvDayHead(range[0])}${range.length > 1 ? ' – ' + _tsvDayHead(range[range.length - 1]) : ''}`));
    const legend = document.querySelector('#trainee-sched-view .tsv-legend');
    if (legend) area.appendChild(legend.cloneNode(true));
    area.appendChild(copy);
    const page = _tsvEl('style', '', `@page{size:A4 landscape;margin:8mm}${range.length > 7 ? '#tsvPrint{zoom:.5}' : ''}`);
    document.body.append(area, page);
    document.body.classList.add('tsv-printing');
    const done = () => { area.remove(); page.remove(); document.body.classList.remove('tsv-printing'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
}
