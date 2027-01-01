// שיבוץ חניכים — מבטי התצוגה (#313), לפי הפרוטוטייפ: יומי = טבלה לפי משמרת ← מדריך,
// שבועי/חודשי = טבלת חניך × יום. כולל פרטי תא, ייצוא Excel והדפסה.

let _tsvSel = null;      // {key, date} — התא שנבחר בטבלה
let _tsvScroll = null;   // {range, left} — מיקום הגלילה האופקית

const _TSV_CATS = { morning: 'בוקר', evening: 'ערב', night: 'לילה', other: 'אחר' };
const _TSV_ICONS = { unavailable: '⛔', withInstr: '📌', inShift: '🌗', note: '📝' };
const _TSV_MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const _TSV_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const _TSV_DAYS_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

function _tsvDayHead(date, short) {
    const [y, m, d] = date.split('-').map(Number);
    return `${(short ? _TSV_DAYS_SHORT : _TSV_DAYS)[new Date(y, m - 1, d).getDay()]} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}
// טווח שעות נשאר משמאל לימין גם בתוך טקסט עברי
function _tsvHours(r) { return !r.own && _tsdFlexHours(r.entryId) ? 'שעות מותאמות' : `\u2066${r.start}–${r.end}\u2069`; }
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
                    changes[k] = Object.assign({}, p.a[k], { pending: null, prev: null });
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
        else if (confirm(`לאפס את ${_tsvDayHead(date)}?\nיוסרו כל ${keys.length} השיבוצים, כולל ידניים וכולל קורסים שאינם מסומנים, ושיוכם לנסיעות של המדריך שאליו שובצו.\nמשמרות נעולות 🔒 נשארות (בלי מדריך). אין ביטול.`)) {
            await tsdLoadTrainees();
            const links = [];   // מאתרים את הנסיעות לפני המחיקה, כמו ב-✕
            for (const key of keys) {
                const info = _tsdTrainees.get(key);
                if (!info) continue;
                const mine = (await _tsdRecTrips(date, a[key])).filter(t => (t.assignedTrainees || []).map(String).includes(info.id));
                if (mine.length) links.push({ id: info.id, trips: mine.map(t => String(t.id)) });
            }
            const res = await tsWriteDay(date, Object.fromEntries(keys.map(k => [k, a[k].locked ? tsBare(a[k]) : null])));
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

// ── מבט יומי (#322): כרטיס לכל מדריך + "לא משובצים" בצד. גרירה או לחיצה מעבירות חניך. ──
let _tsvPick = null;     // {date, key} — חניך שנבחר בלחיצה, ממתין ללחיצה על כרטיס
let _tsvDrag = null;     // {date, key, el, x, y, ghost}
let _tsvMoving = false;

// entryId ריק = הסרה מהשיבוץ. כל הכתיבה דרך tsdRemove / _tsdAssign, עם אותן התרעות.
async function _tsvMove(date, key, entryId) {
    _tsvPick = null;
    const rec = (tsDay(date).a || {})[key];
    if (_tsvMoving || (!entryId && !(rec && rec.instr)) || (rec && rec.entryId === entryId)) { tsvRender(); return; }
    if (entryId) {
        const slot = _tsdPool(date).find(s => s.entryId === entryId);
        const info = _tsdTrainees.get(key);
        const st = info && _tsdStage(info);
        if (slot && st && st.role !== (slot.role || 'instructor')) {
            showToast(st.role === 'mentor' ? 'חניך בשלב חניכה משובץ רק אצל חונך 🎓' : 'אצל חונך משובצים רק חניכים בשלב חניכה', 'warning');
            tsvRender();
            return;
        }
    }
    _tsvMoving = true;
    try { await _tsvChange(date, key, entryId); }
    catch (e) { console.warn('_tsvMove:', e); showToast('❌ העדכון נכשל', 'warning'); }
    _tsvMoving = false;
}

function _tsvDragClear() {
    document.querySelectorAll('.tsv-over').forEach(e => e.classList.remove('tsv-over'));
}
function _tsvDragEnd() {
    if (!_tsvDrag) return;
    if (_tsvDrag.ghost) _tsvDrag.ghost.remove();
    _tsvDrag.el.classList.remove('tsv-src');
    _tsvDrag = null;
    _tsvDragClear();
}
function _tsvZone(x, y) {
    const e = document.elementFromPoint(x, y);
    return e && e.closest('#trainee-sched-view [data-drop]');
}
document.addEventListener('pointermove', e => {
    const d = _tsvDrag;
    if (!d) return;
    if (!d.ghost) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
        d.ghost = _tsvEl('div', 'tsv-ghost', _tsdName(d.key));
        document.body.appendChild(d.ghost);
        d.el.classList.add('tsv-src');
    }
    d.ghost.style.left = `${e.clientX - d.ghost.offsetWidth / 2}px`;
    d.ghost.style.top = `${e.clientY - d.ghost.offsetHeight - 10}px`;
    _tsvDragClear();
    const zone = _tsvZone(e.clientX, e.clientY);
    if (zone) zone.classList.add('tsv-over');
    if (e.clientY < 70) window.scrollBy(0, -14);
    else if (e.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
});
document.addEventListener('pointerup', e => {
    const d = _tsvDrag;
    if (!d) return;
    const dragged = !!d.ghost;
    const zone = dragged ? _tsvZone(e.clientX, e.clientY) : null;
    _tsvDragEnd();
    if (dragged) {
        if (zone) _tsvMove(d.date, d.key, zone.dataset.drop);
        return;
    }
    // לחיצה: בחירה / ביטול בחירה. לחיצה על חניך בכרטיס אחר מעבירה את הנבחר לשם.
    const pick = _tsvPick;
    const zoneOf = d.el.closest('[data-drop]');
    const rec = pick && (tsDay(pick.date).a || {})[pick.key];
    if (pick && pick.date === d.date && pick.key !== d.key && zoneOf && zoneOf.dataset.drop !== ((rec && rec.entryId) || '')) {
        _tsvMove(pick.date, pick.key, zoneOf.dataset.drop);
        return;
    }
    _tsvPick = pick && pick.key === d.key ? null : { date: d.date, key: d.key };
    setTimeout(tsvRender, 0);
});
document.addEventListener('pointercancel', _tsvDragEnd);

function _tsvDayView(date, trainees) {
    const assigns = tsDay(date).a || {};
    const ctx = _tsdCtx(date);
    const warns = {};
    tsConflicts(date, assigns, ctx).forEach(w => (warns[w.traineeKey] || (warns[w.traineeKey] = [])).push(w));
    const missing = trainees.filter(t => !(assigns[t.key] && assigns[t.key].instr));
    const reasons = {};
    tsSuggestDay(_tsvInput(date, trainees)).unassigned.forEach(u => { reasons[u.key] = _TSV_REASONS[u.reason]; });
    const over = tsOverloaded(assigns, ctx.settings);
    if (_tsvPick && (_tsvPick.date !== date || !_tsdTrainees.has(_tsvPick.key))) _tsvPick = null;

    const chip = (key, rec) => {
        const el = _tsvEl('div', 'tsv-person' + (_tsvSelectedCourse(key) ? '' : ' tsv-other'));
        el.dataset.key = key;
        if (!_tsvMatch(key)) el.classList.add('tsv-filtered');   // #338
        const cons = tsConstraintsOn(ctx.constraints, key, date, ctx.types);
        const bad = warns[key] || [];
        if (bad.length || (!rec && cons.length)) el.classList.add('tsv-person-warn');
        if (rec && rec.pending) el.classList.add('tsv-person-pending');
        if (_tsvPick && _tsvPick.key === key) el.classList.add('tsv-picked');
        el.appendChild(_tsvEl('span', '', `${el.classList.contains('tsv-person-warn') ? '⚠️ ' : ''}${_tsdName(key)}`));
        el.title = [_tsvCourseName(key), _tsvStageText(key), rec && rec.pending ? 'הצעה — ממתינה לאישור' : '']
            .concat(cons.map(c => ((ctx.types[c.typeId] || {}).label || 'אילוץ') + (c.note ? ': ' + c.note : '')))
            .concat(bad.map(_tsdWarnText), !rec && reasons[key] ? reasons[key] : '').filter(Boolean).join(' · ');
        if (rec) {
            const x = _tsvButton('✕', () => tsdRemove(date, key), 'tsv-remove');
            x.title = 'הסר שיוך';
            x.addEventListener('pointerdown', e => e.stopPropagation());
            el.appendChild(x);
        }
        if (_tsdTrainees.has(key)) el.addEventListener('pointerdown', e => {
            if (e.button) return;
            e.preventDefault();
            _tsvDragEnd();
            _tsvDrag = { date, key, el, x: e.clientX, y: e.clientY, ghost: null };
        });
        return el;
    };
    // לחיצה על שטח ריק בכרטיס מעבירה לשם את החניך שנבחר
    const dropZone = (el, entryId) => {
        el.dataset.drop = entryId;
        el.addEventListener('click', e => {
            if (!_tsvPick || e.target.closest('.tsv-person, button')) return;
            _tsvMove(_tsvPick.date, _tsvPick.key, entryId);
        });
    };

    const box = _tsvEl('div', 'tsv-dayview');
    const info = _tsvEl('div', 'tsv-dayinfo');
    const pubBadge = _tsvPubBadge(date);
    if (pubBadge) info.appendChild(pubBadge);
    info.appendChild(_tsvEl('span', 'tsv-hint', _tsvPick
        ? `נבחר: ${_tsdName(_tsvPick.key)} — לחיצה על כרטיס מעבירה אליו`
        : 'גוררים שם לכרטיס של מדריך, או לוחצים על שם ואז על כרטיס'));
    box.appendChild(info);
    // #338: כפתור ותגיות הסינון
    const everyone = [...new Set(trainees.map(t => t.key).concat(Object.keys(assigns).filter(_tsvSelectedCourse)))];
    const line = _tsvEl('div', 'tsv-flt-dayline');
    line.appendChild(_tsvFltButton());
    const fbar = _tsvFltBar(everyone.filter(_tsvMatch).length, everyone.length);
    if (fbar) line.appendChild(fbar);
    box.appendChild(line);
    const layout = _tsvEl('div', 'tsv-layout');
    const board = _tsvEl('div', 'tsv-board');
    layout.appendChild(board);

    board.appendChild(_tsvEl('div', 'tsv-heading', 'זמינות מדריכים'));
    const card = (title, hours, st, keys) => {
        const el = _tsvEl('div', 'tsv-card');
        el.style.setProperty('--tsv-cat', st.border);
        const head = _tsvEl('div', 'tsv-cardhead');
        head.append(_tsvEl('b', '', title), _tsvEl('span', 'tsv-cardhours', hours));
        el.appendChild(head);
        keys.sort(_tsvByName).forEach(k => el.appendChild(chip(k, assigns[k])));
        return el;
    };
    const section = (label, st) => {
        const sec = _tsvEl('div', 'tsv-sec', label);
        _tsvPaint(sec, st);
        const cards = _tsvEl('div', 'tsv-cards');
        board.append(sec, cards);
        return cards;
    };

    const shown = new Set();
    ['morning', 'evening', 'night', 'other'].forEach(cat => {
        const slots = ctx.pool.filter(s => (_TSV_CATS[s.cat] ? s.cat : 'other') === cat)
            .sort((a, b) => (a.role === 'mentor') - (b.role === 'mentor') || a.start.localeCompare(b.start) || a.instr.localeCompare(b.instr, 'he'));
        if (!slots.length) return;
        const st = _tsvCatStyle(cat);
        const cards = section(_TSV_CATS[cat], st);
        slots.forEach(slot => {
            const keys = Object.keys(assigns).filter(k => assigns[k].entryId === slot.entryId);
            keys.forEach(k => shown.add(k));
            const el = card(`${slot.role === 'mentor' ? '🎓 ' : ''}${slot.instr}`, _tsvHours(slot), st, keys);
            if (over[slot.entryId]) el.appendChild(_tsdOverChip(over[slot.entryId]));
            const add = _tsvButton('➕ חניך', () => tsdOpenPicker(date, slot.entryId), 'tsd-add');
            add.title = 'הוסף שיוך';
            el.appendChild(add);
            dropZone(el, slot.entryId);
            cards.appendChild(el);
        });
    });
    const orphans = Object.keys(assigns).filter(k => !shown.has(k) && assigns[k].instr);
    if (orphans.length) {
        const st = _tsvCatStyle('other');
        section('⚠️ אין משמרת מאושרת', st).appendChild(card('שיבוץ ללא משמרת מדריך', '', st, orphans));
    }
    if (!ctx.pool.length && !orphans.length) board.appendChild(_tsvEl('div', 'tsd-empty', 'אין משמרות מאושרות ביום זה'));

    const side = _tsvEl('div', 'tsv-pool');
    const listed = missing.map(t => t.key).filter(_tsvMatch);
    const hidden = missing.length - listed.length;
    side.appendChild(_tsvEl('div', 'tsv-heading', `חניכים לא משובצים (${hidden ? `${listed.length} מתוך ${missing.length}` : missing.length})`));
    listed.sort(_tsvByName).forEach(k => {
        const el = chip(k, null);
        el.classList.add('tsv-person-info');
        const cons = tsConstraintsOn(ctx.constraints, k, date, ctx.types)
            .map(c => ((ctx.types[c.typeId] || {}).label || 'אילוץ') + (c.note ? ': ' + c.note : ''));
        const mine = assigns[k];
        const shift = mine ? [`${mine.locked ? '🔒 ' : ''}משמרת ${_tsvHours(mine)}`] : [];
        _tsvInfoLines(k, shift.concat(cons, reasons[k] || [])).forEach(line => el.appendChild(_tsvEl('small', '', line)));
        side.appendChild(el);
    });
    if (hidden) side.appendChild(_tsvEl('div', 'tsv-flt-more', `${hidden} נוספים מוסתרים בסינון`));
    dropZone(side, '');
    layout.appendChild(side);
    box.appendChild(layout);
    return box;
}

// #334: פרטי חניך במבנה אחד בשבועי וב"לא משובצים": קורס · שלב ושיעור / סוג · קבוצת תיעדוף
function _tsvTraineeInfo(key) {
    const i = _tsdTrainees.get(key);
    if (!i) return [];
    const st = _tsdStage(i);
    const type = typeof TraineeSystem !== 'undefined' ? TraineeSystem.traineeTypeName(i.t) : '';
    const lesson = st && st.stage !== 'chinuch' ? _trackMaxLesson(i.t, st.stage === 'conv' ? 'conv' : 'main') : 0;
    return [
        [i.courseName, [_tsdStageLabel(st), lesson || ''].filter(Boolean).join(' ')].filter(Boolean).join(' · '),
        `${type || 'ללא סוג'} · ${i.group ? `קבוצה ${i.group}׳` : 'ללא קבוצה'}`
    ];
}
function _tsvInfoLines(key, extra) {
    return _tsdTrainees.has(key) ? _tsvTraineeInfo(key).concat(extra.join(' · ')).filter(Boolean) : [];
}

// ── מבט שבועי / חודשי ──
// מקרא הסמלים. סוגי אילוץ שהוגדרו בהגדרות מקבלים את הסמל לפי אופן ההשפעה שלהם.
function _tsvLegend() {
    const box = _tsvEl('div', 'tsv-legend');
    box.appendChild(_tsvEl('b', '', 'מקרא:'));
    [['⛔', 'לא זמין'], ['🔒', 'משמרת נעולה'], ['📌', 'רק עם מדריך מסוים'], ['🌗', 'רק במשמרת מסוימת'], ['📝', 'הערה'],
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
    const everyone = _tsvMatrixKeys(dates, trainees);
    if (!everyone.length) { box.appendChild(_tsvEl('div', 'tsd-empty', 'אין חניכים בקורסים שנבחרו')); return box; }
    const keys = everyone.filter(_tsvMatch);   // #338
    const week = _tsvMode === 'week';
    const editable = week && _tsvEditing;   // #333
    if (week) {
        const top = _tsvEl('div', 'tsv-editbar');
        top.append(_tsvEditToggle(), _tsvEl('span', 'tsv-hint', editable
            ? 'לחיצה על שטח התא — פרטים ואילוץ. לחיצה על כותרת יום — מעבר למבט היומי.'
            : 'לחיצה על כרטיס או על + — עריכת תא אחד. לעריכת כמה תאים — "עריכה". לחיצה על כותרת יום — מעבר למבט היומי.'));
        box.appendChild(top);
    } else box.appendChild(_tsvEl('div', 'tsv-hint', 'לחיצה על תא — פרטים ואילוץ מהיר. לחיצה על כותרת יום — מעבר למבט היומי.'));
    box.appendChild(_tsvLegend());
    const fbar = _tsvFltBar(keys.length, everyone.length);
    if (fbar) box.appendChild(fbar);
    const wrap = _tsvEl('div', 'tsv-scroll');
    const table = _tsvEl('table', 'tsv-matrix' + (week ? ' tsv-week' : '') + (editable ? ' tsv-edit' : ''));
    const today = _localDateStr(new Date());
    const head = table.createTHead().insertRow();
    const nameHead = _tsvEl('th', 'tsv-name', 'חניך');
    nameHead.appendChild(_tsvFltButton());   // #338
    head.appendChild(nameHead);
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
        if (week) _tsvTraineeInfo(key).forEach(line => name.appendChild(_tsvEl('small', '', line)));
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
            td.onclick = e => {
                if (e.target.closest('select,button,input,.tsv-custom')) return;
                if (week && !editable && _tsdTrainees.has(key)) {
                    _tsvCustom = null;
                    _tsvPop = _tsvPop && _tsvPop.key === key && _tsvPop.date === date ? null : { key, date };
                } else _tsvSel = { key, date };
                tsvRender();
            };
            if (editable) { _tsvEditCell(td, date, key, rec, ctx, warns, marks); return; }
            if (week) { _tsvViewCell(td, key, rec, warns, marks); return; }
            let chip;
            if (rec) {
                chip = _tsvEl('span', 'tsv-shift', `${warns.length ? '⚠️ ' : ''}${rec.locked ? '🔒 ' : ''}${rec.role === 'mentor' ? '🎓 ' : ''}${_TSV_CATS[rec.cat] || 'אחר'} ${_tsvHours(rec)}${marks ? ' ' + marks : ''}`);
                _tsvPaint(chip, _tsvCatStyle(rec.cat));
                if (rec.pending) { chip.classList.add('tsv-pending'); td.title = ['הצעה — ממתינה לאישור', td.title].filter(Boolean).join('\n'); }
            } else chip = _tsvEl('span', marks ? 'tsv-shift' : 'tsv-empty', marks || '—');
            td.appendChild(chip);
        });
    });
    if (week) _tsvAvailRow(body, dates, ctxByDate);
    wrap.appendChild(table);
    if (editable) {   // #336: מסגרת ופס "מצב עריכה"
        const frame = _tsvEl('div', 'tsv-editframe'), banner = _tsvEl('div', 'tsv-editbanner');
        banner.append(_tsvEl('b', '', '✏️ מצב עריכה — כל בחירה נשמרת מייד'));
        frame.append(banner, wrap);
        box.appendChild(frame);
    } else box.appendChild(wrap);
    if (!keys.length) box.appendChild(_tsvEl('div', 'tsd-empty', 'אין חניכים שמתאימים לסינון'));
    if (week && !editable && _tsvPop && keys.includes(_tsvPop.key) && dates.includes(_tsvPop.date)) _tsvPopover(box);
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
        ? `${rec.role === 'mentor' ? 'חונך' : 'מדריך'}: ${rec.instr || 'טרם נבחר'} · ${_TSV_CATS[rec.cat] || 'אחר'} ${_tsvHours(rec)}${rec.pending ? ' · הצעה, ממתינה לאישור' : ''}`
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
        const keys = [...new Set(trainees.map(t => t.key).concat(Object.keys(assigns).filter(_tsvSelectedCourse)))].filter(_tsvMatch).sort(_tsvByName);
        return [['חניך', 'קורס', 'שלב נוכחי', 'מדריך משובץ', 'סוג משמרת', 'שעות']].concat(keys.map(k => {
            const r = assigns[k];
            return [_tsdName(k), _tsvCourseName(k), _tsvStageText(k), r && r.instr ? r.instr + (r.pending ? ' (הצעה)' : '') : 'לא משובץ',
                    r ? (_TSV_CATS[r.cat] || 'אחר') : '', r ? `${_tsvHours(r)}` : ''];
        }));
    }
    return [['חניך', 'קורס'].concat(dates.map(d => _tsvDayHead(d)))].concat(_tsvMatrixKeys(dates, trainees).filter(_tsvMatch).map(k =>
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
    XLSX.writeFile(wb, `שיבוץ-חניכים-${dates[0]}${dates.length > 1 ? '-עד-' + dates[dates.length - 1] : ''}${_tsvFltActive().length ? '-מסונן' : ''}.xlsx`);
}
// מדפיס עותק של הטבלה/הכרטיסים בלבד, לרוחב
function tsvPrint() {
    if (_tsvEditing || _tsvPop) { tsvLeave(); tsvRender().then(tsvPrint); return; }   // #333
    const src = document.querySelector('#trainee-sched-view .tsv-board, #trainee-sched-view .tsv-matrix');
    if (!src) return;
    const copy = src.cloneNode(true);
    copy.querySelectorAll('.tsd-add, .tsv-remove, .tsv-flt-btn').forEach(b => b.remove());
    const range = _tsvRange();
    const area = _tsvEl('div', '');
    area.id = 'tsvPrint';
    area.appendChild(_tsvEl('h3', '', `שיבוץ חניכים · ${_tsvDayHead(range[0])}${range.length > 1 ? ' – ' + _tsvDayHead(range[range.length - 1]) : ''}`));
    if (_tsvFltActive().length) area.appendChild(_tsvEl('div', '', `סינון: ${_tsvFltSummary()}`));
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
