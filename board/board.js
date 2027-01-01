// דף החניכים (#328, #329): לוח לצפייה בלבד. קורא רק את boards/{k}/data מהמאגר הנפרד (env.js),
// לפי המפתח שבקישור. בלי מפתח, בסביבת בדיקות בלבד — נתוני דמה.
// מבנה הלוח (ישמש גם לפרסום): { codes:{DD1:{start,end,color}}, updatedAt,
//   trainees:[{ name, days:{ 'YYYY-MM-DD': 'DD1' | 'H' (חניכה) | 'HH:MM–HH:MM' } }] }
(function () {
    const ME_KEY = 'v100_board_me';
    const DAY = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
    const app = document.getElementById('app');
    let week = 0, board = null, me = '', asked = false;

    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined) e.textContent = text;
        return e;
    }
    function btn(text, onClick, cls) {
        const b = el('button', cls, text);
        b.type = 'button';
        b.onclick = onClick;
        return b;
    }
    const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const short = d => `${d.slice(8)}/${d.slice(5, 7)}`;
    const weekday = d => DAY[new Date(d + 'T12:00').getDay()];
    function weekDates(offset) {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() - d.getDay() + offset * 7);
        return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return iso(x); });
    }
    function load(key) { try { return localStorage.getItem(key) || ''; } catch (e) { return ''; } }
    function save(key, v) { try { localStorage.setItem(key, v); } catch (e) {} }

    function demoBoard() {
        const names = ['אדם לוי', 'בר כהן', 'גיל מזרחי', 'דנה פרץ', 'הדר ביטון', 'ואליד חורי', 'זיו אברהם', 'חן דהן', 'טל אגבריה', 'יובל אזולאי'];
        const rows = [['DD6', 'DD2', 'DD2', 'DD2', 'DD6'], ['DD2', 'DD2', 'DD2', 'DD6', 'DD6'], ['DD6', 'DD6', 'DD2', 'DD2', 'DD2'],
            ['DD6', 'H', 'H', 'H', 'H'], ['DD6', 'DD6', 'DD2', 'DD2', 'DD2'], ['DD2', 'DD2', 'DD2', 'DD2', 'DD6'],
            ['DD3', 'DD6', 'DD6', 'DD2', 'DD2'], ['DD4', 'DD4', 'DD4', 'DD4', 'DD4'], ['DD1', 'DD1', 'DD5', 'DD5', 'DD5'], ['DD6', 'H', 'H', 'H', 'H']];
        const codes = {
            DD1: { start: '05:00', end: '13:30', color: '#ffff4d' }, DD2: { start: '06:00', end: '14:30', color: '#ffff4d' },
            DD3: { start: '08:00', end: '16:30', color: '#ffff4d' }, DD4: { start: '07:00', end: '15:30', color: '#ffff4d' },
            DD5: { start: '09:00', end: '17:30', color: '#29abe8' }, DD6: { start: '13:30', end: '22:00', color: '#29abe8' }
        };
        const trainees = names.map((name, i) => {
            const days = {};
            [0, 1].forEach(w => weekDates(w).slice(0, 5).forEach((d, j) => { days[d] = rows[(i + w) % rows.length][j]; }));
            return { name, days };
        });
        return { codes, trainees };
    }

    const hours = v => board.codes[v] ? `${board.codes[v].start}–${board.codes[v].end}` : '';
    function cell(v) {
        const td = el('td', v === 'H' ? 'men' : '', v === 'H' ? 'חניכה' : (v || ''));
        if (board.codes[v]) td.style.background = board.codes[v].color;
        return td;
    }
    // המשמרת הבאה שטרם הסתיימה.
    function nextShift(t) {
        const now = new Date(), today = iso(now);
        const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        return Object.keys(t.days).sort().find(d => {
            if (d < today) return false;
            const c = board.codes[t.days[d]];
            return d > today || !c || c.end > hm || c.end < c.start;
        });
    }

    function pick() {
        app.textContent = '';
        const box = el('div', 'pick');
        const search = el('input');
        search.placeholder = '🔍 חיפוש שם';
        const list = el('div');
        const fill = () => {
            list.textContent = '';
            board.trainees.filter(t => t.name.includes(search.value.trim())).forEach(t =>
                list.appendChild(btn(t.name, () => { me = t.name; save(ME_KEY, me); asked = true; show(); })));
        };
        search.oninput = fill;
        box.append(el('h2', '', 'מי אתה?'), search, list, btn('להמשיך בלי לבחור', () => { me = ''; asked = true; show(); }, 'link'));
        app.appendChild(box);
        fill();
    }

    function show() {
        const mine = board.trainees.find(t => t.name === me);
        if (!mine && !asked) { pick(); return; }
        const all = weekDates(week);
        // ו׳ ושבת מוצגים רק כשיש בהם שיבוץ.
        const dates = all.filter((d, i) => i < 5 || board.trainees.some(t => t.days[d]));
        app.textContent = '';
        if (board.demo) app.appendChild(el('div', 'demo', '🧪 נתוני דמה — לא סידור אמיתי'));
        const tabs = el('div', 'tabs');
        ['השבוע', 'שבוע הבא'].forEach((label, i) => tabs.appendChild(btn(label, () => { week = i; show(); }, week === i ? 'on' : '')));
        app.appendChild(tabs);

        if (mine) {
            const card = el('div', 'mine');
            const d = nextShift(mine);
            card.append(el('b', '', mine.name), el('span', '', d ? ' · המשמרת הבאה:' : ' · אין משמרות קרובות'));
            if (d) {
                const v = mine.days[d];
                const line = el('div', '', `יום ${weekday(d)} ${short(d)} · ${v === 'H' ? 'חניכה' : v} `);
                if (hours(v)) { const h = el('bdi', '', hours(v)); h.dir = 'ltr'; line.appendChild(h); }
                card.appendChild(line);
            }
            app.appendChild(card);
        }

        const table = el('table'), head = el('tr');
        head.appendChild(el('th', '', 'שם'));
        dates.forEach(d => { const th = el('th', '', weekday(d)); th.append(el('br'), el('small', '', short(d))); head.appendChild(th); });
        table.appendChild(head);
        board.trainees.forEach(t => {
            const tr = el('tr', t === mine ? 'me' : '');
            tr.appendChild(el('td', 'name', t.name));
            dates.forEach(d => tr.appendChild(cell(t.days[d])));
            table.appendChild(tr);
        });
        app.appendChild(table);

        const legend = el('div', 'legend');
        Object.keys(board.codes).forEach(k => {
            const s = el('span');
            s.style.background = board.codes[k].color;
            const h = el('bdi', '', hours(k));
            h.dir = 'ltr';
            s.append(el('b', '', k + ' '), h);
            legend.appendChild(s);
        });
        app.appendChild(legend);
        if (board.updatedAt) {
            const at = new Date(board.updatedAt);
            app.appendChild(el('div', 'stamp', `עודכן ${short(iso(at))} ${at.toTimeString().slice(0, 5)}`));
        }
        app.appendChild(btn(mine ? 'לא אני? החלף שם' : 'בחירת השם שלי', () => { asked = false; me = ''; pick(); }, 'link'));
    }

    function message(text) { app.textContent = ''; app.appendChild(el('h2', '', text)); }
    // Firebase משמיט ענפים ריקים.
    function normalize(b) {
        b.codes = b.codes || {};
        b.trainees = Object.values(b.trainees || {});
        // #341: נשמרים כמה שבועות; מוצגים רק השבוע והבא.
        const shown = new Set(weekDates(0).concat(weekDates(1)));
        b.trainees.forEach(t => { t.days = Object.fromEntries(Object.entries(t.days || {}).filter(([d]) => shown.has(d))); });
        b.trainees = b.trainees.filter(t => Object.keys(t.days).length);
        return b;
    }
    async function start() {
        const env = window.V100_ENV || {};
        const key = new URLSearchParams(location.search).get('k') || '';
        if (!key) {
            if (!env.isTest) { message('צריך לפתוח את הקישור המלא שנשלח בקבוצה'); return; }
            board = Object.assign(demoBoard(), { demo: true });
        } else {
            if (!env.pub || !/^[a-f0-9]{32}$/.test(key)) { message('הקישור אינו תקין'); return; }
            try {
                const res = await fetch(`${env.pub.databaseURL}/boards/${key}/data.json`, { cache: 'no-store' });
                if (!res.ok) throw new Error(res.status);
                const data = await res.json();
                if (!data) { message('עדיין לא פורסם סידור'); return; }
                board = normalize(data);
            } catch (e) {
                if (!board) message('אין חיבור. נסו לרענן');
                return;
            }
        }
        me = load(ME_KEY);
        if (me) asked = true;
        show();
    }
    // חזרה לדף פתוח בטלפון: טוענים מחדש.
    document.addEventListener('visibilitychange', () => { if (!document.hidden && board && !board.demo && asked) start(); });
    start();
})();
