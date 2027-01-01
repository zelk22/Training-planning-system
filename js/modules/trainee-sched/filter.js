// שיבוץ חניכים (#338): סינון חניכים לפי סוג, מסלול הכשרה, שלב, קבוצת תיעדוף ורמה.
// משותף לשבוע, לחודש וליום. תצוגה בלבד — לא כותב נתונים.
// בתוך אותו פילוח "או", בין פילוחים "וגם". נשמר בזיכרון עד היציאה מהלשונית.

const _TSV_FLT = [
    ['type', 'סוג'], ['track', 'מסלול הכשרה'], ['stage', 'שלב'], ['group', 'קבוצה'], ['level', 'רמה']
];
const _TSV_FLT_ORDER = {
    stage: ['תחזוקה', 'תפעול', 'נוסעים', 'הסבה', 'חניכה', 'ללא שלב'],
    group: ['קבוצה א׳', 'קבוצה ב׳', 'קבוצה ג׳', 'ללא קבוצה'],
    level: ['מתקשים', 'בינוניים', 'מתקדמים', 'ללא ציון']
};
let _tsvFlt = {};          // {dim: Set של ערכים}
let _tsvFltOpen = false;
let _tsvFltScroll = 0;

// הרמה: ממוצע הציון האוטומטי מסיכומי היום, באותם ספים כמו בדשבורד
function _tsvFltLevel(t) {
    const scores = (t.lessons || []).map(l => _lessonScoreAvg(l)).filter(s => s !== null);
    if (!scores.length) return 'ללא ציון';
    return _levelOf({ avgScore: scores.reduce((a, b) => a + b, 0) / scores.length });
}
function _tsvFltValues(key) {
    const i = _tsdTrainees && _tsdTrainees.get(key);
    if (!i) return null;
    return {
        type: (typeof TraineeSystem !== 'undefined' && TraineeSystem.traineeTypeName(i.t)) || 'ללא סוג',
        track: _trackName(_getTrack(i.t)) || 'ללא מסלול',
        stage: _tsdStageLabel(_tsdStage(i)) || 'ללא שלב',
        group: i.group ? `קבוצה ${i.group}׳` : 'ללא קבוצה',
        level: _tsvFltLevel(i.t)
    };
}
function _tsvFltActive() { return _TSV_FLT.filter(([d]) => _tsvFlt[d] && _tsvFlt[d].size); }
function _tsvMatch(key) {
    const active = _tsvFltActive();
    if (!active.length) return true;
    const v = _tsvFltValues(key);
    return !!v && active.every(([d]) => _tsvFlt[d].has(v[d]));
}
function tsvFilterReset() { _tsvFlt = {}; _tsvFltOpen = false; _tsvFltScroll = 0; }
function _tsvFltSet(dim, value, on) {
    const set = _tsvFlt[dim] || (_tsvFlt[dim] = new Set());
    if (on) set.add(value); else set.delete(value);
    tsvRender();
}
function _tsvFltClear(dim) {
    if (dim) delete _tsvFlt[dim]; else _tsvFlt = {};
    tsvRender();
}
// תיאור הסינון הפעיל, לתגיות ולהדפסה
function _tsvFltText(dim, label) { return `${label}: ${[..._tsvFlt[dim]].join(', ')}`; }
function _tsvFltSummary() { return _tsvFltActive().map(([d, l]) => _tsvFltText(d, l)).join(' · '); }

function _tsvFltButton() {
    const n = _tsvFltActive().length;
    const b = _tsvEl('button', 'tsv-flt-btn' + (n ? ' tsv-on' : ''));
    b.type = 'button';
    b.title = 'סינון חניכים';
    b.setAttribute('aria-expanded', _tsvFltOpen);
    b.innerHTML = '<svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1.5h10L7.2 6v4.5L4.8 9V6z" fill="currentColor"/></svg>';
    b.appendChild(_tsvEl('span', '', n ? `סינון (${n})` : 'סינון'));
    b.onclick = e => { e.stopPropagation(); _tsvFltOpen = !_tsvFltOpen; _tsvPop = null; _tsvCustom = null; tsvRender(); };
    return b;
}
// שורת התגיות. null כשאין סינון.
function _tsvFltBar(shown, total) {
    const active = _tsvFltActive();
    if (!active.length) return null;
    const bar = _tsvEl('div', 'tsv-flt-bar');
    active.forEach(([d, label]) => {
        const chip = _tsvButton(`${_tsvFltText(d, label)} ✕`, () => _tsvFltClear(d), 'tsv-flt-chip');
        chip.title = 'הסר סינון זה';
        bar.appendChild(chip);
    });
    bar.appendChild(_tsvButton('נקה סינון', () => _tsvFltClear(), 'tsv-flt-clear'));
    bar.appendChild(_tsvEl('span', 'tsv-flt-count', `מוצגים ${shown} מתוך ${total} חניכים`));
    return bar;
}
// חלון הסינון, מתחת לכפתור. keys = כל החניכים שבתצוגה, לפני הסינון.
function _tsvFltMount(wrap, keys) {
    const btn = wrap.querySelector('.tsv-flt-btn');
    if (!_tsvFltOpen || !btn) return;
    const all = keys.map(_tsvFltValues).filter(Boolean);
    const pop = _tsvEl('div', 'tsv-flt-pop');
    const grid = _tsvEl('div', 'tsv-flt-grid');
    _TSV_FLT.forEach(([dim, label]) => {
        const count = {};
        all.forEach(v => { count[v[dim]] = (count[v[dim]] || 0) + 1; });
        const chosen = _tsvFlt[dim] || new Set();
        const order = _TSV_FLT_ORDER[dim] || [];
        const pos = x => { const i = order.indexOf(x); return i < 0 ? order.length : i; };
        const values = [...new Set(Object.keys(count).concat([...chosen]))]
            .sort((a, b) => pos(a) - pos(b) || a.startsWith('ללא') - b.startsWith('ללא') || a.localeCompare(b, 'he'));
        if (!values.length) return;
        const sec = _tsvEl('div', 'tsv-flt-sec');
        sec.appendChild(_tsvEl('h4', '', label));
        values.forEach(value => {
            const row = _tsvEl('label', '');
            const box = _tsvEl('input');
            box.type = 'checkbox';
            box.checked = chosen.has(value);
            box.onchange = () => _tsvFltSet(dim, value, box.checked);
            row.append(box, _tsvEl('span', '', value), _tsvEl('small', '', String(count[value] || 0)));
            sec.appendChild(row);
        });
        grid.appendChild(sec);
    });
    const foot = _tsvEl('div', 'tsv-flt-foot');
    foot.append(_tsvButton('נקה הכל', () => _tsvFltClear(), 'tsv-flt-clear'),
                _tsvButton('סגור', () => { _tsvFltOpen = false; tsvRender(); }, 'tsv-flt-close'));
    pop.append(grid, foot);
    wrap.appendChild(pop);
    const w = wrap.getBoundingClientRect(), r = btn.getBoundingClientRect();
    const right = Math.max(0, Math.min(w.right - r.right, w.width - pop.offsetWidth));
    pop.style.top = `${r.bottom - w.top + 6}px`;
    pop.style.right = `${right}px`;
    pop.scrollTop = _tsvFltScroll;
    pop.onscroll = () => { _tsvFltScroll = pop.scrollTop; };
}
// סגירה בלחיצה מחוץ לחלון — בלי רינדור מחדש, כדי שהלחיצה עצמה לא תאבד
function _tsvFltHide() {
    _tsvFltOpen = false;
    document.querySelectorAll('.tsv-flt-pop').forEach(p => p.remove());
}
document.addEventListener('pointerdown', e => {
    if (_tsvFltOpen && !e.target.closest('.tsv-flt-pop, .tsv-flt-btn')) _tsvFltHide();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && _tsvFltOpen) _tsvFltHide(); });
