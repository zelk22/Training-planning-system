// דף החניכים (#329): בניית הלוח מהעותק המפורסם (days/.../pub) וכתיבתו למאגר הנפרד.
// מי שמורשה לשבץ (מנהל או מדריך מסומן) מפרסם, בלי התחברות נוספת. הכתיבה מחייבת "מפתח כתיבה" שנשמר
// ב-Firebase הראשי (settings/boardSecret). ההגנה היא ברמת המסד הראשי (החלטת לביא 2026-12-30).

let _tsbTimer = null, _tsbAppRef = null;

function tsBoardAvailable() {
    return !!(window.V100_ENV && window.V100_ENV.pub) && !_tsBlocked();
}
function _tsbApp() {
    if (!_tsbAppRef) _tsbAppRef = firebase.apps.find(a => a.name === 'pub') || firebase.initializeApp(window.V100_ENV.pub, 'pub');
    return _tsbAppRef;
}
// מפתח אקראי שנוצר פעם אחת; transaction כדי ששני מכשירים לא ייצרו שניים.
// boardKey = שבקישור (קריאה). boardSecret = לכתיבה, לא מופיע בקישור ולא בדף.
async function _tsbSetting(name) {
    const gen = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    const res = await window._db.ref(`${TS_ROOT}/settings/${name}`).transaction(cur => cur || gen);
    return res.snapshot.val();
}
function tsBoardLink(key) { return new URL(`board/?k=${key}`, location.href.split(/[?#]/)[0]).href; }

// #341: 8 שבועות מיום ראשון של השבוע הנוכחי (הדף מציג מהם רק את השבוע והבא,
// כך שמעבר שבוע לא דורש עדכון). שם וקוד סידור בלבד.
async function tsBoardBuild() {
    const today = _localDateStr(new Date());
    const sunday = tsAddDays(today, -new Date().getDay());
    const dates = Array.from({ length: 56 }, (_, i) => tsAddDays(sunday, i));
    const [roster, settings, ...days] = await Promise.all([
        _tsRead(`${TS_ROOT}/roster`), _tsRead(`${TS_ROOT}/settings`),
        ...dates.map(d => _tsRead(`${traineeSchedDayPath(d)}/pub`))]);
    await tsdLoadTrainees(true);   // #340
    const codes = tsShiftCodes(settings || {});
    const people = {};
    days.forEach((pub, i) => Object.entries(tsVisible(pub)).forEach(([key, r]) => {
        const name = ((roster || {})[key] || {}).name;
        if (!name || !r) return;
        const value = tsCodeFor(codes, r.start, r.end) || `${r.start}–${r.end}`;
        (people[key] = people[key] || { name, days: {} }).days[dates[i]] = value;
    }));
    return { codes, updatedAt: Date.now(), trainees: Object.values(people).sort((a, b) => a.name.localeCompare(b.name, 'he')) };
}

async function tsBoardPush() {
    if (!tsBoardAvailable()) return { ok: false, reason: 'unavailable' };
    try {
        const key = await _tsbSetting('boardKey'), secret = await _tsbSetting('boardSecret');
        const db = _tsbApp().database();
        // נרשם פעם אחת בלבד; אחר כך הכללים דוחים, וזה תקין.
        await db.ref(`secrets/${key}`).set(secret).catch(() => {});
        // w חייב להשתנות בכל כתיבה (ראה כללים), לכן מצורף הזמן.
        await db.ref(`boards/${key}`).set({ w: `${secret}:${Date.now()}`, data: await tsBoardBuild() });
        return { ok: true, key };
    } catch (e) {
        console.warn('board publish', e);
        return { ok: false, reason: 'error' };
    }
}
// נקראת אחרי כל שינוי בעותק המפורסם; מאחדת קריאות רצופות.
function tsBoardRefresh() {
    if (!tsBoardAvailable()) return;
    clearTimeout(_tsbTimer);
    _tsbTimer = setTimeout(async () => {
        const res = await tsBoardPush();
        if (res.ok) showToast('✅ דף החניכים עודכן', 'success');
        else showToast('❌ דף החניכים לא עודכן', 'warning');
    }, 600);
}

// חלון: קישור ועדכון ידני.
async function tsBoardOpen() {
    if (!tsBoardAvailable() || !tsCanSchedule()) return;
    const key = await _tsbSetting('boardKey');
    const old = document.getElementById('tsbModal');
    if (old) old.remove();
    const modal = _tsvEl('div', 'tsd-overlay');
    modal.id = 'tsbModal';
    modal.onclick = e => { if (e.target === modal) modal.remove(); };
    const box = _tsvEl('div', 'tsd-modal tsm-modal');
    const head = _tsvEl('div', 'tsd-head');
    head.append(_tsvEl('b', '', '🔗 דף החניכים'), _tsvButton('✕', () => modal.remove()));
    const body = _tsvEl('div', 'tsm-form');
    const link = _tsvEl('input');
    link.readOnly = true;
    link.dir = 'ltr';
    link.value = tsBoardLink(key);
    link.onclick = () => link.select();
    body.append(_tsvEl('span', '', 'הקישור לקבוצה:'), link, _tsvButton('📋 העתק קישור', () => {
        link.select();
        navigator.clipboard.writeText(link.value).then(() => showToast('הקישור הועתק', 'success'),
            () => showToast('לא הועתק — סמן והעתק ידנית', 'warning'));
    }), _tsvButton('🔄 עדכן את הדף עכשיו', () => tsBoardRefresh(), 'tsm-primary'));
    box.append(head, body);
    modal.appendChild(box);
    document.body.appendChild(modal);
}
