// נתוני דמה לסביבת הבדיקות בלבד (#302). לא עושה דבר באתר האמיתי: הכפתור נוצר רק
// כשהכתובת היא כתובת בדיקות, והטעינה נחסמת אם שם פרויקט Firebase אינו v100-test-*.
(function () {
    function allowed() {
        const env = window.V100_ENV;
        return !!(env && env.isTest && env.configured &&
                  /^v100-test-/.test(env.main.projectId) && /^v100-test-/.test(env.trainee.projectId));
    }
    if (!allowed()) return;

    const INSTRS = ['אבי דמה', 'בתיה דמה', "ג'ורג' דמה", 'ד.ר דמה', 'הילה (מחליפה) דמה', 'ואסים דמה', 'זיו דמה', 'חנן דמה'];
    const MENTORS = ['טלי חונכת', 'יוסי חונך', 'כרמל חונכת'];
    const SKILL = ['דנה', 'עומר', 'נור', 'איתי', 'מאיה', 'סאמר', 'רוני', 'ליאור', 'אמיר', 'שקד'];
    const FAMILY = ['לדוגמה', "בדיקה-צ'ק", 'ניסיון', 'אבו דמה'];

    const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return _localDateStr(d); };
    const isWorkday = date => { const w = new Date(date + 'T12:00:00').getDay(); return w !== 5 && w !== 6; };
    const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/[^a-zA-Z0-9]/g, '');

    function shiftFields(kind) {
        const custom = { night: ['22:00', '04:00'], early: ['05:00', '11:00'], late: ['16:00', '22:00'] }[kind];
        if (custom) return { shift: 'custom', startTime: custom[0], endTime: custom[1] };
        const std = SHIFT_HOURS[kind];
        const fallback = kind === 'evening' ? ['13:30', '22:00'] : ['06:00', '14:30'];
        return std ? { shift: kind, startTime: std.s, endTime: std.e }
                   : { shift: 'custom', startTime: fallback[0], endTime: fallback[1] };
    }

    function buildSchedule() {
        const out = {};
        for (let n = -90; n <= 30; n++) {
            const date = day(n);
            if (!isWorkday(date)) continue;
            const entries = {};
            const add = (name, kind, extra) => {
                const id = 'seed_' + date.replace(/-/g, '') + '_' + Object.keys(entries).length;
                entries[id] = Object.assign({ id, name, task: 'training', status: 'approved', note: '', role: 'instructor',
                    submittedBy: name, createdAt: Date.now() }, shiftFields(kind), extra || {});
            };
            const i = Math.abs(n);
            add(INSTRS[0], 'morning');
            add(INSTRS[1], i % 2 ? 'morning' : 'evening');
            add(INSTRS[2], 'evening');
            add(INSTRS[3], 'morning', i % 3 === 0 ? { status: 'pending' } : null);
            if (i % 4 === 0) add(INSTRS[4], 'night');
            if (i % 5 === 0) { add(INSTRS[5], 'early'); add(INSTRS[5], 'late'); }  // משמרת מפוצלת
            add(INSTRS[6], 'morning', { task: 'other' });                           // לא משימת נסיעה
            add(INSTRS[7], 'morning');                                             // מוסתר משיבוצים
            add(MENTORS[i % 3], 'morning', { role: 'mentor', task: '' });
            (out[date.slice(0, 7)] || (out[date.slice(0, 7)] = {}))[date] = entries;
        }
        return out;
    }

    // רשומת legacy במבנה השטוח הישן: schedule/{date}, בלי role.
    function legacyEntry() {
        let n = -10;
        while (!isWorkday(day(n))) n--;
        return { date: day(n), value: { seed_legacy: Object.assign({ id: 'seed_legacy', name: INSTRS[0], task: 'training',
            status: 'approved', createdAt: 1 }, shiftFields('evening')) } };
    }

    function lessons(count, mission, instr) {
        const out = [];
        for (let from = 1, k = 0; from <= count; from += 4, k++) {
            const to = Math.min(from + 3, count);
            out.push({ date: day(-Math.ceil((count - from) / 2) - 2), mission, ins: instr,
                lessonNums: Array.from({ length: to - from + 1 }, (_, x) => from + x),
                s1: 6 + k % 4, s2: 7, s3: 6 + k % 3, s4: 8, s5: 7, notes: k ? '' : 'הערת דמה' });
        }
        return out;
    }

    // [מספר שיעורי סיטאדיס, שיעורי אורבוס, אבני דרך, שדות נוספים]
    const PROFILES = [
        [0, 0, [], {}], [3, 0, [], {}], [9, 0, [], {}], [14, 0, ['test10'], {}], [28, 0, ['test10'], {}],
        [35, 0, ['test10', 'test30'], {}], [49, 0, ['test10', 'test30'], {}],
        [50, 3, ['test10', 'test30', 'test50'], {}], [50, 7, ['test10', 'test30', 'test50', 'testOrbus'], {}],
        [50, 7, ['test10', 'test30', 'test50', 'testOrbus'], { noChinuch: true }],
        [50, 7, ['test10', 'test30', 'test50', 'testOrbus'], { postStage: 'independent' }],
        [50, 7, ['test10', 'test30', 'test50', 'testOrbus'], { postStage: 'certification' }],
        [12, 0, ['test10'], { archived: true, archivedAt: Date.now(),
            archiveReason: { category: 'other', categoryLabel: 'אחר', text: 'דמה', by: 'seed' } }]
    ];

    // #325: מסלולים נוספים, כדי שפילוח המסלולים ייבדק. כל חניך רביעי בקורס.
    const TRACK_PROFILES = [
        [0, 12, ['test10'], { trackId: 'orb50' }],
        [0, 30, ['test10'], { trackId: 'orb50-sit7' }],
        [0, 4, [], { trackId: 'orb7' }],
        [0, 22, ['test10'], { trackId: 'orb50' }],
        [0, 8, [], { trackId: 'orb50-sit7' }]
    ];

    function buildCourses() {
        const milestones = {};
        let serial = 0;
        const course = (id, name, count, isDefault, priority) => {
            const trainees = {};
            for (let i = 0; i < count; i++, serial++) {
                const [n, orbus, passed, extra] = i % 4 === 3 ? TRACK_PROFILES[serial % TRACK_PROFILES.length] : PROFILES[i % PROFILES.length];
                const tid = String(1700000000000 + serial) + '_seed';
                const instr = INSTRS[i % 4];
                trainees[tid] = Object.assign({
                    id: tid,
                    name: SKILL[serial % SKILL.length] + ' ' + FAMILY[Math.floor(serial / SKILL.length) % FAMILY.length] +
                          (serial >= 40 ? ' ' + serial : ''),
                    lessons: lessons(n, 'קורס מעשי סיטאדיס', instr).concat(lessons(orbus, 'קורס מעשי אורבוס', instr))
                }, extra);
                passed.forEach(k => { (milestones[tid] || (milestones[tid] = {}))[k] = true; });
            }
            return { id, name, startDate: day(-90), priority, isDefault, status: 'active', trainees, resourceGroups: {} };
        };
        return {
            milestones,
            courses: {
                course_seed_a: course('course_seed_a', 'קורס דמה א', 13, true, 1),
                course_seed_b: course('course_seed_b', 'קורס דמה ב', 6, false, 2),
                course_seed_big: course('course_seed_big', 'קורס דמה גדול (נפח)', 45, false, 3)
            }
        };
    }

    // נסיעות לבדיקת שיוך חניכים: חלקן עם חניכים משויכים, חלקן ריקות, ואחת דיפו.
    function buildTrips(courses) {
        const ids = Object.keys(courses.course_seed_a.trainees);
        const route = [['D3', 32], ['N1', 20], ['N2', 45], ['L2', 20], ['O2', 22], ['O1', 22], ['L1', 19], ['N1', 20]]
            .map(([id, t]) => ({ id, t }));
        const out = {};
        let serial = 0;
        for (let n = -14; n <= 7; n++) {
            const date = day(n);
            if (!isWorkday(date)) continue;
            const trips = {};
            const add = (name, start, extra) => {
                const id = 1600000000000 + (serial++);
                const [h, m] = start.split(':').map(Number);
                let cur = h * 60 + m;
                const timeline = route.map(r => ({ id: r.id, startMin: cur, endMin: (cur += r.t) }));
                trips[id] = Object.assign({ id, name, startStr: start, route, timeline, delayMin: 0 }, extra || {});
            };
            add(INSTRS[0], '06:30', { assignedTrainees: [ids[3], ids[4]] });
            add(INSTRS[0], '10:30');                                              // בלי חניכים
            add(INSTRS[1], '06:45', { assignedTrainees: [ids[5]] });
            add(INSTRS[2], '14:00', n % 2 ? { assignedTrainees: [ids[6]] } : null);
            add(INSTRS[3], '06:00', {                                             // שיעור דיפו, שלב תחזוקה
                assignedTrainees: [ids[1], ids[2]], isDepotLesson: true,
                route: [{ id: 'DEPOT', t: 480, label: 'שיעור דיפו' }],
                timeline: [{ id: 'DEPOT', startMin: 360, endMin: 840 }],
                depotChecklist: Array.from({ length: 6 }, (_, i) => ({ done: n < 0 && i < 4 }))
            });
            out[date] = trips;
        }
        return out;
    }

    function buildConstraints(courses) {
        const ids = Object.keys(courses.course_seed_a.trainees);
        const c = (i, typeId, from, to, extra) => Object.assign({ traineeKey: ids[i], courseId: 'course_seed_a', typeId,
            from: day(from), to: day(to), by: 'seed', at: Date.now() }, extra || {});
        return {
            seed_c1: c(1, 'unavailable', 0, 3),
            seed_c2: c(2, 'with_instr', 1, 7, { instr: INSTRS[0] }),
            seed_c3: c(3, 'in_shift', 1, 14, { cat: 'evening' }),
            seed_c4: c(4, 'note', -5, 20, { note: 'הערה לדוגמה' })
        };
    }

    async function seed() {
        if (!allowed()) return;
        if (typeof _isDemoMode === 'function' && _isDemoMode()) { alert('צא קודם ממצב דמו'); return; }
        if (!window._db) { alert('אין חיבור לנתונים'); return; }
        if (!confirm('לאפס את נתוני סביבת הבדיקות ולטעון נתוני דמה מחדש?')) return;
        try {
            if (!TraineeSystem.db) TraineeSystem.initFirebase();
            await TraineeSystem._waitAuth(8000);
            const { courses, milestones } = buildCourses();
            const schedule = buildSchedule();
            const legacy = legacyEntry();
            schedule[legacy.date] = legacy.value;
            const roster = names => Object.fromEntries(names.map(n => ['instr_' + b64(n), n]));

            await TraineeSystem.db.ref().update({
                courses_v20: courses,
                instructors_v20: Object.assign({}, INSTRS),
                trainees_v20: null
            });
            await window._db.ref().update({
                instructors: roster(INSTRS),
                mentors: roster(MENTORS),
                schedule,
                trips: buildTrips(courses), taskReports: null, notes: null, messages: null,
                traineeSched: { constraints: buildConstraints(courses) },
                'settings/hiddenInstrs': { [_msgKey(INSTRS[7])]: true },
                'settings/milestones': milestones
            });
            // זיכרון מקומי ישן של הדפדפן היה מתמזג חזרה לתוך הנתונים החדשים.
            const session = localStorage.getItem('v100_session');
            localStorage.clear();
            if (session) localStorage.setItem('v100_session', session);
            alert('נתוני הדמה נטענו. הדף ייטען מחדש.');
            location.reload();
        } catch (e) {
            console.error('seed failed', e);
            alert('טעינת נתוני הדמה נכשלה: ' + (e && e.message || e));
        }
    }

    function addButton() {
        const b = document.createElement('button');
        b.id = 'v100SeedBtn';
        b.textContent = 'טען נתוני דמה';
        b.style.cssText = 'position:fixed;bottom:40px;left:6px;z-index:2147483647;width:auto;margin:0;padding:5px 12px;' +
            'border-radius:14px;border:2px solid #c0392b;background:#fff;color:#c0392b;font:700 12px sans-serif;cursor:pointer;';
        b.addEventListener('click', seed);
        document.body.appendChild(b);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addButton);
    else addButton();
})();
