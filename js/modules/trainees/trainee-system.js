/* =========================================================
   TraineeSystem — מודול Vanilla JS מבודד
   ========================================================= */
// (#286: הועבר לבלוק של TraineeSystem כדי שיהיה מוגדר לפני כל renderList) 2026-11-26, #285, לפי בקשת לביא: חניך עם סטטוס סופי (t.archived + archiveReason)
// נשאר ברשימה, בממוצעים, בהתפלגויות ובבחירה בטפסים — רק מסומן בתג ולא נספר כ"פעיל".
function _traineeFinalStatusMeta(t) {
  if (!t || !t.archived) return null;
  const cat = (t.archiveReason && t.archiveReason.category) || 'other';
  const M = {
    // #286: head = צבע כותרת הכרטיס; fg/bg/bd = תווית בתיק החניך
    completed: { icon: '✅', label: 'סיים בהצלחה',  head: '#0C447C', fg: '#0C447C', bg: '#E6F1FB', bd: '#185FA5' },
    dropout:   { icon: '🚪', label: 'נשר',          head: '#5F5E5A', fg: '#444441', bg: '#F1EFE8', bd: '#888780' },
    transfer:  { icon: '↔️', label: 'עבר מסלול',    head: '#7D3C98', fg: '#5B2C6F', bg: '#F4ECF7', bd: '#BB8FCE' },
    other:     { icon: '📦', label: 'אחר',          head: '#85837B', fg: '#444441', bg: '#F4F3EF', bd: '#B4B2A9' }
  };
  const m = Object.assign({ cat }, M[cat] || M.other);
  if (cat === 'other' && t.archiveReason && t.archiveReason.categoryLabel) m.label = t.archiveReason.categoryLabel;
  return m;
}

// #286: רמה מוקפאת ברגע קביעת סטטוס סופי (t.archiveReason.frozenLevel).
function _computeTraineeLevelSnapshot(t) {
  const cfg = (typeof _getTraineeSummaryConfig === 'function') ? _getTraineeSummaryConfig() : { lowScoreRed: 5, lowScoreOrange: 8 };
  const scored = (t && t.lessons || []).filter(l => _lessonScoreAvg(l) !== null);
  if (!scored.length) return { avg: null, level: null, at: Date.now() };
  const avg = scored.reduce((sum, l) => sum + _lessonScoreAvg(l), 0) / scored.length;
  const level = avg < cfg.lowScoreRed ? 'red' : avg < cfg.lowScoreOrange ? 'yellow' : 'green';
  return { avg: Math.round(avg * 10) / 10, level, at: Date.now() };
}
function _frozenLevelOf(t) {
  const fl = t && t.archiveReason && t.archiveReason.frozenLevel;
  return fl || _computeTraineeLevelSnapshot(t); // גיבוי אם ההקפאה עוד לא נכתבה
}
function _levelChipHtml(fl) {
  const M = { green: ['#27ae60', 'מתקדם'], yellow: ['#f39c12', 'בינוני'], red: ['#e74c3c', 'מתקשה'] };
  const m = fl && fl.level && M[fl.level];
  const dot = c => `<span style="width:8px;height:8px;border-radius:50%;display:inline-block;background:${c};"></span>`;
  return m ? `${dot(m[0])} ${m[1]} · ${Number(fl.avg).toFixed(1)}` : `${dot('#b4b2a9')} ללא ציון`;
}
function _fsShortDate(ms) {
  if (!ms) return '';
  try { return new Date(ms).toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit', year: '2-digit' }); } catch(e) { return ''; }
}

const TRAINEE_INSIGHTS_CONFIG_KEY = 'v100_trainee_insights_config';
function _getInsightsConfig() {
  const defaults = {
    knowledgeGapThreshold: 15,    // פער בין "ידע" ל"תפעול" -> התרעה כתומה (משווה 2 מיומנויות — לא נתמך במבנה כלל-לפי-מיומנות-בודדת של טאב "ספי התרעות")
    decliningSevereDiff: -2,      // ירידה בין 3 שיעורים אחרונים לקודמים -> התרעה משמעותית
    decliningModerateDiff: -1,    // ירידה קלה
    improvingSevereDiff: 2,       // שיפור בולט
    improvingModerateDiff: 1,     // שיפור מתמיד
    readyMinLessons: 25,
    readyMinAvgPct: 85,
    inactivityDaysAlert: 14,
  };
  try {
    const saved = JSON.parse(localStorage.getItem(TRAINEE_INSIGHTS_CONFIG_KEY) || '{}');
    return { ...defaults, ...saved };
  } catch(e) { return defaults; }
}
function _saveInsightsConfig(cfg) {
  try { localStorage.setItem(TRAINEE_INSIGHTS_CONFIG_KEY, JSON.stringify(cfg)); } catch(e) {}
}
function _saveInsightsConfigFromUI() {
  const g = id => { const el = document.getElementById(id); return el ? parseFloat(el.value) : NaN; };
  const cfg = {
    knowledgeGapThreshold: g('ts-ins-gap') || 15,
    decliningSevereDiff:   g('ts-ins-decline-severe') || -2,
    decliningModerateDiff: g('ts-ins-decline-mild') || -1,
    improvingSevereDiff:   g('ts-ins-improve-severe') || 2,
    improvingModerateDiff: g('ts-ins-improve-mild') || 1,
    readyMinLessons:       g('ts-ins-ready-lessons') || 25,
    readyMinAvgPct:        g('ts-ins-ready-avg') || 85,
    inactivityDaysAlert:   g('ts-ins-inactivity') || 14,
  };
  _saveInsightsConfig(cfg);
  showToast('✅ הספים הנוספים נשמרו', 'success');
}

window.TraineeSystem = {
    container: null,
    trainees: [],
    instructors: [],
    currentId: null,
    selectedLessons: [],
    selectedTestKey: null,
    selectedTestResult: null,
    isSigned: false,
    canvas: null,
    ctx: null,
    drawing: false,
    db: null,
    traineesRef: null,
    instructorsRef: null,
    coursesRef: null,
    courses: [],
    currentCourseId: null,
    settingsRef: null,
    settings: null,

    init(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;
        this.container = container;
        // #293: init חוזר (יציאה ממצב דמו וכו') — מסירים עותקים שהועברו קודם לשורת הטאבים,
        // כדי שלא יישארו מזהים כפולים.
        ['ts-course-selector-wrap', 'ts-settings-btn'].forEach(id => {
            const old = document.getElementById(id);
            if (old && !container.contains(old)) old.remove();
        });
        container.innerHTML = this.getHTML();
        this.initFirebase();
        this.bindEvents();
        try { if (typeof _syncTraineeTopControls === 'function') _syncTraineeTopControls(); } catch(e) {}
        this.buildRoadmap();
        this.buildCourseTicks();
        this.$('main-view').classList.add('active-view');
        this.$('trainee-list').innerHTML = `
            <div style="grid-column:1/-1; text-align:center; padding:60px 0; color:#a0aec0;">
                <div style="width:44px;height:44px;border:4px solid #e2e8f0;border-top-color:#3498db;
                            border-radius:50%;animation:trainee-spin 0.8s linear infinite;margin:0 auto 16px;">
                </div>
                <div style="font-size:1em;">מתחבר למסד הנתונים...</div>
            </div>`;
        this.loadSettings().then(() => { this.applySkillLabels(); this.applySigVisibility(); });
        this.loadCourses().then(() => {
            this.loadData();
            // Fix (2026-08-23, per Lavi): the dashboard widgets (level/stage distribution,
            // "N/A" summary cards, etc.) were only ever refreshed by guessing with a fixed
            // setTimeout (150-200ms) BEFORE this async Firebase fetch resolved. On a slow
            // connection the guess ran out too early, so the panel kept showing zeros/N/A
            // until switching tabs happened to trigger another render attempt after the
            // data had already arrived. Refresh for real once the data is actually here.
            try {
                window._traineeSummaryCache = null;
                if (typeof _renderTraineeSummaryPanel === 'function') _renderTraineeSummaryPanel();
            } catch(e) {}
        });
        this._initLessonContent();
    },

    // #293: בורר הקורס וכפתור ההגדרות מועברים בזמן ריצה לשורת הטאבים (מחוץ למכל) —
    // רק עבורם יש חיפוש גם בכל הדף.
    _TOP_CTRL_IDS: { 'ts-course-select': 1, 'ts-course-selector-wrap': 1, 'ts-settings-btn': 1 },
    $(id) {
        if (!this.container) return null;
        const el = this.container.querySelector('#' + id);
        if (el || !this._TOP_CTRL_IDS[id]) return el;
        return document.getElementById(id);
    },

    getHTML() {
        return `
<div id="trainee-module" class="trainee-module">
<style>
    .trainee-module {
        --rail-dark: #1a2a3a;
        --rail-blue: #3498db;
        --bg: #f4f7f9;
        --danger: #e74c3c;
        --warning: #f39c12;
        --success: #27ae60;
        --neutral: #95a5a6;
        font-family: 'Segoe UI', system-ui, sans-serif;
        background: var(--bg);
        margin: 0;
        padding: 15px;
        color: #333;
        direction: rtl;
    }
    .trainee-module * { box-sizing: border-box; }
    .trainee-module .container { max-width: 1400px; margin: auto; }

    .trainee-module .view { display: none; background: white; padding: 35px; border-radius: 20px; box-shadow: 0 15px 35px rgba(0,0,0,0.1); margin-top: 10px; border-top: 6px solid var(--rail-blue); }
    .trainee-module .active-view { display: block; animation: trainee-fadeIn 0.3s ease; }
    @keyframes trainee-fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes trainee-spin { to { transform: rotate(360deg); } }

    .trainee-module header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 30px; flex-wrap: wrap; gap: 12px; }
    .trainee-module .header-title { margin: 0; font-size: 2em; color: var(--rail-dark); }

    .trainee-module .btn { padding: 12px 25px; border-radius: 10px; cursor: pointer; font-weight: bold; border: none; transition: 0.2s; }
    .trainee-module .btn:hover { filter: brightness(1.08); }
    .trainee-module .btn-blue  { background: var(--rail-blue); color: white; }
    .trainee-module .btn-dark  { background: var(--rail-dark); color: white; }
    .trainee-module .btn-ghost { background: #fff; border: 1px solid #ddd; color: #4a5568; }
    .trainee-module .btn-success { background: var(--success); color: white; width: 100%; font-size: 1.25em; margin-top: 30px; }
    /* 2026-09-23, #249: סרגל כלים קומפקטי — כפתורי אייקון עגולים (אופציה 3 שאושרה) */
    /* 2026-11-12, לפי בקשת לביא: כפתורי הכותרת — טקסט + אייקון, רקע בהיר ומסגרת צבעונית (הצעה א׳). */
    .trainee-module .ts-icon-btn { height:34px; padding:0 12px; border:1px solid #b4b2a9; border-radius:8px; background:#f1efe8; color:#444441; font-size:13px; font-weight:600; font-family:inherit; cursor:pointer; display:inline-flex; align-items:center; gap:6px; flex-shrink:0; white-space:nowrap; width:auto; margin:0; transition:background .15s, border-color .15s; }
    .trainee-module .ts-icon-btn .tsib-ic { font-size:15px; line-height:1; }
    .trainee-module .ts-icon-btn:hover { background:#e6e3d8; border-color:#888780; }
    .trainee-module .ts-icon-btn.tsib-purple { background:#eeedfe; border-color:#afa9ec; color:#3c3489; }
    .trainee-module .ts-icon-btn.tsib-purple:hover { background:#e1dffb; border-color:#7f77dd; }
    .trainee-module .ts-icon-btn.tsib-teal { background:#e1f5ee; border-color:#5dcaa5; color:#085041; }
    .trainee-module .ts-icon-btn.tsib-teal:hover { background:#cdeee1; border-color:#1d9e75; }
    .trainee-module .ts-icon-btn.active { background:#085041; border-color:#085041; color:#fff; }
    body.dark-mode .trainee-module .ts-icon-btn { background:#2c2c2a; border-color:#5f5e5a; color:#d3d1c7; }
    body.dark-mode .trainee-module .ts-icon-btn.tsib-purple { background:#26215c; border-color:#534ab7; color:#cecbf6; }
    body.dark-mode .trainee-module .ts-icon-btn.tsib-teal { background:#04342c; border-color:#0f6e56; color:#9fe1cb; }
    @media (max-width:600px) { .trainee-module .ts-icon-btn .tsib-lbl { display:none; } .trainee-module .ts-icon-btn { padding:0 9px; } }
    /* #293: כפתור ההגדרות יושב בשורת הטאבים (מחוץ ל-.trainee-module) — אותו עיצוב בדיוק */
    #trainee-subtab-controls .ts-icon-btn { height:34px; padding:0 12px; border:1px solid #b4b2a9; border-radius:8px; background:#f1efe8; color:#444441; font-size:13px; font-weight:600; font-family:inherit; cursor:pointer; display:inline-flex; align-items:center; gap:6px; flex-shrink:0; white-space:nowrap; width:auto; margin:0; transition:background .15s, border-color .15s; }
    #trainee-subtab-controls .ts-icon-btn .tsib-ic { font-size:15px; line-height:1; }
    #trainee-subtab-controls .ts-icon-btn:hover { background:#e6e3d8; border-color:#888780; }
    body.dark-mode #trainee-subtab-controls .ts-icon-btn { background:#2c2c2a; border-color:#5f5e5a; color:#d3d1c7; }
    @media (max-width:600px) { #trainee-subtab-controls .ts-icon-btn .tsib-lbl { display:none; } #trainee-subtab-controls .ts-icon-btn { padding:0 9px; } }
    /* #293 (תיקון עיצוב): בורר הקורס בשורת הטאבים — אותו גובה, מסגרת ורקע כמו כפתור ההגדרות, וצר יותר */
    #trainee-subtab-controls .ts-course-selector { height:34px; box-sizing:border-box; padding:0 10px; gap:6px; background:#f1efe8; border:1px solid #b4b2a9; border-radius:8px; margin:0; flex-shrink:1; min-width:0; }
    #trainee-subtab-controls .ts-course-selector > span { font-size:12px !important; color:#444441 !important; }
    #trainee-subtab-controls .ts-course-selector select { height:auto; padding:0; margin:0; font-size:13px; color:#444441; max-width:150px; text-overflow:ellipsis; }
    body.dark-mode #trainee-subtab-controls .ts-course-selector { background:#2c2c2a; border-color:#5f5e5a; }
    body.dark-mode #trainee-subtab-controls .ts-course-selector > span, body.dark-mode #trainee-subtab-controls .ts-course-selector select { color:#d3d1c7 !important; }
    @media (max-width:600px) { #trainee-subtab-controls .ts-course-selector select { max-width:120px; } }

    .trainee-module .panel { background: #f8f9fa; border: 1px solid #e0e0e0; border-radius: 15px; padding: 20px; margin-bottom: 25px; }
    .trainee-module .panel h4 { margin: 0 0 14px 0; color: var(--rail-dark); }
    .trainee-module .panel-row { display: flex; gap: 12px; flex-wrap: wrap; }
    .trainee-module .panel-row input { flex: 1; min-width: 180px; padding: 12px; border-radius: 8px; border: 1px solid #ccc; font-size: 1em; }

    .trainee-module #trainee-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 20px; }
    .trainee-module .trainee-card { background: white; border-radius: 16px; box-shadow: 0 5px 20px rgba(0,0,0,0.07); border-right: 8px solid var(--rail-blue); overflow: hidden; transition: 0.25s; cursor: pointer; }
    .trainee-module .trainee-card:hover { transform: translateY(-4px); box-shadow: 0 12px 28px rgba(0,0,0,0.12); }
    .trainee-module .card-top { background: linear-gradient(135deg, #1a2a3a, #2c4a6e); padding: 20px; position: relative; }
    /* Fix #79: trainee cards colored by their developing skill-rating average — green/yellow/red
       instead of a uniform blue. No scored lessons yet keeps the original blue (no verdict yet). */
    .trainee-module .trainee-card.level-green { border-right-color: #27ae60; }
    .trainee-module .trainee-card.level-green .card-top { background: linear-gradient(135deg, #1e5631, #27ae60); }
    .trainee-module .trainee-card.level-green .card-bar-fill { background: #27ae60; }
    .trainee-module .trainee-card.level-yellow { border-right-color: #f39c12; }
    .trainee-module .trainee-card.level-yellow .card-top { background: linear-gradient(135deg, #7a5c14, #f39c12); }
    .trainee-module .trainee-card.level-yellow .card-bar-fill { background: #f39c12; }
    .trainee-module .trainee-card.level-red { border-right-color: #e74c3c; }
    .trainee-module .trainee-card.level-red .card-top { background: linear-gradient(135deg, #7b241c, #e74c3c); }
    .trainee-module .trainee-card.level-red .card-bar-fill { background: #e74c3c; }
    /* #286: כרטיס עם סטטוס סופי — צבע לפי סטטוס (לא לפי רמה) */
    .trainee-module .trainee-card.fs-completed { border-right-color: #0C447C; }
    .trainee-module .trainee-card.fs-completed .card-top { background: #0C447C; }
    .trainee-module .trainee-card.fs-dropout { border-right-color: #5F5E5A; }
    .trainee-module .trainee-card.fs-dropout .card-top { background: #5F5E5A; }
    .trainee-module .trainee-card.fs-transfer { border-right-color: #7D3C98; }
    .trainee-module .trainee-card.fs-transfer .card-top { background: #7D3C98; }
    .trainee-module .trainee-card.fs-other { border-right-color: #85837B; }
    .trainee-module .trainee-card.fs-other .card-top { background: #85837B; }
    .trainee-module .card-fs-status { color: #fff; font-size: 0.92em; font-weight: 700; margin-top: 4px; }
    .trainee-module .card-fs-sub { color: rgba(255,255,255,0.85); font-size: 0.78em; margin-top: 2px; }
    .trainee-module .card-name { color: white; font-size: 1.2em; font-weight: 700; margin: 0 0 3px 0; }
    .trainee-module .card-sub  { color: #a0b4c8; font-size: 0.82em; }
    .trainee-module .card-bar  { height: 5px; background: rgba(255,255,255,0.15); border-radius: 3px; margin-top: 12px; }
    .trainee-module .card-bar-fill { height: 100%; background: var(--rail-blue); border-radius: 3px; }
    .trainee-module .card-bottom { padding: 14px 20px; display: flex; justify-content: space-between; align-items: center; }
    .trainee-module .card-count { font-size: 0.88em; color: #718096; font-weight: 600; }
    .trainee-module .card-acts  { display: flex; gap: 6px; }
    .trainee-module .cab { background: none; border: 1px solid #e2e8f0; border-radius: 7px; padding: 5px 10px; cursor: pointer; font-size: 0.8em; color: #4a5568; transition: 0.2s; }
    .trainee-module .cab:hover { background: #f7fafc; }
    .trainee-module .cab.del:hover { background: #fff5f5; border-color: var(--danger); color: var(--danger); }

    .trainee-module .ins-tags { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 8px; }
    .trainee-module .ins-tag { background: white; border: 1px solid #ddd; border-radius: 20px; padding: 5px 12px; font-size: 0.88em; display: inline-flex; align-items: center; gap: 6px; }
    .trainee-module .ins-tag button { background: none; border: none; color: var(--danger); cursor: pointer; font-weight: bold; }

    .trainee-module .roadmap-wrapper { position: relative; padding: 54px 0 0 0; margin: 40px 0 30px 0; overflow: visible; }
    .trainee-module .roadmap-container { width: 100%; height: 36px; background: #e9ecef; border-radius: 6px; position: relative; display: flex; border: 1px solid #ccc; overflow: hidden; }
    .trainee-module .roadmap-segment { height: 100%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 0.85em; position: relative; overflow: hidden; }
    .trainee-module .roadmap-segment span { position: relative; z-index: 2; text-shadow: 0 1px 3px rgba(0,0,0,0.3); pointer-events: none; }
    .trainee-module .seg-tick { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(0,0,0,0.15); z-index: 1; pointer-events: none; }
    .trainee-module .flag-anchor { position: absolute; bottom: 36px; width: 0; overflow: visible; display: flex; flex-direction: column; align-items: center; z-index: 5; pointer-events: none; }
    .trainee-module .flag-top  { font-size: 22px; line-height: 1; white-space: nowrap; }
    .trainee-module .flag-pole { width: 2px; height: 36px; background: #444; }
    .trainee-module .flag-pole-end { width: 3px; height: 40px; background: #111; }
    .trainee-module .train-marker { position: absolute; bottom: 36px; margin-bottom: 2px; width: 0; overflow: visible; white-space: nowrap; text-align: center; line-height: 1; transition: right 1.5s cubic-bezier(0.22, 1, 0.36, 1); z-index: 10; font-size: 30px; filter: drop-shadow(0 3px 5px rgba(0,0,0,0.2)); }

    .trainee-module .insight-box { background: #fff; border: 1px solid #e0e6ed; border-right: 5px solid var(--rail-blue); padding: 18px 20px; border-radius: 12px; margin-bottom: 28px; display: flex; align-items: flex-start; gap: 14px; box-shadow: 0 4px 10px rgba(0,0,0,0.03); }
    .trainee-module .insight-icon { font-size: 22px; }
    .trainee-module .insight-content b { color: var(--rail-dark); font-size: 1.05em; display: block; margin-bottom: 4px; }
    .trainee-module .insight-content span { color: #555; font-size: 0.95em; line-height: 1.5; }

    .trainee-module .section-title { font-size: 1.15em; font-weight: bold; margin: 28px 0 14px 0; color: var(--rail-dark); border-right: 5px solid var(--rail-blue); padding-right: 14px; }
    .trainee-module .stats-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 12px; }
    .trainee-module .stat-card { padding: 18px 8px; border-radius: 14px; text-align: center; color: white; font-weight: bold; box-shadow: 0 4px 12px rgba(0,0,0,0.1); }
    .trainee-module .stat-label { font-size: 0.74em; opacity: 0.95; margin-bottom: 6px; line-height: 1.3; }
    .trainee-module .stat-val   { font-size: 1.8em; }

    .trainee-module .log-header { background: #f8f9fa; width: 100%; padding: 16px 20px; border-radius: 12px; border: 1px solid #e0e0e0; margin-top: 28px; cursor: pointer; display: flex; justify-content: space-between; align-items: center; font-weight: bold; transition: 0.2s; }
    .trainee-module .log-header:hover { background: #edf2f7; }
    .trainee-module .log-body { display: none; overflow-x: auto; padding-top: 14px; }
    .trainee-module .log-body.open { display: block; }
    .trainee-module table { width: 100%; border-collapse: collapse; min-width: 750px; }
    .trainee-module th { background: #f1f3f5; padding: 13px; color: #555; font-size: 0.84em; border-bottom: 2px solid #dee2e6; text-align: center; }
    .trainee-module td { padding: 13px; border-bottom: 1px solid #eee; text-align: center; font-size: 0.9em; }
    .trainee-module .score-badge { background: #edf2f7; padding: 4px 8px; border-radius: 6px; font-weight: bold; font-size: 0.88em; margin: 0 2px; border: 1px solid #cbd5e0; }
    /* 2026-08-31, לפי בקשת לביא: כותרת/תאי המיומנויות ב"יומן שיעורים מלא" היו
       ראשי-תיבות קשיחים בקוד ("ר/ק/ס/נ/מ") שלא השתנו כשהמיומנויות עצמן שונו
       דרך ההגדרות הדינמיות. עכשיו הכותרת והתאים נבנים דינמית מ-settings.skills
       (ר' _renderHistorySkillsHeader/filterHistory) בתוך מבנה grid משותף לכותרת
       ולשורות, עם קו מפריד אנכי בין כל מיומנות — כך שרואים בבירור איזה ציון
       שייך לאיזו מיומנות, גם אם המספר/סדר/שמות משתנים. */
    .trainee-module .hist-skill-grid { display: flex; direction: rtl; }
    .trainee-module .hist-skill-grid > div { flex: 1; min-width: 22px; text-align: center; padding: 2px 3px; border-left: 1px solid #dde3ea; }
    .trainee-module .hist-skill-grid > div:first-child { border-left: none; }
    .trainee-module thead .hist-skill-grid > div { font-size: 0.82em; font-weight: bold; color: #556; }
    .trainee-module tbody .hist-skill-grid > div { font-size: 0.85em; color: #444; }

    .trainee-module .form-section { background: #2c3e50; color: white; padding: 30px; border-radius: 20px; margin-top: 40px; }
    .trainee-module .form-section h3 { margin: 0 0 24px 0; color: #f1c40f; font-size: 1.4em; border-bottom: 1px solid #3d5166; padding-bottom: 14px; }
    .trainee-module .form-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-bottom: 22px; }
    .trainee-module .fg label { display: block; margin-bottom: 8px; font-size: 0.88em; color: #b0c4d4; font-weight: 700; }
    .trainee-module .fg input, .trainee-module .fg select {
        width: 100%; padding: 11px 14px; border-radius: 8px;
        border: 2px solid #4a6278;
        background: #f8fafc; color: #1a2a3a;
        font-size: 0.95em; font-family: inherit;
        transition: border-color 0.2s;
    }
    .trainee-module .fg input:focus, .trainee-module .fg select:focus { outline: none; border-color: var(--rail-blue); background: white; }
    .trainee-module .fg select option { background: white; color: #1a2a3a; }

    .trainee-module .chips-label { font-size: 0.88em; color: #b0c4d4; font-weight: 700; display: block; margin-bottom: 10px; }
    .trainee-module #lesson-chips { display: flex; flex-wrap: wrap; gap: 7px; }

    .trainee-module .chip { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; border-radius: 8px; font-size: 0.85em; font-weight: 700; transition: 0.15s; flex-shrink: 0; }
    .trainee-module .chip-locked    { background: #3d5166; color: #8cb4cc; cursor: default; border: 1px solid rgba(255,255,255,0.1); }
    .trainee-module .chip-selected  { background: var(--success); color: white; cursor: pointer; border: 2px solid #1e8449; box-shadow: 0 2px 8px rgba(39,174,96,0.45); }
    .trainee-module .chip-available { background: #dff0fa; color: #1a3a5c; border: 2px solid #3498db; cursor: pointer; }
    .trainee-module .chip-disabled  { background: #1e2c3a; color: #445f72; opacity: 0.6; cursor: default; border: 1px solid rgba(255,255,255,0.05); }
    .trainee-module .chip-ms-blocked { background: #4a1a1a; color: #e07070; cursor: pointer; border: 1px solid #7a2a2a; opacity: 0.85; }
    .trainee-module .chip-ms-blocked { background: #4a1a1a; color: #e07070; cursor: pointer; border: 1px solid #7a2a2a; opacity: 0.85; }

    .trainee-module .skill-grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-top: 20px; }
    .trainee-module .skill-box { background: rgba(255,255,255,0.1); padding: 14px 8px 12px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.2); text-align: center; }
    .trainee-module .skill-box label { display: block; color: #f1c40f; font-size: 0.78em; margin-bottom: 10px; font-weight: bold; line-height: 1.4; min-height: 2.4em; display: flex; align-items: center; justify-content: center; }
    .trainee-module .skill-stepper { display: flex; align-items: center; justify-content: center; gap: 5px; }
    .trainee-module .skill-stepper button { width: 30px; height: 30px; border-radius: 50%; border: none; background: rgba(255,255,255,0.18); color: white; font-size: 1.3em; line-height: 1; font-weight: bold; cursor: pointer; transition: 0.15s; flex-shrink: 0; display: flex; align-items: center; justify-content: center; padding: 0; }
    .trainee-module .skill-stepper button:hover { background: rgba(255,255,255,0.35); transform: scale(1.1); }
    .trainee-module .skill-stepper input { width: 50px; padding: 8px 2px; text-align: center; font-size: 1.4em; font-weight: bold; border-radius: 8px; border: 2px solid #5a8099; background: #f0f4f8; color: #1a2a3a; -moz-appearance: textfield; }
    .trainee-module .skill-stepper input::-webkit-outer-spin-button,
    .trainee-module .skill-stepper input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
    .trainee-module .skill-stepper input:focus { outline: none; border-color: var(--rail-blue); background: white; }

    /* ── TraineeSystem Settings Modal ── */
    .ts-settings-overlay { position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9500;display:none;align-items:center;justify-content:center; }
    .ts-settings-overlay.open { display:flex; }
    .ts-settings-box { background:white;border-radius:18px;width:min(1200px,96vw);height:90vh;max-height:90vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl; }
    .ts-settings-head { display:flex;justify-content:space-between;align-items:center;padding:18px 22px;border-bottom:2px solid #eef2f8; }
    .ts-settings-head h3 { margin:0;font-size:17px;color:#1a2a3a; }
    .ts-settings-close { background:none;border:none;font-size:22px;cursor:pointer;color:#888;width:auto !important;padding:4px 8px; }
    .ts-settings-close:hover { color:#e74c3c; }
    /* ── Unified Daily Report Modal ── */
.unified-report-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9950;display:none;align-items:flex-start;justify-content:center;overflow-y:auto;padding:20px 0;}
.unified-report-overlay.open{display:flex;}
.unified-report-box{background:white;border-radius:18px;width:min(640px,96vw);margin:auto;direction:rtl;overflow:hidden;flex-shrink:0;}
.unified-report-head{display:flex;justify-content:space-between;align-items:center;padding:18px 22px;background:linear-gradient(135deg,#1a2a3a,#2c3e50);color:white;}
.unified-report-head h3{margin:0;font-size:17px;}
.unified-report-close{background:none;border:none;color:rgba(255,255,255,.7);font-size:24px;cursor:pointer;width:auto !important;padding:0 4px;line-height:1;}
.unified-report-close:hover{color:white;}
.unified-report-section{padding:20px 22px;border-bottom:2px solid #f0f4f8;}
.unified-report-section h4{margin:0 0 14px;font-size:14px;color:#1a2a3a;display:flex;align-items:center;gap:8px;}
.ur-field{margin-bottom:12px;}
.ur-field label{display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:5px;}
.ur-field input,.ur-field textarea,.ur-field select{width:100%;padding:9px 12px;border:1.5px solid #ddd;border-radius:8px;font-size:14px;direction:rtl;font-family:inherit;box-sizing:border-box;}
.ur-field input:focus,.ur-field textarea:focus{outline:none;border-color:#3498db;}
.ur-row-2{display:grid;grid-template-columns:1fr 1fr;gap:12px;}
.ur-num-field{display:flex;align-items:center;gap:8px;}
.ur-num-field input[type=number]{width:80px;text-align:center;flex-shrink:0;}
.ur-num-field label{font-size:13px;color:#555;flex:1;}
.ur-trainee-block{background:#f8faff;border:1.5px solid #dde8f5;border-radius:12px;padding:14px;margin-bottom:10px;position:relative;}
.ur-trainee-block-hdr{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;}
.ur-remove-feedback{background:none;border:none;color:#e74c3c;font-size:18px;cursor:pointer;width:auto !important;padding:0 4px;}
.ur-add-feedback-btn{width:100%;padding:10px;border:2px dashed #3498db;background:#f0f8ff;color:#2980b9;border-radius:9px;cursor:pointer;font-size:13px;font-weight:bold;margin-top:4px;}
.ur-add-feedback-btn:hover{background:#e0f2ff;}
.unified-report-footer{padding:14px 22px;display:flex;gap:10px;justify-content:flex-end;}
.unified-report-footer button{padding:10px 22px;border-radius:9px;font-size:13px;font-weight:bold;cursor:pointer;border:none;width:auto !important;}
.ur-btn-save{background:#27ae60;color:white;}
.ur-btn-cancel{background:#f0f4f8;color:#555;border:1px solid #ddd !important;}

/* Course selector */
    .ts-course-selector { display:flex;align-items:center;gap:8px;padding:6px 10px;background:#f0f4f8;border:1.5px solid #dde4f0;border-radius:10px;direction:rtl; }
    .ts-course-selector select { background:transparent;border:none;font-size:13px;font-weight:600;color:#1a2a3a;cursor:pointer;outline:none;direction:rtl;max-width:200px; }
    .ts-course-badge { font-size:10px;padding:2px 7px;border-radius:10px;font-weight:bold; }
    .ts-course-badge.active  { background:#d4edda;color:#155724; }
    .ts-course-badge.archived{ background:#f0f0f0;color:#888; }
    .ts-stabs { display:flex;gap:6px;padding:14px 22px 0;border-bottom:2px solid #eef2f8;flex-wrap:wrap; }
    .ts-stab { padding:8px 14px;border:none;background:none;cursor:pointer;font-size:13px;font-weight:600;color:#888;border-bottom:3px solid transparent;margin-bottom:-2px;border-radius:0;width:auto !important; }
    .ts-stab.active { color:#3498db;border-bottom-color:#3498db; }
    .ts-stab:hover:not(.active) { color:#555;background:#f8faff; }
    .ts-spanel { display:none;padding:20px 22px;overflow-y:auto;flex:1; }
    .ts-spanel.active { display:block; }
    .ts-settings-footer { padding:14px 22px;border-top:2px solid #eef2f8;display:flex;justify-content:flex-end;gap:10px; }
    .ts-settings-footer button { padding:9px 20px;border-radius:9px;font-size:13px;font-weight:bold;cursor:pointer;border:none;width:auto !important; }
    .ts-btn-save { background:#3498db;color:white; }
    .ts-btn-save:hover { background:#2980b9; }
    .ts-btn-cancel { background:#f0f4f8;color:#555;border:1px solid #ddd !important; }
    /* Skills tab */
    .ts-skill-row { display:flex;flex-direction:column;gap:6px;padding:9px 12px;background:#f8faff;border:1px solid #e0e8f5;border-radius:9px;margin-bottom:6px;cursor:grab; }
    .ts-skill-row:active { cursor:grabbing;background:#e8f0ff; }
    .ts-skill-row.drag-over { border-color:#3498db;background:#dff0fa; }
    .ts-skill-row-top { display:flex;align-items:center;gap:10px; }
    .ts-drag-handle { color:#bbb;font-size:16px;cursor:grab;flex-shrink:0; }
    .ts-skill-name-input { flex:1;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;font-family:inherit;direction:rtl; }
    .ts-skill-name-input:focus { outline:none;border-color:#3498db; }
    .ts-skill-del { background:none;border:none;color:#e74c3c;cursor:pointer;font-size:16px;padding:2px 6px;width:auto !important; }
    .ts-skill-desc-input { width:100%;padding:7px 10px;border:1.5px solid #e5eaf0;border-radius:7px;font-size:12px;font-family:inherit;direction:rtl;resize:vertical;box-sizing:border-box;color:#444;background:#fff; }
    .ts-skill-desc-input:focus { outline:none;border-color:#3498db; }
    .ts-skill-desc-label { font-size:11px;color:#8a95a5;margin-bottom:-2px; }
    /* 2026-09-01 תיקון: .skill-help-btn/.skill-help-popover הועברו לגמרי ל-CSS
       הגלובלי (ליד .unified-report-overlay) — כי מיקומן כאן, בתוך getHTML() של
       TraineeSystem, גרם להן להיות זמינות רק אחרי אתחול המודול הזה. טופס
       "סיכום יום" (openUnifiedReport) הוא פיצ'ר עצמאי בדף הראשי, לא תלוי ב-
       TraineeSystem — אם נפתח לפניו, ה-CSS פשוט לא היה קיים עדיין, וה-"ⓘ" נפתח
       ללא position:fixed בכלל (position:static דורס top/left), ולכן "קפץ" למקום
       אקראי בדף לפי סדר ה-DOM, לא ליד האייקון בפועל. ר' הגדרה גלובלית למעלה. */
    .stat-label .skill-help-btn { background:rgba(255,255,255,0.85);color:#1a2a3a; }
    .stat-label .skill-help-btn:hover { background:#fff; }
    .ts-add-btn { display:flex;align-items:center;justify-content:center;gap:6px;width:100%;padding:10px;border:2px dashed #3498db;background:#f0f8ff;color:#3498db;border-radius:9px;cursor:pointer;font-size:13px;font-weight:bold;margin-top:8px; }
    .ts-add-btn:hover { background:#e0f2ff; }
    /* Mission types tab */
    .ts-mission-row { display:flex;align-items:center;gap:10px;padding:9px 12px;background:#f8faff;border:1px solid #e0e8f5;border-radius:9px;margin-bottom:6px; }
    .ts-mission-locked { color:#888;font-size:11px;background:#f0f0f0;padding:2px 7px;border-radius:10px;flex-shrink:0; }
    /* Alert thresholds tab */
    .ts-alert-row { display:grid;grid-template-columns:1fr 70px 90px 90px 1fr auto;gap:6px;align-items:center;padding:8px 10px;background:#f8faff;border:1px solid #e0e8f5;border-radius:9px;margin-bottom:6px; }
    .ts-alert-row select,.ts-alert-row input[type=number] { padding:6px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:12px;font-family:inherit;direction:rtl; }
    .ts-alert-row input[type=text] { padding:6px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:12px;font-family:inherit;direction:rtl;width:100%; }
    .ts-sev-btn { padding:4px 8px;border:1.5px solid #ddd;border-radius:6px;cursor:pointer;font-size:13px;background:white;width:auto !important; }
    .ts-sev-btn.active { border-color:#3498db;background:#e0f2ff; }
    /* Load limits tab */
    .ts-load-row { display:grid;grid-template-columns:1fr 90px 90px;gap:10px;align-items:center;padding:9px 12px;background:#f8faff;border:1px solid #e0e8f5;border-radius:9px;margin-bottom:6px; }
    .ts-load-row input { padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;font-family:inherit;text-align:center;direction:rtl; }
    .ts-load-row input:focus { outline:none;border-color:#3498db; }
    .ts-col-header { display:grid;grid-template-columns:1fr 90px 90px;gap:10px;padding:0 12px;margin-bottom:4px; }
    .ts-col-header span { font-size:11px;font-weight:bold;color:#888;text-align:center; }
    .ts-col-header span:first-child { text-align:right; }
    /* Signature tab */
    .ts-toggle-row { display:flex;align-items:center;justify-content:space-between;padding:14px 16px;background:#f8faff;border:1px solid #e0e8f5;border-radius:12px; }
    .ts-toggle-label { font-size:14px;color:#1a2a3a;font-weight:600; }
    .ts-toggle-switch { position:relative;display:inline-block;width:52px;height:28px; }
    .ts-toggle-switch input { opacity:0;width:0;height:0; }
    .ts-toggle-slider { position:absolute;cursor:pointer;inset:0;background:#ccc;border-radius:34px;transition:.3s; }
    .ts-toggle-slider:before { position:absolute;content:"";height:22px;width:22px;right:3px;bottom:3px;background:white;border-radius:50%;transition:.3s; }
    .ts-toggle-switch input:checked + .ts-toggle-slider { background:#3498db; }
    .ts-toggle-switch input:checked + .ts-toggle-slider:before { transform:translateX(-24px); }
    .ts-saved-msg { font-size:12px;color:#27ae60;font-weight:bold;opacity:0;transition:opacity .4s; }
    .ts-saved-msg.show { opacity:1; }

    .trainee-module #sig-canvas { border: 2px dashed #cbd5e0; background: #fff; cursor: crosshair; touch-action: none; width: 100%; height: 140px; border-radius: 12px; display: block; }
    .trainee-module .sig-wrap { background: white; padding: 22px; border-radius: 14px; margin-top: 28px; text-align: center; }
    .trainee-module .sig-wrap label { color: var(--rail-dark); font-weight: bold; display: block; margin-bottom: 12px; }
    .trainee-module .sig-clear { background: none; border: none; color: var(--danger); cursor: pointer; font-size: 0.92em; margin-top: 10px; font-weight: bold; }

    .trainee-module .detail-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; flex-wrap: wrap; gap: 10px; }

    .trainee-module .chinuch-wrapper { margin: 12px 0 28px 0; }
    .trainee-module .chinuch-label { font-size: 0.85em; font-weight: 700; color: #718096; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; }
    .trainee-module .chinuch-label span { color: #a0aec0; font-weight: 400; }
    .trainee-module .chinuch-bar-outer { width: 100%; height: 22px; background: #e9ecef; border-radius: 4px; overflow: hidden; position: relative; border: 1px solid #ccc; }
    .trainee-module .chinuch-bar-fill { height: 100%; background: linear-gradient(to left, #8e44ad, #9b59b6); border-radius: 4px 0 0 4px; transition: width 1s ease; position: relative; overflow: hidden; }
    .trainee-module .chinuch-bar-fill::after {
        content: '';
        position: absolute; inset: 0;
        background-image: repeating-linear-gradient(
            to left,
            rgba(255,255,255,0) 0%, rgba(255,255,255,0) calc(100%/50 - 1px),
            rgba(255,255,255,0.25) calc(100%/50 - 1px), rgba(255,255,255,0.25) calc(100%/50)
        );
    }
    .trainee-module .chinuch-bar-ticks { position: absolute; inset: 0; display: flex; pointer-events: auto; }
    .trainee-module .chinuch-tick { flex: 1; border-left: 1px solid rgba(0,0,0,0.1); }
    .lesson-content-cell:hover { background: rgba(255,255,255,0.25); }
    /* Fix #97: small marker on any lesson-slot that already has "דגשי ביצוע" content
       saved, so it's visible at a glance without clicking every cell to check. */
    .lesson-content-mark { position:absolute; top:2px; left:50%; transform:translateX(-50%); width:7px; height:7px; border-radius:50%; background:#fff; border:1.5px solid #1a2a3a; box-shadow:0 1px 2px rgba(0,0,0,.4); pointer-events:none; }


    .trainee-module .alerts-title { font-size: 1.15em; font-weight: bold; margin: 28px 0 12px 0; color: var(--rail-dark); border-right: 5px solid var(--rail-blue); padding-right: 14px; }

    @media (max-width: 660px) {
        .trainee-module .view { padding: 18px; }
        .trainee-module .header-title { font-size: 1.5em; }
        .trainee-module #trainee-list { grid-template-columns: 1fr; }
        .trainee-module .form-grid-3 { grid-template-columns: 1fr; }
        .trainee-module .stats-row { grid-template-columns: repeat(3, 1fr); }
        .trainee-module .skill-grid { grid-template-columns: repeat(3, 1fr); }
    }
</style>

<div class="container">

    <div id="main-view" class="view">
        <header>
            <div class="ts-course-selector" id="ts-course-selector-wrap">
                <span style="font-size:11px;color:#888;white-space:nowrap;">📚 קורס:</span>
                <select id="ts-course-select" onchange="TraineeSystem.switchCourse(this.value)" style="width:auto !important;">
                  <option value="">טוען...</option>
                </select>
            </div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-inline-start:auto;">
                <button id="ts-add-trainee-btn" class="btn btn-blue" data-action="toggle-panel" data-panel="add-panel" style="width:auto;padding:8px 16px;font-size:13px;">+ חניך חדש</button>
                <span style="width:1px;height:22px;background:#e0e4ea;margin:0 4px;"></span>
                <button class="ts-icon-btn tsib-purple" data-action="show-reports" title="דוחות"><span class="tsib-ic">📊</span><span class="tsib-lbl">דוחות</span></button>
                <button id="notesSelectModeBtn" onclick="_toggleNotesSelectMode()" class="ts-icon-btn tsib-teal" title="בחר חניכים להצגה"><span class="tsib-ic">☑️</span><span class="tsib-lbl">בחירת חניכים</span></button>
                <button id="ts-archived-btn" class="ts-icon-btn" data-action="show-archived" title="חניכים שהוסרו" style="display:none;"><span class="tsib-ic">📦</span><span class="tsib-lbl">ארכיון</span></button>
                <button id="ts-settings-btn" class="ts-icon-btn" data-action="open-ts-settings" title="הגדרות" style="display:none;"><span class="tsib-ic">⚙️</span><span class="tsib-lbl">הגדרות</span></button>
            </div>
        </header>

        <div id="overload-alerts"></div>

        <!-- 2026-09-16, לפי בקשת לביא (#244): בר צף שמופיע כשמסומן חניך אחד לפחות
             (checkbox על כרטיס) — פותח את מסך "כל ההערות" מסונן מראש אליהם. -->
        <div id="notesSelectBar" style="display:none;align-items:center;justify-content:space-between;background:#8e44ad;color:#fff;border-radius:10px;padding:10px 16px;margin-bottom:14px;">
          <span style="font-size:13px;font-weight:700;">נבחרו <span id="notesSelectCount">0</span> חניכים</span>
          <div style="display:flex;gap:8px;">
            <button onclick="_openNotesForSelection()" style="width:auto;padding:7px 14px;background:#fff;color:#8e44ad;border:none;border-radius:7px;cursor:pointer;font-size:12px;font-weight:700;">📝 הצג הערות מרוכז</button>
            <button onclick="_clearNotesSelection()" style="width:auto;padding:7px 14px;background:transparent;color:#fff;border:1px solid rgba(255,255,255,.5);border-radius:7px;cursor:pointer;font-size:12px;">נקה בחירה</button>
          </div>
        </div>

        <div id="add-panel" style="display:none" class="panel">
            <h4>➕ הוספת חניכים</h4>
            <!-- Pending list — shown when more than one name queued -->
            <div id="add-panel-pending" style="display:none;margin-bottom:10px;padding:10px 12px;background:#f0fff4;border:1.5px solid #27ae60;border-radius:8px;">
              <div style="font-size:12px;font-weight:bold;color:#27ae60;margin-bottom:6px;">📋 ממתינים לשמירה:</div>
              <div id="add-panel-pending-list" style="display:flex;flex-direction:column;gap:4px;"></div>
            </div>
            <div class="panel-row">
                <input type="text" id="new-trainee-name" placeholder="שם מלא של החניך...">
                <button class="btn btn-blue"  data-action="confirm-add-trainee-another" style="background:#27ae60;">+ הוסף חניך נוסף</button>
                <button class="btn btn-blue"  data-action="confirm-add-trainee">💾 שמור הכל</button>
                <button class="btn btn-ghost" data-action="toggle-panel" data-panel="add-panel">ביטול</button>
            </div>
        </div>

        <div id="ins-panel" style="display:none" class="panel">
            <h4>👨‍🏫 ניהול מדריכים / חונכים</h4>
            <div class="panel-row">
                <input type="text" id="new-ins-name" placeholder="שם המדריך / חונך...">
                <button class="btn btn-dark" data-action="add-instructor">הוסף</button>
            </div>
            <div id="ins-tags" class="ins-tags"></div>
        </div>

        <div id="trainee-list"></div>
        <p id="empty-msg" style="display:none; text-align:center; color:#a0aec0; margin-top:40px; font-size:1.05em;">
            אין חניכים עדיין — לחץ על "+ חניך חדש"
        </p>
    </div>

    <div id="detail-view" class="view">
        <!-- 2026-10-06, #263, לפי בקשת לביא: חזרה+הדפסה בשורה אחת (ההדפסה לא הייתה בשימוש ותפסה שורה שלמה) -->
        <div class="detail-top" style="margin-bottom:10px;flex-wrap:nowrap;">
            <button class="btn btn-ghost" data-action="show-main" style="flex:1;width:auto;padding:10px 16px;">← חזרה לרשימה</button>
            <button class="btn btn-dark"  data-action="print" title="הדפס / שמור כ-PDF" style="width:auto;padding:10px 16px;white-space:nowrap;">🖨️ הדפס</button>
        </div>
        <div id="det-nav" style="display:none;align-items:center;justify-content:space-between;gap:8px;margin:0 0 16px;"></div>

        <div id="pdf-content">
            <h1 id="det-name" style="margin:0 0 4px; font-size:2.5em; color:var(--rail-dark); font-weight:800; display:inline-block;"></h1>
            <span id="det-level-badge" style="display:inline-block;margin-right:10px;vertical-align:middle;"></span>
            <p id="det-sub" style="color:#a0aec0; margin:0 0 8px; font-size:0.93em;"></p>
            <div id="det-milestones" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;"></div>
            <div id="det-final-actions" style="display:none;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:12px;"></div>
            <div id="det-progress-chart" style="margin-bottom:14px;"></div>

            <div style="margin: 36px 0 10px 0;">
                <div style="font-size:0.85em; font-weight:700; color:#718096; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center;">
                    <span>📍 התקדמות קורס</span>
                    <span>
                        <span id="course-count" style="color:#a0aec0; font-weight:400;">שיעור 0 / 50</span>
                        <span id="target-edit-wrap" style="display:none;margin-right:8px;font-weight:400;color:#4a7fd6;cursor:pointer;" title="לחץ לשינוי יעד שיעורי סיטאדיס לחניך זה" onclick="TraineeSystem.editSitadisTarget()">
                            🎯 יעד: <span id="target-edit-val" contenteditable="false" style="border-bottom:1px dashed #4a7fd6;padding:0 2px;">50</span>
                        </span>
                        <span id="opend-edit-wrap" style="display:none;margin-right:8px;font-weight:400;color:#b7791f;cursor:pointer;" title="לחץ לשינוי סוף שלב התפעול לחניך זה (ברירת מחדל 30)" onclick="TraineeSystem.editOpEnd()">
                            תפעול עד: <span id="opend-edit-val" contenteditable="false" style="border-bottom:1px dashed #b7791f;padding:0 2px;">30</span>
                        </span>
                    </span>
                </div>

                <div style="position:relative; padding-top:40px; overflow:visible;">
                    <div id="flag-10" style="position:absolute; bottom:32px; right:20%; width:0; overflow:visible; pointer-events:none; z-index:10;">
                        <div style="position:absolute; bottom:0; left:-1px; width:2px; height:8px; background:#e74c3c;"></div>
                        <div style="position:absolute; bottom:8px; left:-6px; font-size:18px; line-height:1;">🚩</div>
                    </div>
                    <div id="flag-30" style="position:absolute; bottom:32px; right:60%; width:0; overflow:visible; pointer-events:none; z-index:10;">
                        <div style="position:absolute; bottom:0; left:-1px; width:2px; height:8px; background:#e74c3c;"></div>
                        <div style="position:absolute; bottom:8px; left:-6px; font-size:18px; line-height:1;">🚩</div>
                    </div>
                    <div style="position:absolute; bottom:32px; right:100%; width:0; overflow:visible; pointer-events:none; z-index:10;">
                        <div style="position:absolute; bottom:0; left:-1px; width:2px; height:8px; background:#e74c3c;"></div>
                        <div style="position:absolute; bottom:8px; left:-6px; font-size:18px; line-height:1;">🏁</div>
                    </div>

                    <div id="train-marker"
                         style="position:absolute; bottom:32px; right:0%;
                                transform:translateX(50%);
                                font-size:26px; line-height:1; z-index:20;
                                transition:right 1.4s cubic-bezier(0.22,1,0.36,1);
                                filter:drop-shadow(0 2px 4px rgba(0,0,0,0.2));
                                pointer-events:none;">
                        🚂
                    </div>

                    <div id="course-ticks-numbers" style="position:relative;height:9px;margin-bottom:1px;"></div>
                    <div id="course-bar-outer"
                         style="width:100%; height:32px; border-radius:6px;
                                overflow:hidden; position:relative; border:1px solid #ccc;">
                        <div id="zone-tech" style="position:absolute;top:0;bottom:0;right:0;width:20%;
                                    background:#3498db;display:flex;align-items:center;
                                    justify-content:center;color:white;font-size:0.8em;font-weight:700;
                                    text-shadow:0 1px 2px rgba(0,0,0,0.3);">תחזוקה</div>
                        <div id="zone-ops" style="position:absolute;top:0;bottom:0;right:20%;width:40%;
                                    background:#d4a017;display:flex;align-items:center;
                                    justify-content:center;color:#1a2a3a;font-size:0.8em;font-weight:700;">תפעול</div>
                        <div id="zone-comm" style="position:absolute;top:0;bottom:0;right:60%;width:40%;
                                    background:#27ae60;display:flex;align-items:center;
                                    justify-content:center;color:white;font-size:0.8em;font-weight:700;
                                    text-shadow:0 1px 2px rgba(0,0,0,0.3);">נוסעים</div>
                        <div id="course-ticks" style="position:absolute;inset:0;"></div>
                    </div>
                </div>
            </div>

            <div id="orbus-section" style="display:none;margin:20px 0 10px;">
              <div style="font-size:0.85em;font-weight:700;color:#718096;margin-bottom:8px;display:flex;justify-content:space-between;">
                <span id="orbus-title">🚋 הסבה לנייד · אורבוס</span>
                <span id="orbus-count" style="color:#a0aec0;font-weight:400;">0 / 7 שיעורים</span>
              </div>
              <div id="orbus-ticks-numbers" style="position:relative;height:9px;margin-bottom:1px;"></div>
              <div id="orbus-bar-outer" style="width:100%;height:28px;border-radius:6px;overflow:hidden;position:relative;border:1px solid #ccc;background:#eee;">
                <div id="orbus-bar-fill" style="position:absolute;top:0;bottom:0;right:0;width:0%;background:#e67e22;transition:width .8s ease;"></div>
                <div id="orbus-ticks" style="position:absolute;inset:0;"></div>
              </div>
            </div>

            <div id="lessonContentModal" style="display:none;position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:9999;align-items:center;justify-content:center;">
              <div style="background:white;border-radius:14px;max-width:420px;width:90%;padding:22px 24px;direction:rtl;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                  <h3 style="margin:0;font-size:16px;color:#1a2a3a;">📌 דגשי ביצוע — <span id="lc-modal-type"></span> שיעור <span id="lc-modal-num"></span></h3>
                  <button onclick="TraineeSystem.closeLessonContent()" style="background:none;border:none;font-size:20px;cursor:pointer;color:#888;">×</button>
                </div>
                <div id="lc-modal-body" style="font-size:14px;color:#333;line-height:1.6;white-space:pre-wrap;"></div>
              </div>
            </div>

            <div id="chinuch-section" class="chinuch-wrapper" style="display:none;">
                <div class="chinuch-label">
                    חניכה מעשית
                    <span id="chinuch-count">0 / 50 שיעורים</span>
                </div>
                <div id="chinuch-ticks-numbers" style="position:relative;height:9px;margin-bottom:1px;"></div>
                <div class="chinuch-bar-outer">
                    <div id="chinuch-bar-fill" class="chinuch-bar-fill" style="width:0%"></div>
                    <div class="chinuch-bar-ticks" id="chinuch-ticks"></div>
                </div>
            </div>

            <div class="alerts-title">תובנות והמלצות</div>
            <div id="alerts-container"></div>

            <div class="section-title">סטטוס כשירות</div>
            <div class="stats-row" id="stats-row"></div>

            <div class="log-header" data-action="toggle-log">
                <span>📋 יומן שיעורים מלא והערות מדריכים</span>
                <span>לחץ להצגה/הסתרה ▼</span>
            </div>
            <div id="log-body" class="log-body open">
                <table>
                    <thead>
                        <tr>
                          <th>תאריך</th><th>משימה</th><th>שיעורים</th><th>מדריך</th>
                          <th id="history-skills-th">ר/ק/ס/נ/מ</th><th>הערות</th>
                          <th><select id="history-filter" onchange="TraineeSystem.filterHistory(this.value)" style="font-size:10px;padding:2px 4px;border:1px solid #ddd;border-radius:4px;direction:rtl;">
                            <option value="all">כל הסוגים</option>
                            <option value="קורס מעשי סיטאדיס">קורס מעשי סיטאדיס</option>
                            <option value="קורס מעשי אורבוס">קורס מעשי אורבוס</option>
                            <option value="חניכה">חניכה</option>
                            <option value="כשירות מעשית/ שעות נוספות">כשירות</option>
                          </select></th>
                        </tr>
                    </thead>
                    <tbody id="history-tbody"></tbody>
                </table>
            </div>
        </div>

        <details class="form-section-details" style="margin-top:12px;">
            <summary style="cursor:pointer;padding:14px 16px;background:rgba(255,255,255,0.08);border-radius:12px;font-size:15px;font-weight:bold;color:#f1c40f;list-style:none;display:flex;align-items:center;justify-content:space-between;">
              <span>✍️ דיווח משוב יומי</span>
              <span style="font-size:11px;color:rgba(255,255,255,0.5);font-weight:400;">לחץ לפתיחה ▼</span>
            </summary>
        <div class="form-section">
            <div class="form-grid-3">
                <div class="fg"><label>תאריך</label><input type="date" id="in-date"></div>
                <div class="fg">
                    <label>סוג משימה</label>
                    <select id="in-mission">
                        <option value="קורס מעשי סיטאדיס">קורס מעשי סיטאדיס</option>
                        <option value="חניכה">חניכה</option>
                        <option value="כשירות מעשית/ שעות נוספות">כשירות מעשית/ שעות נוספות</option>
                    </select>
                </div>
                <div class="fg"><label id="in-ins-label">מדריך / חונך</label><select id="in-ins"></select></div>
            </div>

            <span class="chips-label">סמן שיעורים שבוצעו (שמור על רצף):</span>
            <div id="lesson-chips"></div>
            <div id="test-chips-wrap" style="margin-top:8px;"></div>
            <div class="fg" id="extra-wrap" style="display:none; margin-top:12px;">
                <input type="text" id="in-extra" placeholder="פרט נושא השיעור / הכשירות...">
                <!-- 2026-08-24, לפי בקשת לביא: מספר שעות בפועל למפגש "שעות נוספות/כשירות",
                     כדי שדוחות יוכלו להציג סכום שעות ולא רק ספירת מפגשים. -->
                <input type="number" id="in-extra-hours" min="0" max="24" step="0.5" placeholder="משך (שעות)" style="margin-top:6px;width:140px;">
            </div>

            <div class="skill-grid" id="skill-grid-container">
                <div class="skill-box"><label id="skill-label-s1">מערכות רכבת</label><div class="skill-stepper"><button type="button" data-skill="s1" data-delta="-1">−</button><input type="number" id="s1" min="1" max="10" placeholder="—"><button type="button" data-skill="s1" data-delta="1">+</button></div></div>
                <div class="skill-box" id="s2-box"><label id="skill-label-s2">מבנה דיפו</label><div class="skill-stepper"><button type="button" data-skill="s2" data-delta="-1">−</button><input type="number" id="s2" min="1" max="10" placeholder="—"><button type="button" data-skill="s2" data-delta="1">+</button></div></div>
                <div class="skill-box"><label id="skill-label-s3">תפעול סטיק</label><div class="skill-stepper"><button type="button" data-skill="s3" data-delta="-1">−</button><input type="number" id="s3" min="1" max="10" placeholder="—"><button type="button" data-skill="s3" data-delta="1">+</button></div></div>
                <div class="skill-box"><label id="skill-label-s4">נהלים</label><div class="skill-stepper"><button type="button" data-skill="s4" data-delta="-1">−</button><input type="number" id="s4" min="1" max="10" placeholder="—"><button type="button" data-skill="s4" data-delta="1">+</button></div></div>
                <div class="skill-box"><label id="skill-label-s5">משמעת</label><div class="skill-stepper"><button type="button" data-skill="s5" data-delta="-1">−</button><input type="number" id="s5" min="1" max="10" placeholder="—"><button type="button" data-skill="s5" data-delta="1">+</button></div></div>
            </div>
            <!-- 2026-08-27, לפי בקשת לביא: התוכן הסטטי מעל הוא ברירת מחדל בלבד (למקרה
                 שההגדרות עוד לא נטענו) — renderSkillGrid() דורס אותו בפועל בכל טעינה
                 כדי לתמוך במספר/סדר/שמות מיומנויות דינמי לגמרי, כמו בטופס "סיכום יום". -->
            <div id="s2-hint" style="font-size:0.78em;color:#b0c4d4;margin-top:8px;text-align:center;"></div>

            <div class="fg" style="margin-top:20px;">
                <textarea id="in-notes" rows="3"
                    placeholder="הערות מקצועיות, דגשים לשיפור או נקודות לשימור..."
                    style="width:100%; padding:14px; border-radius:10px; border:2px solid #4a6278; background:#f8fafc; color:#1a2a3a; font-family:inherit; font-size:0.95em; resize:vertical;"></textarea>
            </div>

            <div class="sig-wrap" id="ts-sig-wrap">
                <label>חתימת המדריך / חונך לאישור:</label>
                <canvas id="sig-canvas"></canvas>
                <button class="sig-clear" data-action="clear-sig">✖ נקה חתימה</button>
            </div>

            <button class="btn btn-success" data-action="save-lesson">💾 שמור משוב במערכת</button>
        </div>
        </details>
    </div>
</div>

<!-- ── TraineeSystem Settings Modal ─────────────────── -->
<div id="ts-settings-overlay" class="ts-settings-overlay">
  <div class="ts-settings-box">
    <div class="ts-settings-head">
      <h3>⚙️ הגדרות מערכת חניכים ומשוב</h3>
      <button class="ts-settings-close" data-action="close-ts-settings">×</button>
    </div>
    <div class="ts-stabs">
      <button class="ts-stab active" data-ts-tab="skills">🎯 מיומניות</button>
      <button class="ts-stab" data-ts-tab="missions">📋 סוגי משימות</button>
      <button class="ts-stab" data-ts-tab="alerts">🔔 ספי התרעות</button>
      <button class="ts-stab" data-ts-tab="load">⚖️ הגבלות עומס</button>
      <button class="ts-stab" data-ts-tab="sig">✍️ חתימה</button>
      <button class="ts-stab" data-ts-tab="instructors">👨‍🏫 מדריכים</button>
      <button class="ts-stab" data-ts-tab="courses">📚 קורסים</button>
      <button class="ts-stab" data-ts-tab="reportfields">📋 שדות דיווח</button>
      <button class="ts-stab" data-ts-tab="milestones">🏁 אבני דרך</button>
      <button class="ts-stab" data-ts-tab="tracks">🛤️ מסלולי הכשרה</button>
      <button class="ts-stab" data-ts-tab="types">🏷️ סוגי חניכים</button>
      <button class="ts-stab" data-ts-tab="mentors">🎓 חונכים</button>
      <button class="ts-stab" data-ts-tab="highlights" id="ts-tab-highlights-btn" style="display:none;">📌 דגשי ביצוע</button>
    </div>
    <!-- Tab: Skills -->
    <div class="ts-spanel active" id="ts-panel-skills">
      <p style="font-size:12px;color:#888;margin:0 0 12px;">גרור לשינוי סדר. שינוי שם לא פוגע בנתונים קיימים (מיפוי לפי מיקום).</p>
      <div id="ts-skills-list"></div>
      <button class="ts-add-btn" data-action="ts-add-skill">+ הוסף מיומנות</button>
      <hr style="border:none;border-top:1px solid #eee;margin:18px 0;">
      <div class="ts-toggle-row">
        <span class="ts-toggle-label">דירוג מיומנויות חובה בטפסי משוב (למעט שיעורי טסט)</span>
        <label class="ts-toggle-switch">
          <input type="checkbox" id="ts-skill-rating-required" checked>
          <span class="ts-toggle-slider"></span>
        </label>
      </div>
      <p style="font-size:12px;color:#888;margin:12px 0 0;">כאשר דולק (ברירת מחדל) — לא ניתן לשמור "הוסף משוב" או לשלוח "סיכום יום" בלי לדרג את כל המיומנויות. כיבוי הופך את הדירוג לאופציונלי בשני המקומות. לא חל על שיעורי טסט — שם הדירוג תמיד אופציונלי.</p>
    </div>
    <!-- Tab: Mission types -->
    <div class="ts-spanel" id="ts-panel-missions">
      <p style="font-size:12px;color:#888;margin:0 0 12px;">סוגי המשימות במערכת — כולם נעולים. ניתן להוסיף סוגים נוספים חופשיים.</p>
      <div id="ts-missions-list"></div>
      <button class="ts-add-btn" data-action="ts-add-mission">+ הוסף סוג משימה</button>
    </div>
    <!-- Tab: Alert thresholds -->
    <div class="ts-spanel" id="ts-panel-alerts">
      <p style="font-size:12px;color:#888;margin:0 0 10px;">כללי התרעה על ביצועי חניך לפי מיומנות — אלה בדיוק ה"תובנות והמלצות" (🔴/🟠) שמופיעות בתיק כל חניך. כל שורה: אם ממוצע המיומנות הנבחרת עומד בתנאי (מתחת/מעל לסף), תוצג ההתרעה בטקסט שקבעת, בצבע לפי החומרה.</p>
      <div style="display:grid;grid-template-columns:1fr 70px 90px 90px 1fr auto;gap:6px;padding:0 10px;margin-bottom:4px;">
        <span style="font-size:11px;font-weight:bold;color:#888;">מיומנות</span>
        <span style="font-size:11px;font-weight:bold;color:#888;text-align:center;">סף %</span>
        <span style="font-size:11px;font-weight:bold;color:#888;text-align:center;">כיוון</span>
        <span style="font-size:11px;font-weight:bold;color:#888;text-align:center;">חומרה</span>
        <span style="font-size:11px;font-weight:bold;color:#888;">טקסט</span>
        <span></span>
      </div>
      <div id="ts-alerts-list"></div>
      <button class="ts-add-btn" data-action="ts-add-alert">+ הוסף כלל</button>

      <div style="margin-top:20px;padding-top:16px;border-top:1.5px dashed #ddd;">
        <p style="font-size:12px;color:#888;margin:0 0 10px;">כללים נוספים (משווים בין מיומנויות/מגמות, לא נתמכים בטבלה למעלה):</p>
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">פער בין "ידע כללי" ל"תפעול" (%) שמפעיל התרעה</label>
            <input type="number" id="ts-ins-gap" min="1" max="100" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">ירידה חדה בין 3 שיעורים אחרונים לקודמים (נק')</label>
            <input type="number" id="ts-ins-decline-severe" step="0.5" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">ירידה קלה (נק')</label>
            <input type="number" id="ts-ins-decline-mild" step="0.5" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">שיפור בולט (נק')</label>
            <input type="number" id="ts-ins-improve-severe" step="0.5" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">שיפור מתמיד (נק')</label>
            <input type="number" id="ts-ins-improve-mild" step="0.5" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">מינימום שיעורים ל"מוכן למעבר למחלקת נהגים"</label>
            <input type="number" id="ts-ins-ready-lessons" min="1" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">ממוצע מינימלי בכל המיומנויות ל"מוכן למעבר למחלקת נהגים" (%)</label>
            <input type="number" id="ts-ins-ready-avg" min="1" max="100" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
            <label style="font-size:12px;color:#555;flex:1;">ימים ללא שיעור לתזכורת המשך הכשרה</label>
            <input type="number" id="ts-ins-inactivity" min="1" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">
          </div>
          <button onclick="_saveInsightsConfigFromUI()" style="width:auto;padding:8px 16px;background:var(--success);color:white;border:none;border-radius:8px;font-size:13px;font-weight:bold;cursor:pointer;align-self:flex-start;">💾 שמור ספים נוספים</button>
        </div>
      </div>
      <!-- #284: סף בטיחותי-קריטי נפרד + טקסטים ניתנים לעריכה (נבנה ב-_renderInsightRulesSection) -->
      <div id="ts-insight-rules" style="margin-top:20px;padding-top:16px;border-top:1.5px dashed #ddd;"></div>
    </div>
    <!-- Tab: Load limits -->
    <div class="ts-spanel" id="ts-panel-load">
      <p style="font-size:12px;color:#888;margin:0 0 10px;">4 רמות קבועות — ממוצע מינימלי ומקסימום שיעורים ליום.</p>
      <div class="ts-col-header">
        <span>שם רמה</span>
        <span>ממוצע מינ %</span>
        <span>מקס שיעורים/יום</span>
      </div>
      <div id="ts-load-list"></div>
    </div>
    <!-- Tab: Signature -->
    <div class="ts-spanel" id="ts-panel-sig">
      <div class="ts-toggle-row">
        <span class="ts-toggle-label">חתימת מדריך נדרשת בטפסי משוב</span>
        <label class="ts-toggle-switch">
          <input type="checkbox" id="ts-sig-required" checked>
          <span class="ts-toggle-slider"></span>
        </label>
      </div>
      <p style="font-size:12px;color:#888;margin:12px 0 0;">כאשר מכובה — שדה החתימה לא יוצג בטופס המשוב.</p>
      <hr style="border:none;border-top:1px solid #eee;margin:18px 0;">
      <div class="ts-toggle-row">
        <span class="ts-toggle-label">הערות ב"יומן שיעורים מלא והערות מדריכים" גלויות למדריכים</span>
        <label class="ts-toggle-switch">
          <input type="checkbox" id="ts-lesson-notes-visible" checked>
          <span class="ts-toggle-slider"></span>
        </label>
      </div>
      <p style="font-size:12px;color:#888;margin:12px 0 0;">כאשר דולק (ברירת מחדל) — עמודת "הערות" בטבלת יומן השיעורים בתיק החניך מוצגת גם למדריכים. כיבוי מסתיר אותה מהם (מוצגת רק למנהל). אינו משפיע על ההערה עצמה שהוגשה בטופס סיכום יום.</p>
    </div>
    <!-- Tab: Courses -->
    <div class="ts-spanel" id="ts-panel-courses">
      <p style="font-size:12px;color:#888;margin:0 0 14px;">נהל קורסים ואת סדר העדיפות שלהם. הקורס המוגדר כ"ראשי" יוצג כברירת מחדל ויהיה זמין לשיוך חניכים לנסיעות.</p>
      <div id="ts-courses-list"></div>
      <div style="margin-top:14px;padding:14px;background:#f0f8ff;border:1.5px dashed #3498db;border-radius:10px;">
        <div style="font-size:13px;font-weight:bold;color:#2980b9;margin-bottom:10px;">➕ קורס חדש</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
          <div style="flex:1;min-width:140px;">
            <label style="font-size:11px;color:#888;display:block;margin-bottom:4px;">שם הקורס</label>
            <input id="ts-new-course-name" type="text" placeholder="קורס נהגים ב׳..." style="width:100%;padding:8px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;box-sizing:border-box;">
          </div>
          <div style="min-width:120px;">
            <label style="font-size:11px;color:#888;display:block;margin-bottom:4px;">תאריך התחלה</label>
            <input id="ts-new-course-date" type="date" style="width:100%;padding:8px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;box-sizing:border-box;">
          </div>
          <button data-action="ts-add-course" style="padding:9px 16px;background:#3498db;color:white;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:bold;width:auto !important;white-space:nowrap;">+ צור קורס</button>
        </div>
      </div>
    </div>
    <!-- Tab: Report Custom Fields -->
    <div class="ts-spanel" id="ts-panel-reportfields">
      <p style="font-size:12px;color:#888;margin:0 0 14px;">הוסף שדות מותאמים לטופס סיכום היום. מדריכים יראו שדות אלה בעת מילוי הסיכום היומי.</p>
      <div id="ur-settings-list"></div>
      <div style="margin-top:12px;padding:12px 14px;background:#f0f8ff;border:1.5px dashed #3498db;border-radius:10px;">
        <div style="font-size:13px;font-weight:bold;color:#2980b9;margin-bottom:10px;">+ שדה חדש</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
          <div style="flex:1;min-width:140px;">
            <label style="font-size:11px;color:#888;display:block;margin-bottom:4px;">שם השדה</label>
            <input id="ur-new-field-name" type="text" placeholder="למשל: נסיעות תחת פיקוח..." style="width:100%;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;box-sizing:border-box;">
          </div>
          <div style="min-width:100px;">
            <label style="font-size:11px;color:#888;display:block;margin-bottom:4px;">סוג</label>
            <select id="ur-new-field-type" style="width:100%;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;">
              <option value="text">טקסט</option>
              <option value="number">מספר</option>
              <option value="checkbox">תיבת סימון</option>
            </select>
          </div>
          <button onclick="_urAddCustomField()" style="padding:8px 14px;background:#3498db;color:white;border:none;border-radius:7px;cursor:pointer;font-size:13px;font-weight:bold;width:auto !important;">הוסף</button>
        </div>
      </div>
    </div>
    <!-- Tab: Instructors -->
    <div class="ts-spanel" id="ts-panel-instructors">
      <p style="font-size:12px;color:#888;margin:0 0 14px;">הוסף או הסר מדריכים / חונכים מהמערכת.</p>
      <div style="display:flex;gap:8px;margin-bottom:12px;">
        <input type="text" id="ts-ins-input" placeholder="שם המדריך / חונך..." style="flex:1;padding:9px 12px;border:1.5px solid #ddd;border-radius:8px;font-size:16px;direction:rtl;font-family:inherit;">
        <button data-action="ts-add-instructor" style="padding:9px 16px;background:#1a2a3a;color:white;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:bold;width:auto !important;">הוסף</button>
      </div>
      <div id="ts-ins-tags" style="display:flex;flex-wrap:wrap;gap:8px;"></div>
    </div>
    <!-- Tab: Milestones -->
    <div class="ts-spanel" id="ts-panel-tracks">
      <h3 style="margin:0 0 4px;font-size:15px;color:#1a2a3a;">🛤️ מסלולי הכשרה</h3>
      <p style="font-size:12px;color:#888;margin:0 0 14px;">תבנית קבועה: הכשרה לנהג (חובה) ← הסבה לנייד (אופציונלי) ← חניכה (אופציונלי). שם המסלול נבנה מהשלבים. יעד אישי בתיק חניך גובר על מספר השיעורים של המסלול.</p>
      <div id="ts-tracks-root"></div>
    </div>

    <div class="ts-spanel" id="ts-panel-types">
      <h3 style="margin:0 0 4px;font-size:15px;color:#1a2a3a;">🏷️ סוגי חניכים</h3>
      <p style="font-size:12px;color:#888;margin:0 0 14px;">את הסוג בוחרים בתיק החניך. לפיו מפולחת קוביית "חניכים" בסטטוס. כל שינוי כאן נשמר מייד.</p>
      <div id="ts-types-root"></div>
    </div>

    <div class="ts-spanel" id="ts-panel-milestones">
      <p style="font-size:12px;color:#888;margin:0 0 14px;">הגדר את התנהגות המערכת כאשר חניך מגיע לנקודת ציון בקורס המעשי.</p>
      <div style="display:flex;flex-direction:column;gap:14px;" id="ts-milestones-list">

        <div style="background:#f8faff;border:1.5px solid #c5d8f0;border-radius:10px;padding:14px 16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:14px;font-weight:bold;color:#1a2a3a;">🚩 טסט 10 — קורס מעשי</div>
              <div style="font-size:11px;color:#888;margin-top:2px;">נבדק לפני כניסה לשלב התפעול (שיעור 10)</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <label style="font-size:11px;color:#888;white-space:nowrap;">סף שיעורים:</label>
              <input type="number" id="ts-m-test10-val" min="1" max="200" value="10" style="width:58px;padding:5px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;text-align:center;">
              <select id="ts-m-test10" style="padding:7px 12px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;min-width:130px;">
                <option value="warn">⚠️ אזהרה בלבד</option>
                <option value="ignore">✅ התעלם</option>
              </select>
            </div>
          </div>
        </div>

        <div style="background:#f8faff;border:1.5px solid #c5d8f0;border-radius:10px;padding:14px 16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:14px;font-weight:bold;color:#1a2a3a;">🚩 טסט 30 — קורס מעשי</div>
              <div style="font-size:11px;color:#888;margin-top:2px;">נבדק לפני כניסה לשלב הנוסעים (שיעור 30)</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <label style="font-size:11px;color:#888;white-space:nowrap;">סף שיעורים:</label>
              <input type="number" id="ts-m-test30-val" min="1" max="200" value="30" style="width:58px;padding:5px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;text-align:center;">
              <select id="ts-m-test30" style="padding:7px 12px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;min-width:130px;">
                <option value="warn">⚠️ אזהרה בלבד</option>
                <option value="ignore">✅ התעלם</option>
              </select>
            </div>
          </div>
        </div>

        <div style="background:#f8faff;border:1.5px solid #f0ad4e;border-radius:10px;padding:14px 16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:14px;font-weight:bold;color:#1a2a3a;">🏁 טסט סיום ההכשרה לנהג</div>
              <div style="font-size:11px;color:#888;margin-top:2px;">נדרש לפני ההסבה לנייד · מספר השיעורים נקבע במסלול ההכשרה (🛤️ מסלולי הכשרה)</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              <input type="number" id="ts-m-test50-val" min="1" max="200" value="50" style="display:none;width:58px;padding:5px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;text-align:center;">
              <select id="ts-m-test50" style="padding:7px 12px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;min-width:130px;">
                <option value="warn">⚠️ אזהרה בלבד</option>
                <option value="ignore">✅ התעלם</option>
              </select>
            </div>
          </div>
        </div>

        <div style="background:#f0fff4;border:1.5px solid #27ae60;border-radius:10px;padding:14px 16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-size:14px;font-weight:bold;color:#1a2a3a;">🏁 טסט הסבה — תנאי לחניכה</div>
              <div style="font-size:11px;color:#888;margin-top:2px;" id="ts-chinuch-desc">נדרש לפני כניסה לחניכה · מספר השיעורים נקבע במסלול ההכשרה (🛤️ מסלולי הכשרה)</div>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <input type="number" id="ts-m-chinuch-orbus-val" min="1" max="100" value="7" style="display:none;width:52px;padding:5px 8px;border:1.5px solid #27ae60;border-radius:7px;font-size:13px;text-align:center;">
              <select id="ts-m-testOrbus" style="padding:7px 12px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;min-width:130px;">
                <option value="warn">⚠️ אזהרה בלבד</option>
                <option value="ignore">✅ התעלם</option>
              </select>
            </div>
          </div>
        </div>

      </div>

      <div style="margin-top:20px;padding:14px 16px;background:#fff3cd;border:1.5px solid #f0ad4e;border-radius:10px;">
        <div style="font-size:13px;font-weight:bold;color:#856404;margin-bottom:8px;">✅ סימון ידני עבר טסט — לפי חניך</div>
        <div style="font-size:12px;color:#888;margin-bottom:12px;">סמן חניכים שעברו טסט ידנית (מבטל את הבדיקה האוטומטית עבורם).</div>
        <div id="ts-milestone-trainees" style="max-height:260px;overflow-y:auto;"></div>
      </div>
    </div>

    <!-- Tab: Mentors -->
    <div class="ts-spanel" id="ts-panel-mentors">
      <div class="ts-toggle-row" style="margin-bottom:16px;">
        <span class="ts-toggle-label">חונכים רואים סטטוס קורס מעשי (התקדמות + טסטים)</span>
        <label class="ts-toggle-switch">
          <input type="checkbox" id="ts-mentor-see-practical" checked>
          <span class="ts-toggle-slider"></span>
        </label>
      </div>
      <p style="font-size:11px;color:#888;margin:0 0 16px;">
        כבוי — חונכים יראו רק חניכים שסיימו 50+ שיעורי קורס מעשי (כשירים לאורבוס).
      </p>
      <div style="border-top:1px solid #eef2f8;padding-top:14px;">
        <div style="font-size:13px;font-weight:bold;color:#1a2a3a;margin-bottom:10px;">רשימת חונכים במערכת</div>
        <div id="ts-mentors-list-panel" style="max-height:240px;overflow-y:auto;font-size:13px;color:#555;border:1px solid #eef2f8;border-radius:8px;padding:6px 0;"></div>
      </div>
      <div style="border-top:1px solid #eef2f8;padding-top:14px;margin-top:14px;">
        <div style="font-size:13px;font-weight:bold;color:#1a2a3a;margin-bottom:4px;">קורסים גלויים לחונכים</div>
        <p style="font-size:11px;color:#888;margin:0 0 10px;">סמן אילו קורסים החונכים יוכלו לראות ולמלא משובים עליהם.</p>
        <div id="ts-mentor-courses-panel" style="border:1px solid #eef2f8;border-radius:8px;overflow:hidden;"></div>
      </div>
    </div>

    <!-- Tab: Lesson Content Highlights (admin only) -->
    <div class="ts-spanel" id="ts-panel-highlights">
      <div style="display:flex;gap:8px;margin-bottom:14px;">
        <button class="ts-hl-type-btn active" data-hl-type="sitadis" style="flex:1;padding:8px;border-radius:8px;border:1.5px solid #3498db;background:#eaf4fd;color:#2980b9;font-weight:bold;cursor:pointer;">סיטאדיס (50)</button>
        <button class="ts-hl-type-btn" data-hl-type="orbus" style="flex:1;padding:8px;border-radius:8px;border:1.5px solid #ddd;background:white;color:#888;font-weight:bold;cursor:pointer;">אורבוס (7)</button>
        <button class="ts-hl-type-btn" data-hl-type="chinuch" style="flex:1;padding:8px;border-radius:8px;border:1.5px solid #ddd;background:white;color:#888;font-weight:bold;cursor:pointer;">חניכה (50)</button>
      </div>
      <p style="font-size:12px;color:#888;margin:0 0 12px;">דגשי ביצוע מוצגים למדריך בלחיצה על השיעור בגרף ההתקדמות.</p>
      <div id="ts-highlights-list" style="display:flex;flex-direction:column;gap:8px;max-height:440px;overflow-y:auto;"></div>
      <button data-action="save-lesson-content" id="lc-save-btn" style="margin-top:14px;padding:10px 16px;background:#3498db;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:bold;">💾 שמור דגשים</button>
      <span id="lc-saved-msg" style="display:none;margin-right:10px;color:#27ae60;font-size:13px;">✓ נשמר!</span>
    </div>

    <div class="ts-settings-footer">
      <span class="ts-saved-msg" id="ts-saved-msg">✓ נשמר!</span>
      <button class="ts-settings-footer button ts-btn-cancel" data-action="close-ts-settings" style="padding:9px 20px;border-radius:9px;font-size:13px;font-weight:bold;cursor:pointer;border:1px solid #ddd;background:#f0f4f8;color:#555;width:auto !important;">ביטול</button>
      <button class="ts-settings-footer button ts-btn-save" data-action="save-ts-settings" style="padding:9px 20px;border-radius:9px;font-size:13px;font-weight:bold;cursor:pointer;border:none;background:#3498db;color:white;width:auto !important;">💾 שמור הגדרות</button>
    </div>
  </div>
</div>

</div>`;
    },

    initFirebase() {
        // #301: החיבור (אמת/בדיקות) נבחר ב-js/core/env.js
        const firebaseConfig = window.V100_ENV.trainee;
        let _tApp;try{_tApp=firebase.app('trainee');}catch(e){_tApp=firebase.initializeApp(firebaseConfig,'trainee');}
        this.db=_tApp.database();
        this.traineesRef    = this.db.ref('trainees_v20');
        this.instructorsRef = this.db.ref('instructors_v20');
        this.settingsRef    = this.db.ref('settings_v20');
        this.coursesRef     = this.db.ref('courses_v20');

        // 2026-09-08 (#201): app נפרד ('trainee') = auth נפרד מה-app הראשי —
        // צריך signInAnonymously גם כאן אחרי מעבר ה-Rules של dynamic-feedback-system
        // ל-"auth != null". לא await חוסם: initFirebase() נקרא סינכרונית מ-8 מקומות
        // שממשיכים מיד לקרוא/לכתוב ל-refs; ה-SDK מסדר את הודעת ה-auth על גבי אותו
        // חיבור לפני בקשות ה-DB הבאות, כמקובל בדפוס הזה.
        // #291: שומרים את ההבטחה כדי שטעינת הנתונים (loadSettings/loadCourses) תחכה לה —
        // בטעינה ראשונה בדפדפן נקי הקריאות יצאו לפני שה-auth הושלם → permission_denied.
        this._authReady = _tApp.auth().signInAnonymously().catch(e => console.error('Anonymous auth failed (trainee app):', e));
    },

    // #291: ממתין להתחברות האנונימית של אפליקציית 'trainee' (עד timeoutMs), לא זורק לעולם.
    async _waitAuth(timeoutMs) {
        try {
            if (!this._authReady) return;
            await Promise.race([this._authReady, new Promise(r => setTimeout(r, timeoutMs || 8000))]);
        } catch(e) {}
    },

    bindEvents() {
        const c = this.container;
        if (c.dataset.eventsBound === "1") return; // מונע רישום כפול של מאזינים ב-init() חוזר
        c.dataset.eventsBound = "1";

        c.addEventListener('click', (e) => {
            const el = e.target.closest('[data-action]');
            if (!el || !c.contains(el)) return;
            const action = el.dataset.action;
            if (action === 'toggle-panel')  this.togglePanel(el.dataset.panel);
            if (action === 'confirm-add-trainee') this.confirmAddTrainee(false);
            if (action === 'confirm-add-trainee-another') this.confirmAddTrainee(true);
            if (action === 'add-instructor') this.addInstructor();
            if (action === 'show-reports')   this.showReports();
            if (action === 'show-archived')  this.showArchivedTrainees();
            if (action === 'open-ts-settings') this.openSettings();
            if (action === 'close-ts-settings') this.closeSettings();
            if (action === 'save-ts-settings')  this.saveSettings();
            if (action === 'ts-add-skill')       this.addSkillRow();
            if (action === 'ts-add-mission')     this.addMissionRow();
            if (action === 'ts-add-alert')       this.addAlertRow();
            if (action === 'ts-add-instructor')  this.addInstructorFromSettings();
            if (action === 'ts-add-course')       this.addCourseFromSettings();
            if (action === 'show-main')    this.showMainView();
            if (action === 'print')        window.print();
            if (action === 'toggle-log')   this.$('log-body').classList.toggle('open');
            if (action === 'clear-sig')    this.clearSig();
            if (action === 'save-lesson')  this.saveLesson();
            if (action === 'save-lesson-content') this.saveLessonContent();
        });

        // #293: כפתור ההגדרות יושב (למנהל) בשורת הטאבים, מחוץ למכל — האזנה ישירה לשם.
        const slot = document.getElementById('trainee-subtab-controls');
        if (slot && slot.dataset.eventsBound !== '1') {
            slot.dataset.eventsBound = '1';
            slot.addEventListener('click', (e) => {
                const el = e.target.closest('[data-action="open-ts-settings"]');
                if (el && slot.contains(el)) this.openSettings();
            });
        }

        // Lesson content: highlight type switch (sitadis / orbus / chinuch)
        c.addEventListener('click', (e) => {
            const btn = e.target.closest('.ts-hl-type-btn');
            if (!btn || !c.contains(btn)) return;
            if (this._isLessonContentAdmin()) this._collectLessonContentFromUI();
            this._tsHighlightType = btn.dataset.hlType;
            this.renderLessonContentPanel();
        });

        // Lesson content: mark dirty when admin types in a textarea
        c.addEventListener('input', (e) => {
            if (e.target.matches('[data-ts-highlight-idx]')) this._lcDirty = true;
        });

        // Lesson content cells — click to open modal
        c.addEventListener('click', (e) => {
            const cell = e.target.closest('.lesson-content-cell');
            if (!cell || !c.contains(cell)) return;
            this.openLessonContent(parseInt(cell.dataset.lessonNum, 10), cell.dataset.lessonType);
        });

        c.addEventListener('click', (e) => {
            const tabBtn = e.target.closest('[data-ts-tab]');
            if (tabBtn && c.contains(tabBtn)) { this.switchSettingsTab(tabBtn.dataset.tsTab); return; }
        });

        c.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-skill]');
            if (!btn || !c.contains(btn)) return;
            this.stepSkill(btn.dataset.skill, parseInt(btn.dataset.delta, 10));
        });

        c.addEventListener('click', (e) => {
            const card = e.target.closest('.trainee-card');
            if (!card || e.target.closest('.cab')) return;
            // 2026-08-19: תוקן באג — מזהי חניך היו אז מספר עשרוני (Date.now()+
            // Math.random()), ו-parseInt קטע את החלק העשרוני. parseFloat תוקן בזמנו.
            // 2026-09-15, לפי בקשת לביא (#225): מאז השתנה פורמט המזהה למחרוזת
            // מורכבת — Date.now()+'_'+Math.random().toString(36) (ר' confirmAddTrainee/
            // addPendingTrainee) — ו-parseFloat על מחרוזת כזו קוטע את הסיומת אחרי ה-'_'
            // ומחזיר רק את חלק המספר, בדיוק אותה משפחת-באג מחדש (===  נכשל בשקט,
            // בלי שגיאה). התיקון הנכון: לא להמיר בכלל — dataset הוא תמיד מחרוזת,
            // ולהשוות בצד השני עם String(x.id)===String(...) (ר' openTrainee למטה
            // ו-8 המקומות ב-this.trainees.find שמשתמשים ב-this.currentId).
            const id = card.dataset.id;
            if (id) this.openTrainee(id);
        });

        c.addEventListener('click', (e) => {
            const editBtn = e.target.closest('[data-edit-name]');
            if (editBtn) {
                e.stopPropagation();
                this.editName(editBtn.dataset.editName, editBtn.dataset.name, e);
            }
            const delBtn = e.target.closest('[data-delete-trainee]');
            if (delBtn) {
                e.stopPropagation();
                this.deleteTrainee(delBtn.dataset.deleteTrainee, delBtn.dataset.name, e);
            }
            const delLesson = e.target.closest('[data-delete-lesson]');
            if (delLesson) {
                this.deleteLesson(parseInt(delLesson.dataset.deleteLesson, 10));
            }
            const editLessonBtn = e.target.closest('[data-edit-lesson]');
            if (editLessonBtn) {
                this.editLesson(editLessonBtn.dataset.editLesson);
            }
            const removeIns = e.target.closest('[data-remove-ins]');
            if (removeIns) {
                this.removeInstructor(removeIns.dataset.removeIns);
            }
        });

        const newTraineeInp = this.$('new-trainee-name');
        if (newTraineeInp) {
            newTraineeInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.confirmAddTrainee();
            });
        }
        const newInsInp = this.$('new-ins-name');
        if (newInsInp) {
            newInsInp.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') this.addInstructor();
            });
        }

        const missionSel = this.$('in-mission');
        if (missionSel) {
            missionSel.addEventListener('change', () => this.updateChips());
        }
    },

    loadData() {
        Promise.all([
            this.traineesRef.once('value'),
            this.instructorsRef.once('value')
        ]).then(([tSnap, iSnap]) => {
            // this.trainees is already correctly set by loadCourses() from the active course.
            // Only fall back to the legacy flat path if no course-based data exists.
            if (!this.currentCourseId || !this.courses.length) {
                this.trainees = tSnap.val() ? Object.values(tSnap.val()) : [];
            }
            this.instructors = iSnap.val()  ? Object.values(iSnap.val())  : [];
            this.renderList();
            this.renderInsTags();
            this.traineesRef.on('value', snap => {
                // Legacy flat-path listener — kept for backward-compat recovery only.
                // Must not override the currently active course's trainee list.
                if (!this.currentCourseId || !this.courses.length) {
                    this.trainees = snap.val() ? Object.values(snap.val()) : [];
                    this.renderList();
                    if (this.currentId) this.renderDetail();
                }
            });
            this.instructorsRef.on('value', snap => {
                this.instructors = snap.val() ? Object.values(snap.val()) : [];
                this.renderInsTags();
                this.updateInsDropdown();
            });
        }).catch(err => {
            this.$('trainee-list').innerHTML = `
                <div style="grid-column:1/-1; text-align:center; padding:60px 0;">
                    <div style="font-size:1.1em; color:#e74c3c; margin-bottom:12px;">❌ שגיאת חיבור</div>
                    <div style="font-size:0.85em; color:#a0aec0; margin-bottom:16px;">${_esc(err.message)}</div>
                    <button data-action="retry-load"
                        style="padding:10px 24px;background:#3498db;color:white;border:none;
                               border-radius:8px;cursor:pointer;font-size:1em;font-weight:700;">
                        נסה שוב
                    </button>
                </div>`;
            this.container.querySelector('[data-action="retry-load"]')
                ?.addEventListener('click', () => this.loadData());
        });
    },

    // 2026-09-07, לפי בקשת לביא: הליבה המשותפת לתיקון-השורש שנמצא ב-_saveCourses —
    // כל פונקציה שכותבת .set() על *כל* התלמידים של קורס (בלוק שלם, לא רשומה
    // בודדת) בנויה מ-this.trainees/course.trainees המקומיים, ובסיכון לדרוס
    // בשקט lessons[] שמדריך/שחזור אחר הוסיף ל-Firebase אחרי שהטאב הזה טען
    // נתונים (ר' תיעוד מלא ב-PROJECT_STATUS_7.txt, המקרה של עיסא עאבדין).
    // רענון ה-lessons של כל חניך ישירות מ-Firebase *לפני* הכתיבה, במקביל לכולם,
    // סוגר את זה בלי לשנות את שאר ההתנהגות של כל קורא.
    async _refreshLessonsBeforeWrite(courseId, trainees, protectedIds) {
        if (!this.coursesRef || !courseId || !Array.isArray(trainees) || !trainees.length) return;
        const protect = new Set((protectedIds || []).map(String));
        const proms = trainees.filter(t => !protect.has(String(t.id))).map(t =>
            this.coursesRef.child(courseId).child('trainees').child(this._fbKey(t.id)).child('lessons').once('value')
                .then(snap => { t.lessons = snap.exists() ? Object.values(snap.val()) : (t.lessons || []); })
                .catch(() => {})
        );
        await Promise.all(proms);
    },

    async persist(extraProtectedIds) {
        // DEMO MODE GUARD — memory only, never write to Firebase or localStorage courses
        if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            try { _saveDemoTraineeData(this.trainees, this.instructors); } catch(e) {}
            window._traineeSummaryCache = null;
            return;
        }

        // 2026-11-08, #265 (תיקון-שורש לדריסת קורס 20 ע"י חניכי קורס 21): מזהה הקורס
        // נלכד כאן פעם אחת. קודם this.currentCourseId נקרא שוב *אחרי* ה-await של
        // _refreshLessonsBeforeWrite — ואם בינתיים loadCourses() (ברקע, מ-openTrainee או
        // מכניסה לסעיף חניכים) החזירה אותו לקורס ברירת המחדל, רשימת החניכים של קורס אחד
        // נכתבה לתוך קורס אחר.
        const _courseId = this.currentCourseId;
        // Update current course trainees before saving
        const cur = this.courses.find(c => c.id === _courseId);
        if (cur) cur.trainees = JSON.parse(JSON.stringify(this.trainees));
        // 2026-10-06, #261: סגירת קורס אוטומטית כשלכל החניכים יש סטטוס סופי.
        try { this._checkCourseAutoClose(); } catch(e) { console.warn('_checkCourseAutoClose:', e); }

        // Filter out temporary courses (created in day summary form but not yet confirmed)
        const coursesToSave = this.courses.filter(c => !c._temp);

        // Save ONLY the active course's trainees — never the whole courses_v20 tree (fix #64).
        // A full .set(cData) here used the ENTIRE in-memory this.courses array, which is
        // per-tab/per-device and can be stale relative to metadata changes made elsewhere
        // (e.g. admin sets a new default course, then ANY other open session calls persist()
        // via a lesson/report save with its stale copy — silently reverting isDefault/priority
        // for every course. Same clobber pattern as the trainees_v20 bug fixed in AA #2,
        // just one level up, in courses_v20's metadata instead of the flat trainee list.)
        // .update() on the scoped path only ever touches this course's trainees subtree.
        if (this.coursesRef && _courseId) {
            try {
                const traineesToWrite = cur ? (cur.trainees || []) : (this.trainees || []);
                // 2026-09-07, לפי בקשת לביא: persist() היא הפונקציה הכי נפוצה במערכת
                // (17 נקודות קריאה) — ואותו סיכון בדיוק כמו _saveCourses(): כותבת
                // lessons[] של *כל* חניך בקורס הפעיל מהזיכרון המקומי. רענון מ-Firebase
                // לפני הכתיבה, ר' _refreshLessonsBeforeWrite — למעט this.currentId
                // (החניך הפתוח כרגע בתיק): ל-persist() אין דרך לדעת אם הקריאה
                // הנוכחית עצמה נועדה לשמור עריכה ב-lessons[] שלו ממש (מחיקת/עריכת
                // שיעור וכו') — רענון שלו כאן היה עלול למחוק בשקט את העריכה הזו
                // עצמה, לפני שהיא בכלל נשמרה.
                await this._refreshLessonsBeforeWrite(_courseId, traineesToWrite, [this.currentId, ...(extraProtectedIds||[])]);
                const tData = {};
                traineesToWrite.forEach(t => { tData[this._fbKey(t.id)] = t; });
                // 2026-11-08, #268: .update() ולא .set() — טאב עם זיכרון ישן לא ימחק יותר
                // חניכים שנוספו ממכשיר אחר אחרי שהטאב נטען (.set החליף את כל הרשימה).
                // אין במערכת מחיקת חניך קשיחה (רק archived), כך שאין צורך ב-.set כאן.
                this.coursesRef.child(_courseId).child('trainees').update(tData).catch(err => {
                    console.error('persist courses failed:', err);
                    if (typeof showToast === 'function') showToast('❌ שמירת החניכים נכשלה — בדוק חיבור אינטרנט', 'error');
                });
            } catch(e) {
                // Fix #67: this used to be a silent console.warn only -- a bad key (e.g. a
                // trainee id containing a dot) made .set() throw synchronously here, and the
                // failure was completely invisible to the user. Now surfaced like every other
                // save-failure path.
                console.warn('persist courses:', e);
                if (typeof showToast === 'function') showToast('❌ שמירת החניכים נכשלה (שגיאה מקומית: ' + (e && e.message || e) + ')', 'error');
            }
        }
        // NOTE: legacy flat trainees_v20 path is intentionally NOT overwritten here anymore.
        // It caused silent data loss: persist() only holds the ACTIVE course's trainees,
        // so .set() was wiping out all other courses' trainees from the legacy path on every save.
        // trainees_v20 remains read-only recovery fallback (see loadData()).
        try {
            const iData = {};
            this.instructors.forEach((name, i) => { iData[i] = name; });
            this.instructorsRef.set(iData).catch(err => console.error('persist instructors failed:', err));
        } catch(e) {}
        // localStorage backup — also exclude temp courses
        try { localStorage.setItem('trainee_courses', JSON.stringify(coursesToSave)); } catch(e) {}
        // Invalidate Trainee Summary Analytics Cache
        window._traineeSummaryCache = null;
    },

    // 2026-08-27, לפי בקשת לביא: הפונקציה הזו נהגה לדרוס בכוח את שם תיבת "s2"
    // ל"מבנה דיפו"/"מבנה קו" לפי התקדמות החניך — זה התנגש עם מיומנויות מותאמות-
    // אישית שהמנהל מגדיר עכשיו בהגדרות (renderSkillGrid קורא את השם האמיתי
    // מ-settings.skills). הושבתה בכוונה כדי לא לדרוס שם שהמנהל בחר במפורש.
    // אם רוצים חזרה להתנהגות המתחלפת אוטומטית — אפשר להוסיף זאת כהגדרה נפרדת.
    updateS2Label() {
        return;
    },

    buildRoadmap() {
        [
            { id: 'seg-tech', n: 10 },
            { id: 'seg-ops',  n: 20 },
            { id: 'seg-comm', n: 20 },
        ].forEach(({ id, n }) => {
            const seg = this.$(id);
            if (!seg) return;
            for (let i = 1; i < n; i++) {
                const tick = document.createElement('div');
                tick.className = 'seg-tick';
                tick.style.right = `${(i / n) * 100}%`;
                seg.appendChild(tick);
            }
        });

        const ticks = this.$('chinuch-ticks');
        if (ticks) ticks.innerHTML = ''; // built by buildCourseTicks() with interactive cells
    },

    _buildInteractiveCells(containerId, count, type) {
        const container = this.$(containerId);
        if (!container) return;
        container.innerHTML = '';
        // 2026-08-19: תיקון — מספרי השיעור הוצבו בעבר עם top:-13px בתוך תא שממוקם
        // בתוך מכל עם overflow:hidden (לצורך הפינות המעוגלות של הבר), כך שהם
        // נחתכו ונעלמו לגמרי, גם שהם היו קיימים ב-DOM. עכשיו נבנים במכל נפרד,
        // ממוקם מעל הבר ולא נחתך.
        const numbersContainer = this.$(containerId + '-numbers');
        if (numbersContainer) numbersContainer.innerHTML = '';
        for (let i = 1; i < count; i++) {
            const line = document.createElement('div');
            line.style.cssText = `position:absolute;top:0;bottom:0;width:1px;background:rgba(0,0,0,0.12);right:${(i/count)*100}%;`;
            container.appendChild(line);
        }
        for (let n = 1; n <= count; n++) {
            const cell = document.createElement('div');
            cell.className = 'lesson-content-cell';
            cell.dataset.lessonNum = n;
            cell.dataset.lessonType = type;
            cell.style.cssText = `position:absolute;top:0;bottom:0;width:${100/count}%;right:${((n-1)/count)*100}%;cursor:pointer;`;
            // Fix #97: mark lesson-slots that already have content saved, so it's
            // visible without clicking every cell to check.
            const hasContent = !!((this.lessonContent?.[type]?.[n] || '').trim());
            cell.title = hasContent ? `שיעור ${n} — יש דגשי ביצוע (לחץ לצפייה)` : `שיעור ${n} — דגשי ביצוע`;
            if (hasContent) {
                const mark = document.createElement('div');
                mark.className = 'lesson-content-mark';
                cell.appendChild(mark);
            }
            container.appendChild(cell);

            if (numbersContainer) {
                const numLbl = document.createElement('div');
                numLbl.textContent = n;
                numLbl.style.cssText = `position:absolute;top:0;width:${100/count}%;right:${((n-1)/count)*100}%;text-align:center;font-size:${count>20?'6px':'8px'};color:#888;line-height:9px;pointer-events:none;white-space:nowrap;`;
                numbersContainer.appendChild(numLbl);
            }
        }
    },

    buildCourseTicks() {
        this._buildInteractiveCells('course-ticks', this._courseTicksN || 50, 'sitadis');
        this._buildInteractiveCells('orbus-ticks', this._orbusTicksN || 7, 'orbus');
        this._buildInteractiveCells('chinuch-ticks', 50, 'chinuch');
    },

    openLessonContent(n, type) {
        const modal = this.$('lessonContentModal');
        if (!modal) return;
        modal.querySelector('#lc-modal-num').textContent = n;
        modal.querySelector('#lc-modal-type').textContent = type === 'orbus' ? 'אורבוס' : type === 'chinuch' ? 'חניכה' : 'סיטאדיס';
        const text = (this.lessonContent?.[type]?.[n]) || '';
        modal.querySelector('#lc-modal-body').textContent = text || 'לא הוגדרו דגשים לשיעור זה.';
        modal.style.display = 'flex';
    },

    closeLessonContent() {
        const m = this.$('lessonContentModal');
        if (m) m.style.display = 'none';
    },

    setTrain(lesson, target, techEnd, opEnd) {
        target = target > 0 ? target : 50;
        techEnd = techEnd > 0 ? techEnd : 10;
        opEnd = opEnd > 0 ? opEnd : 30;
        // 2026-11-16: אזורי הצבע (תחזוקה/תפעול/נוסעים) וגם הדגלונים — לפי גבולות השלב
        // של החניך ויחסית ליעד (ביעד 50 עם 10/30: 20%/40%/40%, כמו קודם).
        const _te = Math.min(techEnd, target), _oe = Math.min(Math.max(opEnd, _te), target);
        [['zone-tech', 0, _te], ['zone-ops', _te, _oe], ['zone-comm', _oe, target]].forEach(([id, a, b]) => {
            const z = this.$(id); if (!z) return;
            const w = ((b - a) / target) * 100;
            z.style.display = w > 0 ? 'flex' : 'none';
            z.style.right = ((a / target) * 100) + '%';
            z.style.width = w + '%';
        });
        const pct = (Math.min(lesson, target) / target) * 100;
        const train = this.$('train-marker');
        if (train) train.style.right = pct + '%';
        const counter = this.$('course-count');
        if (counter) counter.innerText = `שיעור ${lesson} / ${target}`;

        // 2026-10-01, #254: דגלוני 10/30 יחסיים ליעד — מוסתרים אם היעד עצמו
        // נמוך מהם (ואז הם מתמזגים עם דגל הסיום ב-100%).
        [[techEnd, 'flag-10'], [opEnd, 'flag-30']].forEach(([checkpoint, flagId]) => {
            const flag = this.$(flagId);
            if (!flag) return;
            if (checkpoint >= target) { flag.style.display = 'none'; return; }
            flag.style.display = '';
            flag.style.right = ((checkpoint / target) * 100) + '%';
        });

        // 2026-08-19: תוקן — התא עצמו שקוף (הצבע מגיע מהפסים מתחתיו), אז opacity
        // על התא לא היה נראה על הצבע בכלל, רק על העיגול הקטן (dot) של דגשי-ביצוע.
        // עכשיו שכבת-על לבנה חצי-שקופה שיושבת מעל הצבע ומדהה אותו בפועל.
        const ticks = this.$('course-ticks');
        if (ticks) {
            ticks.querySelectorAll('.lesson-content-cell').forEach(cell => {
                const n = parseInt(cell.dataset.lessonNum, 10);
                cell.style.background = (n <= lesson) ? 'rgba(255,255,255,0.55)' : 'transparent';
            });
        }
        const nums = this.$('course-ticks-numbers');
        if (nums) {
            Array.from(nums.children).forEach((lbl, i) => {
                lbl.style.opacity = ((i + 1) <= lesson) ? '0.4' : '1';
            });
        }
    },

    togglePanel(id) {
        const el     = this.$(id);
        const isOpen = el.style.display === 'block';
        ['add-panel', 'ins-panel'].forEach(p => { this.$(p).style.display = 'none'; });
        // Clear pending list when closing add-panel
        if (isOpen && id === 'add-panel') {
            this._pendingTrainees = [];
            this._renderPendingList();
        }
        if (!isOpen) {
            el.style.display = 'block';
            const inp = el.querySelector('input');
            if (inp) setTimeout(() => inp.focus(), 50);
        }
    },

    confirmAddTrainee(keepOpen = false) {
        const inp = this.$('new-trainee-name');

        if (keepOpen) {
            // "הוסף חניך נוסף" — add current name to pending list without saving
            const name = inp.value.trim();
            if (!name) { inp.focus(); return; }
            // Init pending array if needed
            if (!this._pendingTrainees) this._pendingTrainees = [];
            this._pendingTrainees.push(name);
            inp.value = '';
            inp.focus();
            // Show pending list
            this._renderPendingList();
        } else {
            // "שמור הכל" — save pending list + current input field
            if (!this._pendingTrainees) this._pendingTrainees = [];
            const name = inp.value.trim();
            if (name) this._pendingTrainees.push(name);
            if (!this._pendingTrainees.length) { inp.focus(); return; }
            // Save all at once
            this._pendingTrainees.forEach(n => {
                const newTrainee = { id: Date.now() + '_' + Math.random().toString(36).slice(2,8), name: n, lessons: [] };
                this.trainees.push(newTrainee);
            });
            const cur = this.courses.find(c => c.id === this.currentCourseId);
            if (cur) cur.trainees = JSON.parse(JSON.stringify(this.trainees));
            this.persist();
            // Reset
            this._pendingTrainees = [];
            inp.value = '';
            this.$('add-panel').style.display = 'none';
            this._renderPendingList();
            this.renderList();
        }
    },

    _renderPendingList() {
        const wrap = this.$('add-panel-pending');
        const list = this.$('add-panel-pending-list');
        if (!wrap || !list) return;
        const pending = this._pendingTrainees || [];
        if (!pending.length) { wrap.style.display = 'none'; return; }
        wrap.style.display = 'block';
        list.innerHTML = pending.map((n, i) =>
            `<div style="display:flex;align-items:center;gap:6px;font-size:13px;color:#1a5276;white-space:nowrap;">
               <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">✓ ${i + 1}. ${n}</span>
               <button onclick="TraineeSystem._removePending(${i})" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;padding:0 4px;flex-shrink:0;">✕</button>
             </div>`
        ).join('');
    },

    _removePending(i) {
        if (!this._pendingTrainees) return;
        this._pendingTrainees.splice(i, 1);
        this._renderPendingList();
    },

    deleteTrainee(id, name, e) {
        e.stopPropagation();
        // Fix #75: defense in depth -- the delete button itself is now admin-only (renderList()),
        // but guard the function too in case it's ever triggered another way.
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול למחוק חניך', 'warning');
            return;
        }
        // 2026-08-27, לפי בקשת לביא: יש לתעד את סיבת ההסרה (נשירה/סיום/מעבר/אחר +
        // פירוט חופשי) — לא רק להסתיר את החניך. נשמר על t.archiveReason.
        this._openArchiveTraineeModal(id, name);
    },

    _openArchiveTraineeModal(id, name) {
        const overlay = document.createElement('div');
        overlay.id = 'ts-archive-reason-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:9999;display:flex;align-items:center;justify-content:center;';
        const CATS = [
            {v:'dropout',  l:'נשירה מהקורס'},
            {v:'transfer', l:'מעבר קורס/מסלול אחר'},
            {v:'other',    l:'אחר'}
        ];
        overlay.innerHTML = `
            <div style="background:white;border-radius:16px;padding:26px 28px;max-width:420px;width:92%;
                        box-shadow:0 20px 60px rgba(0,0,0,0.3);direction:rtl;">
                <div style="font-size:1.8em;margin-bottom:8px;text-align:center;">⚠️</div>
                <p style="margin:0 0 16px;color:#1a2a3a;font-size:1em;line-height:1.5;text-align:center;">
                    לקבוע סטטוס סופי ל-<b>${_esc(name)}</b>?<br>
                    <span style="font-size:0.85em;color:#888;">החניך יישאר ברשימה ובכל הנתונים, יסומן בתג הסטטוס ולא ייספר יותר כפעיל. ניתן לבטל מתוך התיק.</span>
                </p>
                <label style="display:block;font-size:12.5px;font-weight:bold;color:#444;margin-bottom:4px;">סטטוס</label>
                <select id="ts-arch-reason-cat" style="width:100%;padding:8px;border:1.5px solid #ddd;border-radius:8px;margin-bottom:10px;font-size:13px;">
                    ${CATS.map(c=>`<option value="${c.v}">${c.l}</option>`).join('')}
                </select>
                <label style="display:block;font-size:12.5px;font-weight:bold;color:#444;margin-bottom:4px;">פירוט (לא חובה)</label>
                <textarea id="ts-arch-reason-text" rows="2" placeholder="לדוגמה: עזב עקב עבודה חדשה..."
                    style="width:100%;padding:8px;border:1.5px solid #ddd;border-radius:8px;margin-bottom:16px;font-size:13px;resize:vertical;"></textarea>
                <div style="display:flex;gap:10px;justify-content:center;">
                    <button id="ts-arch-yes" style="background:#e74c3c;color:white;border:none;padding:10px 24px;
                        border-radius:8px;font-weight:700;cursor:pointer;font-size:1em;">קבע סטטוס</button>
                    <button id="ts-arch-no" style="background:#f0f4f8;color:#4a5568;border:1.5px solid #e2e8f0;
                        padding:10px 24px;border-radius:8px;font-weight:700;cursor:pointer;font-size:1em;">ביטול</button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        const close = () => { if (overlay.parentNode) document.body.removeChild(overlay); };
        overlay.querySelector('#ts-arch-no').onclick = close;
        overlay.onclick = (e) => { if (e.target === overlay) close(); };
        overlay.querySelector('#ts-arch-yes').onclick = () => {
            const cat  = document.getElementById('ts-arch-reason-cat')?.value || 'other';
            const text = document.getElementById('ts-arch-reason-text')?.value.trim() || '';
            const catLabel = (CATS.find(c => c.v === cat) || {}).l || cat;
            // 2026-09-15, לפי בקשת לביא: תוקן אותו באג-משפחה כמו ב-#208/#209 (ר'
            // הערה למעלה ליד parseFloat(card.dataset.id)) — id מגיע כאן ממזהה
            // מחרוזת מורכב (Date.now()+'_'+random), והשוואת === רגילה נגדו נכשלה
            // בשקט אם הטיפוס לא תאם בדיוק. String(...) בשני הצדדים בטוח בכל מקרה.
            const t = this.trainees.find(x => String(x.id) === String(id));
            if (t) {
                t.archived = true;
                t.archivedAt = Date.now();
                t.archiveReason = { category: cat, categoryLabel: catLabel, text, by: (typeof currentUserName !== 'undefined' ? currentUserName : '') };
                t.archiveReason.frozenLevel = _computeTraineeLevelSnapshot(t); // #286
            }
            this.persist();
            this.renderList();
            try { if (String(this.currentId) === String(id)) this.renderDetail(); } catch(e) {}
            close();
            if (typeof showToast === 'function') showToast(`🏷️ ${catLabel} — החניך נשאר ברשימה ולא נספר כפעיל`, 'info');
        };
    },

    // 2026-10-06, #261, לפי בקשת לביא: "סטטוס סופי" לכל חניך = t.archived + קטגוריה
    // ב-t.archiveReason (מנגנון קיים מ-2026-08-27: completed/dropout/transfer/other).
    // קורס נסגר אוטומטית (status='completed') כשלכל החניכים בו יש סטטוס סופי, ונפתח
    // מחדש אוטומטית אם נוסף אליו חניך פעיל. סטטוס 'archived' (ארכיון ידני) לא נוגעים בו.
    // כתיבה ממוקדת לשדות המטא-דאטה בלבד (לא _saveCourses, שכותב את כל העץ — ר' fix #64).
    _checkCourseAutoClose() {
        const course = this.courses.find(c => c.id === this.currentCourseId);
        if (!course || course._temp || course.status === 'archived') return;
        const all = this.trainees || [];
        const allFinal = all.length > 0 && all.every(t => t.archived);
        let newStatus = null;
        if (allFinal && course.status !== 'completed') newStatus = 'completed';
        else if (!allFinal && course.status === 'completed') newStatus = 'active';
        if (!newStatus) return;
        course.status = newStatus;
        course.completedAt = newStatus === 'completed' ? Date.now() : null;
        const isDemo = typeof _isDemoMode === 'function' && _isDemoMode();
        if (this.coursesRef && !isDemo) {
            this.coursesRef.child(course.id).update({ status: newStatus, completedAt: course.completedAt })
                .catch(e => {
                    console.warn('course auto-close Firebase:', e);
                    if (typeof showToast === 'function') showToast('⚠️ סטטוס הקורס עודכן רק מקומית — לא עלה ל-Firebase', 'warning');
                });
        }
        try { localStorage.setItem('trainee_courses', JSON.stringify(this.courses.filter(c => !c._temp))); } catch(e) {}
        try { this._updateCourseSelector(); } catch(e) {}
        if (typeof showToast === 'function') {
            showToast(newStatus === 'completed'
                ? `🏁 הקורס "${course.name}" הסתיים — לכל החניכים נקבע סטטוס סופי`
                : `🔄 הקורס "${course.name}" נפתח מחדש — יש בו שוב חניך פעיל`, newStatus === 'completed' ? 'success' : 'info');
        }
    },

    // 2026-12-20, #298: שלבים ידניים אחרי החניכה. t.postStage = 'independent' (נהיגה עצמאית) |
    // 'certification' (הסמכה) | חסר (השלב המחושב). t.postStageAt[שלב] = תאריך כניסה, t.postStageBy = המנהל.
    // target: 'independent' | 'certification' | 'none' (חזרה: certification→independent, independent→ללא).
    // מנהל בלבד. נשמר דרך persist() כמו noChinuch/archived — בלי נתיב Firebase חדש.
    setPostStage(id, target) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול לשנות שלב', 'warning');
            return;
        }
        const t = this.trainees.find(x => String(x.id) === String(id));
        if (!t || t.archived) return;
        if (target !== 'independent' && target !== 'certification' && target !== 'none') return;
        const names = { independent: 'נהיגה עצמאית', certification: 'מעבר למחלקת נהגים' };
        if (target !== 'none' && !t.postStage) {
            // כניסה ראשונה — אין חסימה אוטומטית, רק אזהרה אם טסט הסיום טרם סומן.
            const passed = (typeof _hasMilestonePassed === 'function') && _hasMilestonePassed(t.id, _trackFinalKey(t), 0, t);
            const msg = passed
                ? `להעביר את ${t.name} לשלב "${names[target]}"?`
                : `${t.name} טרם סומן כעבר את טסט הסיום.\nלהעביר בכל זאת לשלב "${names[target]}"?`;
            if (!confirm(msg)) return;
        } else if (target === 'certification') {
            if (!confirm(`להעביר את ${t.name} לשלב "מעבר למחלקת נהגים"?`)) return;
        }
        const at = Object.assign({}, t.postStageAt || {});
        if (target === 'none') {
            if (t.postStage === 'certification') { t.postStage = 'independent'; delete at.certification; }
            else { delete t.postStage; delete at.independent; delete at.certification; }
        } else {
            t.postStage = target; at[target] = Date.now();
        }
        if (Object.keys(at).length) t.postStageAt = at; else delete t.postStageAt;
        t.postStageBy = (typeof currentUserName !== 'undefined' ? currentUserName : '');
        if (!t.postStage) delete t.postStageBy;
        window._traineeSummaryCache = null;
        this.persist();
        this.renderList();
        this.renderDetail();
        if (typeof showToast === 'function') showToast(t.postStage ? `${t.name} — ${names[t.postStage]}` : `${t.name} — חזר לשלב המחושב`, 'info');
    },

    // 2026-10-06, #261: סימון ידני "סיים הכשרה בהצלחה" — לכל חניך (לא רק למי שלא
    // ממשיך לחניכה), כי בפועל החונכים לא מתעדים כרגע את שלב החניכה דרך המערכת.
    // אותו מנגנון בדיוק כמו "הסרה" עם קטגוריה completed — רק בניסוח של הצלחה.
    completeTraining(id) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול לסמן סיום הכשרה', 'warning');
            return;
        }
        const t = this.trainees.find(x => String(x.id) === String(id));
        if (!t) return;
        if (!confirm(`לסמן את ${t.name} כ"סיים הכשרה בהצלחה"?\n\nזה סטטוס סופי: החניך נשאר ברשימה עם תג, לא נספר כפעיל, ונספר כמסיים בדשבורד ובדוח הקורס.`)) return;
        t.archived = true;
        t.archivedAt = Date.now();
        t.archiveReason = { category: 'completed', categoryLabel: 'סיום מוצלח', text: '', by: (typeof currentUserName !== 'undefined' ? currentUserName : '') };
        t.archiveReason.frozenLevel = _computeTraineeLevelSnapshot(t); // #286
        this.persist();
        this.renderList();
        this.renderDetail(); // נשארים בתיק — הכפתור מתחלף לירוק (#262)
        if (typeof showToast === 'function') showToast(`🎓 ${t.name} — סיים הכשרה בהצלחה`, 'success');
    },

    // 2026-10-06, #262: ביטול סימון סיום (טעות) — מחזיר לרשימת הפעילים. אם הקורס
    // נסגר אוטומטית בגלל הסימון, הוא נפתח מחדש אוטומטית דרך persist().
    reopenTraining(id) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const t = this.trainees.find(x => String(x.id) === String(id));
        if (!t) return;
        const _lbl = (t.archiveReason && t.archiveReason.categoryLabel) || 'סטטוס סופי';
        if (!confirm(`לבטל את הסטטוס "${_lbl}" של ${t.name}?\nהחניך יחזור להיות פעיל.`)) return;
        t.archived = false;
        delete t.archivedAt;
        delete t.archiveReason;
        this.persist();
        this.renderList();
        this.renderDetail();
        if (typeof showToast === 'function') showToast(`↩ ${t.name} חזר להיות פעיל`, 'info');
    },

    // 2026-10-06, #261: שורת פעולות סופיות בתיק חניך (מנהל בלבד) — כפתור סיום הכשרה
    // + "ממשיך לשלב חניכה" (t.noChinuch; ברירת מחדל: ממשיך — שום דבר לא משתנה לרוב החניכים).
    _renderDetailFinalActions(t) {
        const el = this.$('det-final-actions');
        if (!el) return;
        const isAdmin = typeof currentRole !== 'undefined' && currentRole === 'admin';
        if (!isAdmin || !t) { el.innerHTML = ''; el.style.display = 'none'; return; }
        el.style.display = 'flex';
        // מסלולים ספרינט 3: מסלול ללא חניכה = כמו "לא ממשיך לשלב חניכה"; טסט הסיום
        // של השלב האחרון במסלול (ברירת מחדל: טסט אורבוס, כמו קודם).
        const _trkNoCh = !_trackHasChinuch(t);
        const noChinuch = !!t.noChinuch || _trkNoCh;
        const orbusDone = (typeof _hasMilestonePassed === 'function') && _hasMilestonePassed(t.id, _trackFinalKey(t), 0, t);
        const hint = (noChinuch && orbusDone)
            ? '<span style="font-size:12px;color:#1e8449;font-weight:bold;">🎓 השלים את מסלול ההכשרה שהוגדר לו — ניתן לסמן סיום</span>'
            : '';
        // 2026-10-06, #262, לפי בקשת לביא: לפני הסימון — כתום (כמו טסט שטרם סומן) כדי
        // שלא ייראה כאילו כבר בוצע; אחרי הסימון — ירוק עם תאריך + [בטל].
        const _isDone = !!(t.archived && t.archiveReason && t.archiveReason.category === 'completed');
        const _doneDate = t.archivedAt ? new Date(t.archivedAt).toLocaleDateString('he-IL') : '';
        const _otherFinal = !!(t.archived && !_isDone);
        // #286: תווית סטטוס סופי — צבע לפי סטטוס + פירוט + רמה מוקפאת
        const _fsm = _traineeFinalStatusMeta(t);
        const _fsPill = _fsm
            ? '<span style="display:inline-flex;align-items:center;flex-wrap:wrap;gap:6px;padding:6px 14px;background:' + _fsm.bg + ';color:' + _fsm.fg + ';border:1.5px solid ' + _fsm.bd + ';border-radius:8px;font-size:12.5px;font-weight:bold;">'
              + _fsm.icon + ' ' + _esc(_isDone ? 'סיים הכשרה בהצלחה' : _fsm.label)
              + (_doneDate ? ' · ' + _doneDate : '')
              + ((t.archiveReason && t.archiveReason.text) ? ' · ' + _esc(t.archiveReason.text) : '')
              + ' · <span style="display:inline-flex;align-items:center;gap:4px;">' + _levelChipHtml(_frozenLevelOf(t)) + '</span>'
              + ' <a href="#" data-ts-reopen="1" style="color:' + _fsm.fg + ';font-weight:normal;text-decoration:underline;">[בטל]</a></span>'
            : '';
        const _btnHtml = (_otherFinal || _isDone)
            ? _fsPill
            : '<button type="button" data-ts-complete="1" style="width:auto;margin:0;padding:6px 14px;background:#fef9ec;color:#a6690b;border:1.5px solid #f0ad4e;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:bold;font-family:inherit;">🏁 סמן: סיים הכשרה בהצלחה</button>';
        const _trkBtn = '<button type="button" data-ts-track="1" title="שינוי מסלול ההכשרה של החניך" style="width:auto;margin:0;padding:5px 12px;background:#f5f9ff;color:#2c5282;border:1.5px solid #b5d4f4;border-radius:8px;cursor:pointer;font-size:12.5px;font-family:inherit;">🛤️ מסלול: '
            + _esc(_trackLabelForTrainee(t)) + (_getTrack(t).isDefault ? ' <span style="color:#8a9bb0;">(ברירת מחדל)</span>' : '') + '</button>';
        const _chkHtml = _trkNoCh
            ? '<span style="font-size:12.5px;color:#718096;">מסלול ללא חניכה</span>'
            : '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:#4a5568;cursor:pointer;margin:0;">'
            +   '<input type="checkbox" id="ts-nochinuch-chk" style="width:auto;margin:0;" ' + (noChinuch ? '' : 'checked') + '> ממשיך לשלב חניכה</label>';
        // 2026-12-20, #298: שלבים ידניים אחרי החניכה — נהיגה עצמאית ← מעבר למחלקת נהגים ← סיום (הכפתור הקיים). מנהל בלבד.
        const _ps = (!t.archived && (t.postStage === 'independent' || t.postStage === 'certification')) ? t.postStage : null;
        const _psAt = (t.postStageAt && _ps && t.postStageAt[_ps]) ? new Date(t.postStageAt[_ps]).toLocaleDateString('he-IL') : '';
        const _psBtnStyle = 'width:auto;margin:0;padding:6px 14px;background:#e8f8f5;color:#117864;border:1.5px solid #76d7c4;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:bold;font-family:inherit;';
        let _psHtml = '';
        if (!t.archived) {
            if (!_ps) {
                _psHtml = '<button type="button" data-ts-poststage="independent" style="' + _psBtnStyle + '">🚗 ← נהיגה עצמאית</button>';
            } else {
                const _lbl = _ps === 'independent' ? '🚗 בנהיגה עצמאית' : '📜 במעבר למחלקת נהגים';
                _psHtml = '<span style="display:inline-flex;align-items:center;gap:6px;padding:6px 14px;background:#e8f8f5;color:#117864;border:1.5px solid #76d7c4;border-radius:8px;font-size:12.5px;font-weight:bold;">'
                    + _lbl + (_psAt ? ' · ' + _psAt : '')
                    + ' <a href="#" data-ts-poststage="' + (_ps === 'independent' ? 'none' : 'independent') + '" style="color:#117864;font-weight:normal;text-decoration:underline;">[חזרה]</a></span>'
                    + (_ps === 'independent' ? '<button type="button" data-ts-poststage="certification" style="' + _psBtnStyle + '">📜 ← מעבר למחלקת נהגים</button>' : '');
            }
        }
        const _types = this._traineeTypes();
        const _typeHtml = _types.length
            ? '<label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:#4a5568;margin:0;">🏷️ סוג: <select data-ts-type="1" style="width:auto;margin:0;padding:4px 8px;font-size:12.5px;border:1.5px solid #b5d4f4;border-radius:8px;">'
              + '<option value="">ללא סוג</option>' + _types.map(x => '<option value="' + _esc(x.id) + '"' + (x.id === t.typeId ? ' selected' : '') + '>' + _esc(x.name) + '</option>').join('')
              + '</select></label>'
            : '';
        el.innerHTML =
            _psHtml
          + _btnHtml
          + _typeHtml
          + _trkBtn
          + _chkHtml
          + hint;
        el.querySelectorAll('[data-ts-poststage]').forEach(b => {
            b.onclick = (ev) => { ev.preventDefault(); this.setPostStage(t.id, b.getAttribute('data-ts-poststage')); };
        });
        el.querySelector('[data-ts-track]').onclick = () => this.openTrackDialog(t.id);
        if (_typeHtml) el.querySelector('[data-ts-type]').onchange = e => this.setTraineeType(t.id, e.target.value);
        if (_otherFinal || _isDone) {
            el.querySelector('[data-ts-reopen]').onclick = (ev) => { ev.preventDefault(); this.reopenTraining(t.id); };
        } else {
            el.querySelector('[data-ts-complete]').onclick = () => this.completeTraining(t.id);
        }
        if (el.querySelector('#ts-nochinuch-chk')) el.querySelector('#ts-nochinuch-chk').onchange = (e) => {
            t.noChinuch = !e.target.checked;
            this.persist();
            this.renderDetail();
            if (typeof showToast === 'function') showToast(t.noChinuch ? 'מסומן: לא ממשיך לשלב חניכה' : 'מסומן: ממשיך לשלב חניכה', 'info');
        };
    },

    // 2026-11-12, מסלולים ספרינט 3 (מוקאפ 2): שיוך מסלול לחניך. מנהל בלבד.
    // אין שינוי בשיעורים עצמם — רק בפרשנות שלהם. סימוני טסט ידניים שמשמעותם
    // משתנה (הרכב של השלב שלהם שונה במסלול החדש) מוצגים, וניתן לבטל אותם;
    // כל שינוי נרשם ב-t.trackHistory (כולל אילו סימונים בוטלו).
    openTrackDialog(id) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול לשנות מסלול', 'warning');
            return;
        }
        const t = this.trainees.find(x => String(x.id) === String(id));
        if (!t) return;
        const old = document.getElementById('_trackModal');
        if (old) old.remove();
        const list = _trackList();
        const def = _trackCourseDefault(_trackCourseIdOf(t)); // ספרינט 5: ברירת המחדל של הקורס
        const curId = (t.trackId && _trackById(t.trackId)) ? t.trackId : '';
        const msEntry = (window._milestonePassMap || {})[this._fbKey ? this._fbKey(t.id) : String(t.id)] || {};
        const opts = ['<option value="">ברירת מחדל של הקורס · ' + _esc(_trackName(def)) + '</option>']
            .concat(list.filter(x => x.id !== def.id).map(x =>
                '<option value="' + _esc(x.id) + '"' + (x.id === curId ? ' selected' : '') + '>' + _esc(_trackName(x)) + (x.chinuch === false ? '' : '') + '</option>'))
            .join('');
        const ov = document.createElement('div');
        ov.id = '_trackModal';
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:10000;display:flex;align-items:center;justify-content:center;direction:rtl;';
        ov.innerHTML =
            '<div style="background:white;border-radius:14px;max-width:520px;width:92%;padding:20px 22px;max-height:88vh;overflow:auto;">'
          + '<h3 style="margin:0 0 4px;font-size:16px;color:#1a2a3a;">🛤️ מסלול הכשרה · ' + _esc(t.name || '') + '</h3>'
          + '<div style="font-size:12px;color:#8a9bb0;margin-bottom:12px;">ללא בחירה החניך מקבל את מסלול ברירת המחדל.</div>'
          + '<select id="_trk-sel" style="width:100%;padding:8px 10px;border:1.5px solid #b5d4f4;border-radius:8px;font-size:14px;direction:rtl;">' + opts + '</select>'
          + '<div id="_trk-preview" style="margin-top:12px;"></div>'
          + '<div style="display:flex;gap:8px;justify-content:flex-start;margin-top:16px;">'
          +   '<button type="button" id="_trk-save" style="width:auto;margin:0;padding:8px 18px;background:#2c5282;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:bold;font-family:inherit;">שמור</button>'
          +   '<button type="button" id="_trk-cancel" style="width:auto;margin:0;padding:8px 18px;background:#edf2f7;color:#4a5568;border:none;border-radius:8px;cursor:pointer;font-family:inherit;">ביטול</button>'
          + '</div></div>';
        document.body.appendChild(ov);
        const sel = ov.querySelector('#_trk-sel');
        const prev = ov.querySelector('#_trk-preview');
        const KEY_LABEL = { test10: 'טסט תחזוקה', test30: 'טסט תפעול', test50: 'טסט נוסעים', testOrbus: 'טסט הסבה' };
        const vehOf = (tr, key) => {
            const r = _trackMilestoneRole(key);
            const s = (tr.stages || []).find(x => x && x.role === r);
            return s ? s.vehicle : null;
        };
        const oldTrack = _getTrack(t);
        const conflictsFor = (newTrack) => ['test10', 'test30', 'test50', 'testOrbus']
            .filter(k => msEntry[k] === true && vehOf(oldTrack, k) !== vehOf(newTrack, k));
        const render = () => {
            const newId = sel.value;
            const tt = Object.assign({}, t, { trackId: newId || undefined });
            const nt = _getTrack(tt);
            // מבנה
            const parts = _trackStages(tt).map(s => {
                const veh = _trackVehicleLabel(s.vehicle);
                const n = _trackStageTarget(tt, s.role);
                return s.role === 'main'
                    ? '<b>' + veh + '</b> · ' + n + ' שיעורים · טסטים 10/30/' + n
                    : '<b>' + veh + '</b> · ' + n + ' · טסט סיום';
            });
            parts.push(nt.chinuch === false ? '<b>סיים מסלול</b>' : '<b>חניכה</b>');
            let html = '<div style="font-size:12.5px;color:#4a5568;background:#f7fafc;border-radius:8px;padding:8px 10px;">'
                + 'המבנה שיחול על החניך: ' + parts.join(' ← ') + '</div>';
            // שיעורים קיימים
            const byMission = {};
            (t.lessons || []).forEach(l => {
                if (l.testKey || !_trackIsCourseMission(l.mission)) return;
                (l.lessonNums || []).forEach(n => {
                    const v = Number(n); if (!(v > 0)) return;
                    const b = byMission[l.mission] || (byMission[l.mission] = { min: v, max: v });
                    if (v < b.min) b.min = v; if (v > b.max) b.max = v;
                });
            });
            const ms = Object.keys(byMission);
            const changed = (newId || '') !== (curId || '');
            if (changed && ms.length) {
                const rows = ms.map(m => {
                    const b = byMission[m];
                    const r = _trackRoleOfMission(tt, m);
                    const where = r === 'main' ? 'הכשרה לנהג — שיעורים ' + b.min + '–' + b.max + ' מתוך ' + _trackStageTarget(tt, 'main')
                        : r === 'conv' ? 'הסבה לנייד — שיעורים ' + b.min + '–' + b.max + ' מתוך ' + _trackStageTarget(tt, 'conv')
                        : '<span style="color:#c0392b;">לא במסלול — השיעורים נשמרים אך לא נספרים</span>';
                    return '<div>• ' + _esc(m) + ' ' + b.min + '–' + b.max + ' ← ' + where + '</div>';
                }).join('');
                html += '<div style="margin-top:10px;font-size:12.5px;color:#2d3748;"><div style="font-weight:bold;margin-bottom:4px;">שיעורים קיימים במסלול החדש:</div>' + rows
                    + '<div style="margin-top:4px;">השיעור הבא להזנה בהכשרה לנהג: <b>' + _trackVehicleLabel(_trackStage(tt, 'main').vehicle) + ' ' + (_trackMaxLesson(tt, 'main') + 1) + '</b></div></div>';
            }
            const conf = changed ? conflictsFor(nt) : [];
            if (conf.length) {
                html += '<div style="margin-top:10px;padding:10px;border:1.5px solid #f0ad4e;background:#fef9ec;border-radius:8px;font-size:12.5px;color:#7a4b00;">'
                    + 'לחניך מסומן ידנית: <b>' + conf.map(k => KEY_LABEL[k]).join(', ') + '</b> מהמבנה הקודם. במסלול החדש הרכב של השלב הזה שונה, והסימון לא מתאים לו.'
                    + '<label style="display:flex;align-items:center;gap:6px;margin-top:8px;cursor:pointer;"><input type="checkbox" id="_trk-clear" checked style="width:auto;margin:0;"> בטל את הסימון (יישמר בהיסטוריה)</label></div>';
            } else if (changed) {
                html += '<div style="margin-top:10px;font-size:12px;color:#1e8449;">אין טסטים מסומנים ידנית שמושפעים · השינוי יתבצע מיד</div>';
            }
            prev.innerHTML = html;
            ov.querySelector('#_trk-save').textContent = conf.length ? 'אשר שינוי מסלול' : 'שמור';
        };
        sel.onchange = render;
        render();
        ov.querySelector('#_trk-cancel').onclick = () => ov.remove();
        ov.onclick = (e) => { if (e.target === ov) ov.remove(); };
        ov.querySelector('#_trk-save').onclick = async () => {
            const newId = sel.value || '';
            if (newId === (curId || '')) { ov.remove(); return; }
            const newTrack = newId ? _trackById(newId) : def;
            const conf = conflictsFor(newTrack);
            const clear = conf.length && ov.querySelector('#_trk-clear') && ov.querySelector('#_trk-clear').checked;
            if (!Array.isArray(t.trackHistory)) t.trackHistory = [];
            t.trackHistory.push({
                at: new Date().toISOString(),
                from: curId || 'default',
                to: newId || 'default',
                clearedMilestones: clear ? conf : []
            });
            if (newId) t.trackId = newId; else delete t.trackId;
            ov.remove();
            this.persist();
            if (clear && typeof _setMilestonePassExplicit === 'function') {
                for (const k of conf) {
                    try { await _setMilestonePassExplicit(t.id, k, false); } catch(e) {}
                }
            }
            window._traineeSummaryCache = null;
            this.renderList();
            this.renderDetail();
            try { if (String(this.currentId) === String(t.id)) { this.updateInMissionSelect(); this._applyDefaultMissionForTrainee(t.id); this.updateChips(); } } catch(e) {}
            if (typeof showToast === 'function') showToast('🛤️ מסלול עודכן: ' + _trackLabelForTrainee(t), 'success');
        };
    },

    // 2026-10-06, #262, לפי בקשת לביא: דפדוף בין תיקי חניכים בלי לחזור לרשימה.
    // הסדר = סדר הכרטיסים ברשימה (this._navIds, נבנה ב-renderList). חניך שאינו
    // ברשימה הפעילה (למשל אחרי סימון סיום) — הדפדוף נמשך מהמקום שבו היה.
    _renderDetailNav() {
        const el = this.$('det-nav');
        if (!el) return;
        if (!this._navIds || !this._navIds.length) { try { this.renderList(); } catch(e) {} }
        const ids = this._navIds || [];
        const cur = String(this.currentId);
        let idx = ids.indexOf(cur), prevId = null, nextId = null, posTxt;
        if (idx >= 0) {
            this._navLastIdx = idx;
            prevId = ids[idx - 1] || null; nextId = ids[idx + 1] || null;
            posTxt = (idx + 1) + ' / ' + ids.length;
        } else {
            // החניך הנוכחי יצא מהרשימה (למשל סומן כמסיים) — ממשיכים מהמקום שבו היה.
            const li = Math.min(this._navLastIdx != null ? this._navLastIdx : 0, ids.length);
            prevId = ids[li - 1] || null; nextId = ids[li] || null;
            posTxt = ids.length + ' פעילים';
        }
        if (!prevId && !nextId) { el.style.display = 'none'; el.innerHTML = ''; return; }
        const nameOf = id => { const x = this.trainees.find(t => String(t.id) === id); return x ? x.name : ''; };
        const btn = (id, label, attr) => id
            ? `<button type="button" ${attr} style="width:auto;margin:0;padding:6px 12px;background:#f0f4f8;border:1px solid #d5dde6;border-radius:8px;cursor:pointer;font-size:12.5px;font-family:inherit;max-width:42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${label}</button>`
            : '<span style="min-width:60px;"></span>';
        el.style.display = 'flex';
        el.innerHTML = btn(prevId, '→ ' + _esc(nameOf(prevId) || ''), 'data-nav-prev="1"')
            + `<span style="font-size:12.5px;color:#888;white-space:nowrap;"><bdi dir="ltr">${posTxt}</bdi></span>`
            + btn(nextId, _esc(nameOf(nextId) || '') + ' ←', 'data-nav-next="1"');
        const go = id => { if (!id) return; this.openTrainee(id); try { window.scrollTo({ top: Math.max(0, (this.$('detail-view').getBoundingClientRect().top + window.scrollY) - 70), behavior: 'smooth' }); } catch(e) {} };
        const p = el.querySelector('[data-nav-prev]'); if (p) p.onclick = () => go(prevId);
        const n = el.querySelector('[data-nav-next]'); if (n) n.onclick = () => go(nextId);
    },

    // רשימת חניכים שהוסרו (soft-deleted) + סיבת הסרה — לצפייה בלבד, מנהל בלבד.
    // 2026-10-06, #262: פרמטר אופציונלי filterCat — כרטיסי הדשבורד "סיימו בהצלחה"/"נשרו"
    // פותחים רשימה מסוננת לקטגוריה שלהם (קודם שניהם פתחו את כל המוסרים — מבלבל).
    showArchivedTrainees(filterCat) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const _TITLES = { completed: '✅ סיימו הכשרה בהצלחה', dropout: '🚪 נשרו מהקורס', notcompleted: '🚪 נשרו — לא סיימו בהצלחה' };
        const _catOf = t => (t.archiveReason && t.archiveReason.category) || 'other';
        // 2026-12-19, #296: 'notcompleted' = כל סטטוס סופי שאינו "סיים בהצלחה" (נשירה/מעבר/אחר) — כרטיס "נשרו" בדשבורד.
        const archived = (this.trainees || []).filter(t => t.archived && (!filterCat || (filterCat === 'notcompleted' ? _catOf(t) !== 'completed' : _catOf(t) === filterCat)));
        const _title = (filterCat && _TITLES[filterCat]) || '📦 חניכים שהוסרו';
        const _emptyTxt = filterCat === 'completed' ? 'עדיין אין חניכים שסיימו הכשרה בהצלחה'
                        : (filterCat === 'dropout' || filterCat === 'notcompleted') ? 'אין חניכים שנשרו' : 'אין חניכים שהוסרו';
        const rows = archived.length
            ? [...archived].sort((a,b) => (b.archivedAt||0) - (a.archivedAt||0)).map(t => {
                const r = t.archiveReason || {};
                const dateStr = t.archivedAt ? new Date(t.archivedAt).toLocaleDateString('he-IL') : '—';
                return `<tr>
                    <td style="padding:8px 10px;border-bottom:1px solid #eee;"><a href="#" data-arch-open="${_esc(String(t.id))}" style="color:#2471a3;text-decoration:underline;cursor:pointer;" title="פתח תיק">${_esc(t.name)}</a></td>
                    <td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:center;white-space:nowrap;">${dateStr}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:center;">${_esc(r.categoryLabel || '—')}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #eee;color:#555;">${_esc(r.text || '')}</td>
                </tr>`;
            }).join('')
            : `<tr><td colspan="4" style="padding:16px;text-align:center;color:#aaa;">${_emptyTxt}</td></tr>`;
        const overlay = document.createElement('div');
        overlay.id = 'ts-archived-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;';
        overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
        overlay.innerHTML = `<div style="background:white;border-radius:16px;padding:24px;width:min(700px,95vw);max-height:85vh;overflow-y:auto;direction:rtl;">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;">
                <h3 style="margin:0;">${_title} — ${archived.length}</h3>
                <button onclick="this.closest('#ts-archived-overlay').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;">✕</button>
            </div>
            <table style="width:100%;border-collapse:collapse;font-size:13px;">
                <thead><tr style="background:#f0f4ff;">
                    <th style="padding:10px;text-align:right;">שם</th>
                    <th style="padding:10px;text-align:center;">${filterCat === 'completed' ? 'תאריך סיום' : 'תאריך הסרה'}</th>
                    <th style="padding:10px;text-align:center;">סיבה</th>
                    <th style="padding:10px;text-align:right;">פירוט</th>
                </tr></thead>
                <tbody>${rows}</tbody>
            </table>
        </div>`;
        document.body.appendChild(overlay);
        // 2026-10-06, #262: לחיצה על שם פותחת את התיק (גם של חניך שהוסר — לצפייה/ביטול סיום).
        overlay.querySelectorAll('[data-arch-open]').forEach(a => {
            a.onclick = (ev) => {
                ev.preventDefault();
                overlay.remove();
                try { if (typeof _setTraineeSubView === 'function') _setTraineeSubView('files'); } catch(e) {}
                this.openTrainee(a.getAttribute('data-arch-open'));
            };
        });
    },

    editName(id, curName, e) {
        e.stopPropagation();
        // Fix #77: defense in depth -- the edit-name button itself is now admin-only
        // (renderList()), but guard the function too in case it's ever triggered another way.
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול לערוך שם חניך', 'warning');
            return;
        }
        const el = e.target.closest('.trainee-card').querySelector('.card-name');
        el.contentEditable = true;
        el.style.cssText = 'background:rgba(255,255,255,0.18);border-radius:4px;padding:2px 6px;outline:none;';
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        el.onblur = () => {
            const newName = el.innerText.trim();
            el.contentEditable = false;
            el.style.cssText = '';
            if (newName && newName !== curName) {
                const t = this.trainees.find(x => String(x.id) === String(id)); // אותו תיקון — ר' #225
                if (t) { t.name = newName; this.persist(); }
            } else { el.innerText = curName; }
        };
        el.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); } };
    },

    // 2026-10-01, #254: עריכת יעד שיעורי סיטאדיס אישי לחניך (ברירת מחדל 50,
    // כל מספר אפשרי) — אותו דפוס עריכה inline כמו editName. מנהל בלבד.
    editSitadisTarget() {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול לשנות יעד שיעורים', 'warning');
            return;
        }
        const id = this.currentId;
        const t = this.trainees.find(x => String(x.id) === String(id));
        if (!t) return;
        const el = this.$('target-edit-val');
        if (!el) return;
        const curVal = (t.sitadisTarget > 0 ? t.sitadisTarget : 50);
        el.contentEditable = true;
        el.style.background = 'rgba(74,127,214,0.12)';
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        el.onblur = () => {
            el.contentEditable = false;
            el.style.background = '';
            const n = parseInt(el.innerText.trim(), 10);
            if (n > 0 && n <= 99 && n !== curVal) {
                t.sitadisTarget = n;
                this.persist();
                this.renderDetail();
                if (typeof showToast === 'function') showToast(`יעד שיעורי ${_trackStageVehicleLabel(t, 'main')} עודכן ל-${n}`, 'success');
            } else {
                el.innerText = curVal;
            }
        };
        el.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); } };
    },

    // 2026-11-16, לפי בקשת לביא: סוף שלב התפעול לחניך בודד (למשל 35 במקום 30).
    // ריק / 0 / ערך זהה לברירת המחדל → חוזר לברירת המחדל (נמחק t.opEnd).
    editOpEnd() {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') {
            showToast('רק מנהל יכול לשנות את סוף שלב התפעול', 'warning');
            return;
        }
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return;
        const el = this.$('opend-edit-val');
        if (!el) return;
        const def = _getMilestoneThreshold('test30', 30);
        const curVal = _trackOpEnd(t);
        el.innerText = curVal;
        el.contentEditable = true;
        el.style.background = 'rgba(183,121,31,0.12)';
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        window.getSelection().removeAllRanges();
        window.getSelection().addRange(range);
        el.onblur = () => {
            el.contentEditable = false;
            el.style.background = '';
            const raw = el.innerText.trim();
            const n = parseInt(raw, 10);
            const tg = _trackStageTarget(t, 'main');
            const tech = _trackTechEnd(t);
            if (!raw || n === def) {
                if (t.opEnd) { delete t.opEnd; this.persist(); showToast('סוף שלב התפעול חזר לברירת המחדל (' + def + ')', 'success'); }
                this.renderDetail();
                return;
            }
            if (!(n > tech && n <= tg)) {
                showToast('סוף שלב התפעול צריך להיות בין ' + (tech + 1) + ' ל-' + tg + ' (היעד)', 'warning');
                this.renderDetail();
                return;
            }
            if (n !== curVal) {
                t.opEnd = n;
                this.persist();
                window._traineeSummaryCache = null;
                showToast('סוף שלב התפעול עודכן ל-' + n + ' לחניך זה', 'success');
            }
            this.renderDetail();
        };
        el.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); el.blur(); } };
    },

    _renderDetailMilestoneBadges(t, maxL) {
        const container = this.$('det-milestones');
        if (!container) return;
        const _ms = window._milestonePassMap || {};
        const tms = _ms[this._fbKey(t.id)] || {}; // 2026-10-06, #259: מפתח מסונן, ר' _toggleMilestonePass
        // Task 5: compute configurable thresholds dynamically
        // 2026-11-11, מסלולים ספרינט 2: ספים ושמות רכב לפי תפקיד השלב במסלול.
        const _thr10  = _trackMilestoneThreshold(t, 'test10');
        const _thr30  = _trackMilestoneThreshold(t, 'test30');
        const _thr50  = _trackMilestoneThreshold(t, 'test50');
        const _thrOrb = _trackMilestoneThreshold(t, 'testOrbus');
        const _convVeh = _trackStageVehicleLabel(t, 'conv');
        // Compute orbus progress for testOrbus badge
        const _maxOrbusT = _trackMaxLesson(t, 'conv'); // מסלולים ספרינט 1
        // 2026-08-30, לפי בקשת לביא: היסטוריית ניסיונות טסט (שיעורי טסט נפרדים,
        // ר' TEST_DEFS) — כמות ניסיונות + תוצאת/תאריך האחרון, לכל אחד מ-4 הטסטים.
        const _testAttempts = {};
        (typeof TEST_DEFS !== 'undefined' ? TEST_DEFS : []).forEach(td => {
            const attempts = (t.lessons || [])
                .filter(l => l.testKey === td.key)
                .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
            _testAttempts[td.key] = attempts;
        });
        // 2026-09-09, לפי בקשת לביא: הוסרה "תנאי חניכה" (chinuch-ms) כאבן דרך
        // עצמאית — הייתה כפולה לוגית ל-testOrbus (אי אפשר להגיע לשיעור אורבוס 7
        // בלי כבר לעמוד ב-50 סיטאדיס, כך שמעבר testOrbus כבר מוכיח את שני
        // התנאים). testOrbus הוא כעת המקור היחיד לאמת גם לכניסה לחניכה.
        const defs = [
            {key:'test10',     label:'טסט תחזוקה',                         threshold:_thr10},
            {key:'test30',     label:'טסט תפעול',                       threshold:_thr30},
            {key:'test50',     label:'טסט נוסעים',                        threshold:_thr50},
            {key:'testOrbus',  label:_trackNoChinuch(t) ? 'טסט הסבה — סיום מסלול' : 'טסט הסבה — תנאי לחניכה', threshold:_thrOrb, isOrbus:true}
        ].filter(d => _trackMilestoneKeys(t).includes(d.key));
        // 2026-11-12: תוויות נקיות — טסטי ההכשרה לנהג בלי שם רכב, וטסט ההסבה בשם
        // "טסט הסבה" (כמו בדשבורד). הרכב מופיע בכותרת התיק ("מסלול: …").
        const isAdmin = (typeof currentRole !== 'undefined' && (currentRole === 'admin'));
        container.innerHTML = defs.map(def => {
            const manualPassed = tms[def.key] === true;
            let autoPassed;
            if (def.isOrbus) {
                autoPassed = _maxOrbusT >= def.threshold;
            } else {
                autoPassed = def.threshold !== null && maxL >= def.threshold;
            }
            const passed       = manualPassed || autoPassed;
            // Fix (2026-08-24, per Lavi): "אוטומטי" (הגעה למספר שיעורים) לא זהה
            // ל"עבר בפועל" — זו רק זכאות/הערכה, לא אישור שהחניך ניגש לטסט וקיבל
            // אותו. הבחנה ויזואלית: מאושר-ידנית = ירוק מלא; אוטומטי-בלבד = כתום
            // ("ממתין לאישור"), לא אותו ✅ ירוק שנראה כמו אישור סופי.
            const tentative     = autoPassed && !manualPassed;
            const mode         = _getMilestoneMode(def.key);
            const color        = manualPassed ? '#27ae60' : tentative ? '#e67e22' : (mode === 'ignore' ? '#aaa' : mode === 'warn' ? '#e67e22' : '#e74c3c');
            const bg           = manualPassed ? '#eafaf1' : tentative ? '#fef9ec' : (mode === 'ignore' ? '#f8f9fa' : mode === 'warn' ? '#fef9ec' : '#fdf2f2');
            const icon         = manualPassed ? '✅' : tentative ? '🟡' : (mode === 'ignore' ? '✅' : mode === 'warn' ? '⚠️' : '🔒');
            const hint         = manualPassed ? ' (ידני)' : autoPassed ? ' (אוטומטי — טרם אושר)' : '';
            const attempts = _testAttempts[def.key];
            let attemptsHint = '';
            if (attempts && attempts.length) {
                const last = attempts[attempts.length - 1];
                const lastResultTxt = last.testResult === 'pass' ? '✅' : last.testResult === 'fail' ? '❌' : '?';
                attemptsHint = ` · ${attempts.length} ניסיונות · אחרון: ${_esc(last.date || '')} ${lastResultTxt}`;
            }
            const adminToggle  = isAdmin
                ? ` <span data-ms-det-trainee="${t.id}" data-ms-det-key="${def.key}"
                       style="font-size:10px;text-decoration:underline;cursor:pointer;color:${color};margin-right:4px;"
                       title="${manualPassed?'בטל סימון ידני':'סמן כעבר ידנית'}">${manualPassed?'[בטל]':'[סמן]'}</span>`
                : '';
            // 2026-09-09, לפי בקשת לביא: תיקון באג — הטולטיפ הציג תמיד את מונה
            // שיעורי הסיטאדיס (maxL) גם עבור testOrbus, שאמור להיספר לפי שיעורי
            // אורבוס (_maxOrbusT). כעת מוצג המונה הנכון לפי סוג הטסט.
            const _tipCount = def.isOrbus ? _maxOrbusT : maxL;
            return `<span style="padding:4px 10px;border-radius:6px;border:1.5px solid ${color};
                         background:${bg};color:${color};font-size:11px;font-weight:bold;display:inline-flex;align-items:center;gap:4px;"
                    title="שיעורים: ${_tipCount}/${def.threshold}">
                ${icon} ${def.label}${hint}${attemptsHint}${adminToggle}
            </span>`;
        }).join('');
        // Bind admin toggle clicks
        if (isAdmin) {
            container.querySelectorAll('[data-ms-det-trainee]').forEach(el => {
                el.addEventListener('click', async (e) => {
                    e.stopPropagation();
                    const tid = el.dataset.msDetsTrainee || el.dataset.msDetTrainee;
                    const key = el.dataset.msDetsKey || el.dataset.msDetKey;
                    await TraineeSystem._toggleMilestonePass(tid, key);
                    this.renderDetail();
                });
            });
        }
    },

    renderList() {
        const l   = this.$('trainee-list');
        const emp = this.$('empty-msg');
        l.innerHTML = '';
        // Fix #78: soft-deleted (archived) trainees stay in the data but never show in the
        // active list.
        // Fix (2026-08-23, per Lavi): חונכים (mentor) רואים רק חניכים שהגיעו
        // בפועל לשלב החניכה — לא לפני (לא "מוכן לחניכה" ומטה).
        const _isMentorView = (typeof currentRole !== 'undefined' && currentRole === 'mentor');
        // #285: חניך עם סטטוס סופי נשאר ברשימה במקומו, עם תג.
        const _visible = this.trainees
            .filter(t => !_isMentorView || (typeof _traineeStageIsChinuch === 'function' && _traineeStageIsChinuch(t)));
        // 2026-10-06, #262: סדר הדפדוף בתיק החניך = בדיוק סדר הכרטיסים ברשימה.
        this._navIds = _visible.map(t => String(t.id));
        if (!_visible.length) { emp.style.display = 'block'; return; }
        emp.style.display = 'none';
        // Fix #79: color-code cards by the trainee's developing skill-rating average, using the
        // same red/orange thresholds already configurable in "הגדרות קריטריונים לחניכים מתקשים"
        // (formerly the risk-criteria settings), so the two features stay in sync.
        const _levelCfg = (typeof _getTraineeSummaryConfig === 'function')
            ? _getTraineeSummaryConfig() : { lowScoreRed: 5, lowScoreOrange: 8 };
        _visible.forEach(t => {
            // 2026-09-02 תיקון: כאן חושב maxL=doneLessons.size (כמות שיעורים *שונים*
            // עם דיווח) — בעוד שבתיק החניך עצמו (renderDetail, למטה) maxL הוא
            // מספר השיעור *הגבוה ביותר* שדווח. שני מדדים שונים לגמרי, שמתפצלים
            // בכל פער (שיעורים שלא דווחו ברצף) — בדיוק המקרה שלביא דיווח (17 מול
            // 22). הוחלף לאותה נוסחה בדיוק כמו renderDetail, כדי שהכרטיס והתיק
            // תמיד יראו את אותו מספר.
            const maxL = _trackMaxLesson(t, 'main'); // מסלולים ספרינט 1
            const pct   = Math.min((maxL / 50) * 100, 100).toFixed(0);
            const phase = maxL < _trackTechEnd(t) ? 'שלב תחזוקה' : maxL < _trackOpEnd(t) ? 'שלב תפעול' : 'שלב נוסעים';
            const safeName = t.name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
            // Fix #75/#77: only admin may delete OR rename a trainee. Instructors could
            // previously do either permanently -- both actions are now admin-only.
            const _isAdminForDelete = (typeof currentRole !== 'undefined' && currentRole === 'admin');
            const _fs = _traineeFinalStatusMeta(t);
            const _delBtnHtml = (_isAdminForDelete && !_fs)
                ? `<button class="cab del" data-delete-trainee="${t.id}" data-name="${safeName}" title="סטטוס סופי (סיום/נשירה/מעבר)">🏷️</button>`
                : '';
            // #286: רמה מוקפאת בשורה התחתונה של כרטיס עם סטטוס סופי
            const _fsBadgeHtml = _fs
                ? `<span title="רמה בעת קביעת הסטטוס" style="padding:2px 8px;border-radius:10px;font-size:11px;white-space:nowrap;display:inline-flex;align-items:center;gap:4px;background:#fff;color:#2c3e50;border:1px solid #cfd6dd;">${_levelChipHtml(_frozenLevelOf(t))}</span>`
                : '';
            const _fsTopHtml = _fs
                ? `<div class="card-fs-status">${_fs.icon} ${_esc(_fs.label)}</div>
                   <div class="card-fs-sub">${_fsShortDate(t.archivedAt)}${t.archivedAt ? ' • ' : ''}${_fs.cat === 'completed' ? `שיעור ${maxL}/50` : `נעצר בשיעור ${maxL}`}</div>`
                : '';
            const _editBtnHtml = _isAdminForDelete
                ? `<button class="cab" data-edit-name="${t.id}" data-name="${safeName}" title="עריכת שם">✏️</button>`
                : '';
            const _scoredLessons = (t.lessons || []).filter(l => _lessonScoreAvg(l) !== null);
            const _avgScore = _scoredLessons.length
                ? _scoredLessons.reduce((sum, l) => sum + _lessonScoreAvg(l), 0) / _scoredLessons.length
                : null;
            const _levelClass = _avgScore === null ? ''
                : _avgScore < _levelCfg.lowScoreRed ? 'level-red'
                : _avgScore < _levelCfg.lowScoreOrange ? 'level-yellow'
                : 'level-green';
            const _reportCount = (t.lessons || []).length;
            const _countBadgeStyle = _fs
                ? 'background:#f1efe8;color:#5f5e5a;border:1px solid #e0ddd4;'
                : _reportCount > 0
                ? 'background:#eafaf1;color:#1e8449;border:1px solid #a9dfbf;font-weight:700;'
                : 'background:#f4f4f4;color:#999;border:1px solid #e0e0e0;';
            // 2026-09-16, לפי בקשת לביא (#244, תיקון): התיבה לא מוצגת כברירת מחדל —
            // רק כש-window._notesSelectModeOn דלוק (מופעל ע"י כפתור "☑️ בחר חניכים
            // להצגה" בראש main-view). גם הוקטנה (הייתה גדולה מדי).
            const _selectCbHtml = window._notesSelectModeOn
                ? `<label class="cab" style="position:absolute;top:8px;left:8px;width:auto;height:auto;background:rgba(255,255,255,.9);border-radius:5px;padding:2px 3px;display:flex;align-items:center;cursor:pointer;" onclick="event.stopPropagation()" title="בחר לתצוגת הערות מרוכזת">
                    <input type="checkbox" class="card-select-cb" data-select-trainee="${t.id}" ${window._notesSelection && window._notesSelection.has(String(t.id)) ? 'checked' : ''} onchange="_toggleNoteSelect('${t.id}', this.checked)" style="width:13px;height:13px;margin:0;cursor:pointer;">
                  </label>`
                : '';
            l.innerHTML += `
            <div class="trainee-card ${_fs ? 'fs-' + _fs.cat : _levelClass}" data-id="${t.id}">
                <div class="card-top">
                    ${_selectCbHtml}
                    <div class="card-name">${_esc(t.name)}</div>
                    ${_fs ? _fsTopHtml : `<div class="card-sub">${phase} • שיעור ${maxL}/50</div>
                    <div class="card-bar"><div class="card-bar-fill" style="width:${pct}%"></div></div>`}
                </div>
                <div class="card-bottom">
                    ${_fsBadgeHtml}
                    <span class="card-count" style="padding:2px 8px;border-radius:10px;font-size:11px;${_countBadgeStyle}">${(_reportCount > 0 && !_fs) ? '✅ ' : ''}${_reportCount} דיווחים</span>
                    <div class="card-acts">
                        ${_editBtnHtml}
                        ${_delBtnHtml}
                    </div>
                </div>
            </div>`;
        });
        try { this._backfillFrozenLevels(); } catch(e) { console.warn('frozenLevel backfill:', e); }
    },

    // #286: הקפאה חד-פעמית לחניכים שקיבלו סטטוס סופי לפני שהיה מנגנון הקפאה.
    // כתיבה ממוקדת ל-archiveReason/frozenLevel בלבד (לא persist() — לא נוגעים בשאר העץ).
    _backfillFrozenLevels() {
        if (typeof currentRole === 'undefined' || currentRole !== 'admin') return;
        if (typeof _isDemoMode === 'function' && _isDemoMode()) return;
        const courseId = this.currentCourseId;
        if (!this.coursesRef || !courseId) return;
        this._frozenBackfillDone = this._frozenBackfillDone || new Set();
        (this.trainees || []).forEach(t => {
            if (!t.archived || !t.archiveReason || t.archiveReason.frozenLevel) return;
            const key = courseId + '|' + String(t.id);
            if (this._frozenBackfillDone.has(key)) return;
            this._frozenBackfillDone.add(key);
            const snap = _computeTraineeLevelSnapshot(t);
            snap.backfilled = true;
            t.archiveReason.frozenLevel = snap;
            this.coursesRef.child(courseId).child('trainees').child(this._fbKey(t.id))
                .child('archiveReason').child('frozenLevel').set(snap)
                .catch(err => console.warn('frozenLevel backfill write:', err));
        });
    },

    addInstructor() {
        const inp = this.$('new-ins-name');
        const n   = inp.value.trim();
        if (!n) return;
        if (this.instructors.includes(n)) { alert('מדריך זה כבר קיים.'); return; }
        this.instructors.push(n);
        inp.value = '';
        this.persist();
        this.renderInsTags();
        this.updateInsDropdown();
    },

    showConfirm(msg, onYes) {
        const overlay = document.createElement('div');
        overlay.style.cssText = `position:fixed;inset:0;background:rgba(0,0,0,0.5);
            z-index:9999;display:flex;align-items:center;justify-content:center;`;
        overlay.innerHTML = `
            <div style="background:white;border-radius:16px;padding:28px 32px;
                        max-width:400px;width:90%;box-shadow:0 20px 60px rgba(0,0,0,0.3);
                        text-align:center;direction:rtl;">
                <div style="font-size:2em;margin-bottom:12px;">⚠️</div>
                <p style="margin:0 0 20px;color:#1a2a3a;font-size:1em;line-height:1.5;">${msg}</p>
                <div style="display:flex;gap:10px;justify-content:center;">
                    <button id="confirm-yes"
                        style="background:#e74c3c;color:white;border:none;padding:10px 24px;
                               border-radius:8px;font-weight:700;cursor:pointer;font-size:1em;">
                        כן, מחק
                    </button>
                    <button id="confirm-no"
                        style="background:#f0f4f8;color:#4a5568;border:1.5px solid #e2e8f0;
                               padding:10px 24px;border-radius:8px;font-weight:700;
                               cursor:pointer;font-size:1em;">
                        ביטול
                    </button>
                </div>
            </div>`;
        document.body.appendChild(overlay);
        overlay.querySelector('#confirm-yes').onclick = () => { document.body.removeChild(overlay); if (onYes) onYes(); };
        overlay.querySelector('#confirm-no').onclick  = () => { document.body.removeChild(overlay); };
        overlay.onclick = (e) => { if (e.target === overlay) document.body.removeChild(overlay); };
    },

    showToast(msg) {
        const t = document.createElement('div');
        t.style.cssText = `position:fixed;bottom:30px;left:50%;transform:translateX(-50%);
            background:#1a2a3a;color:white;padding:14px 28px;border-radius:12px;
            font-size:1em;font-weight:600;z-index:9999;box-shadow:0 8px 24px rgba(0,0,0,0.3);
            animation:trainee-fadeIn 0.2s ease;`;
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity 0.4s'; setTimeout(() => document.body.removeChild(t), 400); }, 2500);
    },

    removeInstructor(name) {
        this.showConfirm(`למחוק את <b>${name}</b> מרשימת המדריכים?`, () => {
            this.instructors = this.instructors.filter(i => i !== name);
            this.persist();
            this.renderInsTags();
            this.updateInsDropdown();
        });
    },

    renderInsTags() {
        const c = this.$('ins-tags');
        if (!c) return;
        c.innerHTML = !this.instructors.length
            ? '<p style="color:#a0aec0;font-size:0.85em;margin:8px 0 0">אין מדריכים עדיין.</p>'
            : this.instructors.map(n => `
                <span style="display:inline-flex;align-items:center;gap:8px;background:white;
                    border:1.5px solid #e2e8f0;border-radius:20px;padding:6px 10px 6px 14px;
                    margin:3px;font-size:0.9em;">
                    ${n}
                    <button
                        data-remove-ins="${n.replace(/"/g, '&quot;')}"
                        title="הסר מדריך"
                        style="background:#fee2e2;border:none;color:#e74c3c;cursor:pointer;
                               border-radius:50%;width:22px;height:22px;font-size:13px;
                               display:flex;align-items:center;justify-content:center;
                               font-weight:bold;flex-shrink:0;">✕</button>
                </span>`).join('');
    },

    updateInsDropdown() {
        const sel = this.$('in-ins');
        if (!sel) return;

        // Update label text based on role
        const _insLabel = this.$('in-ins-label');

        // Instructor / admin: auto-fill with logged-in user name
        if (typeof currentRole !== 'undefined' && (currentRole === 'instructor' || currentRole === 'admin') && currentUserName) {
            if (_insLabel) _insLabel.textContent = 'מדריך';
            sel.innerHTML = `<option value="${_esc(currentUserName)}" selected>${_esc(currentUserName)}</option>`;
            sel.disabled = true;
            sel.style.background = '#f0f4f8';
            sel.style.color = '#555';
            return;
        }

        // Mentor: show mentor names list from _mentorNames[]
        if (typeof currentRole !== 'undefined' && currentRole === 'mentor') {
            if (_insLabel) _insLabel.textContent = 'חונך';
            const mentors = (typeof _mentorNames !== 'undefined' && _mentorNames.length)
                ? _mentorNames
                : [];
            const cur = sel.value;
            sel.disabled = false;
            sel.style.background = '';
            sel.style.color = '';
            sel.innerHTML = `<option value="" disabled selected>-- בחר חונך --</option>`
                + mentors.map(m => `<option value="${_esc(m)}"${m === cur ? ' selected' : ''}>${_esc(m)}</option>`).join('');
            // Auto-select current mentor if logged in
            if (typeof currentUserName !== 'undefined' && currentUserName && mentors.includes(currentUserName)) {
                sel.value = currentUserName;
            }
            return;
        }

        // Fallback (no role set): show instructors list
        const cur = sel.value;
        sel.disabled = false;
        sel.style.background = '';
        sel.style.color = '';
        sel.innerHTML = `<option value="" disabled selected>-- בחר מרשימה --</option>`
            + this.instructors.map(i => `<option value="${i}"${i === cur ? ' selected' : ''}>${i}</option>`).join('');
    },

    openTrainee(id) {
        this.currentId = id;
        try { if (typeof _syncTraineeTopControls === 'function') _syncTraineeTopControls(); } catch(e) {} // #293
        this.updateInMissionSelect();
        // 2026-09-16, לפי בקשת לביא (#243): "סוג משימה" בטופס "דיווח משוב יומי"
        // בתיק קופץ אוטומטית לשלב הנוכחי של החניך שנפתח (test50/testOrbus) —
        // לא נשאר על מה שנבחר עבור חניך קודם שנצפה (זו הייתה ההתנהגות של
        // updateInMissionSelect לבדה, ששימרה את הבחירה הקודמת — נכון לה
        // בהקשרים אחרים כמו רענון אחרי שמירת הגדרות, ולכן לא שונה שם עצמו).
        this._applyDefaultMissionForTrainee(id);
        this.$('main-view').classList.remove('active-view');
        this.$('detail-view').classList.add('active-view');
        this.$('log-body').classList.add('open'); // #287: פתוח כברירת מחדל
        this.updateInsDropdown();
        setTimeout(() => this.initCanvas(), 200);
        this.resetForm();
        this.renderDetail();
        // #209: same staleness bug class as #208 (there: "סיכום יום" chips), here: the
        // trainee file itself. renderDetail() above draws from whatever is already in
        // memory — on a long-lived/mobile session that can be hours old. Refresh the
        // same three sources in the background and redraw once they land, without
        // blocking the file from opening immediately with whatever we already have.
        Promise.all([
            this.loadCourses(),
            (typeof loadSettings === 'function') ? loadSettings() : Promise.resolve(),
            (typeof _loadMilestonePassMap === 'function') ? _loadMilestonePassMap() : Promise.resolve()
        ]).then(() => {
            if (this.currentId === id) {
                this.renderDetail();
                // 2026-09-16, #243: window._milestonePassMap עשוי היה להיות ישן/ריק
                // בקריאה הראשונה למעלה (סינכרונית, לפני שהרענון הזה הסתיים) — מיושם
                // שוב עם נתונים טריים, ומרענן את הצ'יפים אם המשימה השתנתה בעקבות כך.
                this._applyDefaultMissionForTrainee(id);
                this.updateChips();
            }
        }).catch(() => {});
        // 2026-08-19: גלילה לתיק החניך — בלי זה התצוגה מתחלפת אך המשתמש
        // נשאר גלול איפה שהיה ולא שם לב שהתיק נפתח.
        requestAnimationFrame(() => {
            try { this.$('detail-view').scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch(e) {}
        });
    },

    // 2026-09-16, לפי בקשת לביא (#243): ר' openTrainee למעלה להסבר מלא.
    _applyDefaultMissionForTrainee(id) {
        const sel = this.$('in-mission');
        if (!sel || typeof _defaultMissionIdForTrainee !== 'function') return;
        const defId = _defaultMissionIdForTrainee(id);
        const defName = (typeof _MISSION_ID_TO_NAME !== 'undefined' && _MISSION_ID_TO_NAME[defId]) || null;
        if (defName && [...sel.options].some(o => o.value === defName)) sel.value = defName;
    },

    showMainView() {
        this.currentId = null;
        try { if (typeof _syncTraineeTopControls === 'function') _syncTraineeTopControls(); } catch(e) {} // #293
        this.$('detail-view').classList.remove('active-view');
        this.$('main-view').classList.add('active-view');
        this.renderList();
    },

    renderDetail() {
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return;

        // 2026-08-19: קודם כל, מיד — כדי שהשם תמיד יוצג גם אם משהו אחר בפונקציה
        // הזו נכשל בהמשך (כמו chinuchSection null שהיה יכול לקרוס בשקט).
        try { this.$('det-name').innerText = t.name; } catch(e) {}

        let maxL = 0;
        const orbusDone = new Set();
        const chinuchDone = new Set();
        // 2026-08-19: תוקן באג משמעותי — sums[i] הצטבר בעבר לפי (l['s'+n] || 0), כך
        // ששיעור שבו מיומנות מסוימת לא מולאתה נספר כ-0 באותה מיומנות, ואז מחולק ב-
        // (סה"כ שיעורים)*10 — מדלל כל מיומנות שלא מולאה בכל שיעור לציון קרוב לאפס,
        // בלי קשר לכמה טוב היא ניקדה בפועל כשכן מולאה. עכשיו סופרים סכום וכמות
        // בנפרד לכל מיומנות, וממוצעים רק על שיעורים שבהם היא באמת מולאה.
        // 2026-08-27, לפי בקשת לביא: הוחלף מ-5 שדות קשיחים (s1-s5) למספר/סדר
        // מיומנויות דינמי לגמרי לפי this.settings.skills — בדיוק כמו בטופס
        // "סיכום יום". רשומות שיעור היסטוריות (עם s1-s5 ישנים) לא עוברות מיגרציה
        // (לפי בקשת לביא) — הן פשוט ממשיכות להיספר לפי מה שקיים בכל רשומה, מול
        // סדר/שמות המיומנויות הנוכחיים.
        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1', name:'מערכות רכבת'}, {id:'s2', name:'מבנה קו'}, {id:'s3', name:'תפעול סטיק'},
            {id:'s4', name:'נהלים'}, {id:'s5', name:'משמעת'}
        ];
        let sums = skillList.map(() => 0);
        let counts = skillList.map(() => 0);

        (t.lessons || []).forEach(l => {
            const _role = _trackRoleOfMission(t, l.mission); // מסלולים ספרינט 1
            if (_role === 'main') {
                (l.lessonNums || []).forEach(n => { if (n > maxL) maxL = n; });
            } else if (_role === 'conv') {
                (l.lessonNums || []).forEach(n => orbusDone.add(n));
            } else if (l.mission === 'חניכה') {
                (l.lessonNums || []).forEach(n => chinuchDone.add(n));
            }
            skillList.forEach((sk, i) => {
                const v = l[sk.id];
                if (v != null) { sums[i] += v; counts[i]++; }
            });
        });

        const len    = (t.lessons || []).length;
        const isTech = maxL < 11;

        const _tTarget = (typeof _sitadisTarget === 'function') ? _sitadisTarget(t) : 50;
        // מסלולים ספרינט 3: שם רכב ההסבה ותווית המסלול לפי המסלול של החניך. במסלול
        // ברירת המחדל הטקסט זהה לקודם (בלי תווית מסלול).
        const _trk = _getTrack(t);
        const _convVehSub = _trackStageVehicleLabel(t, 'conv');
        const _orbusSub = (orbusDone.size > 0 && _convVehSub) ? ` • ${_convVehSub}: ${orbusDone.size}/${_trackStageTarget(t, 'conv')}` : '';
        const _chinuchSub = !_trackHasChinuch(t) && !chinuchDone.size ? '' : ` • חניכה: ${chinuchDone.size}/50`;
        const _trackSub = _trk.isDefault ? '' : ` • מסלול: ${_trackLabelForTrainee(t)}`;
        this.$('det-sub').innerText  = `${len} דיווחים • קורס: שיעור ${maxL}/${_tTarget}${_orbusSub}${_chinuchSub}${_trackSub}`;
        // 2026-11-16: מספר התאים בסרגל = יעד ההכשרה של החניך (היה תמיד 50) —
        // מסלול "אורבוס 7" מציג 7 תאים, יעד אישי 35 מציג 35.
        if (this._courseTicksN !== _tTarget) {
            this._courseTicksN = _tTarget;
            try { this._buildInteractiveCells('course-ticks', _tTarget, 'sitadis'); } catch(e) {}
        }
        this.setTrain(maxL, _tTarget, _trackTechEnd(t), _trackOpEnd(t));
        try {
            const _tgtVal = this.$('target-edit-val');
            if (_tgtVal) _tgtVal.innerText = _tTarget;
            const _tgtWrap = this.$('target-edit-wrap');
            if (_tgtWrap) _tgtWrap.style.display = (typeof currentRole !== 'undefined' && currentRole === 'admin') ? 'inline' : 'none';
            // 2026-11-16: סוף שלב תפעול אישי — מוצג רק כשהיעד גדול מסוף שלב התחזוקה.
            const _oeVal = this.$('opend-edit-val'), _oeWrap = this.$('opend-edit-wrap');
            if (_oeVal) _oeVal.innerText = _trackOpEnd(t) + (t.opEnd > 0 ? ' (אישי)' : '');
            if (_oeWrap) _oeWrap.style.display = (typeof currentRole !== 'undefined' && currentRole === 'admin' && _tTarget > _trackTechEnd(t)) ? 'inline' : 'none';
        } catch(e) {}
        this.updateS2Label();
        // Render milestone status badges on detail view
        this._renderDetailMilestoneBadges(t, maxL);
        try { this._renderDetailFinalActions(t); } catch(e) {} // 2026-10-06, #261
        try { this._renderDetailNav(); } catch(e) {} // 2026-10-06, #262
        // 2026-08-19: תג רמה/סטטוס (נגזרת ניקוד) על תיק החניך — היה קיים רק על
        // הכרטיס ברשימה הראשית, לא בתיק עצמו.
        try { _renderDetailLevelBadge(t); } catch(e) {}
        // 2026-08-30, לפי בקשת לביא: גרף אישי — ציון לאורך זמן (שיעור-שיעור,
        // כרונולוגי) — משלים חזותית את תג "מגמה" (משתפר/יורד/יציב) הקיים.
        try { _renderTraineeProgressChart(t); } catch(e) {}

        const orbusSection = this.$('orbus-section');
        if (orbusSection) {
            // 2026-10-06, #260: זה נשאר תלוי ב-50 הגלובלי במקום ביעד האישי
            // (_tTarget, כבר מחושב למעלה עבור det-sub/setTrain) — פוספס בסבב
            // #254/#256. חניך עם יעד 35 שסיים (35/35) והתקדם לאורבוס לא ראה
            // את בר ההתקדמות של האורבוס בכלל, גם עם 7/7 שיעורים.
            // מסלולים ספרינט 3: רק במסלול עם הסבה; מספר השיעורים והכותרת לפי המסלול.
            const _convN = _trackStageTarget(t, 'conv');
            if (_trackStage(t, 'conv') && maxL >= _tTarget) {
                orbusSection.style.display = 'block';
                const _ot = this.$('orbus-title');
                if (_ot) _ot.innerText = `🚋 הסבה לנייד · ${_convVehSub}`; // ספרינט 4: שם אחיד
                if (this._orbusTicksN !== _convN) {
                    this._orbusTicksN = _convN;
                    try { this._buildInteractiveCells('orbus-ticks', _convN, 'orbus'); } catch(e) {}
                }
                const pct = Math.min((orbusDone.size / _convN) * 100, 100);
                this.$('orbus-bar-fill').style.width = pct + '%';
                this.$('orbus-count').innerText = `${orbusDone.size} / ${_convN} שיעורים`;
            } else {
                orbusSection.style.display = 'none';
            }
        }

        const chinuchSection = this.$('chinuch-section');
        if (chinuchSection) {
            if (chinuchDone.size > 0) {
                chinuchSection.style.display = 'block';
                const pct = Math.min((chinuchDone.size / 50) * 100, 100);
                this.$('chinuch-bar-fill').style.width = pct + '%';
                this.$('chinuch-count').innerText = `${chinuchDone.size} / 50 שיעורים`;
            } else {
                chinuchSection.style.display = 'none';
            }
        }

        // 2026-08-27, לפי בקשת לביא: כרטיסי "סטטוס כשירות" עכשיו נבנים לפי
        // skillList הדינמי (אותו משתנה שחושב sums/counts למעלה) — לא רשימת שמות
        // קשיחה. הוסר גם ה-"חדש" / דריסת השם האוטומטית של המיומנות השנייה
        // (מבנה דיפו/קו) — המנהל שולט בשם דרך ההגדרות בלבד.
        const avgs = sums.map((s, i) => counts[i] ? (s / (counts[i] * 10)) * 100 : null);
        // #269: ספי הצבע — מאותן הגדרות של תג הרמה/הדשבורד (lowScoreRed/lowScoreOrange
        // על סולם 0–10, כאן ×10 לאחוזים). קודם: 65%/82% קשיחים — ולכן 8.0 ירוק בתג
        // אבל 80% כתום בכרטיס.
        const _scCfg = (typeof _getTraineeSummaryConfig === 'function')
            ? _getTraineeSummaryConfig() : { lowScoreRed: 5, lowScoreOrange: 8 };
        const _redPct = (_scCfg.lowScoreRed ?? 5) * 10, _orangePct = (_scCfg.lowScoreOrange ?? 8) * 10;
        this.$('stats-row').innerHTML = skillList.map((sk, i) => {
            const a = avgs[i];
            const c = a === null ? 'var(--neutral)' : a < _redPct ? 'var(--danger)' : a < _orangePct ? 'var(--warning)' : 'var(--success)';
            return `<div class="stat-card" style="background:${c}">
                        <div class="stat-label">${_esc(sk.name)}${_skillHelpIcon(sk.name, sk.desc)}</div>
                        <div class="stat-val">${a === null ? 'אין נתון' : a.toFixed(0) + '%'}</div>
                    </div>`;
        }).join('');

        this.renderAlerts(t, len, maxL, avgs);

        // Reset filter and show all lessons
        const filterEl = this.$('history-filter');
        if (filterEl) filterEl.value = 'all';
        this.filterHistory('all');
    },

    updateChips() {
        const mission   = this.$('in-mission').value;
        const chips     = this.$('lesson-chips');
        const extraWrap = this.$('extra-wrap');
        chips.innerHTML = '';
        const _mType = (this.settings && this.settings.missionTypes || []).find(m => m.name === mission);
        const _isNoChips = _mType ? _mType.id === 'mt2' : (mission === 'שעות נוספות' || mission.includes('כשירות'));
        if (_isNoChips) {
            chips.style.display = 'none';
            extraWrap.style.display = 'block';
            return;
        }
        chips.style.display = 'flex';
        extraWrap.style.display = 'none';

        const t      = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return; // חניכים טרם נטענו מ-Firebase — מונע crash
        const isFree = _mType ? _mType.id === 'mt1' : mission === 'חניכה';
        // מסלולים ספרינט 1: שייכות לשלב לפי המסלול של החניך (שמות המשתנים נשמרו).
        const _mRole = _trackRoleOfMission(t, mission);
        const isOrbus = (_mRole === 'conv');
        const _isSitadis = (_mRole === 'main');
        const isChinuchMission = (isFree || mission === 'חניכה') && !isOrbus && !_isSitadis;

        // 2026-08-31, לפי בקשת לביא: תיקון באג — קריאה זו הייתה בסוף הפונקציה,
        // אז כל return מוקדם (חסימת חניכה/אורבוס, למטה) דילג עליה לגמרי
        // והשאיר בתצוגה צ'יפי טסט מהרנדור הקודם (למשל טסט 10/30/50 שנשארו
        // גם כשעברו למשימת אורבוס). מועבר לכאן — מוקדם, לפני כל return.
        this._renderTestChips(mission, isChinuchMission, _isSitadis, isOrbus);

        // -- שער חניכה: בדיקה לפני כניסה לחניכה --
        // 2026-09-09, לפי בקשת לביא: chinuch-ms הוסר כאבן דרך עצמאית (הייתה
        // כפילות לוגית ל-testOrbus). השער נבדק כעת ישירות מול testOrbus.
        if (isChinuchMission && this.currentId && typeof _hasMilestonePassed === 'function') {
            const _maxOrbusGate = _trackMaxLesson(t, 'conv');
            // מסלולים ספרינט 3: בלי הסבה במסלול — השער הוא טסט הסיום של ההכשרה לנהג.
            const _chinuchPassed = _trackStage(t, 'conv')
                ? _hasMilestonePassed(this.currentId, 'testOrbus', _maxOrbusGate, t)
                : _trackFinalPassed(t, (window._milestonePassMap || {})[this._fbKey ? this._fbKey(t.id) : String(t.id)] || {});
            const _chinuchMode   = (typeof _getMilestoneMode === 'function') ? _getMilestoneMode('testOrbus') : 'warn';
            if (!_chinuchPassed && _chinuchMode === 'warn') {
                if (typeof showToast === 'function')
                    showToast('שים לב: חניך זה טרם עבר ' + _trackFinalTestLabel(t) + ' — תנאי לכניסה לחניכה', 'warning');
            }
        }
        // -------------------------------------------------

        // ── חישוב _maxSitadis — משותף לכל בדיקות המיילסטון ──────────
        const _maxSitadis = _trackMaxLesson(t, 'main');

        // ── מיילסטון טסט-50: בדיקה לפני אורבוס ──────────────────────
        if (isOrbus && this.currentId) {
            const _ms50passed = (typeof _hasMilestonePassed === 'function')
                ? _hasMilestonePassed(this.currentId, 'test50', _maxSitadis, t)
                : (_maxSitadis >= (typeof _sitadisTarget === 'function' ? _sitadisTarget(t) : 50));
            const _ms50mode = (typeof _getMilestoneMode === 'function')
                ? _getMilestoneMode('test50')
                : 'block';

            if (!_ms50passed) {
                if (_ms50mode === 'block') {
                    chips.style.display = 'flex';
                    chips.innerHTML = '<div style="padding:12px 16px;background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:9px;color:#c0392b;font-size:13px;font-weight:bold;width:100%;">'
                        + 'חניך זה טרם עבר טסט 50 — לא ניתן לדווח קורס מעשי אורבוס.<br>'
                        + '<span style="font-weight:400;font-size:12px;">סמן את טסט 50 כעבר בתיק החניך כדי לאפשר דיווח אורבוס.</span>'
                        + '</div>';
                    return;
                } else if (_ms50mode === 'warn') {
                    if (typeof showToast === 'function')
                        showToast('⚠️ שים לב: חניך זה טרם עבר טסט 50 רשמית', 'warning');
                }
                // 'ignore' → ממשיך ללא בדיקה
            }
        }
        // ─────────────────────────────────────────────────────────────

        const maxChip = _trackChipCount(t, mission);

        const locked = new Set();
        (t.lessons || []).forEach(l => {
            if (l.mission === mission) (l.lessonNums || []).forEach(n => locked.add(n));
        });

        let next = 1;
        if (!isFree) { while (locked.has(next)) next++; }

        // ── מיילסטון טסט-10 / טסט-30: חסימת chips בסיטאדיס ──────────
        let _msBlockAbove = 0; // שיעורים >= ערך זה חסומים ע"י מיילסטון
        let _msWarnAbove  = 0; // שיעורים >= ערך זה מציגים אזהרה
        let _msWarnFired  = false;
        if (_isSitadis && this.currentId && typeof _hasMilestonePassed === 'function') {
            // 2026-11-16: גבולות השלב לפי החניך (תפעולי אישי, למשל 35 → חסימה מ-36).
            const _msChecks = [
                {key:'test10', threshold:_trackTechEnd(t), blockFrom:_trackTechEnd(t) + 1},
                {key:'test30', threshold:_trackOpEnd(t),   blockFrom:_trackOpEnd(t) + 1}
            ];
            for (const {key, threshold, blockFrom} of _msChecks) {
                const _passed = _hasMilestonePassed(this.currentId, key, _maxSitadis || 0, t);
                if (!_passed) {
                    const _mode = (typeof _getMilestoneMode === 'function') ? _getMilestoneMode(key) : 'block';
                    if (_mode === 'block' && (!_msBlockAbove || blockFrom < _msBlockAbove))
                        _msBlockAbove = blockFrom;
                    else if (_mode === 'warn' && (!_msWarnAbove || blockFrom < _msWarnAbove))
                        _msWarnAbove = blockFrom;
                }
            }
        }
        // ─────────────────────────────────────────────────────────────

        // 2026-08-31, לפי בקשת לביא: סימון ✓ קטן על משבצת המספר (10/30/50
        // בסיטאדיס, 7 באורבוס) כשהטסט המתאים כבר סומן "עבר".
        const _passedTestChipsT = {};
        if (this.currentId && typeof _hasMilestonePassed === 'function') {
            if (_isSitadis) {
                if (_hasMilestonePassed(this.currentId, 'test10', 0, t)) _passedTestChipsT[_trackTechEnd(t)] = true;
                if (_hasMilestonePassed(this.currentId, 'test30', 0, t)) _passedTestChipsT[_trackOpEnd(t)] = true;
                const _tTargetT = (typeof _sitadisTarget === 'function') ? _sitadisTarget(t) : 50;
                if (_hasMilestonePassed(this.currentId, 'test50', 0, t)) _passedTestChipsT[_tTargetT] = true;
            } else if (isOrbus) {
                if (_hasMilestonePassed(this.currentId, 'testOrbus', 0)) _passedTestChipsT[_trackStageTarget(t, 'conv')] = true;
            }
        }

        for (let i = 1; i <= maxChip; i++) {
            const isLocked = locked.has(i);
            const chip     = document.createElement('div');
            chip.className = 'chip';
            chip.innerText = i + (_passedTestChipsT[i] ? ' ✓' : '');
            if (_passedTestChipsT[i]) chip.title = 'הטסט המתאים סומן "עבר"';

            // בדיקת חסימת מיילסטון
            const _isMsBlocked = (_msBlockAbove > 0 && i >= _msBlockAbove);
            const _isMsWarn    = (!_isMsBlocked && _msWarnAbove > 0 && i >= _msWarnAbove);

            let cls;
            if (_isMsBlocked) {
                cls = 'chip-ms-blocked';
                chip.title = `חסום — ${_msBlockAbove === _trackTechEnd(t) + 1 ? 'טסט תחזוקה' : 'טסט תפעול'} טרם עבר`;
            } else if (this.selectedLessons.includes(i)) {
                cls = 'chip-selected';
            } else if (isLocked) {
                cls = 'chip-locked';
            } else if (isFree) {
                cls = 'chip-available';
            } else {
                cls = (i === next || this.selectedLessons.includes(i - 1)) ? 'chip-available' : 'chip-disabled';
            }

            chip.classList.add(cls);

            if (cls === 'chip-available' || cls === 'chip-selected') {
                chip.onclick = () => {
                    if (_isMsWarn && !_msWarnFired && !this.selectedLessons.includes(i)) {
                        _msWarnFired = true;
                        if (typeof showToast === 'function')
                            showToast(`⚠️ שים לב: ${_msWarnAbove === _trackTechEnd(t) + 1 ? 'טסט תחזוקה' : 'טסט תפעול'} טרם עבר רשמית`, 'warning');
                    }
                    if (this.selectedLessons.includes(i)) {
                        if (isFree) this.selectedLessons = this.selectedLessons.filter(n => n !== i);
                        else        this.selectedLessons = this.selectedLessons.filter(n => n < i);
                    } else {
                        this.selectedLessons.push(i);
                        // 2026-08-30: מדדדד הדדית — בחירת שיעור ממוספר מבטלת צ'יפ טסט נבחר.
                        this.selectedTestKey = null;
                        this.selectedTestResult = null;
                    }
                    this.updateChips();
                };
            } else if (cls === 'chip-ms-blocked') {
                // Fix (2026-08-24, per Lavi): לחיצה על שיעור חסום כעת מסבירה למה
                // (לא סתם cursor:not-allowed בלי הסבר), ומאפשרת למדריך לסמן בעצמו
                // שהחניך עבר את הטסט — למקרה שהמנהל שכח לעדכן.
                chip.onclick = () => {
                    const blockedKey = _msBlockAbove === _trackTechEnd(t) + 1 ? 'test10' : _msBlockAbove === _trackOpEnd(t) + 1 ? 'test30' : null;
                    const _bn = blockedKey ? _trackTestName(blockedKey) : ('טסט ' + (_msBlockAbove - 1));
                    if (typeof showToast === 'function')
                        showToast(`🔒 שיעור ${i} חסום — ${_bn} טרם סומן כ"עבר".`, 'warning');
                    if (blockedKey && confirm(`שיעור ${i} חסום כי ${_bn} טרם סומן כ"עבר" עבור חניך זה.\n\nהאם ברצונך לסמן כעת שהחניך עבר את ${_bn}? (במידה והמנהל שכח לעדכן)`)) {
                        this._toggleMilestonePass(this.currentId, blockedKey).then(() => this.updateChips());
                    }
                };
            }
            chips.appendChild(chip);
        }
        this.updateS2Label();
    },

    // 2026-08-30, לפי בקשת לביא: שיעורי "טסט" בתיק חניך — נפרד לגמרי מהצ'יפים
    // הממוספרים, רק "בוחן" יכול לתעד. אותה לוגיקה כמו בטופס "סיכום יום"
    // (_urUpdateChips/_urToggleTestChip), רק מול this.selectedTestKey/Result
    // במקום data-attributes על ה-DOM.
    _renderTestChips(mission, isChinuchMission, isSitadis, isOrbus) {
        const wrap = this.$('test-chips-wrap');
        if (!wrap) return;
        const t = this.trainees.find(x => String(x.id) === String(this.currentId)); // ספרינט 5: תווית טסט לפי מסלול
        const examinerName = (typeof currentUserName !== 'undefined') ? currentUserName : '';
        const canExamine = _isExaminer(examinerName);
        // 2026-08-31, לפי בקשת לביא: הסתרה מלאה ממי שאינו בוחן — לא רק ניטרול —
        // כדי לא להעמיס שדות לא-רלוונטיים על מדריכים רגילים.
        if (isChinuchMission || !canExamine) { wrap.innerHTML = ''; return; }
        const applies = _trackTestAppliesForRole(isSitadis ? 'main' : isOrbus ? 'conv' : null); // ספרינט 2
        // 2026-11-12: רק הטסטים שרלוונטיים ליעד של החניך (יעד 7 → "טסט 7" בלבד).
        const relevant = applies ? TEST_DEFS.filter(d => d.appliesTo === applies && (!t || _trackMilestoneKeys(t).includes(d.key))) : [];
        if (!relevant.length) { wrap.innerHTML = ''; return; }
        let h = '<div style="font-size:11.5px;font-weight:600;color:#8a6d1a;margin-bottom:5px;">🎯 שיעורי טסט (בוחן בלבד):</div><div style="display:flex;flex-wrap:wrap;gap:6px;">';
        relevant.forEach(d => {
            const selected = this.selectedTestKey === d.key;
            const bg = selected ? d.color : 'white';
            const fg = selected ? 'white' : '#8a6d1a';
            h += `<button type="button" data-test-key="${d.key}" style="padding:5px 12px;border-radius:16px;border:1.5px solid ${d.color};background:${bg};color:${fg};font-size:12px;font-weight:bold;cursor:pointer;">${_trackTestChipLabel(t, d)}</button>`;
        });
        h += '</div>';
        if (this.selectedTestKey) {
            h += '<div style="margin-top:8px;"><div style="font-size:11.5px;color:#555;margin-bottom:4px;">תוצאה (חובה):</div><div style="display:flex;gap:8px;">'
              + `<button type="button" data-test-result="pass" style="padding:6px 16px;border-radius:8px;border:1.5px solid #27ae60;background:${this.selectedTestResult==='pass'?'#27ae60':'white'};color:${this.selectedTestResult==='pass'?'white':'#1e8449'};font-size:12.5px;font-weight:bold;cursor:pointer;">✅ עבר</button>`
              + `<button type="button" data-test-result="fail" style="padding:6px 16px;border-radius:8px;border:1.5px solid #e74c3c;background:${this.selectedTestResult==='fail'?'#e74c3c':'white'};color:${this.selectedTestResult==='fail'?'white':'#c0392b'};font-size:12.5px;font-weight:bold;cursor:pointer;">❌ לא עבר</button>`
              + '</div></div>';
        }
        wrap.innerHTML = h;
        wrap.querySelectorAll('[data-test-key]').forEach(btn => {
            btn.onclick = () => {
                const key = btn.dataset.testKey;
                if (this.selectedTestKey === key) {
                    this.selectedTestKey = null;
                    this.selectedTestResult = null;
                } else {
                    this.selectedTestKey = key;
                    this.selectedTestResult = null;
                    this.selectedLessons = []; // מדדדד הדדית עם שיעורים ממוספרים
                }
                this.updateChips();
            };
        });
        wrap.querySelectorAll('[data-test-result]').forEach(btn => {
            btn.onclick = () => {
                this.selectedTestResult = btn.dataset.testResult;
                this.updateChips();
            };
        });
    },

    saveLesson() {
        const errors  = [];
        const mission = this.$('in-mission').value;
        const ins     = this.$('in-ins').value;

        // 2026-08-27, לפי בקשת לביא: הוחלף מ-5 שדות/שמות קשיחים (s1-s5) לרשימת
        // מיומנויות דינמית לגמרי לפי this.settings.skills — אותו skillList
        // המשמש גם ב-renderDetail/renderSkillGrid, כדי שהכל יישאר עקבי.
        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1', name:'מערכות רכבת'}, {id:'s2', name:'מבנה קו'}, {id:'s3', name:'תפעול סטיק'},
            {id:'s4', name:'נהלים'}, {id:'s5', name:'משמעת'}
        ];
        const scores = skillList.map(sk => parseInt(this.$(sk.id)?.value));

        // 2026-08-30, לפי בקשת לביא: שיעור "טסט" — דירוג מיומנויות אופציונלי,
        // "לפחות שיעור אחד" לא רלוונטי (testKey הוא הבחירה עצמה), אבל תוצאה
        // (עבר/לא עבר) חובה במקום זאת.
        const isTestRow = !!this.selectedTestKey;
        // 2026-09-23, #252, לפי בקשת לביא: דירוג מיומנויות חובה כברירת מחדל
        // (ניתן לכיבוי ב-⚙️ הגדרות → מיומנויות), לא כולל שיעורי טסט.
        const _skillRatingRequired = this.settings?.requireSkillRating !== false;

        if (!ins) errors.push('• חובה לבחור מדריך / חונך מהרשימה');
        if (isTestRow) {
            if (!this.selectedTestResult) errors.push('• חובה לבחור תוצאה (עבר/לא עבר) עבור שיעור הטסט');
        } else {
            if (mission !== 'שעות נוספות' && !this.selectedLessons.length) errors.push('• חובה לסמן לפחות שיעור אחד');
            if (mission === 'שעות נוספות' && !this.$('in-extra').value.trim()) errors.push('• חובה לפרט את נושא השעות הנוספות');
            if (_skillRatingRequired) {
                scores.forEach((s, i) => {
                    if (isNaN(s) || s < 1 || s > 10) errors.push(`• ציון "${skillList[i].name}" חסר או לא תקין (1-10)`);
                });
            }
        }
        if (!this.isSigned) errors.push('• חובה לחתום על הטופס לאישור');

        if (errors.length > 0) {
            this.showConfirm('⚠️ נא להשלים את השדות הבאים:<br><br>' + errors.join('<br>'), null);
            setTimeout(() => {
                const btn   = document.getElementById('confirm-yes');
                const noBtn = document.getElementById('confirm-no');
                if (btn)   { btn.textContent = 'הבנתי'; btn.style.background = '#3498db'; }
                if (noBtn) noBtn.style.display = 'none';
            }, 10);
            return;
        }

        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t.lessons) t.lessons = [];
        const testDef = isTestRow ? TEST_DEFS.find(d => d.key === this.selectedTestKey) : null;
        const lessonObj = {
            date:       this.$('in-date').value,
            mission:    isTestRow && testDef ? testDef.mission : mission,
            lessonNums: isTestRow ? [] : [...this.selectedLessons],
            extraDesc:  this.$('in-extra').value,
            extraHours: mission === 'שעות נוספות' ? (parseFloat(this.$('in-extra-hours')?.value) || 0) : 0,
            ins,
            notes: this.$('in-notes').value
        };
        if (isTestRow) { lessonObj.testKey = this.selectedTestKey; lessonObj.testResult = this.selectedTestResult; }
        // דירוג מיומנויות עשוי להיות אופציונלי (שיעור טסט, או שהוגדר לא-חובה) —
        // בכל מקרה נשמר רק מה שבאמת מולא ותקין, לא נכתב NaN.
        skillList.forEach((sk, i) => {
            if (!isNaN(scores[i])) lessonObj[sk.id] = scores[i];
        });
        t.lessons.push(lessonObj);
        this.persist();
        // 2026-08-30, לפי בקשת לביא: בוחן שתיעד "עבר" — סימון אוטומטי של אבן
        // הדרך המתאימה, בלי צורך בסימון ידני נפרד אחר כך.
        if (isTestRow && this.selectedTestResult === 'pass' && typeof _setMilestonePassExplicit === 'function') {
            try { _setMilestonePassExplicit(t.id, this.selectedTestKey, true); } catch(e) {}
        }
        if (_trackRoleOfMission(t, mission) === 'main' && !isTestRow) { // ספרינט 3: לפי שלב, לא לפי רכב
            const savedLesson = t.lessons[t.lessons.length - 1];
            const lessonCount = (savedLesson.lessonNums || []).length;
            if (lessonCount > 0) {
                const allLs = t.lessons || [];
                // 2026-08-27: אותו תיקון NaN שכבר בוצע ב-showReports() — סוכמים רק
                // ערכים שקיימים בפועל (לא כל s1..s5 קבוע), מחלקים לפי כמותם.
                let _sum = 0, _cnt = 0;
                allLs.forEach(l => { skillList.forEach(sk => { const v = l[sk.id]; if (v != null) { _sum += v; _cnt++; } }); });
                const avgPct   = _cnt ? (_sum / (_cnt * 10)) * 100 : 0;
                const maxAllowed = avgPct > 90 ? 5 : avgPct > 80 ? 4 : avgPct > 70 ? 3 : 1;
                const level      = avgPct > 90 ? 'חזק' : avgPct > 80 ? 'בינוני' : avgPct > 70 ? 'חלש' : 'חלש מאוד';
                if (lessonCount > maxAllowed) {
                    this._fireOverloadAlert(t, lessonCount, maxAllowed, level, savedLesson.date);
                }
            }
        }
        this.resetForm();
        this.renderDetail();
        this.showToast('✅ המשוב נשמר בהצלחה!');
    },

    deleteLesson(idx) {
        // 2026-08-27, לפי בקשת לביא: מחיקת רשומת שיעור (שמאפסת התקדמות/מאפשרת
        // ביצוע מחדש) מוגבלת למנהל בלבד — נאכף גם כאן, לא רק בהסתרת הכפתור.
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return;
        const l    = t.lessons[idx];
        const desc = l.mission === 'שעות נוספות'
            ? l.extraDesc
            : `שיעורים ${(l.lessonNums || []).join(',')}`;
        this.showConfirm(`למחוק את הדיווח מתאריך <b>${l.date}</b>?<br><small>${l.mission} — ${desc}</small><br><br>⚠️ פעולה זו אינה הפיכה.`, () => {
            t.lessons.splice(idx, 1);
            this.persist();
            this.renderDetail();
        });
    },

    // #212: backfills a stable, permanent id on any lesson record that doesn't have
    // one yet (older records, from before this feature). Needed because lesson rows
    // were only ever identified by array position — unsafe as an edit target once a
    // background refresh (see #208-210) can replace the whole lessons array mid-edit.
    // Same precedent as the skill-id fix in #190. Called lazily on render; persists
    // once, only if it actually added anything.
    _ensureLessonIds(t) {
        if (!t || !Array.isArray(t.lessons)) return false;
        let added = false;
        t.lessons.forEach(l => {
            if (l && !l.id) { l.id = 'ls_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7); added = true; }
        });
        return added;
    },

    // #212: opens a small, self-contained edit modal for one lesson record. Deliberately
    // NOT reusing the main "add feedback" chip grid — that grid's availability logic
    // assumes strictly-sequential forward progress (see design note in project status),
    // which breaks for editing an arbitrary past lesson. This modal is appended to
    // document.body (not this.container) so it survives untouched even if a background
    // refresh re-renders the trainee detail view while it's open.
    editLesson(lessonId) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return;
        const l = (t.lessons || []).find(x => x.id === lessonId);
        if (!l) { if (typeof showToast === 'function') showToast('שגיאה: השיעור לא נמצא — ייתכן שכבר נמחק. רענן ונסה שוב', 'warning'); return; }
        // Test-row lessons (testKey/testResult) carry milestone side-effects on save —
        // out of scope for this safe/limited edit tool. Delete+re-add via "בוחן" instead.
        if (l.testKey) { if (typeof showToast === 'function') showToast('שיעורי טסט לא ניתנים לעריכה כאן — יש למחוק ולתעד מחדש דרך הרשאת "בוחן"', 'warning'); return; }

        const existing = document.getElementById('_lessonEditModal');
        if (existing) existing.remove();

        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1', name:'מערכות רכבת'}, {id:'s2', name:'מבנה קו'}, {id:'s3', name:'תפעול סטיק'},
            {id:'s4', name:'נהלים'}, {id:'s5', name:'משמעת'}
        ];
        const LOCKED_MISSIONS = ['קורס מעשי סיטאדיס', 'קורס מעשי אורבוס', 'חניכה', 'כשירות מעשית/ שעות נוספות'];
        const customMissions = (this.settings?.missionTypes || [])
            .filter(m => !m.locked && !LOCKED_MISSIONS.includes(m.name))
            .map(m => m.name);
        const allMissions = [...LOCKED_MISSIONS, ...customMissions];
        // Preserve the trainee's actual current mission value even if it's some legacy
        // alias not in the current list (e.g. "קורס מעשי"/"קורס") — never silently drop it.
        if (l.mission && !allMissions.includes(l.mission)) allMissions.unshift(l.mission);

        const isNoChipsMission = m => (m === 'כשירות מעשית/ שעות נוספות' || m === 'שעות נוספות' || (m || '').includes('כשירות'));
        const isOrbusMission = m => (_trackRoleOfMission(t, m) === 'conv'); // מסלולים ספרינט 1
        const maxChip = _trackChipCount(t, l.mission);
        const usedByOthers = new Set();
        (t.lessons || []).forEach(other => {
            if (other.id === l.id) return;
            if (other.mission === l.mission) (other.lessonNums || []).forEach(n => usedByOthers.add(n));
        });

        const modal = document.createElement('div');
        modal.id = '_lessonEditModal';
        modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9500;display:flex;align-items:center;justify-content:center;padding:16px;';
        modal.innerHTML = `
          <div style="background:white;border-radius:16px;padding:20px;width:min(520px,95vw);max-height:90vh;overflow-y:auto;direction:rtl;box-shadow:0 8px 40px rgba(0,0,0,.25);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
              <h3 style="margin:0;font-size:16px;color:#1a2a3a;">✏️ עריכת שיעור — ${_esc(t.name)}</h3>
              <button onclick="document.getElementById('_lessonEditModal').remove()" style="background:none;border:2px solid #ccc;border-radius:50%;width:32px;height:32px;cursor:pointer;font-size:16px;color:#666;padding:0;">×</button>
            </div>
            <div style="font-size:11px;color:#8a6d1a;background:#fff8ee;border:1px solid #f0d78c;border-radius:8px;padding:6px 10px;margin-bottom:12px;">⚠️ עריכה זו משנה את תיק החניך בלבד (התקדמות/ציונים אמיתיים). דוחות "סיכום יום" ארכיוניים אינם מושפעים ונשארים כפי שהיו.</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
              <label style="flex:1;min-width:130px;font-size:12px;font-weight:600;color:#555;">תאריך<br>
                <input type="date" id="le-date" value="${_esc(l.date || '')}" style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;margin-top:4px;box-sizing:border-box;">
              </label>
              <label style="flex:1;min-width:150px;font-size:12px;font-weight:600;color:#555;">משימה<br>
                <select id="le-mission" style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;margin-top:4px;box-sizing:border-box;" onchange="TraineeSystem._renderLessonEditFields()">
                  ${allMissions.map(m => `<option value="${_esc(m)}" ${m === l.mission ? 'selected' : ''}>${_esc(m)}</option>`).join('')}
                </select>
              </label>
            </div>
            <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:10px;">מדריך/חונך<br>
              <input type="text" id="le-ins" value="${_esc(l.ins || '')}" style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;margin-top:4px;box-sizing:border-box;">
            </label>
            <div id="le-fields-wrap"></div>
            <div style="margin-bottom:10px;">
              <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:6px;">ציוני מיומנויות (1–10, ריק = לא דורג)</label>
              <div id="le-skills-wrap" style="display:flex;flex-wrap:wrap;gap:8px;">
                ${skillList.map(sk => `
                  <label style="font-size:11.5px;color:#666;min-width:70px;">${_esc(sk.name)}<br>
                    <input type="number" min="1" max="10" id="le-skill-${_esc(sk.id)}" data-skill-id="${_esc(sk.id)}" value="${l[sk.id] != null ? l[sk.id] : ''}" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;margin-top:2px;box-sizing:border-box;">
                  </label>`).join('')}
              </div>
            </div>
            <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">הערכה מילולית</label>
            <textarea id="le-notes" rows="2" style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;box-sizing:border-box;resize:vertical;">${_esc(l.notes || l.note || '')}</textarea>
            <div style="display:flex;gap:8px;margin-top:16px;">
              <button onclick="TraineeSystem._saveEditedLesson('${l.id}')" style="width:auto;padding:9px 18px;background:#27ae60;color:white;border:none;border-radius:9px;font-size:13px;font-weight:bold;cursor:pointer;">💾 שמור שינויים</button>
              <button onclick="document.getElementById('_lessonEditModal').remove()" style="width:auto;padding:9px 18px;background:#f5f5f5;color:#666;border:none;border-radius:9px;font-size:13px;cursor:pointer;">ביטול</button>
            </div>
          </div>`;
        document.body.appendChild(modal);
        // Stash context the field-renderer needs, scoped to this modal instance only.
        this._leCtx = { lessonId: l.id, currentNums: [...(l.lessonNums || [])], usedByOthers, maxChip: maxChip, isNoChipsMission, isOrbusMission, extraDesc: l.extraDesc || '', extraHours: l.extraHours || 0 };
        this._renderLessonEditFields();
    },

    // #212: renders the mission-dependent part of the edit modal (numbers grid, or the
    // free-text "extra hours" fields) — separate from the main modal HTML so switching
    // the mission dropdown can refresh just this part without losing other field values.
    _renderLessonEditFields() {
        const wrap = document.getElementById('le-fields-wrap');
        const ctx = this._leCtx;
        if (!wrap || !ctx) return;
        const missionSel = document.getElementById('le-mission');
        const mission = missionSel ? missionSel.value : '';
        if (ctx.isNoChipsMission(mission)) {
            wrap.innerHTML = `
              <label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:4px;">פירוט<br>
                <textarea id="le-extra-desc" rows="2" style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;margin-top:4px;box-sizing:border-box;resize:vertical;">${_esc(ctx.extraDesc)}</textarea>
              </label>
              <label style="display:block;font-size:12px;font-weight:600;color:#555;margin:8px 0 4px;">שעות<br>
                <input type="number" step="0.5" min="0" id="le-extra-hours" value="${ctx.extraHours || ''}" style="width:140px;padding:7px;border:1.5px solid #ddd;border-radius:7px;margin-top:4px;box-sizing:border-box;">
              </label>`;
            return;
        }
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        const maxChip = _trackChipCount(t, mission); // מסלולים ספרינט 1
        // Clamp to the current mission's valid range (a mission switch can otherwise
        // leave stale numbers from the previous mission silently selected).
        ctx.currentNums = ctx.currentNums.filter(n => n >= 1 && n <= maxChip);
        const usedByOthers = new Set();
        (t?.lessons || []).forEach(other => {
            if (other.id === ctx.lessonId) return;
            if (other.mission === mission) (other.lessonNums || []).forEach(n => usedByOthers.add(n));
        });
        let html = '<label style="display:block;font-size:12px;font-weight:600;color:#555;margin-bottom:6px;">שיעורים (לחיצה מסמנת/מבטלת — ללא הגבלת רצף, לתיקון חופשי)</label>'
          + '<div id="le-chips" style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;">';
        for (let i = 1; i <= maxChip; i++) {
            const isSel = ctx.currentNums.includes(i);
            const isUsedElsewhere = usedByOthers.has(i) && !isSel;
            const bg = isSel ? '#27ae60' : (isUsedElsewhere ? '#fdf2f2' : 'white');
            const color = isSel ? 'white' : (isUsedElsewhere ? '#c0392b' : '#333');
            const border = isSel ? '#27ae60' : (isUsedElsewhere ? '#e74c3c' : '#ccc');
            const title = isUsedElsewhere ? 'title="שיעור זה כבר מתועד גם ברשומה אחרת של אותה משימה"' : '';
            html += `<button type="button" data-le-chip="${i}" onclick="TraineeSystem._toggleLessonEditChip(${i})" ${title} style="min-width:30px;height:30px;padding:0 4px;border-radius:8px;border:1.5px solid ${border};background:${bg};color:${color};font-size:12px;font-weight:bold;cursor:pointer;">${i}</button>`;
        }
        html += '</div>';
        wrap.innerHTML = html;
    },

    _toggleLessonEditChip(n) {
        const ctx = this._leCtx;
        if (!ctx) return;
        if (ctx.currentNums.includes(n)) ctx.currentNums = ctx.currentNums.filter(x => x !== n);
        else ctx.currentNums.push(n);
        this._renderLessonEditFields();
    },

    _saveEditedLesson(lessonId) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const ctx = this._leCtx;
        if (!ctx || ctx.lessonId !== lessonId) { if (typeof showToast === 'function') showToast('שגיאה: החלונית לא תואמת את השיעור — סגור ופתח מחדש', 'warning'); return; }
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return;
        const idx = (t.lessons || []).findIndex(x => x.id === lessonId);
        if (idx < 0) { if (typeof showToast === 'function') showToast('שגיאה: השיעור כבר לא קיים בתיק — ייתכן שנמחק בינתיים', 'warning'); document.getElementById('_lessonEditModal')?.remove(); return; }

        const date = document.getElementById('le-date')?.value || t.lessons[idx].date;
        const mission = document.getElementById('le-mission')?.value || t.lessons[idx].mission;
        const ins = document.getElementById('le-ins')?.value.trim() || '';
        const notes = document.getElementById('le-notes')?.value.trim() || '';
        if (!ins) { if (typeof showToast === 'function') showToast('חובה למלא שם מדריך/חונך', 'warning'); return; }

        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1'}, {id:'s2'}, {id:'s3'}, {id:'s4'}, {id:'s5'}
        ];
        const updated = { ...t.lessons[idx], date, mission, ins, notes };
        // Clean out the old note/notes split so we don't leave a stale duplicate field.
        delete updated.note;

        if (ctx.isNoChipsMission(mission)) {
            const extraDesc = document.getElementById('le-extra-desc')?.value.trim() || '';
            if (!extraDesc) { if (typeof showToast === 'function') showToast('חובה לפרט את נושא השעות הנוספות/כשירות', 'warning'); return; }
            updated.extraDesc = extraDesc;
            updated.extraHours = parseFloat(document.getElementById('le-extra-hours')?.value) || 0;
            updated.lessonNums = [];
        } else {
            if (!ctx.currentNums.length) { if (typeof showToast === 'function') showToast('חובה לסמן לפחות שיעור אחד', 'warning'); return; }
            updated.lessonNums = [...ctx.currentNums].sort((a, b) => a - b);
            delete updated.extraDesc;
            updated.extraHours = 0;
            // Validate & apply skill scores (optional — only what's actually filled).
            for (const sk of skillList) {
                const raw = document.getElementById('le-skill-' + sk.id)?.value;
                if (raw === '' || raw == null) { delete updated[sk.id]; continue; }
                const v = parseInt(raw, 10);
                if (isNaN(v) || v < 1 || v > 10) { if (typeof showToast === 'function') showToast(`ציון "${sk.name || sk.id}" לא תקין (1-10 או ריק)`, 'warning'); return; }
                updated[sk.id] = v;
            }
        }

        t.lessons[idx] = updated;
        this.persist();
        this._leCtx = null;
        document.getElementById('_lessonEditModal')?.remove();
        this.renderDetail();
        if (typeof showToast === 'function') showToast('✅ השיעור עודכן בתיק החניך', 'success');
    },

    _fireOverloadAlert(trainee, actual, max, level, date) {
        const alertsEl = this.$('overload-alerts');
        if (alertsEl) {
            alertsEl.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin:10px 14px 0;';
            const item = document.createElement('div');
            item.style.cssText = 'background:#fff3cd;border:1.5px solid #f0ad4e;border-radius:9px;padding:12px 14px;display:flex;align-items:center;gap:10px;font-size:13px;';
            item.innerHTML = '<span>⚠️</span><div style="flex:1;direction:rtl;"><strong>' + _esc(trainee.name) + '</strong> — עומס ביום ' + date + '<br><span style="color:#856404;">' + actual + ' שיעורים | מותר לרמת <em>' + level + '</em>: עד ' + max + '</span></div><button onclick="this.parentElement.remove()" style="background:none;border:none;cursor:pointer;font-size:16px;">✕</button>';
            alertsEl.appendChild(item);
        }
        if (typeof window._v100TraineeOverload === 'function') window._v100TraineeOverload(trainee.name, actual, max, level, date);
    },

    showReports() {
        const total = this.trainees.length;
        const avg = t => {
            // 2026-08-27, לפי בקשת לביא: תוקן אותו באג שכבר תוקן ב-renderDetail —
            // סכימת l.s1+l.s2+...+l.s5 כש-undefined מעורב (מיומנות שלא מולאה
            // באיזשהו שיעור) הופכת את כל הסכום ל-NaN. עכשיו סופרים רק ערכים
            // שקיימים בפועל (ומחלקים לפי כמותם, לא לפי ls.length*50 הקבוע).
            // גם הוחלף למספר מיומנויות דינמי (this.settings.skills) — לא רק s1-s5.
            const ls = t.lessons || [];
            const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
                {id:'s1'}, {id:'s2'}, {id:'s3'}, {id:'s4'}, {id:'s5'}
            ];
            let sum = 0, cnt = 0;
            ls.forEach(l => {
                skillList.forEach(sk => {
                    const v = l[sk.id];
                    if (v != null) { sum += v; cnt++; }
                });
            });
            return cnt ? ((sum / (cnt*10)) * 100).toFixed(0) : 0;
        };
        // 2026-09-03, לפי בקשת לביא: גרף פסי התקדמות מרוכז (ממוין מהגבוה לנמוך,
        // נקודת צבע לפי ממוצע) מעל הטבלה המפורטת — כדי לראות ויזואלית מי הכי
        // מתקדם. גם תוקן שם עמודה מטעה: "שיעורים" הציג בפועל את כמות רשומות
        // t.lessons (=דיווחים/טופסי סיכום שהוגשו), לא כמות שיעורים שונים —
        // הוחלף ל"דיווחים"; ההתקדמות האמיתית כבר מוצגת בעמודת "התקדמות" (maxL/50).
        const withStats = this.trainees.map(t => {
            const ls=t.lessons||[]; const maxL=Math.max(0,...ls.flatMap(l=>(l.mission==='קורס מעשי סיטאדיס'||l.mission==='קורס מעשי'||l.mission==='קורס')?(l.lessonNums||[]):[]).filter(n=>n));
            return { t, ls, maxL, avgPct: Number(avg(t)) };
        });
        const barsSorted = [...withStats].sort((a,b)=>b.maxL-a.maxL);
        const bars = barsSorted.map(({t,maxL,avgPct}) => {
            const pct = Math.round(maxL/50*100);
            const dotColor = avgPct>=80?'#27ae60':avgPct>=65?'#e67e22':'#e74c3c';
            return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:5px;">
                <span style="width:110px;font-size:12px;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="${_esc(t.name)}">${_esc(t.name)}</span>
                <div style="flex:1;height:12px;background:#eef1f7;border-radius:4px;overflow:hidden;"><div style="height:100%;width:${pct}%;background:#4a7fd6;border-radius:4px;"></div></div>
                <span style="width:36px;font-size:11px;color:#666;text-align:left;">${maxL}/50</span>
                <span style="width:9px;height:9px;border-radius:50%;background:${dotColor};flex-shrink:0;" title="ממוצע ${avgPct}%"></span>
            </div>`;
        }).join('');
        const legend = `<div style="display:flex;gap:14px;margin:8px 0 16px;font-size:11px;color:#666;">
            <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#27ae60;margin-left:4px;"></span>ממוצע 80%+</span>
            <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#e67e22;margin-left:4px;"></span>ממוצע 65-79%</span>
            <span><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:#e74c3c;margin-left:4px;"></span>ממוצע מתחת ל-65%</span>
        </div>`;
        const rows = [...this.trainees].sort((a,b)=>(b.lessons||[]).length-(a.lessons||[]).length).map(t => {
            const ls=t.lessons||[]; const maxL=Math.max(0,...ls.flatMap(l=>(l.mission==='קורס מעשי סיטאדיס'||l.mission==='קורס מעשי'||l.mission==='קורס')?(l.lessonNums||[]):[]).filter(n=>n));
            return `<tr><td style="padding:8px 10px;border-bottom:1px solid #eee;">${_esc(t.name)}</td><td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:center;">${ls.length}</td><td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:center;">${maxL}/50</td><td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:center;font-weight:bold;color:${avg(t)<65?'#e74c3c':avg(t)<82?'#e67e22':'#27ae60'}">${avg(t)}%</td><td style="padding:8px 10px;border-bottom:1px solid #eee;text-align:center;">${ls.length?ls[ls.length-1].ins:'-'}</td></tr>`;
        }).join('');
        const overlay = document.createElement('div');
        overlay.id = 'ts-rep-overlay';
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;';
        overlay.addEventListener('click', e => { if(e.target===overlay) overlay.remove(); });
        overlay.innerHTML = `<div style="background:white;border-radius:16px;padding:24px;width:min(700px,95vw);max-height:85vh;overflow-y:auto;direction:rtl;"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;"><h3 style="margin:0;">📊 דוח מצב חניכים — ${total} חניכים</h3><button onclick="this.closest('#ts-rep-overlay').remove()" style="background:none;border:none;font-size:20px;cursor:pointer;">✕</button></div><div style="margin-bottom:6px;">${bars}</div>${legend}<table style="width:100%;border-collapse:collapse;font-size:13px;"><thead><tr style="background:#f0f4ff;"><th style="padding:10px;text-align:right;">שם</th><th style="padding:10px;text-align:center;">דיווחים</th><th style="padding:10px;text-align:center;">התקדמות</th><th style="padding:10px;text-align:center;">ממוצע</th><th style="padding:10px;text-align:center;">מדריך אחרון</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
        document.body.appendChild(overlay);
    },

    resetForm() {
        this.$('in-date').valueAsDate = new Date();
        this.$('in-notes').value      = '';
        this.$('in-extra').value      = '';
        if (this.$('in-extra-hours')) this.$('in-extra-hours').value = '';
        this.selectedLessons = [];
        this.selectedTestKey = null;
        this.selectedTestResult = null;
        // 2026-08-27: דינמי לפי this.settings.skills (לא רק s1-s5) — אחרת מיומנות
        // שישית (או כל מיומנות שנוספה) הייתה נשארת עם ערך תקוע בין דיווחים.
        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1'}, {id:'s2'}, {id:'s3'}, {id:'s4'}, {id:'s5'}
        ];
        skillList.forEach(sk => { const el = this.$(sk.id); if (el) el.value = ''; });
        this.clearSig();
        this.updateChips();
        // Re-run dropdown so auto-fill is always fresh after form reset
        this.updateInsDropdown();
    },

    initCanvas() {
        this.canvas = this.$('sig-canvas');
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext('2d');
        this.canvas.width  = this.canvas.offsetWidth;
        this.canvas.height = this.canvas.offsetHeight || 140;
        this.ctx.strokeStyle = '#1a2a3a';
        this.ctx.lineWidth = 2.5;
        this.ctx.lineCap = 'round';
        this.ctx.lineJoin = 'round';

        if (this.canvas.dataset.bound) return;
        this.canvas.dataset.bound = '1';

        const getPos = (e) => {
            const r = this.canvas.getBoundingClientRect();
            const s = e.touches ? e.touches[0] : e;
            return { x: s.clientX - r.left, y: s.clientY - r.top };
        };

        this.canvas.addEventListener('mousedown',  (e) => { this.drawing = true; this.isSigned = true; const p = getPos(e); this.ctx.beginPath(); this.ctx.moveTo(p.x, p.y); });
        this.canvas.addEventListener('mousemove',  (e) => { if (!this.drawing) return; e.preventDefault(); const p = getPos(e); this.ctx.lineTo(p.x, p.y); this.ctx.stroke(); });
        this.canvas.addEventListener('touchstart', (e) => { this.drawing = true; this.isSigned = true; const p = getPos(e); this.ctx.beginPath(); this.ctx.moveTo(p.x, p.y); }, { passive: false });
        this.canvas.addEventListener('touchmove',  (e) => { if (!this.drawing) return; e.preventDefault(); const p = getPos(e); this.ctx.lineTo(p.x, p.y); this.ctx.stroke(); }, { passive: false });
        this.canvas.addEventListener('touchend',   () => { this.drawing = false; });
        window.addEventListener('mouseup', () => { this.drawing = false; });
    },

    clearSig() {
        if (this.canvas && this.canvas.width && this.ctx)
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.isSigned = false;
    },

    stepSkill(id, delta) {
        const el = this.$(id);
        const v  = parseInt(el.value) || 0;
        el.value = Math.max(1, Math.min(10, v + delta));
    },

    // 2026-11-23, #284, לפי בקשת לביא: טקסטים של התובנות הקבועות ניתנים לעריכה
    // בטאב "ספי התרעות" (settings.insightRules.texts, נשמר ב-Firebase עם שאר
    // ההגדרות). שדה ריק = הטקסט הזה. {משתנה} מוחלף בזמן ריצה.
    INSIGHT_TEXT_DEFAULTS: {
        critical:       '{topics} — ציון {score} (מתחת לסף ההתרעה הבטיחותית). נושאים בטיחותיים מרכזיים בתוכנית ההכשרה מקבלים התרעה ייעודית גם אם הממוצע הכללי של החניך תקין.',
        avgLow:         'הממוצע הכולל ({avg}) מתחת לסף ההתרעה. מומלץ לבחון לעומק ולשקול ליווי צמוד, גם בשלב מוקדם של ההכשרה.',
        avgMid:         'הממוצע הכולל ({avg}) בטווח הבינוני. מומלץ להקפיד על מעקב צמוד בהמשך ההכשרה.',
        declineSevere:  'שיעורים אחרונים מראים ירידה בולטת ביחס לקודמיהם. מומלץ לקיים שיחת משוב עם החניך ולבחון גורמים אפשריים כמו עומס, עייפות או קושי ספציפי בחומר.',
        declineMild:    'זוהתה ירידה קלה בשיעורים האחרונים. כדאי לבדוק האם מדובר בתנודה זמנית או בקושי מתפתח.',
        improveSevere:  'שיעורים אחרונים מראים עלייה בולטת לעומת הקודמים. החניך בפסגת הביצועים שלו — כדאי לנצל את המומנטום ולהתקדם לחומר מאתגר יותר.',
        improveMild:    'ביצועי החניך בשיפור מתמיד בשיעורים האחרונים. כדאי לשמר את קצב ההתקדמות.',
        gap:            'הידע המערכתי גבוה משמעותית מהיכולת המעשית בסטיק. נדרש תרגול פיזי מוגבר.',
        ready:          'החניך מציג יציבות גבוהה בכל הפרמטרים. ניתן לקבוע מבחן מסכם.',
        stickExcellent: 'ניתן להתקדם לתרגול קטעים מורכבים בקו.',
        advancedStage:  'דגש על עמידה בלוחות זמנים ועל מסחריות מול נוסעים.',
        nearEnd:        'החניך מתקרב לשיעור 50. מומלץ לתזמן סימולציית מבחן מסכם.',
        normalProgress: 'החניך בשלבי למידה. מומלץ לוודא הבנה של מערכות הנהיגה הבסיסיות.',
        inactivity:     'לא בוצע שיעור כבר {days} ימים. מומלץ לתזמן המשך הכשרה בהקדם.'
    },
    INSIGHT_TEXT_META: [
        { key: 'critical',       label: '🛡️ נושא בטיחותי-קריטי',    vars: '{topics} {score} {lessons}' },
        { key: 'avgLow',         label: '🔴 ממוצע ציונים נמוך',     vars: '{avg}' },
        { key: 'avgMid',         label: '🟠 ממוצע ציונים בינוני',   vars: '{avg}' },
        { key: 'declineSevere',  label: '📉 ירידה משמעותית בביצועים', vars: '' },
        { key: 'declineMild',    label: '📉 ירידה קלה בביצועים',    vars: '' },
        { key: 'improveSevere',  label: '📈 שיפור בולט בביצועים',   vars: '' },
        { key: 'improveMild',    label: '📈 שיפור מתמיד',           vars: '' },
        { key: 'gap',            label: '🟠 פער תפעולי',            vars: '' },
        { key: 'ready',          label: '🟢 מוכן למעבר למחלקת נהגים',           vars: '' },
        { key: 'stickExcellent', label: '✅ ביצועי סטיק מצוינים',    vars: '' },
        { key: 'advancedStage',  label: '📊 שלב תפעול מתקדם',      vars: '' },
        { key: 'nearEnd',        label: '🏁 לקראת סיום הכשרה',      vars: '' },
        { key: 'normalProgress', label: '💡 התקדמות תקינה',         vars: '' },
        { key: 'inactivity',     label: '⏰ תזכורת המשך הכשרה',      vars: '{days}' }
    ],
    _insightText(key, vars) {
        const custom = this.settings?.insightRules?.texts?.[key];
        const tpl = (typeof custom === 'string' && custom.trim()) ? custom : (this.INSIGHT_TEXT_DEFAULTS[key] || '');
        const esc = (typeof _esc === 'function') ? _esc : (x => String(x));
        return esc(tpl).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] !== undefined && vars[k] !== null) ? esc(vars[k]) : m);
    },
    // #284: סף ההתרעה הבטיחותית-קריטית — נפרד מטווחי הרמות. ערך ריק/חסר = יורש
    // מטווחי הרמות בדשבורד (lowScoreRed/lowScoreOrange), כמו לפני השינוי.
    _critAlertThresholds() {
        const sc = (typeof _getTraineeSummaryConfig === 'function') ? _getTraineeSummaryConfig() : { lowScoreRed: 5, lowScoreOrange: 8 };
        const r = this.settings?.insightRules || {};
        const pick = (v, def) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) ? def : Number(v);
        const orange = pick(r.critOrangeBelow, sc.lowScoreOrange ?? 8);
        let red = pick(r.critRedBelow, sc.lowScoreRed ?? 5);
        if (red > orange) red = orange;
        return { red, orange, inheritedRed: sc.lowScoreRed ?? 5, inheritedOrange: sc.lowScoreOrange ?? 8 };
    },

    renderAlerts(t, len, maxL, avgs) {
        const container = this.$('alerts-container');
        if (!container) return;
        container.innerHTML = '';

        if (len === 0) {
            container.innerHTML = this.alertHTML('info', '💡', 'ברוך הבא', 'לא נמצאו דיווחים עדיין. הוסף משוב ראשון כדי להתחיל לקבל תובנות.');
            return;
        }

        const cfg = (typeof _getInsightsConfig === 'function') ? _getInsightsConfig() : {
            knowledgeGapThreshold:15,
            decliningSevereDiff:-2, decliningModerateDiff:-1, improvingSevereDiff:2, improvingModerateDiff:1,
            readyMinLessons:25, readyMinAvgPct:85, inactivityDaysAlert:14
        };
        const alerts = { green: [], red: [], orange: [], info: [] };

        // 2026-08-19: תוקן — avgs[i]===null אומר "מעולם לא מולאה", לא "ציון גרוע".
        // כל תנאי בודק null במפורש לפני השוואה לסף (לפני התיקון, null<70 היה true
        // ב-JS, כך שכל מיומנות ריקה הפעילה בטעות את ההתרעה החמורה ביותר האפשרית).
        if (len >= cfg.readyMinLessons && avgs.every(a => a !== null && a > cfg.readyMinAvgPct)) {
            alerts.green.push({ icon: '🟢', title: 'מוכן למעבר למחלקת נהגים', msg: this._insightText('ready') });
        }

        // 2026-08-19: חיבור אמיתי לטאב "ספי התרעות" הקיים בהגדרות (this.settings.
        // alertThresholds) — היה בנוי במלואו כולל UI לעריכה, אך *מעולם לא נקרא
        // בשום מקום*, כך שההתרעות תמיד הגיעו מ-3 בדיקות קשיחות נפרדות (avgs[2]/
        // [3]/[4] מול 70/60/70). עכשיו כל כלל בטאב באמת קובע איזו התרעה תופיע,
        // עבור איזו מיומנות, ובאיזה טקסט — ניתן לעריכה מלאה בלי לגעת בקוד.
        const skillList = this.settings?.skills || [];
        (this.settings?.alertThresholds || []).forEach(rule => {
            const skillIdx = skillList.findIndex(s => s.id === rule.skillId);
            if (skillIdx === -1) return;
            const a = avgs[skillIdx];
            if (a === null || a === undefined) return; // אין נתון עדיין למיומנות הזו — לא מציגים התרעה
            const triggered = rule.direction === 'above' ? a > rule.threshold : a < rule.threshold;
            if (!triggered) return;
            const sevMap = { critical: 'red', warning: 'orange', ok: 'green', info: 'info' };
            const iconMap = { critical: '🔴', warning: '🟠', ok: '🟢', info: '💡' };
            const bucket = sevMap[rule.severity] || 'orange';
            alerts[bucket].push({ icon: iconMap[rule.severity] || '🟠', title: skillList[skillIdx]?.name || 'התרעה', msg: rule.message || `${skillList[skillIdx]?.name}: ${a.toFixed(0)}%` });
        });

        if (avgs[0] !== null && avgs[2] !== null && (avgs[0] - avgs[2]) >= cfg.knowledgeGapThreshold) {
            alerts.orange.push({ icon: '🟠', title: 'פער תפעולי', msg: this._insightText('gap') });
        }

        if (len >= 6) {
            const lessons = (t.lessons || []).filter(l => (typeof _lessonScoreAvg === 'function' ? _lessonScoreAvg(l) : null) !== null);
            const avgAll  = (typeof _lessonScoreAvg === 'function') ? _lessonScoreAvg : (l => ([1,2,3,4,5].reduce((s,n)=>s+(l['s'+n]||0),0)/5));
            if (lessons.length >= 6) {
                const recent  = lessons.slice(-3).map(avgAll);
                const prev    = lessons.slice(-6, -3).map(avgAll);
                const avgR    = recent.reduce((a, b) => a + b, 0) / 3;
                const avgP    = prev.reduce((a, b) => a + b, 0) / 3;
                const diff    = avgR - avgP;
                if (diff <= cfg.decliningSevereDiff) {
                    alerts.orange.push({ icon: '📉', title: 'ירידה משמעותית בביצועים', msg: this._insightText('declineSevere') });
                } else if (diff <= cfg.decliningModerateDiff) {
                    alerts.orange.push({ icon: '📉', title: 'ירידה קלה בביצועים', msg: this._insightText('declineMild') });
                }
            }
        }

        // 2026-08-23, לפי בקשת לביא (שלב א' — "תיוג שיעורים כבטיחותי-קריטי"):
        // ציון נמוך על שיעור המתויג critical:true ב-SITADIS_LESSON_TOPICS מקבל
        // התרעה ייעודית תמיד — גם אם הממוצע הכללי של החניך תקין לגמרי. זה בדיוק
        // המקרה שממוצע כללי מדלל: 8-9 טוב, אבל השיעור הקריטי הבודד נכשל.
        // סף: משתמשים ב-lowScoreOrange (בברירת מחדל 8) כך שגם "בינוני-בקושי"
        // בנושא בטיחותי כבר יעלה כתום, לא רק אדום מובהק.
        // 2026-11-23, #284, לפי בקשת לביא: (1) התרעה אחת לכל דיווח — דיווח אחד שכיסה
        // כמה שיעורים קריטיים (ציון אחד) הוצג קודם ככרטיס נפרד לכל שיעור; (2) סף נפרד
        // (_critAlertThresholds) — ברירת מחדל יורשת מטווחי הרמות כמו קודם.
        if (typeof this.SITADIS_LESSON_TOPICS === 'object') {
            const _ct = this._critAlertThresholds();
            const _seenCritical = new Set(); // מספר שיעור|צבע → נמנע מכפילות בין דיווחים
            const _fmtNums = nums => {
                const out = []; let i = 0;
                while (i < nums.length) {
                    let j = i;
                    while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j++;
                    out.push(j - i >= 2 ? `${nums[i]}–${nums[j]}` : (j > i ? `${nums[i]}, ${nums[j]}` : `${nums[i]}`));
                    i = j + 1;
                }
                return out.join(', ');
            };
            (t.lessons || []).forEach(l => {
                if (!Array.isArray(l.lessonNums)) return;
                const score = (typeof _lessonScoreAvg === 'function') ? _lessonScoreAvg(l) : null;
                if (score === null) return;
                if (score >= _ct.orange) return; // ציון תקין לנושאים בטיחותיים
                const bucket = score < _ct.red ? 'red' : 'orange';
                const nums = [];
                l.lessonNums.forEach(num => {
                    const n = Number(num);
                    const topic = this.SITADIS_LESSON_TOPICS[n];
                    if (!topic || !topic.critical) return;
                    const key = n + '|' + bucket;
                    if (_seenCritical.has(key) || nums.includes(n)) return;
                    _seenCritical.add(key);
                    nums.push(n);
                });
                if (!nums.length) return;
                nums.sort((x, y) => x - y);
                const multi = nums.length > 1;
                const lessonsLbl = (multi ? 'שיעורים ' : 'שיעור ') + _fmtNums(nums);
                const topics = nums.map(n => '"' + String(this.SITADIS_LESSON_TOPICS[n].title || '').replace(/^החניך יפעל על פי /, '') + '"').join(', ');
                alerts[bucket].push({
                    icon: bucket === 'red' ? '🔴' : '🟠',
                    title: (multi ? 'נושאים בטיחותיים-קריטיים: ' : 'נושא בטיחותי-קריטי: ') + lessonsLbl,
                    msg: this._insightText('critical', { topics, score: score.toFixed(1), lessons: lessonsLbl })
                });
            });
        }

        // Fix (2026-08-23, per Lavi): the overall average score never fed into these
        // alerts at all — only per-skill custom rules and 6+-lesson trend checks did.
        // A trainee at avg 5.0 with only 4 lessons (right at the "מתקשה" threshold)
        // fell through everything and landed on the generic "all fine" fallback below.
        // Reuse the same avg + lowScoreRed/lowScoreOrange thresholds already used for
        // the trainee card badge (renderList()) so the two stay consistent.
        const _scoredLessonsForAvg = (t.lessons || []).filter(l => (typeof _lessonScoreAvg === 'function' ? _lessonScoreAvg(l) : null) !== null);
        const _overallAvg = _scoredLessonsForAvg.length
            ? _scoredLessonsForAvg.reduce((sum, l) => sum + _lessonScoreAvg(l), 0) / _scoredLessonsForAvg.length
            : null;
        const _summaryCfg = (typeof _getTraineeSummaryConfig === 'function')
            ? _getTraineeSummaryConfig() : { lowScoreRed: 5, lowScoreOrange: 8 };
        if (_overallAvg !== null && _overallAvg < _summaryCfg.lowScoreRed) {
            alerts.red.push({ icon: '🔴', title: 'ממוצע ציונים נמוך', msg: this._insightText('avgLow', { avg: _overallAvg.toFixed(1) }) });
        } else if (_overallAvg !== null && _overallAvg < _summaryCfg.lowScoreOrange) {
            alerts.orange.push({ icon: '🟠', title: 'ממוצע ציונים בינוני', msg: this._insightText('avgMid', { avg: _overallAvg.toFixed(1) }) });
        }

        const hasWarnings = alerts.red.length > 0 || alerts.orange.length > 0;
        if (!hasWarnings) {
            if (len >= 6) {
                const lessons = (t.lessons || []).filter(l => (typeof _lessonScoreAvg === 'function' ? _lessonScoreAvg(l) : null) !== null);
                const avgAll  = (typeof _lessonScoreAvg === 'function') ? _lessonScoreAvg : (l => ([1,2,3,4,5].reduce((s,n)=>s+(l['s'+n]||0),0)/5));
                if (lessons.length >= 6) {
                    const recent  = lessons.slice(-3).map(avgAll);
                    const prev    = lessons.slice(-6, -3).map(avgAll);
                    const diff    = (recent.reduce((a, b) => a + b, 0) / 3) - (prev.reduce((a, b) => a + b, 0) / 3);
                    if (diff >= cfg.improvingSevereDiff) {
                        alerts.info.push({ icon: '📈', title: 'שיפור בולט בביצועים', msg: this._insightText('improveSevere') });
                    } else if (diff >= cfg.improvingModerateDiff) {
                        alerts.info.push({ icon: '📈', title: 'שיפור מתמיד', msg: this._insightText('improveMild') });
                    }
                }
            }
            if (avgs[2] !== null && avgs[2] > 85 && maxL > 10) {
                alerts.info.push({ icon: '✅', title: 'ביצועי סטיק מצוינים', msg: this._insightText('stickExcellent') });
            }
            if (maxL > 30 && maxL < 45) {
                alerts.info.push({ icon: '📊', title: 'שלב תפעול מתקדם', msg: this._insightText('advancedStage') });
            }
            if (maxL >= 45) {
                alerts.info.push({ icon: '🏁', title: 'לקראת סיום הכשרה', msg: this._insightText('nearEnd') });
            }
            if (!alerts.info.length && !alerts.green.length) {
                alerts.info.push({ icon: '💡', title: 'התקדמות תקינה', msg: this._insightText('normalProgress') });
            }
        }

        if (len > 0) {
            const lastLesson = (t.lessons || []).slice(-1)[0];
            if (lastLesson?.date) {
                const days = Math.floor((Date.now() - new Date(lastLesson.date)) / 86400000);
                if (days > cfg.inactivityDaysAlert) {
                    alerts.info.push({ icon: '⏰', title: 'תזכורת המשך הכשרה', msg: this._insightText('inactivity', { days }) });
                }
            }
        }

        // 2026-11-29, #287, לפי בקשת לביא: רק התובנה החמורה ביותר גלויה (אדום → כתום →
        // ירוק → מידע), השאר מקופלות מתחתיה.
        const _ordered = [
            ...alerts.red.map(a => ['red', a]), ...alerts.orange.map(a => ['orange', a]),
            ...alerts.green.map(a => ['green', a]), ...alerts.info.map(a => ['info', a])
        ];
        if (!_ordered.length) return;
        const [_l0, _a0] = _ordered[0];
        let _html = this.alertHTML(_l0, _a0.icon, _a0.title, _a0.msg);
        const _rest = _ordered.slice(1);
        if (_rest.length) {
            _html += `<details class="ts-more-insights" style="margin-bottom:10px;">
                <summary style="cursor:pointer;font-size:13px;color:#2980b9;font-weight:600;padding:2px 4px 8px;list-style-position:inside;">הצג עוד ${_rest.length === 1 ? 'תובנה אחת' : _rest.length + ' תובנות'}</summary>
                ${_rest.map(([lv, a]) => this.alertHTML(lv, a.icon, a.title, a.msg)).join('')}
            </details>`;
        }
        container.innerHTML = _html;
    },

    alertHTML(level, icon, title, msg) {
        const styles = {
            green:  { bg: '#f0fff4', border: '#38a169', right: '5px solid #38a169' },
            red:    { bg: '#fff5f5', border: '#e74c3c', right: '5px solid #e74c3c' },
            orange: { bg: '#fffaf0', border: '#f39c12', right: '5px solid #f39c12' },
            info:   { bg: '#ebf8ff', border: '#3498db', right: '5px solid #3498db' },
        };
        const s = styles[level] || styles.info;
        return `<div style="
            background:${s.bg};
            border:1px solid ${s.border};
            border-right:${s.right};
            padding:14px 18px;
            border-radius:12px;
            margin-bottom:10px;
            display:flex;
            align-items:flex-start;
            gap:12px;
        ">
            <span style="font-size:20px; line-height:1.3;">${icon}</span>
            <div>
                <b style="color:#1a2a3a; display:block; margin-bottom:3px; font-size:0.95em;">${title}</b>
                <span style="color:#4a5568; font-size:0.88em; line-height:1.5;">${msg}</span>
            </div>
        </div>`;
    },

    // ══════════════════════════════════════════════════
    // SETTINGS — load / save / open / close / render
    // ══════════════════════════════════════════════════

    // 2026-08-31: הסברי-דירוג ראשוניים למיומנויות, לפי בקשת לביא — מתומצתים,
    // מבוססים על נושאי 50 שיעורי סיטאדיס (טכני #1-10 / תפעולי #11-30 / מסחרי
    // #31-50), לא על תוכן "דגשי ביצוע" עצמו. מותאם לשם המיומנות (לא ל-id, כי
    // הסדר/id יכולים להשתנות) — ממלא רק אם desc ריק, לא דורס עריכה של לביא.
    _SKILL_DESC_DEFAULTS: {
        'רכבת': 'תפעול מערכות הרכבת עצמה: ארון חשמל, שולחן עבודה, HMI, AVLS; התמצאות ותנועה בדיפו; האצה/האטה/בלימה; ציות לאיתותים ותמרורי דיפו; עקרונות נהיגה; 8 פעולות חירום; התמודדות עם שינויים בדיפו. (שיעורים 1–10)',
        'קו': 'מבנה הקרון והקו; הכנת רכבת ותפעול דלתות; מערכת תמרון; אזורי מפלגים/כיס ואזורי פיקוד (דיפו, גבעה, ח"א, הרצל); מהירויות מותרות ותקשורת עם חדר בקרה; נהיגה בקו, תקלות בלמים והחלפת מסילות. (שיעורים 11–30)',
        'נוסעים': 'נהיגה מתחשבת בנוסעים ולפי לוחות זמנים; כניסה/עצירה מלאה/יציאה מתחנה; כריזה ותקשורת עם נוסעים; טיפול במצבי חירום מול הנוסע — פינוי מבוקר/חירום, נוסע במצוקה, הפרעה ברכבת, צפיפות, פתיחת דלתות בצד שגוי — ותיאום עם חדר בקרה. (שיעורים 31–50)',
        'בטיחות': 'ריכוז ראשוני (לעריכה) של נושאי בטיחות מכל שלבי ההכשרה: 8 פעולות חירום; נהלי מכשול/שריפה/שימוט/חלון שבור/פגיעה ברכב-הולך רגל/מפגש רכבות/ניתוק בקו; תקלות בלמים; פינוי מבוקר וחירום; נוסע במצוקה; הפעלת ידית חירום; צפיית סכנות בקו.',
        'מקצוע ונהלים': 'ריכוז ראשוני (לעריכה) של כל נושא שבו מופיע במפורש "נוהל" בתוכנית: מכשול, שריפה, שימוט, כניסה לצומת מונמך, חלון שבור, פגיעה ברכב/הולך רגל, מפגש רכבות, ניתוק בקו, פינוי מבוקר/חירום, נוסע במצוקה, הפרעה ברכבת, הפעלת ידית חירום, צפיפות בתחנה, אי עצירה בתחנה, פתיחת דלתות בצד שגוי, כריזה, נהג במצוקה.',
        'משמעת': 'התנהלות ומחויבות מקצועית של החניך: דיוק בזמנים, ציות להנחיות המדריך, שמירה על נהלי בטיחות והתנהגות מקצועית, יחס לצוות ולנוסעים, אחריות אישית. טיוטה כללית ראשונית — לא נגזרה מנושאי שיעור ספציפיים.'
    },
    _fillDefaultSkillDescs() {
        if (!this.settings?.skills?.length) return;
        this.settings.skills.forEach(sk => {
            if (!sk.desc && this._SKILL_DESC_DEFAULTS[(sk.name||'').trim()]) {
                sk.desc = this._SKILL_DESC_DEFAULTS[sk.name.trim()];
            }
        });
    },

    _defaultSettings() {
        return {
            skills: [
                {id:'s1', name:'מערכות רכבת'},
                {id:'s2', name:'מבנה דיפו'},
                {id:'s3', name:'תפעול סטיק'},
                {id:'s4', name:'נהלים'},
                {id:'s5', name:'משמעת'}
            ],
            retiredSkillIds: [], // ids של מיומנויות שנמחקו — ראה _getAllKnownSkillIds
            missionTypes: [
                {id:'course', name:'קורס מעשי סיטאדיס',                 locked:true},
                {id:'mt1',   name:'חניכה',                           locked:true},
                {id:'mt2',   name:'כשירות מעשית/ שעות נוספות', locked:true}
            ],
            alertThresholds: [],
            loadLimits: [
                {level:1, name:'חלש מאוד', minAvg:0,  maxLessonsPerDay:1},
                {level:2, name:'חלש',      minAvg:55, maxLessonsPerDay:3},
                {level:3, name:'בינוני',   minAvg:70, maxLessonsPerDay:4},
                {level:4, name:'טוב',      minAvg:82, maxLessonsPerDay:5}
            ],
            requireSignature: true,
            // 2026-09-23, #252, לפי בקשת לביא: דירוג מיומנויות חובה כברירת מחדל
            // (חוסם שליחת "הוסף משוב"/"סיכום יום"), למעט שיעורי טסט — ניתן לכיבוי.
            requireSkillRating: true,
            // 2026-09-09, לפי בקשת לביא: הוסר מצב 'block' לחלוטין (אחידות בין
            // פאנל השיעור הידני לטופס סיכום יום — ר' תיעוד ב-_getMilestoneMode).
            // chinuch-ms הוסר (כפילות ל-testOrbus) — testOrbus מתווסף כמפתח עצמאי.
            milestones: {
                test10: 'warn',
                test30: 'warn',
                test50: 'warn',
                testOrbus: 'warn'
            },
            mentorSeePractical: true
        };
    },

    // ═══════════════════════════════════════════════════════════
    // LESSON CONTENT — Sprint 1: Data Layer + Firebase listener
    // ═══════════════════════════════════════════════════════════

    _isLessonContentAdmin() {
        return (typeof currentRole !== 'undefined' && currentRole === 'admin');
    },

    _initLessonContent() {
        const empty = { sitadis: {}, orbus: {}, chinuch: {} };
        if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            try {
                const raw = localStorage.getItem('v100_lesson_content');
                this.lessonContent = raw ? { ...empty, ...JSON.parse(raw) } : empty;
            } catch(e) { this.lessonContent = empty; }
            console.log('[lessonContent] demo mode — loaded from localStorage', this.lessonContent);
            // Fix #97: buildCourseTicks() already ran once (in init(), before
            // lessonContent existed) with no data to mark -- rebuild now that it's here.
            try { this.buildCourseTicks(); } catch(e) {}
            return;
        }
        this.lessonContentRef = firebase.database().ref('lessonContent');
        this._lcDirty = false;
        this.lessonContentRef.on('value', (snap) => {
            this.lessonContent = snap.exists() ? { ...empty, ...snap.val() } : empty;
            console.log('[lessonContent] synced from Firebase', this.lessonContent);
            if (this.currentId && typeof this.renderDetail === 'function') this.renderDetail();
            if (!this._lcDirty && this.$('ts-panel-highlights')?.style.display !== 'none') {
                this.renderLessonContentPanel?.();
            } else if (this._lcDirty) {
                console.log('[lessonContent] skipped panel re-render — unsaved edit in progress (_lcDirty)');
            }
            // Fix #97: refresh the has-content markers on every sync (initial load
            // and any later change), same reasoning as the demo-mode branch above.
            try { this.buildCourseTicks(); } catch(e) {}
        });
    },

    async loadSettings() {
        const defaults = this._defaultSettings();
        let loaded = false;

        // Demo mode: localStorage only
        if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            try {
                const raw = localStorage.getItem('trainee_settings');
                if (raw) { this.settings = {...defaults, ...JSON.parse(raw)}; loaded = true; }
            } catch(e) {}
            if (!loaded) this.settings = defaults;
            this._fillDefaultSkillDescs();
            return;
        }

        // Firebase first
        let fbReadFailed = false; // #291: אם הקריאה נכשלה — לא כותבים ברירות מחדל ל-Firebase
        if (this.settingsRef) {
            try {
                await this._waitAuth(8000); // #291
                const snap = await this.settingsRef.once('value');
                if (snap.exists()) {
                    this.settings = {...defaults, ...snap.val()};
                    // Merge arrays carefully
                    if (snap.val().skills)         this.settings.skills = snap.val().skills;
                    if (snap.val().missionTypes)   this.settings.missionTypes = snap.val().missionTypes;
                    if (snap.val().alertThresholds) this.settings.alertThresholds = snap.val().alertThresholds;
                    if (snap.val().loadLimits)      this.settings.loadLimits = snap.val().loadLimits;
                    if (snap.val().milestones)      this.settings.milestones = {...(defaults.milestones||{}), ...snap.val().milestones};
                    // 2026-09-09, לפי בקשת לביא: מיגרציה חד-פעמית — הוסר מצב 'block'.
                    // ערכים ישנים שנשמרו כ-'block' (למשל מהגדרות קודמות) מומרים ל-'warn'
                    // בטעינה, כדי שהתצוגה בבורר תתאים למה שבאמת קורה במערכת.
                    Object.keys(this.settings.milestones || {}).forEach(k => {
                        if (this.settings.milestones[k] === 'block') this.settings.milestones[k] = 'warn';
                    });
                    loaded = true;
                }
            } catch(e) { fbReadFailed = true; console.warn('TraineeSettings Firebase load:', e); }
        }

        // localStorage fallback
        if (!loaded) {
            try {
                const raw = localStorage.getItem('trainee_settings');
                if (raw) { this.settings = {...defaults, ...JSON.parse(raw)}; loaded = true; }
            } catch(e) {}
        }

        if (!loaded) this.settings = defaults;

        // 2026-08-31, לפי בקשת לביא: מילוי חד-פעמי (בזיכרון בלבד, לא כותב ל-Firebase)
        // של הסבר-דירוג ראשוני למיומנויות קיימות שאין להן desc עדיין — מבוסס על
        // נושאי 50 שיעורי סיטאדיס לפי שם המיומנות. לביא יכול לערוך/לשנות בטאב
        // "מיומנויות" ולשמור; רק אז זה נכתב בפועל ל-settings/skills ב-Firebase.
        this._fillDefaultSkillDescs();

        // 2026-08-19: מיגרציה חד-פעמית — alertThresholds תמיד היה ריק כברירת מחדל,
        // ומעולם לא נכתב אליו כלום עד שהאדמין פותח את הטאב "ספי התרעות" ולוחץ שמור.
        // בפועל renderAlerts() אף פעם לא קרא מהטאב הזה בכלל — היו לו ספים קשיחים
        // נפרדים לגמרי. ממלאים כללי ברירת מחדל תואמים להתנהגות המקורית, כדי
        // שהטאב יהיה חיבור אמיתי מעכשיו והלאה, לא תצוגה ריקה ללא השפעה.
        if (!this.settings.alertThresholds || !this.settings.alertThresholds.length) {
            this.settings.alertThresholds = [
                {id:'al_proc', skillId:'s4', threshold:70, direction:'below', severity:'critical', message:'רמת הנהלים נמוכה מהנדרש. נדרש ריענון חוקה מיידי — החניך אינו מוכן לקו ללא שיפור.'},
                {id:'al_disc', skillId:'s5', threshold:60, direction:'below', severity:'critical', message:'רמת המשמעת המקצועית נמוכה. נדרשת שיחת בירור עם החניך.'},
                {id:'al_ops',  skillId:'s3', threshold:70, direction:'below', severity:'warning',  message:'ציון סטיק נמוך. נדרש תרגול מגרש/מוסך (ללא נוסעים) לפני חזרה לקו.'}
            ];
            try {
                if (typeof _isDemoMode === 'function' && _isDemoMode()) {
                    localStorage.setItem('trainee_settings', JSON.stringify(this.settings));
                } else if (this.settingsRef && !fbReadFailed) { // #291: רק אם ההגדרות נקראו באמת
                    await this.settingsRef.child('alertThresholds').set(this.settings.alertThresholds);
                    localStorage.setItem('trainee_settings', JSON.stringify(this.settings));
                }
            } catch(e) { console.warn('alertThresholds migration:', e); }
        }
    },

    async saveSettings() {
        if (!this.settings) this.settings = this._defaultSettings();

        // Collect from UI
        this._collectSettingsFromUI();

        const data = JSON.parse(JSON.stringify(this.settings));

        // localStorage always
        try { localStorage.setItem('trainee_settings', JSON.stringify(data)); } catch(e) {}

        // Firebase if not demo
        if (this.settingsRef && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
            try { await this.settingsRef.set(data); } catch(e) { console.warn('TraineeSettings save:', e); }
        }

        // Show saved indicator
        const msg = this.$('ts-saved-msg');
        if (msg) { msg.classList.add('show'); setTimeout(() => msg.classList.remove('show'), 2500); }

        // Apply changes live
        this.applySkillLabels();
        this.applySigVisibility();
        this.updateInMissionSelect();

        if (typeof showToast === 'function') showToast('✅ הגדרות נשמרו', 'success');
    },

    _collectSettingsFromUI() {
        if (!this.container) return;

        // Skills
        const skillRows = this.container.querySelectorAll('[data-ts-skill-idx]');
        if (skillRows.length) {
            this.settings.skills = Array.from(skillRows).map((row, i) => ({
                id: row.dataset.tsSkillId || ('sk_' + Date.now() + Math.random().toString(36).slice(2, 6)),
                name: row.querySelector('.ts-skill-name-input')?.value.trim() || ('מיומנות ' + (i+1)),
                desc: row.querySelector('.ts-skill-desc-input')?.value.trim() || ''
            }));
        }

        // Mission types
        const missionRows = this.container.querySelectorAll('[data-ts-mission-idx]');
        if (missionRows.length) {
            this.settings.missionTypes = Array.from(missionRows).map(row => ({
                id:     row.dataset.tsMissionId,
                name:   row.querySelector('.ts-mission-name-input')?.value.trim() || '',
                locked: row.dataset.tsMissionLocked === 'true'
            })).filter(m => m.name);
        }

        // Alert thresholds — #284: רק אם הטאב נפתח בסשן הזה (אחרת הרשימה ב-DOM ריקה
        // והייתה מוחקת את כל הכללים השמורים).
        if (this._alertsTabRendered) {
        const alertRows = this.container.querySelectorAll('[data-ts-alert-idx]');
        this.settings.alertThresholds = Array.from(alertRows).map(row => ({
            id:        row.dataset.tsAlertId || ('at_' + Date.now() + Math.random()),
            skillId:   row.querySelector('.ts-alert-skill')?.value || 's1',
            threshold: parseInt(row.querySelector('.ts-alert-thresh')?.value || '70', 10),
            direction: row.querySelector('.ts-alert-dir')?.value || 'below',
            severity:  row.querySelector('.ts-alert-sev')?.value || 'warning',
            message:   row.querySelector('.ts-alert-msg')?.value.trim() || ''
        }));

        // #284: סף בטיחותי-קריטי + טקסטים של תובנות קבועות
        const _rules = { ...(this.settings.insightRules || {}) };
        const _numOrNull = id => {
            const el = this.$(id); if (!el) return null;
            const raw = String(el.value || '').trim(); if (raw === '') return null;
            const n = parseFloat(raw); return Number.isFinite(n) ? n : null;
        };
        _rules.critOrangeBelow = _numOrNull('ts-crit-orange');
        _rules.critRedBelow    = _numOrNull('ts-crit-red');
        if (_rules.critOrangeBelow !== null && _rules.critRedBelow !== null && _rules.critRedBelow > _rules.critOrangeBelow) {
            _rules.critRedBelow = _rules.critOrangeBelow;
            try { showToast('סף אדום בטיחותי לא יכול להיות גבוה מהכתום — הושווה אליו', 'warning'); } catch(e) {}
        }
        const _texts = {};
        this.container.querySelectorAll('[data-ts-ins-text]').forEach(ta => {
            const val = String(ta.value || '').trim();
            if (val) _texts[ta.dataset.tsInsText] = val;
        });
        _rules.texts = _texts;
        this.settings.insightRules = _rules;
        }

        // Load limits
        const loadRows = this.container.querySelectorAll('[data-ts-load-level]');
        if (loadRows.length) {
            this.settings.loadLimits = Array.from(loadRows).map(row => ({
                level:           parseInt(row.dataset.tsLoadLevel, 10),
                name:            row.querySelector('.ts-load-name')?.value.trim() || '',
                minAvg:          parseInt(row.querySelector('.ts-load-min')?.value || '0', 10),
                maxLessonsPerDay:parseInt(row.querySelector('.ts-load-max')?.value || '1', 10)
            }));
        }

        // Signature
        const sigChk = this.$('ts-sig-required');
        if (sigChk) this.settings.requireSignature = sigChk.checked;

        // 2026-09-23, #252: דירוג מיומנויות חובה — ר' saveLesson()/submitUnifiedReport()
        const skillReqChk = this.$('ts-skill-rating-required');
        if (skillReqChk) this.settings.requireSkillRating = skillReqChk.checked;

        // 2026-08-31, לפי בקשת לביא: הצגת/הסתרת עמודת "הערות" ב"יומן שיעורים מלא"
        // (תיק חניך) עבור מדריכים — ברירת מחדל מוסתר. ר' גם applyLessonNotesVisibility().
        const _notesChk = this.$('ts-lesson-notes-visible');
        if (_notesChk) this.settings.showLessonNotesToInstructors = _notesChk.checked;

        // Mentor see practical toggle
        const _mspChk = this.$('ts-mentor-see-practical');
        if (_mspChk !== null && _mspChk !== undefined) {
            this.settings.mentorSeePractical = _mspChk.checked;
        }

        // Milestones mode
        const _ms = this.settings.milestones || {};
        ['test10','test30','test50','testOrbus'].forEach(k => {
            const sel = this.$('ts-m-' + k);
            if (sel) _ms[k] = sel.value;
        });
        this.settings.milestones = _ms;

        // Milestone thresholds (Task 4)
        const _mth = this.settings.milestoneThresholds || {};
        const _getNum = (id, def) => { const el = this.$(id); return el ? (parseInt(el.value, 10) || def) : def; };
        _mth.test10            = _getNum('ts-m-test10-val',           10);
        _mth.test30            = _getNum('ts-m-test30-val',           30);
        _mth.test50            = _getNum('ts-m-test50-val',           50);
        _mth['chinuch-orbus']   = _getNum('ts-m-chinuch-orbus-val',    7);
        this.settings.milestoneThresholds = _mth;
    },

    openSettings() {
        if (!this.settings) this.settings = this._defaultSettings();
        const overlay = this.$('ts-settings-overlay');
        if (!overlay) return;
        // #303: החלון יושב בתוך "תיקים"; מהדשבורד עוברים זמנית כדי שיוצג
        const files = document.getElementById('trainee-files-wrap');
        this._settingsReturnToDash = !!(files && files.style.display === 'none');
        if (this._settingsReturnToDash && typeof _setTraineeSubView === 'function') _setTraineeSubView('files');
        overlay.classList.add('open');
        this._alertsTabRendered = false; // #284
        this.switchSettingsTab('skills');
        this._applyLessonContentPermissions();
    },

    closeSettings() {
        const overlay = this.$('ts-settings-overlay');
        if (overlay) overlay.classList.remove('open');
        if (this._settingsReturnToDash && typeof _setTraineeSubView === 'function') _setTraineeSubView('dash');
        this._settingsReturnToDash = false;
    },

    // ═══════════════════════════════════════════════════════════
    // LESSON CONTENT — Sprint 3: Admin UI + render methods
    // ═══════════════════════════════════════════════════════════

    // 2026-08-23, לפי בקשת לביא: תוכנית ההכשרה הרשמית של סיטאדיס (50 שיעורים,
    // מחולקת ל-3 שלבים: תחזוקה/תפעול/נוסעים) — משמשת כעת ככותרת/תווית לכל שיעור
    // בטאב "דגשי ביצוע", במקום התווית הגנרית "#N" בלבד. תוכן שכבר הוזן ע"י
    // לביא נשמר ומוצג כרגיל לפי מספר השיעור — רק התווית מעל תיבת הטקסט משתנה.
    // אורבוס וחניכה ימשיכו להציג "#N" בלבד עד שתסופק תוכנית מקבילה עבורם.
    SITADIS_LESSON_TOPICS: {
        1: { cat: 'תחזוקה', title: 'החניך יתפעל את ארון החשמל' },
        2: { cat: 'תחזוקה', title: 'החניך יתפעל את שולחן העבודה' },
        3: { cat: 'תחזוקה', title: 'החניך יתפעל את מערכת ה HMI' },
        4: { cat: 'תחזוקה', title: 'החניך יתפעל את מערכת ה AVLS' },
        5: { cat: 'תחזוקה', title: 'החניך יתמצא בדיפו' },
        6: { cat: 'תחזוקה', title: 'החניך יאיץ יאט ויבלום את הרכבת' },
        7: { cat: 'תחזוקה', title: 'החניך יציית לאיתותים (סימון יד) תמרורי ורמזורי הדיפו' },
        8: { cat: 'תחזוקה', title: 'החניך ינהג על פי העקרונות' },
        9: { cat: 'תחזוקה', title: 'החניך יפעל על פי שמונה פעולות החירום', critical: true },
        10: { cat: 'תחזוקה', title: 'החניך יתייחס לשינוים בדיפו' },
        11: { cat: 'תפעול', title: 'החניך יתאר את מבנה הקרון' },
        12: { cat: 'תפעול', title: 'החניך יבצע הכנת רכבת' },
        13: { cat: 'תפעול', title: 'החניך יתפעל את דלתות הרכבת' },
        14: { cat: 'תפעול', title: 'החניך ינהג על פי מערכת התמרון' },
        15: { cat: 'תפעול', title: 'החניך יתאר את מבנה הקו' },
        16: { cat: 'תפעול', title: 'החניך יזהה את אזורי המפלגים והכיס' },
        17: { cat: 'תפעול', title: 'החניך יתנהל באזורי הפיקוד הבאים: דיפו, גבעה, ח"א והרצל' },
        18: { cat: 'תפעול', title: 'החניך ינהג על פי המהירויות הקבועות בקו' },
        19: { cat: 'תפעול', title: 'החניך יתקשר עם חדר הבקרה' },
        20: { cat: 'תפעול', title: 'החניך ינהג בקו' },
        21: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל מכשול בקו', critical: true },
        22: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל שריפה', critical: true },
        23: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל שימוט', critical: true },
        24: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל כניסה לצומת במצב מונמך', critical: true },
        25: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל חלון שבור', critical: true },
        26: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל פגיעה ברכב או הולך רגל כולל מילוי טופס מתאים', critical: true },
        27: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל מפגש רכבות', critical: true },
        28: { cat: 'תפעול', title: 'החניך יפעל על פי נוהל ניתוק בקו', critical: true },
        29: { cat: 'תפעול', title: 'החניך יתפעל תקלות בלמים' },
        30: { cat: 'תפעול', title: 'החניך יבצע החלפת מסילות' },
        31: { cat: 'נוסעים', title: 'החניך ינהג במתינות ובהתחשב בנוסעים' },
        32: { cat: 'נוסעים', title: 'החניך ינהג בהתאם לזמנים בקו' },
        33: { cat: 'נוסעים', title: 'החניך יכנס לתחנה' },
        34: { cat: 'נוסעים', title: 'החניך יבצע עצירה מלאה בקו תחנה' },
        35: { cat: 'נוסעים', title: 'החניך יצא מתחנה' },
        36: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל פינוי מבוקר', critical: true },
        37: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל פינוי חירום', critical: true },
        38: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל נוסע במצוקה', critical: true },
        39: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל הפרעה ברכבת', critical: true },
        40: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל הפעלת ידית חירום', critical: true },
        41: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל צפיפות בתחנה', critical: true },
        42: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל אי עצירה בקו תחנה', critical: true },
        43: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל פתיחת דלתות בצד שגוי', critical: true },
        44: { cat: 'נוסעים', title: 'החניך יתפעל תקלות בלמים (יבצע בידוד בלם) כולל גרירה דחיפה' },
        45: { cat: 'נוסעים', title: 'החניך יתפעל תקלות דלתות' },
        46: { cat: 'נוסעים', title: 'החניך יכרוז על פי נהלים' },
        47: { cat: 'נוסעים', title: 'החניך יתפעל אירוע חירום כללי מול חדר הבקרה' },
        48: { cat: 'נוסעים', title: 'החניך ינהג על פי העקרונות' },
        49: { cat: 'נוסעים', title: 'החניך יפעל על פי נוהל נהג במצוקה' },
        50: { cat: 'נוסעים', title: 'החניך יצפה את הסכנות בקו' }
    },

    // 2026-08-23, לפי בקשת לביא: תוכנית ההכשרה של אורבוס (7 שיעורים). ללא חלוקה
    // לקטגוריות/צבעים — רק רשימת מספר שיעור + נושא, בדיוק כמו סיטאדיס.
    ORBUS_LESSON_TOPICS: {
        1: { title: 'החניך יתפעל את ארון החשמל' },
        2: { title: 'החניך יתפעל את שולחן העבודה' },
        3: { title: 'החניך יתפעל את מערכת ה HMI' },
        4: { title: 'החניך יתפעל את מערכת ה AVLS' },
        5: { title: 'החניך יאיץ יאט ויבלום את הרכבת' },
        6: { title: 'החניך יתאר את מבנה הקרון' },
        7: { title: 'החניך יתפעל את דלתות הרכבת' }
    },

    // 2026-08-23, לפי בקשת לביא: תוכנית ההכשרה של שלב חניכה (50 שיעורים). הוסרו
    // הסיומות "(מ55)" וכו' מהמקור (מספור פנימי לא רלוונטי לתצוגה) — פרטים בסוגריים
    // שאינם מהתבנית הזו (כמו "(log off)" או "(חסכון אנרגטי)") נשמרו כפי שהם.
    // ללא חלוקה לקטגוריות/צבעים, כמו אורבוס.
    CHINUCH_LESSON_TOPICS: {
        1: { title: 'הנהג יבצע הכנת רכבת מסחרית' },
        2: { title: 'הנהג יצא על פי סידור מהדיפו וח"א' },
        3: { title: 'הנהג ינהג על פי סידור נסיעה' },
        4: { title: 'הנהג יבצע נסיעה ריקה' },
        5: { title: 'הנהג יכנס לתחנה' },
        6: { title: 'הנהג יעצור בקו תחנה' },
        7: { title: 'הנהג יבצע פתיחת דלתות' },
        8: { title: 'הנהג יקבל ויפנה נוסעים בתחנה' },
        9: { title: 'הנהג יבצע מיקום מחדש (log off)' },
        10: { title: 'הנהג ינהג בתנאי עומס דרך ונוסעים' },
        11: { title: 'הנהג יעמוד בזמנים' },
        12: { title: 'הנהג יתקשר עם הנוסעים בקו' },
        13: { title: 'הנהג יבצע שטיפת רכבת' },
        14: { title: 'הנהג יפעל על פי נוהל תקשורת' },
        15: { title: 'הנהג יכרוז על פי ההנחיות' },
        16: { title: 'הנהג יבצע הכנת רכבת מסחרית (כולל פתיחת ציר)' },
        17: { title: 'הנהג ינהג בהתאם לעקרונות הנהיגה החסכונית וההדרגתית (חסכון אנרגטי)' },
        18: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        19: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        20: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        21: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        22: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        23: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        24: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        25: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        26: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        27: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        28: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        29: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        30: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        31: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        32: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        33: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        34: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        35: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        36: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        37: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        38: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        39: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        40: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        41: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        42: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        43: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        44: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        45: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        46: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        47: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        48: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        49: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' },
        50: { title: 'הנהג יתפעל את הרכבת על פי הנהלים וההנחיות' }
    },

    _tsHighlightType: 'sitadis',

    // Called automatically by switchSettingsTab via _renderTab_highlights pattern
    _renderTab_highlights() {
        this.renderLessonContentPanel();
    },

    renderLessonContentPanel() {
        const list = this.$('ts-highlights-list');
        if (!list) return;
        const type  = this._tsHighlightType || 'sitadis';
        const count = type === 'orbus' ? 7 : 50;
        const data  = this.lessonContent?.[type] || {};
        // Fix (2026-08-23, per Lavi): אורבוס מקבל עכשיו רשימת נושאים תואמת, בלי
        // חלוקה לצבעים (הוא לא מחולק לשלבים כמו סיטאדיס).
        const topics = type === 'sitadis' ? this.SITADIS_LESSON_TOPICS
                     : type === 'orbus'   ? this.ORBUS_LESSON_TOPICS
                     : type === 'chinuch' ? this.CHINUCH_LESSON_TOPICS
                     : null;
        // אותם צבעי ירוק/כתום/כחול המשמשים לשלבי תחזוקה/תפעול/נוסעים בפס ההתקדמות
        // של החניך, כדי ששתי התצוגות יתאמו חזותית (רלוונטי לסיטאדיס בלבד).
        const CAT_COLORS = { 'תחזוקה': '#27ae60', 'תפעול': '#f39c12', 'נוסעים': '#3498db' };
        let html = '';
        let _lastCat = null;
        for (let n = 1; n <= count; n++) {
            const val = data[n] || '';
            const topic = topics ? topics[n] : null;
            const catColor = (topic && topic.cat) ? (CAT_COLORS[topic.cat] || '#888') : '#888';
            // כותרת קטגוריה (תחזוקה/תפעול/נוסעים) כשהיא משתנה — רק לסיטאדיס, שיש לו קטגוריות.
            if (topic && topic.cat && topic.cat !== _lastCat) {
                _lastCat = topic.cat;
                html += '<div style="flex-shrink:0;margin:' + (n === 1 ? '0' : '18px') + ' 0 6px;padding:5px 10px;background:' + catColor + '1a;border-right:4px solid ' + catColor + ';border-radius:6px;font-size:12px;font-weight:bold;color:' + catColor + ';">' + _esc(_lastCat) + '</div>';
            }
            // רשימה מכווצת (accordion) — לחיצה על השורה פותחת/סוגרת את דגשי הביצוע שלה.
            const label = topic ? ('#' + n + ' — ' + _esc(topic.title)) : ('שיעור ' + n);
            const hasContent = !!val.trim();
            const rowBorder = topic ? catColor : '#ddd';
            html += '<div class="ts-hl-row" style="flex-shrink:0;border-right:4px solid ' + rowBorder + ';border-radius:8px;margin-bottom:6px;overflow:hidden;background:white;box-shadow:0 1px 3px rgba(0,0,0,0.06);">'
                  +   '<div onclick="TraineeSystem._toggleHighlightRow(' + n + ')" style="display:flex;align-items:center;justify-content:space-between;padding:9px 12px;cursor:pointer;gap:8px;">'
                  +     '<span style="font-size:13px;color:#2c3e50;font-weight:' + (topic ? '600' : '400') + ';">' + label + '</span>'
                  +     '<span style="display:flex;align-items:center;gap:8px;">'
                  +       (hasContent ? ('<span style="font-size:11px;color:' + catColor + ';">✓ יש תוכן</span>') : '')
                  +       '<span id="ts-hl-arrow-' + n + '" style="font-size:10px;color:#aaa;display:inline-block;transition:transform .15s;">◀</span>'
                  +     '</span>'
                  +   '</div>'
                  +   '<div id="ts-hl-body-' + n + '" style="display:none;padding:0 12px 12px;">'
                  +     '<textarea data-ts-highlight-idx="' + n + '" rows="3" placeholder="דגש לשיעור ' + n + '..." style="width:100%;padding:8px 10px;border:1.5px solid #ddd;border-radius:8px;font-size:13px;direction:rtl;resize:vertical;">' + _esc(val) + '</textarea>'
                  +   '</div>'
                  + '</div>';
        }
        list.innerHTML = html;
        this.container.querySelectorAll('.ts-hl-type-btn').forEach(b => {
            const active = b.dataset.hlType === type;
            b.classList.toggle('active', active);
            b.style.background   = active ? '#eaf4fd' : 'white';
            b.style.color        = active ? '#2980b9' : '#888';
            b.style.borderColor  = active ? '#3498db' : '#ddd';
        });
        this._applyLessonContentPermissions();
    },

    _toggleHighlightRow(n) {
        const body  = this.$('ts-hl-body-' + n);
        const arrow = this.$('ts-hl-arrow-' + n);
        if (!body) return;
        const open = body.style.display !== 'none';
        body.style.display = open ? 'none' : 'block';
        if (arrow) arrow.style.transform = open ? '' : 'rotate(-90deg)';
    },

    _applyLessonContentPermissions() {
        const admin = this._isLessonContentAdmin();
        const saveBtn = this.$('lc-save-btn');
        if (saveBtn) saveBtn.style.display = admin ? '' : 'none';
        const textareas = this.container.querySelectorAll('[data-ts-highlight-idx]');
        textareas.forEach(t => {
            t.readOnly = !admin;
            t.style.background = admin ? 'white' : '#f5f5f5';
        });
        // Show/hide tab button itself
        const tabBtn = this.$('ts-tab-highlights-btn');
        if (tabBtn) tabBtn.style.display = admin ? '' : 'none';
    },

    _collectLessonContentFromUI() {
        const rows = this.container.querySelectorAll('[data-ts-highlight-idx]');
        if (!rows.length) return;
        const type = this._tsHighlightType || 'sitadis';
        const data = {};
        rows.forEach(t => {
            const n = t.dataset.tsHighlightIdx;
            const v = t.value.trim();
            if (v) data[n] = v;
        });
        if (!this.lessonContent) this.lessonContent = { sitadis: {}, orbus: {}, chinuch: {} };
        this.lessonContent[type] = data;
    },

    // ═══════════════════════════════════════════════════════════
    // LESSON CONTENT — Sprint 4: Firebase write path
    // ═══════════════════════════════════════════════════════════

    async saveLessonContent() {
        if (!this._isLessonContentAdmin()) {
            console.warn('[lessonContent] save blocked — not admin');
            return;
        }
        this._collectLessonContentFromUI();
        const type  = this._tsHighlightType || 'sitadis';
        const data  = this.lessonContent?.[type] || {};
        const count = type === 'orbus' ? 7 : 50;   // sitadis=50, chinuch=50, orbus=7

        // localStorage — always (demo backup + offline fallback)
        try { localStorage.setItem('v100_lesson_content', JSON.stringify(this.lessonContent)); } catch(e) {}

        if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            console.log('[lessonContent] demo mode — skipped Firebase write');
        } else {
            // Granular update(): only write keys for this type — never touch the other branch
            const updates = {};
            for (let n = 1; n <= count; n++) {
                updates[`lessonContent/${type}/${n}`] = data[n] || null; // null = delete empty key
            }
            try {
                await firebase.database().ref().update(updates);
                console.log('[lessonContent] Firebase update() OK —', Object.keys(updates).length, 'keys, type=', type);
                this._lcDirty = false; // unsaved draft cleared — live listener may re-render again
            } catch(e) {
                console.warn('[lessonContent] Firebase update failed:', e);
                showToast('\u26a0\ufe0f \u05e9\u05d9\u05e0\u05d5\u05d9 \u05dc\u05d0 \u05e0\u05e9\u05de\u05e8 \u05dc-Firebase \u2014 \u05d1\u05d3\u05d5\u05e7 \u05d7\u05d9\u05d1\u05d5\u05e8', 'error');
                return; // don't show success msg on failure
            }
        }

        const msg = this.$('lc-saved-msg');
        if (msg) { msg.style.display = 'inline'; setTimeout(() => msg.style.display = 'none', 2500); }
        showToast('\u2705 \u05d3\u05d2\u05e9\u05d9 \u05d4\u05d1\u05d9\u05e6\u05d5\u05e2 \u05e0\u05e9\u05de\u05e8\u05d5', 'success');
        // Fix #97: refresh has-content markers immediately -- in demo mode there's no
        // Firebase listener to catch this, and even live this avoids waiting on the round-trip.
        try { this.buildCourseTicks(); } catch(e) {}
    },

    switchSettingsTab(tab) {
        if (!this.container) return;
        this.container.querySelectorAll('.ts-stab').forEach(b => b.classList.toggle('active', b.dataset.tsTab === tab));
        this.container.querySelectorAll('.ts-spanel').forEach(p => p.classList.remove('active'));
        const panel = this.$('ts-panel-' + tab);
        if (panel) { panel.classList.add('active'); this['_renderTab_' + tab]?.(); }
    },

    // ── #331: סוגי חניכים (settings_v20/traineeTypes, שיוך ב-t.typeId) ──
    _traineeTypes() {
        const list = this.settings && this.settings.traineeTypes;
        return list ? Object.values(list).filter(x => x && x.id) : [];
    },
    _renderTab_types() {
        const root = this.$('ts-types-root');
        if (!root || !this.settings) return;
        const list = this._traineeTypes();
        const all = this._trackAllTrainees();
        const btn = 'width:auto;margin:0;padding:5px 10px;background:#fff;border:1.5px solid #b5d4f4;border-radius:8px;cursor:pointer;font-size:12px;font-family:inherit;';
        root.innerHTML = list.map(x => '<div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">'
                + '<input type="text" data-type-name="' + _esc(x.id) + '" value="' + _esc(x.name) + '" style="flex:1;margin:0;padding:6px 10px;">'
                + '<span style="font-size:11px;color:#888;white-space:nowrap;">' + all.filter(t => t.typeId === x.id).length + ' חניכים</span>'
                + '<button type="button" data-type-del="' + _esc(x.id) + '" title="מחיקת סוג" style="' + btn + '">🗑</button></div>').join('')
            + (list.length ? '' : '<div style="font-size:12px;color:#aaa;margin-bottom:8px;">עדיין לא הוגדרו סוגים</div>')
            + '<div style="display:flex;gap:8px;margin-top:10px;"><input type="text" id="ts-type-new" placeholder="שם סוג חדש" style="flex:1;margin:0;padding:6px 10px;">'
            + '<button type="button" data-type-add="1" style="' + btn + '">+ הוסף</button></div>';
        const save = async next => {
            if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
            this.settings.traineeTypes = next;
            await this._trackWrite('traineeTypes', next.length ? next : null);
            this._renderTab_types();
            this._trackAfterChange();
        };
        const taken = (name, id) => list.some(x => x.id !== id && x.name === name);
        const add = () => {
            const name = root.querySelector('#ts-type-new').value.trim();
            if (!name) return;
            if (taken(name)) { showToast('סוג בשם הזה כבר קיים', 'warning'); return; }
            save(list.concat({ id: 'ty' + Date.now(), name }));
        };
        root.querySelector('[data-type-add]').onclick = add;
        root.querySelector('#ts-type-new').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
        root.querySelectorAll('[data-type-name]').forEach(inp => inp.onchange = () => {
            const id = inp.dataset.typeName, name = inp.value.trim();
            if (!name || taken(name, id)) { showToast(name ? 'סוג בשם הזה כבר קיים' : 'שם הסוג לא יכול להיות ריק', 'warning'); this._renderTab_types(); return; }
            save(list.map(x => x.id === id ? { id, name } : x));
        });
        root.querySelectorAll('[data-type-del]').forEach(b => b.onclick = () => {
            const x = list.find(y => y.id === b.dataset.typeDel);
            const n = all.filter(t => t.typeId === x.id).length;
            if (!confirm(`למחוק את הסוג "${x.name}"?` + (n ? `\n${n} חניכים יוצגו "ללא סוג".` : ''))) return;
            save(list.filter(y => y.id !== x.id));
        });
    },

    // כתיבה ממוקדת לשדה הסוג של החניך בלבד
    setTraineeType(traineeId, typeId) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const t = this.trainees.find(x => String(x.id) === String(traineeId));
        const course = this.courses.find(c => c.id === this.currentCourseId);
        if (!t || !course) return;
        const copy = (course.trainees || []).find(x => String(x.id) === String(traineeId));
        [t, copy].forEach(o => { if (!o) return; if (typeId) o.typeId = typeId; else delete o.typeId; });
        window._traineeSummaryCache = null;
        if (!(typeof _isDemoMode === 'function' && _isDemoMode())) {
            try { localStorage.setItem('trainee_courses', JSON.stringify(this.courses.filter(c => !c._temp))); } catch(e) {}
            if (this.coursesRef) this.coursesRef.child(course.id).child('trainees').child(this._fbKey(t.id)).child('typeId').set(typeId || null).catch(err => {
                console.warn('setTraineeType:', err);
                showToast('⚠️ הסוג לא נשמר בשרת', 'warning');
            });
        } else this.persist();
        try { if (typeof tsdLoadTrainees === 'function') tsdLoadTrainees(true); } catch(e) {}
        try { if (typeof _renderTraineeSummaryPanel === 'function') _renderTraineeSummaryPanel(); } catch(e) {}
    },

    // ── 2026-11-12, מסלולים ספרינט 5: מסך עריכת מסלולים (מוקאפ 1) ─────────────
    // כל המסלולים ניתנים לעריכה (גם המובנים — נשמרים כדריסה ב-settings.tracks/{id}).
    // מספרי השיעורים של מסלול ברירת המחדל מוגדרים כאן בלבד (השדות במסך אבני דרך
    // הוסתרו). עריכת מסלול חלה על כל החניכים המשויכים אליו — עם אזהרה לפני שמירה.
    // ברירת מחדל ברמת קורס: settings.courseTracks/{courseId}.
    _trackAllTrainees() {
        const seen = new Set(), out = [];
        const add = arr => (arr || []).forEach(x => {
            if (!x) return; // #285: כולל חניכים עם סטטוס סופי
            const k = String(x.id); if (seen.has(k)) return; seen.add(k); out.push(x);
        });
        add(this.trainees);
        (this.courses || []).forEach(c => add((c.trainees || []).map(x => Object.assign({ courseId: c.id }, x))));
        return out;
    },
    _trackUsage(id) {
        const all = this._trackAllTrainees();
        const assigned = all.filter(x => x.trackId === id).length;
        const ct = (this.settings && this.settings.courseTracks) || {};
        const courses = Object.keys(ct).filter(k => ct[k] === id).length;
        const viaDefault = all.filter(x => !x.trackId && _getTrack(x).id === id).length;
        return { assigned, courses, viaDefault };
    },
    async _trackWrite(path, value) {
        // כתיבה ממוקדת לצומת הבודד (לא set על כל ההגדרות).
        if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            try { localStorage.setItem('trainee_settings', JSON.stringify(this.settings)); } catch(e) {}
            return true;
        }
        if (!this.settingsRef) return false;
        try {
            if (value === null) await this.settingsRef.child(path).remove();
            else await this.settingsRef.child(path).set(value);
            try { localStorage.setItem('trainee_settings', JSON.stringify(this.settings)); } catch(e) {}
            return true;
        } catch(e) {
            console.warn('tracks write:', e);
            showToast('⚠️ השמירה נכשלה (ר׳ קונסול)', 'warning');
            return false;
        }
    },
    _trackAfterChange() {
        window._traineeSummaryCache = null;
        try { this.renderList(); } catch(e) {}
        try { if (this.currentId) { this.renderDetail(); this.updateInMissionSelect(); } } catch(e) {}
        try { if (typeof _renderTraineeSummaryPanel === 'function') _renderTraineeSummaryPanel(); } catch(e) {}
    },
    _renderTab_tracks(editId) {
        const root = this.$('ts-tracks-root');
        if (!root || !this.settings) return;
        const list = _trackList();
        const VEH = [['sitadis', 'סיטאדיס'], ['orbus', 'אורבוס']];
        const card = (tr) => {
            const u = this._trackUsage(tr.id);
            const usage = tr.isDefault
                ? 'ברירת מחדל · לא ניתן למחיקה' + (u.viaDefault ? ' · ללא שיוך · ' + u.viaDefault : '') + (u.assigned ? ' · משויכים · ' + u.assigned : '')
                : 'משויכים · ' + u.assigned + (u.courses ? ' · ברירת מחדל ב-' + u.courses + ' קורסים' : '');
            const canDel = !tr.isDefault && !u.assigned && !u.courses;
            return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;background:' + (editId === tr.id ? '#eef5ff' : '#f8faff') + ';border:1.5px solid ' + (editId === tr.id ? '#4a7fd6' : '#c5d8f0') + ';border-radius:10px;padding:10px 14px;">'
                + '<div><div style="font-size:14px;font-weight:bold;color:#1a2a3a;">' + _esc(_trackName(tr)) + '</div>'
                + '<div style="font-size:11px;color:#888;margin-top:2px;">' + (tr.chinuch === false ? 'ללא חניכה' : 'כולל חניכה') + ' · ' + usage + '</div></div>'
                + '<div style="display:flex;gap:6px;">'
                + '<button type="button" data-trk-edit="' + _esc(tr.id) + '" style="width:auto;margin:0;padding:5px 12px;background:#fff;border:1.5px solid #b5d4f4;border-radius:8px;cursor:pointer;font-size:12px;font-family:inherit;">✏️ עריכה</button>'
                + (canDel ? '<button type="button" data-trk-del="' + _esc(tr.id) + '" style="width:auto;margin:0;padding:5px 10px;background:#fff;border:1.5px solid #f1b0a8;color:#c0392b;border-radius:8px;cursor:pointer;font-size:12px;font-family:inherit;">🗑</button>' : '')
                + '</div></div>';
        };
        let html = '<div style="display:flex;flex-direction:column;gap:8px;">' + list.map(card).join('') + '</div>'
            + '<button type="button" data-trk-new="1" style="width:auto;margin:10px 0 0;padding:6px 14px;background:#2c5282;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:bold;font-family:inherit;">+ מסלול חדש</button>'
            + '<div id="ts-trk-form" style="margin-top:14px;"></div>';
        // ברירת מחדל לפי קורס
        const courses = (this.courses || []).filter(c => c && c.status !== 'archived');
        if (courses.length) {
            const ct = this.settings.courseTracks || {};
            const glob = list.find(x => x.isDefault) || _trackDefault();
            html += '<h4 style="margin:22px 0 6px;font-size:14px;color:#1a2a3a;">ברירת מחדל לפי קורס</h4>'
                + '<p style="font-size:11.5px;color:#888;margin:0 0 8px;">חניך בלי שיוך אישי מקבל את המסלול של הקורס שלו.</p>'
                + '<div style="display:flex;flex-direction:column;gap:6px;">'
                + courses.map(c => {
                    const cur = ct[String(c.id)] && _trackById(ct[String(c.id)]) ? ct[String(c.id)] : '';
                    return '<div style="display:flex;align-items:center;gap:10px;"><span style="min-width:160px;font-size:13px;">' + _esc(c.name || String(c.id)) + '</span>'
                        + '<select data-trk-course="' + _esc(String(c.id)) + '" style="padding:6px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;">'
                        + '<option value="">ברירת המחדל הכללית · ' + _esc(_trackName(glob)) + '</option>'
                        + list.filter(x => !x.isDefault).map(x => '<option value="' + _esc(x.id) + '"' + (x.id === cur ? ' selected' : '') + '>' + _esc(_trackName(x)) + '</option>').join('')
                        + '</select></div>';
                }).join('') + '</div>';
        }
        root.innerHTML = html;
        root.querySelectorAll('[data-trk-edit]').forEach(b => b.onclick = () => this._renderTab_tracks(b.dataset.trkEdit));
        root.querySelector('[data-trk-new]').onclick = () => this._renderTab_tracks('__new__');
        root.querySelectorAll('[data-trk-del]').forEach(b => b.onclick = async () => {
            const tr = _trackById(b.dataset.trkDel); if (!tr) return;
            if (!confirm('למחוק את המסלול "' + _trackName(tr) + '"?')) return;
            if (!this.settings.tracks) this.settings.tracks = {};
            if (_trackBuiltins().some(x => x.id === tr.id)) {
                // מסלול מובנה — "מחיקה" = סימון כמחוק (אחרת היה חוזר מהקוד).
                this.settings.tracks[tr.id] = Object.assign({}, tr, { deleted: true });
                await this._trackWrite('tracks/' + tr.id, JSON.parse(JSON.stringify(this.settings.tracks[tr.id])));
            } else {
                delete this.settings.tracks[tr.id];
                await this._trackWrite('tracks/' + tr.id, null);
            }
            this._renderTab_tracks(); this._trackAfterChange();
        });
        root.querySelectorAll('[data-trk-course]').forEach(sel => sel.onchange = async () => {
            if (!this.settings.courseTracks) this.settings.courseTracks = {};
            const cid = sel.dataset.trkCourse;
            if (sel.value) this.settings.courseTracks[cid] = sel.value; else delete this.settings.courseTracks[cid];
            await this._trackWrite('courseTracks/' + cid, sel.value || null);
            this._trackAfterChange();
            showToast('ברירת המחדל של הקורס עודכנה', 'success');
        });
        if (editId) this._renderTrackForm(editId === '__new__' ? null : _trackById(editId), VEH);
    },
    _renderTrackForm(tr, VEH) {
        const box = this.$('ts-trk-form');
        if (!box) return;
        const isNew = !tr;
        const main = tr ? (tr.stages || []).find(s => s && s.role === 'main') : null;
        const conv = tr ? (tr.stages || []).find(s => s && s.role === 'conv') : null;
        const mainN = tr ? _trackStageTarget({ trackId: tr.id, courseId: '__none__' }, 'main') : 50;
        const convN = conv ? (parseInt(conv.lessons, 10) > 0 ? parseInt(conv.lessons, 10) : _getMilestoneThreshold('chinuch-orbus', 7)) : 7;
        const vehSel = (id, cur) => '<select id="' + id + '" style="padding:6px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;">'
            + VEH.map(v => '<option value="' + v[0] + '"' + (v[0] === cur ? ' selected' : '') + '>' + v[1] + '</option>').join('') + '</select>';
        const num = (id, val) => '<input type="number" id="' + id + '" min="1" max="200" value="' + val + '" style="width:64px;padding:5px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;text-align:center;">';
        const row = (n, title, sub, body) => '<div style="display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid #eef1f5;">'
            + '<span style="min-width:22px;height:22px;border-radius:50%;background:#2c5282;color:#fff;font-size:12px;display:flex;align-items:center;justify-content:center;">' + n + '</span>'
            + '<div style="flex:1;"><div style="font-size:13.5px;font-weight:bold;color:#1a2a3a;">' + title + '</div>'
            + '<div style="font-size:11px;color:#888;margin:2px 0 6px;">' + sub + '</div>' + body + '</div></div>';
        box.innerHTML = '<div style="border:1.5px solid #4a7fd6;border-radius:12px;padding:14px 16px;background:#fff;">'
            + '<div style="font-size:11px;color:#888;">שם המסלול · נוצר אוטומטית</div>'
            + '<div id="ts-trk-name" style="font-size:16px;font-weight:bold;color:#1a2a3a;margin-bottom:6px;"></div>'
            + row(1, 'הכשרה לנהג', 'חובה · טסט 10 · טסט 30 · טסט סיום · תחזוקה / תפעול / נוסעים',
                '<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><label style="font-size:12px;color:#555;">רכב</label>' + vehSel('ts-trk-mv', main ? main.vehicle : 'orbus')
                + '<label style="font-size:12px;color:#555;">מספר שיעורים</label>' + num('ts-trk-mn', mainN) + '</div>')
            + row(2, 'הסבה לנייד', 'אופציונלי · טסט סיום',
                '<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;margin-bottom:6px;"><input type="checkbox" id="ts-trk-ch-conv" style="width:auto;margin:0;"' + (conv || isNew ? ' checked' : '') + '> כלול במסלול</label>'
                + '<div id="ts-trk-conv-box" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;"><label style="font-size:12px;color:#555;">רכב</label>' + vehSel('ts-trk-cv', conv ? conv.vehicle : 'sitadis')
                + '<label style="font-size:12px;color:#555;">מספר שיעורים</label>' + num('ts-trk-cn', convN) + '</div>')
            + row(3, 'חניכה', 'נפתחת אחרי טסט הסיום של השלב האחרון',
                '<label style="display:flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;"><input type="checkbox" id="ts-trk-ch-chin" style="width:auto;margin:0;"' + (!tr || tr.chinuch !== false ? ' checked' : '') + '> כלול במסלול</label>')
            + '<div id="ts-trk-warn" style="font-size:12px;margin-top:8px;"></div>'
            + '<div style="display:flex;gap:8px;margin-top:12px;">'
            + '<button type="button" id="ts-trk-save" style="width:auto;margin:0;padding:7px 18px;background:#2c5282;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:bold;font-family:inherit;">שמור מסלול</button>'
            + '<button type="button" id="ts-trk-cancel" style="width:auto;margin:0;padding:7px 18px;background:#edf2f7;color:#4a5568;border:none;border-radius:8px;cursor:pointer;font-family:inherit;">ביטול</button>'
            + '</div></div>';
        const $ = id => this.$(id);
        const read = () => {
            const stages = [{ role: 'main', vehicle: $('ts-trk-mv').value, lessons: parseInt($('ts-trk-mn').value, 10) || 0 }];
            if ($('ts-trk-ch-conv').checked) stages.push({ role: 'conv', vehicle: $('ts-trk-cv').value, lessons: parseInt($('ts-trk-cn').value, 10) || 0 });
            return { id: tr ? tr.id : 'trk_' + Date.now(), chinuch: $('ts-trk-ch-chin').checked, stages };
        };
        const validate = (cand) => {
            const m = cand.stages[0], c = cand.stages[1];
            if (!(m.lessons >= 1 && m.lessons <= 200)) return 'מספר השיעורים בהכשרה לנהג חייב להיות בין 1 ל-200.';
            if (c && !(c.lessons >= 1 && c.lessons <= 200)) return 'מספר השיעורים בהסבה לנייד חייב להיות בין 1 ל-200.';
            if (c && c.vehicle === m.vehicle) return 'רכב ההסבה חייב להיות שונה מרכב ההכשרה לנהג.';
            const sig = x => _trackBaseName(x) + '|' + (x.chinuch === false ? 0 : 1);
            const dup = _trackList().find(x => x.id !== cand.id && sig(x) === sig(cand));
            if (dup) return 'מסלול זהה כבר קיים: ' + _trackName(dup);
            return '';
        };
        const refresh = () => {
            $('ts-trk-conv-box').style.display = $('ts-trk-ch-conv').checked ? 'flex' : 'none';
            const cand = read();
            $('ts-trk-name').textContent = _trackBaseName(cand) + (cand.chinuch === false ? ' · ללא חניכה' : '');
            const err = validate(cand);
            let w = err ? '<span style="color:#c0392b;">' + _esc(err) + '</span>' : '';
            if (!err && tr) {
                const u = this._trackUsage(tr.id);
                const n = u.assigned + (tr.isDefault ? u.viaDefault : 0) + (u.courses && !tr.isDefault ? 0 : 0);
                if (n) w = '<span style="color:#a6690b;">⚠️ השינוי יחול על ' + n + ' חניכים במסלול הזה' + (u.courses ? ' (וגם על הקורסים שזו ברירת המחדל שלהם)' : '') + '.</span>';
            }
            $('ts-trk-warn').innerHTML = w;
            $('ts-trk-save').disabled = !!err;
            $('ts-trk-save').style.opacity = err ? '0.5' : '1';
        };
        box.querySelectorAll('input,select').forEach(el => { el.oninput = refresh; el.onchange = refresh; });
        refresh();
        $('ts-trk-cancel').onclick = () => this._renderTab_tracks();
        $('ts-trk-save').onclick = async () => {
            const cand = read();
            if (validate(cand)) return;
            const obj = { chinuch: cand.chinuch, stages: cand.stages };
            if (!this.settings.tracks) this.settings.tracks = {};
            this.settings.tracks[cand.id] = obj;
            const ok = await this._trackWrite('tracks/' + cand.id, JSON.parse(JSON.stringify(obj)));
            if (ok) showToast('🛤️ המסלול נשמר: ' + _trackName(_trackById(cand.id)), 'success');
            this._renderTab_tracks();
            this._trackAfterChange();
        };
    },

    _renderTab_skills() {
        const list = this.$('ts-skills-list');
        if (!list || !this.settings) return;
        // 2026-09-23, #252: אותה תבנית fail-safe-להצגה כמו ts-sig-required.
        const reqChk = this.$('ts-skill-rating-required');
        if (reqChk) reqChk.checked = this.settings.requireSkillRating !== false;
        const skills = this.settings.skills || [];
        list.innerHTML = skills.map((sk, i) => `
            <div class="ts-skill-row" data-ts-skill-idx="${i}" data-ts-skill-id="${_esc(sk.id)}" draggable="true">
                <div class="ts-skill-row-top">
                    <span class="ts-drag-handle">☰</span>
                    <input class="ts-skill-name-input" type="text" value="${_esc(sk.name)}" placeholder="שם מיומנות">
                    <button class="ts-skill-del" data-ts-del-skill="${i}" title="מחק">🗑</button>
                </div>
                <div class="ts-skill-desc-label">הסבר למדריך — מה נכלל בדירוג המיומנות (מוצג בריחוף/לחיצה על שם המיומנות):</div>
                <textarea class="ts-skill-desc-input" rows="3" placeholder="לדוגמה: תפעול שולחן עבודה, HMI, AVLS, נהיגה בדיפו...">${_esc(sk.desc||'')}</textarea>
            </div>`).join('');
        this._bindSkillDrag(list);
        list.querySelectorAll('[data-ts-del-skill]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.tsDelSkill, 10);
                if (confirm('למחוק מיומנות זו?\n\nהציונים שכבר נצברו עליה ישמרו ויישארו חלק מהממוצע ההיסטורי של החניכים — הם רק לא יוצגו יותר כמיומנות נפרדת, ולא ניתן יהיה לדרג עליה שיעורים חדשים.')) {
                    // Fix #81: sync any not-yet-saved inline name edits from the OTHER rows
                    // before removing this one -- otherwise re-rendering from the stale
                    // in-memory array would silently discard them (same bug as addSkillRow()).
                    this._syncSkillsFromDOM();
                    // 2026-09-03, לפי בקשת לביא: המיומנות מוסרת מהרשימה הפעילה (לא ניתן
                    // יותר לדרג עליה), אבל ה-id שלה "יוצא לגמלאות" ולא נמחק — נשמר
                    // ב-settings.retiredSkillIds, כדי ש-_lessonMeetsScoreThreshold/
                    // _lessonScoreAvg ימשיכו לזהות ולכלול ציונים היסטוריים שנרשמו
                    // תחתיו בממוצעים (ראה גם _getAllKnownSkillIds). כך מחיקת מיומנות
                    // (ואפילו מחיקת כולן ויצירת מיומנות חדשה יחידה) לא "מאפסת" את
                    // הממוצעים ההיסטוריים של חניכים — היא רק מפסיקה לצבור עליה עוד.
                    const removedId = this.settings.skills[idx]?.id;
                    if (removedId) {
                        if (!Array.isArray(this.settings.retiredSkillIds)) this.settings.retiredSkillIds = [];
                        if (!this.settings.retiredSkillIds.includes(removedId)) this.settings.retiredSkillIds.push(removedId);
                    }
                    this.settings.skills.splice(idx, 1);
                    this._renderTab_skills();
                }
            });
        });
    },

    // Fix #81: read the CURRENT (possibly unsaved) values straight out of the skill-name
    // inputs and write them back into this.settings.skills, keyed by position -- matching
    // exactly how _collectSettingsFromUI() finalizes skills at save time. Call this before
    // ANY action that mutates this.settings.skills and re-renders the list (add/delete/drag
    // reorder) so a re-render never overwrites text the user just typed but hasn't saved yet.
    // 2026-09-03, לפי בקשת לביא: תוקן באג-שורש חמור — ה-id של מיומנות (המפתח
    // שתחתיו נשמר כל ציון היסטורי בכל שיעור, l[sk.id]) חושב לפי **מיקום**
    // ברשימה ('s'+(i+1)). מחיקה/סידור-מחדש של מיומנות שאינה האחרונה גרמה לכל
    // המיומנויות שאחריה "לזוז" מקום ולקבל id חדש — וכל הציונים ההיסטוריים
    // שנשמרו תחת ה-id הישן שויכו בשקט למיומנות הלא-נכונה. עכשיו ה-id נשמר
    // יציב לאורך זמן (נקרא מ-data-ts-skill-id של השורה, בדיוק כמו missionTypes
    // ב-_collectSettingsFromUI) — מוקצה חדש רק לשורה שבאמת חדשה (עוד אין לה id).
    _syncSkillsFromDOM() {
        if (!this.container) return;
        const rows = this.container.querySelectorAll('[data-ts-skill-idx]');
        if (!rows.length) return;
        this.settings.skills = Array.from(rows).map(row => ({
            id: row.dataset.tsSkillId || ('sk_' + Date.now() + Math.random().toString(36).slice(2, 6)),
            name: row.querySelector('.ts-skill-name-input')?.value.trim() || '',
            desc: row.querySelector('.ts-skill-desc-input')?.value.trim() || ''
        }));
    },

    addSkillRow() {
        if (!this.settings) this.settings = this._defaultSettings();
        this._syncSkillsFromDOM();
        this.settings.skills.push({id:'sk_'+Date.now()+Math.random().toString(36).slice(2,6), name:''});
        this._renderTab_skills();
        const inputs = this.container.querySelectorAll('.ts-skill-name-input');
        if (inputs.length) inputs[inputs.length-1].focus();
    },

    _bindSkillDrag(list) {
        let dragging = null;
        list.querySelectorAll('.ts-skill-row').forEach(row => {
            row.addEventListener('dragstart', () => { dragging = row; row.style.opacity = '0.4'; });
            row.addEventListener('dragend',   () => { row.style.opacity = ''; dragging = null; list.querySelectorAll('.ts-skill-row').forEach(r => r.classList.remove('drag-over')); });
            row.addEventListener('dragover',  e => { e.preventDefault(); if (dragging && dragging !== row) row.classList.add('drag-over'); });
            row.addEventListener('dragleave', () => row.classList.remove('drag-over'));
            row.addEventListener('drop', e => {
                e.preventDefault();
                row.classList.remove('drag-over');
                if (!dragging || dragging === row) return;
                const rows = [...list.querySelectorAll('.ts-skill-row')];
                const fromIdx = rows.indexOf(dragging);
                const toIdx   = rows.indexOf(row);
                // Fix #81: same unsaved-edit-loss bug as add/delete -- sync first.
                this._syncSkillsFromDOM();
                const moved = this.settings.skills.splice(fromIdx, 1)[0];
                this.settings.skills.splice(toIdx, 0, moved);
                this._renderTab_skills();
            });
        });
    },

    _renderTab_missions() {
        const list = this.$('ts-missions-list');
        if (!list || !this.settings) return;

        // Ensure 3 required locked types always present
        const REQUIRED = [
            {id:'course', name:'קורס מעשי סיטאדיס',                 locked:true},
            {id:'mt1',   name:'חניכה',                            locked:true},
            {id:'mt2',   name:'כשירות מעשית/ שעות נוספות', locked:true}
        ];
        const cur = this.settings.missionTypes || [];
        REQUIRED.forEach(req => {
            if (!cur.find(m => m.id === req.id)) cur.unshift({...req});
        });
        this.settings.missionTypes = cur;

        const missions = this.settings.missionTypes;
        list.innerHTML = missions.map((m, i) => {
            const isLocked = !!m.locked;
            const lockBtnStyle = `background:none;border:1.5px solid ${isLocked?'#e67e22':'#bbb'};border-radius:6px;cursor:pointer;font-size:13px;padding:2px 7px;width:auto !important;color:${isLocked?'#e67e22':'#888'};`;
            const nameStyle = isLocked
                ? 'flex:1;padding:7px 10px;border:1.5px solid #eee;border-radius:7px;font-size:13px;background:#f5f5f5;direction:rtl;'
                : 'flex:1;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;font-family:inherit;direction:rtl;';
            return `<div class="ts-mission-row" data-ts-mission-idx="${i}" data-ts-mission-id="${m.id}" data-ts-mission-locked="${isLocked}">
                <button data-ts-toggle-lock="${i}" title="${isLocked?'לחץ לפתיחת נעילה':'לחץ לנעילה'}" style="${lockBtnStyle}">${isLocked?'🔒':'🔓'}</button>
                <input class="ts-mission-name-input" type="text" value="${_esc(m.name)}" placeholder="שם סוג משימה" ${isLocked?'disabled':''} style="${nameStyle}">
                ${!isLocked ? `<button data-ts-del-mission="${i}" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:16px;padding:2px 6px;width:auto !important;">🗑</button>` : ''}
            </div>`;
        }).join('');
        // Bind toggle-lock buttons
        list.querySelectorAll('[data-ts-toggle-lock]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.tsToggleLock, 10);
                if (this.settings.missionTypes[idx])
                    this.settings.missionTypes[idx].locked = !this.settings.missionTypes[idx].locked;
                this._renderTab_missions();
            });
        });
        // Bind delete buttons (unlocked only)
        list.querySelectorAll('[data-ts-del-mission]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.tsDelMission, 10);
                if (confirm('למחוק סוג משימה זה?')) {
                    this.settings.missionTypes.splice(idx, 1);
                    this._renderTab_missions();
                }
            });
        });
    },

    addMissionRow() {
        if (!this.settings) this.settings = this._defaultSettings();
        this.settings.missionTypes.push({id:'mt_'+Date.now(), name:'', locked:false});
        this._renderTab_missions();
        const inputs = this.container.querySelectorAll('.ts-mission-name-input:not([disabled])');
        if (inputs.length) inputs[inputs.length-1].focus();
    },

    _renderTab_alerts() {
        const list = this.$('ts-alerts-list');
        if (!list || !this.settings) return;
        // #284: הדגל מונע מ-_collectSettingsFromUI לדרוס את alertThresholds/insightRules
        // כשנשמר בלי שהטאב נפתח (לפני כן: שמירה מטאב אחר מחקה את כל הכללים).
        this._alertsTabRendered = true;
        try { this._renderInsightRulesSection(); } catch(e) { console.warn('insightRules render:', e); }
        const alerts = this.settings.alertThresholds || [];
        // 2026-08-19: אכלוס שדות "ספים נוספים" (פער/מגמות/מוכנות/חוסר-פעילות) מהאחסון
        try {
            const ic = _getInsightsConfig();
            const set = (id, v) => { const el = this.$(id); if (el) el.value = v; };
            set('ts-ins-gap', ic.knowledgeGapThreshold);
            set('ts-ins-decline-severe', ic.decliningSevereDiff);
            set('ts-ins-decline-mild', ic.decliningModerateDiff);
            set('ts-ins-improve-severe', ic.improvingSevereDiff);
            set('ts-ins-improve-mild', ic.improvingModerateDiff);
            set('ts-ins-ready-lessons', ic.readyMinLessons);
            set('ts-ins-ready-avg', ic.readyMinAvgPct);
            set('ts-ins-inactivity', ic.inactivityDaysAlert);
        } catch(e) {}
        const skillOpts = (this.settings.skills || []).map(s => `<option value="${s.id}">${_esc(s.name)}</option>`).join('');
        const sevOpts = [
            {v:'critical', l:'🔴'},
            {v:'warning',  l:'🟠'},
            {v:'ok',       l:'🟢'},
            {v:'info',     l:'💡'}
        ];
        list.innerHTML = alerts.map((a, i) => `
            <div class="ts-alert-row" data-ts-alert-idx="${i}" data-ts-alert-id="${a.id||''}">
                <select class="ts-alert-skill">${skillOpts.replace('value="'+a.skillId+'"', 'value="'+a.skillId+'" selected')}</select>
                <input class="ts-alert-thresh" type="number" min="1" max="100" value="${a.threshold||70}" style="text-align:center;">
                <select class="ts-alert-dir">
                    <option value="below" ${a.direction==='below'?'selected':''}>מתחת</option>
                    <option value="above" ${a.direction==='above'?'selected':''}>מעל</option>
                </select>
                <select class="ts-alert-sev">
                    ${sevOpts.map(s=>`<option value="${s.v}" ${a.severity===s.v?'selected':''}>${s.l} ${s.v==='critical'?'קריטי':s.v==='warning'?'אזהרה':s.v==='ok'?'תקין':'מידע'}</option>`).join('')}
                </select>
                <input class="ts-alert-msg" type="text" value="${a.message||''}" placeholder="טקסט התרעה...">
                <button data-ts-del-alert="${i}" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:16px;padding:2px 6px;width:auto !important;">🗑</button>
            </div>`).join('') || '<div style="color:#aaa;text-align:center;padding:16px;font-size:13px;">אין כללי התרעה — לחץ "+ הוסף כלל"</div>';
        list.querySelectorAll('[data-ts-del-alert]').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = parseInt(btn.dataset.tsDelAlert, 10);
                this.settings.alertThresholds.splice(idx, 1);
                this._renderTab_alerts();
            });
        });
    },

    _renderInsightRulesSection() {
        const box = this.$('ts-insight-rules');
        if (!box || !this.settings) return;
        const r = this.settings.insightRules || {};
        const ct = this._critAlertThresholds();
        const texts = r.texts || {};
        const v = x => (x === null || x === undefined) ? '' : _esc(String(x));
        const inp = 'width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;';
        const rows = this.INSIGHT_TEXT_META.map(m => `
            <div style="display:flex;flex-direction:column;gap:3px;">
                <label style="font-size:12px;color:#333;font-weight:bold;">${m.label}${m.vars ? ` <span style="font-weight:normal;color:#888;font-size:11px;direction:ltr;unicode-bidi:isolate;">${_esc(m.vars)}</span>` : ''}</label>
                <textarea data-ts-ins-text="${m.key}" rows="2" placeholder="${_esc(this.INSIGHT_TEXT_DEFAULTS[m.key] || '')}" style="width:100%;box-sizing:border-box;padding:6px 8px;border:1.5px solid #ddd;border-radius:7px;font-size:12px;font-family:inherit;direction:rtl;resize:vertical;">${v(texts[m.key])}</textarea>
            </div>`).join('');
        box.innerHTML = `
            <p style="font-size:13px;font-weight:bold;color:#2c3e50;margin:0 0 4px;">🛡️ התרעה על נושא בטיחותי-קריטי</p>
            <p style="font-size:12px;color:#888;margin:0 0 10px;">ציון בדיווח על שיעור המתויג בטיחותי-קריטי. שדה ריק = לפי טווחי הרמות בדשבורד (כרגע 🟠 מתחת ל-${ct.inheritedOrange}, 🔴 מתחת ל-${ct.inheritedRed}). ערך כאן משפיע רק על ההתרעה הבטיחותית — לא על סיווג הרמות.</p>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:18px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                    <label style="font-size:12px;color:#555;flex:1;">🟠 התרעה כתומה: ציון מתחת ל-</label>
                    <input type="number" id="ts-crit-orange" min="1" max="10" step="0.5" value="${v(r.critOrangeBelow)}" placeholder="${ct.inheritedOrange}" style="${inp}">
                </div>
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                    <label style="font-size:12px;color:#555;flex:1;">🔴 התרעה אדומה: ציון מתחת ל-</label>
                    <input type="number" id="ts-crit-red" min="1" max="10" step="0.5" value="${v(r.critRedBelow)}" placeholder="${ct.inheritedRed}" style="${inp}">
                </div>
            </div>
            <p style="font-size:13px;font-weight:bold;color:#2c3e50;margin:0 0 4px;">✏️ טקסטים של תובנות קבועות</p>
            <p style="font-size:12px;color:#888;margin:0 0 10px;">שדה ריק = טקסט ברירת המחדל (מוצג באפור). משתנים בסוגריים מסולסלים מוחלפים אוטומטית בערך האמיתי.</p>
            <div style="display:flex;flex-direction:column;gap:10px;">${rows}</div>
            <p style="font-size:12px;color:#27ae60;margin:12px 0 0;">נשמר בלחיצה על "שמור" בתחתית החלון — משותף לכל המכשירים.</p>`;
    },

    addAlertRow() {
        if (!this.settings) this.settings = this._defaultSettings();
        const skills = this.settings.skills || [];
        this.settings.alertThresholds.push({
            id: 'at_'+Date.now(),
            skillId: skills[0]?.id || 's1',
            threshold: 70, direction: 'below', severity: 'warning', message: ''
        });
        this._renderTab_alerts();
    },

    _renderTab_load() {
        const list = this.$('ts-load-list');
        if (!list || !this.settings) return;
        const limits = this.settings.loadLimits || [];
        list.innerHTML = limits.map(ll => `
            <div class="ts-load-row" data-ts-load-level="${ll.level}">
                <input class="ts-load-name" type="text" value="${_esc(ll.name)}" placeholder="שם רמה">
                <input class="ts-load-min" type="number" min="0" max="100" value="${ll.minAvg}" placeholder="0">
                <input class="ts-load-max" type="number" min="1" max="20" value="${ll.maxLessonsPerDay}" placeholder="1">
            </div>`).join('');
    },

    _renderTab_sig() {
        const chk = this.$('ts-sig-required');
        if (chk && this.settings) chk.checked = this.settings.requireSignature !== false;
        // 2026-09-15, לפי בקשת לביא (#235): נמצא הבאג האמיתי מאחורי "הערות נעלמות
        // בפתאומיות" — ברירת המחדל הייתה ===true (רק אם נשמר explicit-true), לא
        // !==false כמו אחיו ts-sig-required. כל רגע-מירוץ שבו this.settings עדיין
        // undefined, או שהשדה חסר מסיבה כלשהי, נפל בטעות ל"מוסתר". הוחלף לתבנית
        // ה-fail-safe-להצגה, זהה לזו שכבר עובדת טוב ב-requireSignature.
        const notesChk = this.$('ts-lesson-notes-visible');
        if (notesChk && this.settings) notesChk.checked = this.settings.showLessonNotesToInstructors !== false;
    },

    _renderTab_milestones() {
        if (!this.settings) return;
        const ms  = this.settings.milestones  || {test10:'warn', test30:'warn', test50:'warn', testOrbus:'warn'};
        const mth = this.settings.milestoneThresholds || {};
        ['test10','test30','test50','testOrbus'].forEach(k => {
            const sel = this.$('ts-m-' + k);
            if (sel) sel.value = ms[k] || 'warn';
        });
        // Populate threshold number inputs
        const _setVal = (id, def) => { const el = this.$(id); if (el) el.value = mth[id.replace('ts-m-','').replace('-val','')] ?? def; };
        const _setValKey = (id, key, def) => { const el = this.$(id); if (el) el.value = mth[key] ?? def; };
        _setVal('ts-m-test10-val',           10);
        _setVal('ts-m-test30-val',           30);
        _setVal('ts-m-test50-val',           50);
        _setValKey('ts-m-chinuch-orbus-val',   'chinuch-orbus',   7);
        // Update description dynamically
        const descEl = this.$('ts-chinuch-desc');
        if (descEl) {
            const o = mth['chinuch-orbus'] ?? 7;
            descEl.textContent = 'נדרש לפני כניסה לחניכה · מספר השיעורים נקבע במסלול ההכשרה (🛤️ מסלולי הכשרה)'; // ספרינט 5
        }
        // Render per-trainee milestone status
        this._renderMilestoneTrainees();
    },

    _renderMilestoneTrainees() {
        const container = this.$('ts-milestone-trainees');
        if (!container) return;
        if (!this.trainees.length) {
            container.innerHTML = '<div style="color:#aaa;font-size:12px;text-align:center;padding:8px;">אין חניכים</div>';
            return;
        }
        const _ms = window._milestonePassMap || {};
        container.innerHTML = this.trainees.map(t => {
            const tms = _ms[this._fbKey(t.id)] || {}; // 2026-10-06, #259
            const badges = ['test10','test30','test50','testOrbus'].map(k => {
                const passed = tms[k] === true;
                const label  = _trackTestName(k); // 2026-11-16: שמות לפי שלב
                return `<button data-ms-trainee="${t.id}" data-ms-key="${k}"
                    style="padding:3px 8px;border-radius:5px;border:1.5px solid ${passed?'#27ae60':'#ddd'};
                           background:${passed?'#eafaf1':'white'};color:${passed?'#1a7a42':'#888'};
                           font-size:11px;font-weight:bold;cursor:pointer;width:auto !important;"
                    title="${passed?'לחץ לביטול':'לחץ לסימון עבר'}">
                    ${passed?'✓':'○'} ${label}
                </button>`;
            }).join('');
            // 2026-09-02 תיקון עקביות (כמו ברשימת הכרטיסים למעלה): מספר השיעור
            // הגבוה ביותר שדווח, לא כמות שיעורים שונים עם דיווח.
            const _maxLDone = _trackMaxLesson(t, 'main'); // מסלולים ספרינט 1
            return `<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 10px;border-bottom:1px solid #f0f4f8;">
                <div style="font-size:13px;font-weight:bold;color:#1a2a3a;min-width:120px;">${_esc(t.name)}
                    <span style="font-size:10px;color:#aaa;font-weight:400;"> ${_maxLDone}/50</span>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">${badges}</div>
            </div>`;
        }).join('');
        // Bind toggle clicks
        container.querySelectorAll('[data-ms-trainee]').forEach(btn => {
            btn.addEventListener('click', () => {
                const tid = btn.dataset.msTrainee;
                const key = btn.dataset.msMsKey || btn.dataset.msKey;
                this._toggleMilestonePass(tid, key);
            });
        });
    },

    async _toggleMilestonePass(traineeId, key) {
        if (!window._milestonePassMap) window._milestonePassMap = {};
        // 2026-10-06, #259, לפי בקשת לביא: חניכים שה-id שלהם נוצר פעם (לפני
        // התיקון ב-#67 לקורסים) דרך Date.now()+Math.random() מכיל נקודה עשרונית
        // (למשל 1786896561112.163) — זה ערך לגיטימי ל-t.id עצמו (לא נוגעים בו,
        // משמש בכל מקום אחר באפליקציה), אבל Firebase RTDB אוסר "." במפתח נתיב,
        // כך ש-.set()/.remove() כאן נכשלו בשקט (רק console.warn), אף פעם לא
        // הגיעו ל-Firebase בפועל — וה-localStorage המקומי "הסתיר" את זה כי
        // הדשבורד הקורא מאותו דפדפן המשיך להיראות תקין. מכשיר/דפדפן אחר, שקורא
        // רק מ-Firebase, המשיך להראות "טרם עבר" לנצח. התיקון: אותו הלפר
        // _fbKey שכבר קיים ומטפל בדיוק בזה לנתיב הקורסים (fix #67) — כעת גם
        // כמפתח הפנימי של _milestonePassMap עצמו (לא רק בנתיב Firebase), כדי
        // שקריאה/כתיבה תמיד יתאימו לאותו מפתח, בלי תלות אם ה-id "נקי" או לא.
        const fbKey = this._fbKey(traineeId);
        if (!window._milestonePassMap[fbKey]) window._milestonePassMap[fbKey] = {};
        const cur = window._milestonePassMap[fbKey][key] === true;
        window._milestonePassMap[fbKey][key] = !cur;
        // Save to Firebase: settings/milestones/{traineeId}/{key}
        if (window._fbDb) {
            try {
                const ref = window._fbDb.ref('settings/milestones/' + fbKey + '/' + key);
                if (!cur) { await ref.set(true); }
                else       { await ref.remove(); }
            } catch(e) {
                console.warn('milestone toggle Firebase:', e);
                // 2026-10-06, #259: קודם זה היה שקט לגמרי — localStorage "הסתיר" כשלים
                // כאלה, אז הם לא נראו עד שמכשיר אחר קרא רק מ-Firebase. מעכשיו גלוי.
                if (typeof showToast === 'function') showToast('⚠️ הסימון נשמר רק מקומית — לא עלה ל-Firebase (ר׳ קונסול)', 'warning');
            }
        }
        // Also save to localStorage backup
        try { localStorage.setItem('v100_milestones', JSON.stringify(window._milestonePassMap)); } catch(e) {}
        // 2026-08-30, לפי בקשת לביא: זה היה חסר — window._traineeSummaryCache
        // (המשמש את "התפלגות שלבים/רמות" ואת סימון "טסט ממתין" בכתום) לא
        // התעדכן אף פעם אחרי סימון/ביטול ידני של טסט, כי persist() לא נקרא
        // כאן (נתוני המיילסטון נשמרים בנפרד, לא כחלק מ-t.trainees). בלי זה,
        // הרשימות ממשיכות להראות נתונים ישנים — גם חניך שכן סומן כעבר ידנית
        // נשאר "כתום" עד לרענון עמוד. עכשיו מבטלים את המטמון ומרעננים את
        // הפאנל הכללי אם הוא פתוח כרגע.
        window._traineeSummaryCache = null;
        try { if (typeof _renderTraineeSummaryPanel === 'function') _renderTraineeSummaryPanel(); } catch(e) {}
        // Re-render
        this._renderMilestoneTrainees();
        if (typeof showToast === 'function')
            showToast(!cur ? `✅ ${key.replace('test','טסט ')} — סומן כ"עבר"` : `↩ ${key.replace('test','טסט ')} — בוטל`, !cur?'success':'info');
    },

    _renderTab_mentors() {        // Toggle
        const chk = this.$('ts-mentor-see-practical');
        if (chk && this.settings) chk.checked = this.settings.mentorSeePractical !== false;
        // Mentor list
        const listEl = this.$('ts-mentors-list-panel');
        if (listEl) {
            const names = (typeof _mentorNames !== 'undefined' && _mentorNames) ? _mentorNames : [];
            if (!names.length) {
                listEl.innerHTML = '<div style="padding:10px 14px;color:#aaa;">אין חונכים מוגדרים. הוסף חונכים בהגדרות המערכת ← חונכים.</div>';
            } else {
                listEl.innerHTML = names.map((n,i) => `
                    <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 14px;border-bottom:1px solid #f0f4f8;">
                        <span style="font-size:13px;font-weight:500;">${i+1}. ${_esc(n)}</span>
                        <span style="font-size:11px;color:#aaa;">חונך</span>
                    </div>`).join('');
            }
        }
        // Course visibility panel
        const coursePanelEl = this.$('ts-mentor-courses-panel');
        if (coursePanelEl) {
            this._renderMentorCoursesPanel(coursePanelEl);
        }
    },

    async _renderMentorCoursesPanel(container) {
        const courses = (this.courses || []).filter(c => !c._temp);
        if (!courses.length) {
            container.innerHTML = '<div style="padding:12px 14px;font-size:12px;color:#aaa;">אין קורסים מוגדרים.</div>';
            return;
        }
        let visible = {};
        if (window._fbDb) {
            try {
                const snap = await _fbGet(_fbRef(_db, 'settings/mentorVisibleCourses'));
                if (snap.exists()) visible = snap.val();
            } catch(e) {}
        }
        const frag = document.createDocumentFragment();
        courses.forEach(course => {
            const isVisible = visible[String(course.id)] !== false;
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid #f0f4f8;';
            const info = document.createElement('div');
            info.innerHTML = `<div style="font-size:13px;font-weight:500;">${_esc(course.name)}</div>
                <div style="font-size:11px;color:#aaa;">${(course.trainees||[]).length} חניכים</div>`;
            const lbl = document.createElement('label');
            lbl.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;color:#555;flex-shrink:0;';
            const cb = document.createElement('input');
            cb.type = 'checkbox'; cb.checked = isVisible;
            cb.style.cssText = 'width:16px;height:16px;accent-color:#8e44ad;cursor:pointer;';
            cb.addEventListener('change', () => toggleMentorCourseVisibility(String(course.id), cb.checked));
            lbl.appendChild(cb);
            lbl.appendChild(document.createTextNode('גלוי לחונכים'));
            row.appendChild(info); row.appendChild(lbl);
            frag.appendChild(row);
        });
        container.innerHTML = '';
        container.appendChild(frag);
    },

    // Apply skill labels to the feedback form
    // 2026-08-27, לפי בקשת לביא: הוחלף בלוגיקה דינמית לגמרי (renderSkillGrid),
    // כי applySkillLabels הישן עדכן שמות רק על 5 תוויות קבועות בקוד — מיומנות
    // שישית (או סדר שונה) לא הייתה מקבלת בכלל תיבת דירוג. נשאר בשם הישן כדי
    // לא לשבור קריאות קיימות; פשוט מפנה הלאה.
    applySkillLabels() {
        this.renderSkillGrid();
    },

    // בונה מחדש את תיבות הדירוג ("הוסף משוב", תיק חניך) לפי this.settings.skills
    // בדיוק — כל מספר מיומנויות, כל סדר, כל שם. מחליף את 5 התיבות הקשיחות
    // שהיו קודם (s1-s5 בלבד). היסטוריית שיעורים ישנה (t.lessons[].s1..s5) לא
    // עוברת מיגרציה — לפי בקשת לביא, היא נשארת כמו שהיא ומוצגת/ממוצעת לפי
    // מה שבאמת קיים בכל רשומה (ר' renderDetail).
    renderSkillGrid() {
        const container = this.$('skill-grid-container');
        if (!container) return;
        const skills = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1', name:'מערכות רכבת'}, {id:'s2', name:'מבנה קו'}, {id:'s3', name:'תפעול סטיק'},
            {id:'s4', name:'נהלים'}, {id:'s5', name:'משמעת'}
        ];
        container.innerHTML = skills.map(sk => `
            <div class="skill-box"${sk.id === 's2' ? ' id="s2-box"' : ''}>
                <label id="skill-label-${sk.id}">${_esc(sk.name)}${_skillHelpIcon(sk.name, sk.desc)}</label>
                <div class="skill-stepper">
                    <button type="button" data-skill="${sk.id}" data-delta="-1">−</button>
                    <input type="number" id="${sk.id}" min="1" max="10" placeholder="—">
                    <button type="button" data-skill="${sk.id}" data-delta="1">+</button>
                </div>
            </div>`).join('');
        this._renderHistorySkillsHeader(skills);
    },

    // בונה את כותרת עמודת המיומנויות בטבלת "יומן שיעורים מלא" (תיק חניך) לפי
    // this.settings.skills הנוכחי — ראש-אות (או 2 האותיות הראשונות אם השם קצר
    // מזה) לכל מיומנות, באותו סדר grid כמו התאים בפועל בכל שורה (filterHistory).
    _renderHistorySkillsHeader(skills) {
        const th = this.$('history-skills-th');
        if (!th) return;
        const list = (skills && skills.length) ? skills : (this.settings?.skills?.length ? this.settings.skills : [
            {id:'s1', name:'מערכות רכבת'}, {id:'s2', name:'מבנה קו'}, {id:'s3', name:'תפעול סטיק'},
            {id:'s4', name:'נהלים'}, {id:'s5', name:'משמעת'}
        ]);
        th.innerHTML = '<div class="hist-skill-grid">' +
            list.map(sk => sk.desc
                ? `<div class="skill-help-btn" style="width:auto;height:auto;background:none;border-radius:0;color:inherit;font-size:inherit;font-weight:inherit;text-decoration:underline dotted;cursor:pointer;" data-shp-name="${_esc(sk.name)}" data-shp-desc="${_esc(sk.desc)}" onclick="event.stopPropagation();_skillHelpToggle(this)" onmouseenter="_skillHelpShow(this)" onmouseleave="_skillHelpHideIfNotPinned(this)">${_esc((sk.name||'').trim().charAt(0)||'?')}</div>`
                : `<div title="${_esc(sk.name)}">${_esc((sk.name||'').trim().charAt(0)||'?')}</div>`
            ).join('') +
            '</div>';
    },

    // Show/hide signature section based on setting
    applySigVisibility() {
        if (!this.settings || !this.container) return;
        const wrap = this.$('ts-sig-wrap');
        if (wrap) wrap.style.display = this.settings.requireSignature !== false ? '' : 'none';
    },

    // Update mission select in feedback form
    // Always show 3 locked training phases + any user-added custom types
    updateInMissionSelect() {
        if (!this.container) return;
        const sel = this.$('in-mission');
        if (!sel) return;
        const cur = sel.value;
        const LOCKED = [
            {id:'course', name:'קורס מעשי סיטאדיס'},
            {id:'mt1',   name:'חניכה'},
            {id:'mt2',   name:'כשירות מעשית/ שעות נוספות'}
        ];
        // orbus only visible to instructors/admins, not mentors
        const _showOrbus = (typeof currentRole === 'undefined' || currentRole !== 'mentor');
        if (_showOrbus) LOCKED.splice(1, 0, {id:'orbus', name:'קורס מעשי אורבוס'});
        const custom = (this.settings?.missionTypes || []).filter(m =>
            !m.locked && !['course','orbus','mt1','mt2'].includes(m.id)
        );
        // 2026-11-12, מסלולים ספרינט 3: רק משימות שבמסלול של החניך, ומשימות הרכב
        // לפי סדר השלבים (במסלול ברירת המחדל — הרשימה זהה לקודם).
        const _t = this.trainees.find(x => String(x.id) === String(this.currentId));
        let _list = [...LOCKED, ...custom];
        if (_t) {
            _list = _list.filter(m => _trackMissionAllowed(_t, m.name, m.id))
                .map((m, i) => ({ m, i, o: _trackIsCourseMission(m.name) ? _trackMissionOrder(_t, m.name, m.id) : null }));
            const _courseSlots = _list.filter(x => x.o !== null).map(x => x.i);
            const _courseSorted = _list.filter(x => x.o !== null).sort((a, b) => a.o - b.o || a.i - b.i);
            _list = _list.map(x => x.o === null ? x.m : _courseSorted[_courseSlots.indexOf(x.i)].m);
        }
        sel.innerHTML = _list.map(m =>
            `<option value="${_esc(m.name)}" ${m.name===cur?'selected':''}>${_esc(m.name)}</option>`
        ).join('');
        this.updateChips();
    },

    // Public: get load limit for a trainee by avg score
    getLoadLimit(avgScore) {
        if (!this.settings) return null;
        const limits = [...(this.settings.loadLimits || [])].sort((a,b) => b.minAvg - a.minAvg);
        return limits.find(l => avgScore >= l.minAvg) || limits[limits.length-1] || null;
    },

    // ── Instructors tab ──────────────────────────────
    filterHistory(missionFilter) {
        const t = this.trainees.find(x => String(x.id) === String(this.currentId));
        if (!t) return;
        const tbody = this.$('history-tbody');
        if (!tbody) return;
        // #212: backfill stable ids lazily (no-op after the first time per trainee).
        if (this._ensureLessonIds(t)) { try { this.persist(); } catch(e) {} }
        const lessons = t.lessons || [];
        const filtered = missionFilter === 'all' ? lessons
            : lessons.filter(l => l.mission === missionFilter || (missionFilter === 'כשירות מעשית/ שעות נוספות' && l.mission && l.mission.includes('כשירות')) || (missionFilter === 'קורס מעשי סיטאדיס' && (l.mission === 'קורס מעשי' || l.mission === 'קורס')));
        tbody.innerHTML = '';
        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1', name:'מערכות רכבת'}, {id:'s2', name:'מבנה קו'}, {id:'s3', name:'תפעול סטיק'},
            {id:'s4', name:'נהלים'}, {id:'s5', name:'משמעת'}
        ];
        this._renderHistorySkillsHeader(skillList);
        // 2026-08-31, לפי בקשת לביא: עמודת ההערות מוסתרת ממדריכים/חונכים כברירת מחדל
        // (settings.showLessonNotesToInstructors, נערך בטאב "חתימה" בהגדרות) — המנהל
        // תמיד רואה. לא משפיע על ההערה שהמדריך עצמו רואה בטופס סיכום יום שהוא הגיש.
        // 2026-09-15, לפי בקשת לביא (#235): הפוך — ברירת המחדל הפכה ל"מוצג", וגם
        // אם this.settings עצמו עוד לא נטען (undefined/null) — לא רק אם השדה בתוכו
        // חסר. זה תיקון הבאג עצמו (ר' הערה ב-_renderTab_sig), לא רק שינוי מדיניות:
        // כל מסלול-קוד שבו ה-state עוד לא נטען/הגיע חלקי כבר לא "נופל" בטעות
        // להסתרה — נופל להצגה, וממתין לערך מפורש false כדי להסתיר בפועל.
        const _canSeeLessonNotes = (typeof currentRole === 'undefined' || currentRole === 'admin'
            || !this.settings || this.settings.showLessonNotesToInstructors !== false);
        [...filtered].reverse().forEach((l, revIdx) => {
            const realIdx = lessons.indexOf(l);
            const mIcon = _trackIsCourseMission(l.mission) ? '🎓' : l.mission === 'חניכה' ? '🤝' : '⚙️';
            const skillCells = '<div class="hist-skill-grid">' +
                skillList.map(sk => `<div title="${_esc(sk.name)}">${l[sk.id] != null ? l[sk.id] : '—'}</div>`).join('') +
                '</div>';
            const _noteVal=l.notes||l.note||'';
            const notesCell=_canSeeLessonNotes ? _esc(_noteVal) : '';
            // #212: edit button (admin-only, test-row lessons excluded — see editLesson()).
            const _isAdminRow = (typeof currentRole === 'undefined' || currentRole === 'admin');
            const _editBtn = (_isAdminRow && !l.testKey && l.id)
                ? `<button data-edit-lesson="${_esc(l.id)}" style="background:none;border:1px solid #2980b9;color:#2980b9;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:0.78em;margin-left:4px;">✏️</button>` : '';
            tbody.innerHTML += `<tr>
                <td>${_esc(l.date)}</td>
                <td><span style="font-size:11px;">${mIcon} ${_esc(l.mission||'')}</span></td>
                <td>${l.extraDesc ? _esc(l.extraDesc) : (l.lessonNums||[]).join(',')}</td>
                <td>${_esc(l.ins||'')}</td>
                <td>${skillCells}</td>
                <td style="text-align:right;color:#555;">${notesCell}</td>
                <td>${_editBtn}${_isAdminRow ? `<button data-delete-lesson="${realIdx}" style="background:none;border:1px solid #e74c3c;color:#e74c3c;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:0.78em;">🗑️</button>` : ''}</td>
            </tr>`;
        });
    },

    _renderTab_reportfields() {
        _urOpenCustomFieldsSettings();
    },

    _renderTab_instructors() {
        const tagsEl = this.$('ts-ins-tags');
        const input  = this.$('ts-ins-input');
        if (!tagsEl) return;
        tagsEl.innerHTML = (this.instructors || []).map(ins => `
            <span style="background:#1a2a3a;color:white;border-radius:20px;padding:6px 12px;font-size:13px;display:inline-flex;align-items:center;gap:8px;">
                ${ins}
                <button data-ts-del-ins="${ins}" style="background:none;border:none;color:#aaa;cursor:pointer;font-size:14px;padding:0;width:auto !important;line-height:1;" title="הסר">×</button>
            </span>`).join('');
        tagsEl.querySelectorAll('[data-ts-del-ins]').forEach(btn => {
            btn.addEventListener('click', () => {
                const name = btn.dataset.tsDelIns;
                if (confirm('להסיר את ' + name + '?')) {
                    this.instructors = this.instructors.filter(i => i !== name);
                    this.persist();
                    this._renderTab_instructors();
                    this.renderInsTags();
                }
            });
        });
        if (input) {
            // Remove old listener and add fresh one
            const newInput = input.cloneNode(true);
            input.parentNode.replaceChild(newInput, input);
            newInput.addEventListener('keydown', e => {
                if (e.key === 'Enter') this.addInstructorFromSettings();
            });
        }
    },

    addInstructorFromSettings() {
        const input = this.$('ts-ins-input');
        if (!input) return;
        const name = input.value.trim();
        if (!name) return;
        if (this.instructors.includes(name)) {
            if (typeof showToast === 'function') showToast('המדריך כבר קיים', 'warning');
            return;
        }
        this.instructors.push(name);
        this.persist();
        input.value = '';
        this._renderTab_instructors();
        this.renderInsTags();
        if (typeof showToast === 'function') showToast('✅ נוסף: ' + name, 'success');
    },

    // Public: inject a lesson from external form (unified daily report)
    // 2026-09-02, לפי בקשת לביא: תוקן מרוץ-כתיבה חמור (data race) — הפונקציה
    // הייתה מוסיפה שיעור לעותק *מקומי* של t.lessons ואז שומרת אותו ל-Firebase
    // עם .set() שדורס את **כל** רשימת התלמידים/שיעורי הקורס (persist/
    // _persistCourseTrainees, שניהם כתבו blob שלם). אם שני מדריכים שולחים
    // דוחות בסמיכות (אפילו לחניכים שונים באותו קורס!) — מי שכתב שני מוחק בשקט
    // את מה שהראשון כתב, כי הוא כתב לפי העותק המקומי-לו-בלבד, לפני שראה את
    // התוספת של הראשון. זה בדיוק מה שקרה לעידן: הדוח של אחמד (23-25) והדוח
    // של איאד (26-28) — האחרון ששמר דרס את הראשון ב-courses_v20, למרות ששני
    // הדוחות עצמם (taskReports, נתיב נפרד) נשמרו בשלמותם ונראים תקינים בצפייה.
    // עכשיו: קריאה טרייה מ-Firebase של *רק* השיעורים של החניך הזה ממש לפני
    // הכתיבה (מצמצם דרמטית את חלון המרוץ), מיזוג, וכתיבה *ממוקדת רק לחניך
    // הזה* (לא ל-blob השלם) — נזק אפשרי מוגבל לחניך בודד ולא לכל הקורס.
    async addLessonFromExternal(traineeId, lessonData) {
        let t = this.trainees.find(x => String(x.id) === String(traineeId));
        let _owningCourse = null;
        if (!t) {
            // Fix: the day-summary form lets an instructor pick a trainee from ANY active
            // course, but this.trainees only holds the DEFAULT course's trainees. A trainee
            // from a non-default course was silently dropped here (console.warn only) —
            // no lesson/hours ever reached their file, and nothing showed up later in the
            // archive reconstruction either. Search all courses before giving up.
            for (const c of (this.courses || [])) {
                const found = (c.trainees || []).find(x => String(x.id) === String(traineeId));
                if (found) { t = found; _owningCourse = c; break; }
            }
        }
        if (!t) { console.warn('addLessonFromExternal: trainee not found', traineeId); return; }
        if (!t.lessons) t.lessons = [];
        const lesson = {
            date:       lessonData.date       || _localDateStr(new Date()),
            ins:        lessonData.instructor  || '',
            mission:    lessonData.mission     || 'קורס מעשי סיטאדיס',
            lessonNums: Array.isArray(lessonData.lessonNums) ? lessonData.lessonNums : [],
            extraDesc:  lessonData.extraDesc   || '',
            extraHours: lessonData.extraHours  || 0,
            note:       lessonData.note        || '',
            _fromUnifiedReport: true
        };
        // #199, לפי בקשת לביא: שיעור-טסט הוא "תחנת אבן-דרך", לא שיעור ממאגר ה-50 —
        // אבל הרשומה הנשמרת בפועל בתיק החניך (t.lessons) איבדה את testKey/testResult
        // לגמרי (לא הועתקו מ-lessonData). התוצאה: כל מקום שקורא את הרשומה בהמשך
        // (תצוגת דוח, כלים אחרים) ראה שיעור סתמי בלי lessonNums — ולא ידע שזה טסט,
        // ולכן התייחס אליו כ"שיעור שלא שויך למספר" במקום כטסט עם תוצאה.
        if (lessonData.testKey) {
            lesson.testKey = lessonData.testKey;
            lesson.testResult = lessonData.testResult || null;
        }
        // 2026-08-30, לפי בקשת לביא: הוחלף מ-5 שדות קשיחים (s1-s5) למספר/סדר
        // מיומנויות דינמי לגמרי לפי this.settings.skills — בדיוק כמו בכל שאר
        // המערכת (renderDetail/saveLesson/וכו'). קודם, מיומנות שישית (או כל
        // מיומנות שנוספה מעבר ל-5) הייתה נעלמת בשקט בדיוק כאן — היא כן נשלחה
        // מטופס "סיכום יום" בתוך lessonData, אבל מעולם לא הועתקה לרשומה
        // שנשמרת בפועל בתיק החניך.
        const skillList = (this.settings?.skills?.length) ? this.settings.skills : [
            {id:'s1'}, {id:'s2'}, {id:'s3'}, {id:'s4'}, {id:'s5'}
        ];
        skillList.forEach(sk => {
            if (lessonData[sk.id] != null) lesson[sk.id] = lessonData[sk.id];
        });
        // Remove nulls and empty strings
        Object.keys(lesson).forEach(k => {
            if (lesson[k] === null) delete lesson[k];
            if (lesson[k] === '') delete lesson[k];
            if (Array.isArray(lesson[k]) && lesson[k].length === 0) delete lesson[k];
        });

        const isDemo = typeof _isDemoMode === 'function' && _isDemoMode();
        const courseId = _owningCourse ? _owningCourse.id : this.currentCourseId;

        if (!lessonData._fromDemoReport && !isDemo && this.coursesRef && courseId) {
            // נתיב ממוקד לחניך הזה בלבד — לא ל-blob של כל התלמידים בקורס.
            const traineeRef = this.coursesRef.child(courseId).child('trainees').child(this._fbKey(t.id));
            try {
                const snap = await traineeRef.child('lessons').once('value');
                const freshLessons = snap.exists() ? Object.values(snap.val()) : [];
                t.lessons = [...freshLessons, lesson]; // מיזוג על גבי המצב העדכני ביותר, לא העותק המקומי הישן
                await traineeRef.set(t); // כתיבה ממוקדת רק לחניך הזה
            } catch(e) {
                console.error('addLessonFromExternal targeted write failed, falling back to full-course persist:', e);
                t.lessons.push(lesson);
                if (_owningCourse && _owningCourse.id !== this.currentCourseId) this._persistCourseTrainees(_owningCourse, [t.id]);
                else this.persist([t.id]);
            }
            this.renderList();
        } else if (!lessonData._fromDemoReport) {
            // דמו / אין Firebase — הנתיב הישן (זיכרון/localStorage בלבד, אין סכנת מרוץ אמיתית)
            t.lessons.push(lesson);
            if (_owningCourse && _owningCourse.id !== this.currentCourseId) this._persistCourseTrainees(_owningCourse);
            else this.persist();
            this.renderList();
        } else {
            // Batch demo injection — caller handles persist/render itself
            t.lessons.push(lesson);
        }
    },

    // Saves a single (non-active) course's trainees — companion to persist(), which
    // only ever touches the currently-active course. See addLessonFromExternal fix above.
    async _persistCourseTrainees(course, protectedIds) {
        if (!course || !course.id) return;
        if (typeof _isDemoMode === 'function' && _isDemoMode()) return;
        if (this.coursesRef) {
            try {
                await this._refreshLessonsBeforeWrite(course.id, course.trainees || [], protectedIds);
                const tData = {};
                (course.trainees || []).forEach(t => { tData[this._fbKey(t.id)] = t; });
                this.coursesRef.child(course.id).child('trainees').set(tData).catch(err => {
                    console.error('_persistCourseTrainees failed:', err);
                    if (typeof showToast === 'function') showToast('❌ שמירת החניכים נכשלה — בדוק חיבור אינטרנט', 'error');
                });
            } catch(e) {
                console.warn('_persistCourseTrainees:', e);
                if (typeof showToast === 'function') showToast('❌ שמירת החניכים נכשלה (שגיאה מקומית: ' + (e && e.message || e) + ')', 'error');
            }
        }
        try {
            const coursesToSave = this.courses.filter(c => !c._temp);
            localStorage.setItem('trainee_courses', JSON.stringify(coursesToSave));
        } catch(e) {}
        window._traineeSummaryCache = null;
    },

    // Public: get alert thresholds matching a skill and score
    checkAlerts(skillId, score) {
        if (!this.settings) return [];
        return (this.settings.alertThresholds || []).filter(a =>
            a.skillId === skillId &&
            (a.direction === 'below' ? score < a.threshold : score > a.threshold)
        );
    },

    // ══════════════════════════════════════════════════
    // COURSES — load / save / switch / render
    // ══════════════════════════════════════════════════

    _makeDefaultCourse(existingTrainees) {
        return {
            id: 'course_' + Date.now(),
            name: 'קורס ראשי',
            startDate: new Date().toISOString().slice(0, 10),
            priority: 1,
            isDefault: true,
            status: 'active',
            trainees: JSON.parse(JSON.stringify(existingTrainees || [])),
            resourceGroups: {}
        };
    },

    // Fix #67: Firebase RTDB keys can never contain '.', '#', '$', '/', '[', ']'.
    // Trainee ids created via Date.now()+Math.random() (e.g. 1783580045101.3809) contain a
    // dot, so using them directly as an object key makes .set() throw SYNCHRONOUSLY --
    // before fix #66 this was invisible (silent catch), and it silently blocked the ENTIRE
    // save for that course (courses_v20), including isDefault/priority changes -- root cause
    // of the "default course reverts" bug. This sanitizes any id into a safe string key.
    // Only the Firebase KEY changes -- the trainee object's own .id property (used everywhere
    // else in the app to match/render) is untouched, so nothing else breaks.
    _fbKey(id) {
        return String(id).replace(/[.#$/\[\]]/g, '_');
    },

    async loadCourses() {
        let loaded = false;
        const isDemoMode = typeof _isDemoMode === 'function' && _isDemoMode();

        // Try Firebase first (unless demo)
        if (this.coursesRef && !isDemoMode) {
            try {
                await this._waitAuth(8000); // #291
                const snap = await this.coursesRef.once('value');
                // #268: אילו קורסים קיימים בפועל ב-Firebase — _saveCourses כותב עץ מלא
                // רק לקורס חדש, ומטא-דאטה בלבד לקורס קיים. undefined = לא נקרא מ-Firebase.
                const _v = snap.exists() ? snap.val() : {};
                this._fbCourseIds  = new Set(Object.entries(_v).map(([k, c]) => (c && c.id) || k));
                this._fbCourseKeys = new Set(Object.keys(_v)); // מחיקה רק לנתיב שקיים בפועל
                if (snap.exists()) {
                    // #266: גיבוי יומי אוטומטי של courses_v20 (פעם ביום, ברקע, לא חוסם)
                    try { this._dailyCoursesBackup(snap.val()); } catch(e) {}
                    this.courses = Object.values(snap.val()).map(c => ({
                        ...c,
                        trainees: c.trainees ? Object.values(c.trainees) : []
                    }));
                    loaded = true;
                }
            } catch(e) { console.warn('loadCourses Firebase:', e); }
        }

        // localStorage fallback
        if (!loaded) {
            try {
                const raw = localStorage.getItem('trainee_courses');
                if (raw) { this.courses = JSON.parse(raw); loaded = true; }
            } catch(e) {}
        }

        // Migration: if no courses but trainees exist → wrap in default course
        if (!loaded || !this.courses.length) {
            const existingTrainees = this.trainees || [];
            this.courses = [this._makeDefaultCourse(existingTrainees)];
            this._saveCourses();
        }

        // Ensure exactly one default
        const hasDefault = this.courses.some(c => c.isDefault);
        if (!hasDefault && this.courses.length) {
            // Set highest-priority active course as default
            const active = this.courses.filter(c => c.status === 'active')
                .sort((a,b) => (a.priority||99) - (b.priority||99));
            if (active.length) active[0].isDefault = true;
        }

        // 2026-11-08, #265: שומרים על הקורס שהמשתמש בחר אם הוא עדיין קיים. קודם כל
        // רענון ברקע (openTrainee, כניסה לסעיף חניכים, טופס סיכום יום) החזיר בשקט את
        // currentCourseId לקורס ברירת המחדל בזמן שהמסך המשיך להציג קורס אחר — וכל שמירה
        // אחר כך נכתבה לקורס הלא נכון. ברירת מחדל רק בטעינה ראשונה או אם הקורס נמחק.
        const _prevId = this.currentCourseId;
        const _keep = _prevId ? this.courses.find(c => c.id === _prevId) : null;
        const def = _keep || this.courses.find(c => c.isDefault) || this.courses[0];
        this.currentCourseId = def ? def.id : null;
        if (def) this.trainees = def.trainees || [];

        // Sort courses by priority
        this.courses.sort((a,b) => (a.priority||99) - (b.priority||99));

        this._updateCourseSelector();
    },

    // 2026-11-08, #266, לפי בקשת לביא: גיבוי יומי של כל עץ courses_v20 —
    // courses_backups/{YYYY-MM-DD}. נכתב פעם ביום ע"י הטעינה הראשונה (כל משתמש),
    // מהנתונים שנקראו זה עתה מ-Firebase (לא מהזיכרון). נשמרים 14 יום; ימים 15–30
    // נמחקים בכתיבה ממוקדת (בלי להוריד את כל עץ הגיבויים).
    async _dailyCoursesBackup(raw) {
        if (!this.db || !raw) return;
        if (typeof _isDemoMode === 'function' && _isDemoMode()) return;
        const today = _localDateStr(new Date());
        if (this._lastCoursesBackupDay === today) return;
        this._lastCoursesBackupDay = today;
        try {
            const ref = this.db.ref('courses_backups/' + today);
            if ((await ref.child('savedAt').once('value')).exists()) return;
            await ref.set({ savedAt: Date.now(), savedBy: (typeof currentUserName !== 'undefined' && currentUserName) || 'system', courses: raw });
            const prune = {};
            for (let i = 15; i <= 30; i++) { const d = new Date(); d.setDate(d.getDate() - i); prune[_localDateStr(d)] = null; }
            await this.db.ref('courses_backups').update(prune);
        } catch(e) { console.warn('courses daily backup:', e); }
    },

    // 2026-11-08, #268, לפי בקשת לביא (חיזוק אחרי #265): _saveCourses כבר לא כותבת
    // את כל עץ courses_v20 מהזיכרון (.set). זה היה מוחק חניכים/קורסים שנוספו ממכשיר
    // אחר אחרי שהטאב נטען, ומחזיר שדות ישנים (קורס ראשי, עדיפות). עכשיו:
    //   • קורס שלא קיים ב-Firebase (חדש) — נכתב במלואו, כולל חניכים.
    //   • קורס קיים — רק שדות מטא-דאטה (בלי trainees/resourceGroups), ורק של הקורסים
    //     שהשתנו אם הועברה רשימה (changedIds); בלי רשימה — של כולם (ברירת מחדל/סדר).
    //   • קורס שנמחק בטאב הזה (היה ב-Firebase בטעינה, אין בזיכרון) — נמחק במפורש.
    //   • אם הקורסים מעולם לא נקראו מ-Firebase בסשן הזה — לא כותבים כלום (נמנע
    //     מצב שבו גיבוי localStorage ישן או "קורס ברירת מחדל" חדש דורסים את השרת).
    async _saveCourses(changedIds) {
        const coursesToSave = this.courses.filter(c => !c._temp);
        if (!(typeof _isDemoMode === 'function' && _isDemoMode())) {
            try { localStorage.setItem('trainee_courses', JSON.stringify(coursesToSave)); } catch(e) {}
        }
        if (this.coursesRef && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
            if (!this._fbCourseIds) {
                console.warn('_saveCourses: courses were never loaded from Firebase in this session — Firebase write skipped');
                if (typeof showToast === 'function') showToast('⚠️ השינוי נשמר רק מקומית — הקורסים לא נטענו מהשרת. רענן את הדף ונסה שוב', 'warning');
                return false;
            }
            try {
                const upd = {};
                const memIds = new Set(this.courses.map(c => c.id));
                coursesToSave.forEach(c => {
                    if (!this._fbCourseIds.has(c.id)) {
                        const tData = {};
                        (c.trainees || []).forEach(t => { tData[this._fbKey(t.id)] = t; });
                        upd[c.id] = { ...c, trainees: tData };
                        return;
                    }
                    if (Array.isArray(changedIds) && !changedIds.includes(c.id)) return;
                    Object.keys(c).forEach(k => {
                        if (k === 'trainees' || k === 'resourceGroups' || k === '_temp' || c[k] === undefined) return;
                        upd[c.id + '/' + k] = c[k];
                    });
                });
                this._fbCourseIds.forEach(id => { if (!memIds.has(id) && this._fbCourseKeys && this._fbCourseKeys.has(id)) upd[id] = null; });
                if (!Object.keys(upd).length) return true;
                return this.coursesRef.update(upd).then(() => {
                    Object.keys(upd).forEach(k => {
                        if (k.includes('/')) return;
                        if (upd[k] === null) { this._fbCourseIds.delete(k); this._fbCourseKeys && this._fbCourseKeys.delete(k); }
                        else { this._fbCourseIds.add(k); this._fbCourseKeys && this._fbCourseKeys.add(k); }
                    });
                    return true;
                }).catch(err => {
                    console.error('_saveCourses failed:', err);
                    if (typeof showToast === 'function') showToast('❌ שמירת הקורסים נכשלה — בדוק חיבור אינטרנט (' + (err && err.message || err) + ')', 'error');
                    return false;
                });
            } catch(e) {
                console.warn('_saveCourses:', e);
                if (typeof showToast === 'function') showToast('❌ שמירת הקורסים נכשלה (שגיאה מקומית: ' + (e && e.message || e) + ')', 'error');
                return false;
            }
        }
        return true;
    },

    // חלוקת קבוצות תיעדוף (א׳/ב׳/ג׳) — שיוך יחיד לחניך, נשמר על הקורס הפעיל.
    // admin בלבד (נאכף גם ב-JS כאן, לא רק בהסתרת ה-select בתצוגה).
    traineeTypeName(t) {
        const x = this._traineeTypes().find(y => y.id === (t && t.typeId));
        return x ? x.name : '';
    },

    setTraineeGroup(traineeId, group) {
        if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
        const course = this.courses.find(c => c.id === this.currentCourseId);
        if (!course) return;
        if (!course.resourceGroups) course.resourceGroups = {};
        const key = this._fbKey(traineeId);
        if (group) course.resourceGroups[key] = group;
        else delete course.resourceGroups[key];
        // #268: כתיבה ממוקדת לשיוך הבודד הזה בלבד (קודם: _saveCourses על כל העץ).
        try { localStorage.setItem('trainee_courses', JSON.stringify(this.courses.filter(c => !c._temp))); } catch(e) {}
        if (this.coursesRef && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
            this.coursesRef.child(course.id).child('resourceGroups').child(key).set(group || null).catch(err => {
                console.warn('setTraineeGroup:', err);
                if (typeof showToast === 'function') showToast('⚠️ השיוך נשמר רק מקומית', 'warning');
            });
        }
        try { _renderResourceGroupsBody(); } catch(e) {}
        try { if (typeof tsdLoadTrainees === 'function') tsdLoadTrainees(true); } catch(e) {} // #334
    },

    switchCourse(courseId) {
        if (!courseId) return;
        const course = this.courses.find(c => c.id === courseId);
        if (!course) return;
        this.currentCourseId = courseId;
        // במצב דמו — שומר על חניכי הדמו, לא מחליף לנתוני האמת של הקורס
        if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            const d = _loadDemoTraineeData();
            if (d) { this.trainees = d.trainees || []; }
        } else {
            this.trainees = course.trainees || [];
        }
        this.renderList();
        this.renderInsTags();
        this._updateCourseSelector();
        // Refresh the analytics dashboard (risk/inactive/scores) to reflect the newly selected course
        window._traineeSummaryCache = null;
        try{_renderTraineeSummaryPanel();}catch(e){}
        const isArchived = course.status === 'archived';
        // Disable add-trainee button for archived courses
        const addBtn = this.$('ts-add-trainee-btn');
        if (addBtn) addBtn.style.opacity = isArchived ? '0.4' : '1';
        if (addBtn) addBtn.style.pointerEvents = isArchived ? 'none' : '';
        if (isArchived) showToast('📦 מצב ארכיון — הצגה בלבד', 'info');
    },

    _updateCourseSelector() {
        const sel = this.$('ts-course-select');
        if (!sel || !this.courses.length) return;
        const priorityLabel = {1:'ראשי', 2:'משני', 3:'שלישי'};
        sel.innerHTML = this.courses.filter(c => !c._temp).map(c => {
            const label = c.isDefault ? ` ⭐` : '';
            const arch  = c.status === 'archived' ? ' 📦' : c.status === 'completed' ? ' 🏁' : '';
            const pLabel = priorityLabel[c.priority] ? ` [${priorityLabel[c.priority]}]` : '';
            return `<option value="${c.id}" ${c.id === this.currentCourseId ? 'selected' : ''}>
                ${_esc(c.name)}${pLabel}${label}${arch}
            </option>`;
        }).join('');
    },

    addCourseFromSettings() {
        const nameEl = this.$('ts-new-course-name');
        const dateEl = this.$('ts-new-course-date');
        if (!nameEl || !dateEl) return;
        const name = nameEl.value.trim();
        const startDate = dateEl.value || new Date().toISOString().slice(0,10);
        if (!name) { showToast('יש להזין שם לקורס', 'warning'); return; }

        // Next priority = max existing + 1
        const maxPriority = Math.max(0, ...this.courses.map(c => c.priority || 0));
        const newCourse = {
            id: 'course_' + Date.now(),
            name,
            startDate,
            priority: maxPriority + 1,
            isDefault: false,
            status: 'active',
            trainees: [],
            resourceGroups: {}
        };
        this.courses.push(newCourse);
        this._saveCourses([newCourse.id]);
        nameEl.value = '';
        dateEl.value = '';
        this._renderTab_courses();
        this._updateCourseSelector();
        showToast('✅ קורס "' + name + '" נוצר', 'success');
    },

    _renderTab_courses() {
        const list = this.$('ts-courses-list');
        if (!list) return;
        const priorityLabel = {1:'ראשי', 2:'משני', 3:'שלישי', 4:'רביעי'};

        if (!this.courses.length) {
            list.innerHTML = '<div style="color:#aaa;text-align:center;padding:16px;">אין קורסים</div>';
            return;
        }

        list.innerHTML = this.courses.filter(c => !c._temp).map((course, idx) => {
            const isDefault = course.isDefault;
            const isArchived = course.status === 'archived';
            const pLabel = priorityLabel[course.priority] || `עדיפות ${course.priority}`;
            const traineeCount = (course.trainees || []).length;
            const bgColor = isArchived ? '#f8f8f8' : isDefault ? '#f0fff4' : '#f8faff';
            const borderColor = isDefault ? '#27ae60' : '#e0e8f5';

            return `<div style="background:${bgColor};border:1.5px solid ${borderColor};border-radius:10px;padding:12px 14px;margin-bottom:8px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div style="flex:1;min-width:120px;">
                  <input data-ts-course-name="${course.id}" value="${_esc(course.name)}"
                    style="font-size:14px;font-weight:bold;color:#1a2a3a;border:none;background:transparent;
                           border-bottom:1.5px solid ${isDefault?'#27ae60':'#ddd'};padding:2px 4px;width:100%;direction:rtl;"
                    onchange="TraineeSystem._renameCourse('${course.id}',this.value)">
                  <div style="font-size:11px;color:#888;margin-top:4px;">
                    📅 ${course.startDate || '—'} &nbsp;|&nbsp;
                    👥 ${traineeCount} חניכים
                    ${isDefault ? ' &nbsp;|&nbsp; <span style="color:#27ae60;font-weight:bold;">⭐ ברירת מחדל</span>' : ''}
                    ${isArchived ? ' &nbsp;|&nbsp; <span style="color:#888;">📦 ארכיון</span>' : ''}
                    ${course.status === 'completed' ? ' &nbsp;|&nbsp; <span style="color:#1e8449;font-weight:bold;">🏁 הסתיים' + (course.completedAt ? ' ' + new Date(course.completedAt).toLocaleDateString('he-IL') : '') + '</span>' : ''}
                  </div>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                  <span style="font-size:11px;background:${isArchived?'#eee':'#e8f4fd'};color:${isArchived?'#888':'#2980b9'};
                    padding:2px 8px;border-radius:10px;font-weight:600;">${pLabel}</span>
                  <button onclick="try{_openCourseReport('${course.id}');}catch(e){console.warn(e);}"
                    style="padding:4px 10px;background:#2c3e50;color:white;border:none;border-radius:6px;cursor:pointer;font-size:11px;width:auto !important;">📋 דוח קורס</button>
                  <button onclick="try{_openCourseRecovery('${course.id}');}catch(e){console.warn(e);}" title="שחזור חניכים ושיעורים מתוך טופסי סיכום יום"
                    style="padding:4px 10px;background:#fff;color:#1a5276;border:1px solid #aac4dd;border-radius:6px;cursor:pointer;font-size:11px;width:auto !important;">🛟 שחזור מטפסים</button>
                  ${!isDefault && !isArchived ? `<button data-ts-set-default="${course.id}"
                    style="padding:4px 10px;background:#27ae60;color:white;border:none;border-radius:6px;
                           cursor:pointer;font-size:11px;width:auto !important;">⭐ הגדר ראשי</button>` : ''}
                  ${!isArchived ? `<button data-ts-move-up="${course.id}"
                    style="padding:4px 8px;background:#f0f4f8;border:1px solid #ddd;border-radius:6px;
                           cursor:pointer;font-size:11px;width:auto !important;" title="העלה עדיפות">↑</button>
                  <button data-ts-archive="${course.id}"
                    style="padding:4px 10px;background:#e67e22;color:white;border:none;border-radius:6px;
                           cursor:pointer;font-size:11px;width:auto !important;">📦 ארכב</button>` : ''}
                  ${isArchived ? `<button data-ts-restore="${course.id}"
                    style="padding:4px 10px;background:#3498db;color:white;border:none;border-radius:6px;
                           cursor:pointer;font-size:11px;width:auto !important;">↩ שחזר</button>` : ''}
                  <button data-ts-delete-course="${course.id}"
                    style="padding:4px 8px;background:none;border:1px solid #e74c3c;color:#e74c3c;
                           border-radius:6px;cursor:pointer;font-size:11px;width:auto !important;"
                    title="מחק קורס">🗑</button>
                </div>
              </div>
            </div>`;
        }).join('');

        // Bind events
        list.querySelectorAll('[data-ts-set-default]').forEach(btn => {
            btn.addEventListener('click', () => this._setDefaultCourse(btn.dataset.tsSetDefault));
        });
        list.querySelectorAll('[data-ts-archive]').forEach(btn => {
            btn.addEventListener('click', () => this._archiveCourse(btn.dataset.tsArchive));
        });
        list.querySelectorAll('[data-ts-restore]').forEach(btn => {
            btn.addEventListener('click', () => this._restoreCourse(btn.dataset.tsRestore));
        });
        list.querySelectorAll('[data-ts-delete-course]').forEach(btn => {
            btn.addEventListener('click', () => this._deleteCourse(btn.dataset.tsDeleteCourse));
        });
        list.querySelectorAll('[data-ts-move-up]').forEach(btn => {
            btn.addEventListener('click', () => this._moveCourseUp(btn.dataset.tsMoveUp));
        });
    },

    _renameCourse(courseId, newName) {
        const course = this.courses.find(c => c.id === courseId);
        if (course && newName.trim()) {
            course.name = newName.trim();
            this._saveCourses([courseId]);
            this._updateCourseSelector();
        }
    },

    _setDefaultCourse(courseId) {
        this.courses.forEach(c => { c.isDefault = (c.id === courseId); });
        // Re-sort so default gets priority 1
        const def = this.courses.find(c => c.id === courseId);
        if (def) def.priority = 1;
        this.courses.filter(c => c.id !== courseId).forEach((c,i) => { if(!c.isDefault) c.priority = i+2; });
        this.courses.sort((a,b) => (a.priority||99)-(b.priority||99));
        // Fix #62: immediately load & display the new default course's trainees
        // (previously only _updateCourseSelector() ran — dropdown updated but list/dashboard stayed on the old course).
        this.switchCourse(courseId);
        this._renderTab_courses();
        // Fix #66: only show "success" once the Firebase write is CONFIRMED — not just attempted.
        // _saveCourses() now returns a Promise; if it resolves false, a red error toast already fired.
        this._saveCourses().then(ok => {
            if (ok && typeof showToast === 'function') showToast('⭐ קורס "' + def?.name + '" הוגדר כברירת מחדל', 'success');
        });
    },

    _archiveCourse(courseId) {
        if (!confirm('להעביר את הקורס לארכיון?')) return;
        const course = this.courses.find(c => c.id === courseId);
        if (!course) return;
        if (course.isDefault) {
            showToast('לא ניתן לארכב את קורס ברירת המחדל — הגדר קורס אחר תחילה', 'warning');
            return;
        }
        course.status = 'archived';
        this._saveCourses([courseId]);
        this._renderTab_courses();
        this._updateCourseSelector();
        showToast('📦 הקורס הועבר לארכיון', 'info');
    },

    _restoreCourse(courseId) {
        const course = this.courses.find(c => c.id === courseId);
        if (course) { course.status = 'active'; this._saveCourses([courseId]); this._renderTab_courses(); this._updateCourseSelector(); }
    },

    _deleteCourse(courseId) {
        const course = this.courses.find(c => c.id === courseId);
        if (!course) return;
        if (course.isDefault) { showToast('לא ניתן למחוק את קורס ברירת המחדל', 'warning'); return; }
        const count = (course.trainees||[]).length;
        if (!confirm(`למחוק את הקורס "${course.name}"?${count ? `
שים לב: ${count} חניכים יימחקו לצמיתות.` : ''}`)) return;
        // Fix #68: same false-positive pattern as #66/#67 -- this used to show "נמחק" the
        // instant the course left the in-memory array, regardless of whether the Firebase
        // save actually succeeded. If _saveCourses() failed (bad key, network, etc.) the
        // deletion looked successful in the UI but never reached Firebase -- so the course
        // reappeared on next load/login, exactly like the earlier "default course reverts" bug.
        const removedIdx = this.courses.findIndex(c => c.id === courseId);
        const wasCurrent = this.currentCourseId === courseId;
        this.courses = this.courses.filter(c => c.id !== courseId);
        if (wasCurrent) {
            const def = this.courses.find(c=>c.isDefault) || this.courses[0];
            if (def) this.switchCourse(def.id);
        }
        this._renderTab_courses();
        this._updateCourseSelector();
        this._saveCourses([]).then(ok => {
            if (ok) {
                showToast('🗑 הקורס נמחק', 'info');
            } else {
                // Save failed -- roll back the local removal so the UI matches Firebase reality
                // instead of lying about a deletion that never actually happened.
                this.courses.splice(removedIdx, 0, course);
                this.courses.sort((a,b) => (a.priority||99)-(b.priority||99));
                if (wasCurrent) this.switchCourse(courseId);
                this._renderTab_courses();
                this._updateCourseSelector();
            }
        });
    },

    _moveCourseUp(courseId) {
        const idx = this.courses.findIndex(c => c.id === courseId);
        if (idx <= 0) return;
        [this.courses[idx-1], this.courses[idx]] = [this.courses[idx], this.courses[idx-1]];
        this.courses.forEach((c,i) => { c.priority = i+1; });
        this._saveCourses();
        this._renderTab_courses();
        this._updateCourseSelector();
    },

    // Public: get trainees from default course (for trip assignment)
    getDefaultCourseTrainees() {
        const def = this.courses.find(c => c.isDefault) || this.courses[0];
        return (def ? def.trainees : this.trainees) || [];
    }
};

