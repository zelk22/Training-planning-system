// ── TRAINEE SUMMARY ANALYTICS ENGINE ─────────────────────────────
// V100 Trainee Summary Dashboard - Logic Engine (no DOM)
// Read-only, in-memory only. All data already loaded in TraineeSystem.

// 2026-08-19: תמונת מצב "demo_trainee_data" נשמרת עם תאריכים אבסולוטיים מחושבים.
// בלי תוקף, הפעלה עתידית הייתה ממשיכה להשתמש בתמונת מצב ישנה עם "ימים מאז שיעור"
// שרק הולכים ומתיישנים. עכשיו: תמונת מצב פגה אחרי 24 שעות ונוצרת מחדש אוטומטית.
const DEMO_TRAINEE_DATA_MAX_AGE_MS = 24*60*60*1000;
function _saveDemoTraineeData(trainees, instructors) {
  try { localStorage.setItem('demo_trainee_data', JSON.stringify({trainees, instructors, savedAt: Date.now()})); } catch(e) {}
}
function _loadDemoTraineeData() {
  try {
    const raw = localStorage.getItem('demo_trainee_data');
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (!d.savedAt || (Date.now() - d.savedAt) > DEMO_TRAINEE_DATA_MAX_AGE_MS) return null;
    return d;
  } catch(e) { return null; }
}

const TRAINEE_SUMMARY_CONFIG_KEY = 'v100_trainee_summary_config';

// 2026-08-19: תוקן באג משמעותי — חישוב ממוצע דרש בעבר שכל 5 המיומנויות ימולאו
// (l.s1!=null && ... && l.s5!=null) כדי שהשיעור ייחשב בכלל. במציאות מדריכים
// לא תמיד ממלאים את כל המיומנויות — כתוצאה, אף שיעור אמיתי לא נחשב, וממוצע/רמה/
// מגמה יצאו תמיד N/A או ריקים, לא משנה כמה משובים מולאו בפועל.
//
// עודכן לבקשת לביא: מילוי חלקי מותר בחופשיות רק בתחילת כל שלב (1-10 בסיטאדיס,
// 1-3 באורבוס — ניתן לקביעה). מהשיעור שאחריו ואילך נדרש אחוז מיומנויות מוגדר
// (ברירת מחדל 80%, מעוגל למטה) כדי שהשיעור ייחשב בחישוב הממוצע/רמה/מגמה.
// תומך גם במספר מיומנויות דינמי (לא בהכרח בדיוק 5) — נגזר מ-TraineeSystem.settings.skills.
function _getSkillIds() {
  if (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings?.skills?.length) {
    return TraineeSystem.settings.skills.map(s => s.id);
  }
  return ['s1','s2','s3','s4','s5'];
}

// 2026-09-03, לפי בקשת לביא: איחוד מיומנויות פעילות + "בגמלאות" (נמחקו אך
// לא נשכחות — ראה retiredSkillIds ב-_renderTab_skills). משמש רק לחישוב
// ממוצעים/סף-מילוי היסטורי (_lessonMeetsScoreThreshold/_lessonScoreAvg) —
// לא לתצוגת עמודות/שדות דירוג, שם ממשיכים להשתמש רק ב-_getSkillIds (הרשימה
// הפעילה בלבד), כדי שמיומנות שנמחקה לא תחזור להיות ניתנת-לדירוג.
function _getAllKnownSkillIds() {
  const active = _getSkillIds();
  const retired = (typeof TraineeSystem !== 'undefined' && Array.isArray(TraineeSystem.settings?.retiredSkillIds))
    ? TraineeSystem.settings.retiredSkillIds : [];
  return Array.from(new Set([...active, ...retired]));
}

// 2026-11-09, #269, לפי בקשת לביא: תג הרמה/הדשבורד (5.2) לא תאם את "סטטוס כשירות"
// (80%) — התג מיצע גם מיומנויות "בגמלאות" שנשמרו ברשומת השיעור לצד המיומנות
// הפעילה. לביא אישר שהחישוב לפי המיומנויות הפעילות הוא הנכון. הכלל: בשיעור שבו
// דורגה לפחות מיומנות פעילה אחת — רק המיומנויות הפעילות נספרות; מיומנויות
// בגמלאות נספרות רק בשיעורים היסטוריים שאין בהם אף מיומנות פעילה (כדי לא לאבד
// את ציוני העבר — ההחלטה מ-2026-09-03 נשמרת עבורם).
function _lessonScoreSkillIds(l) {
  const active = _getSkillIds();
  if (l && active.some(id => l[id] != null)) return active;
  return _getAllKnownSkillIds();
}

function _lessonMeetsScoreThreshold(l) {
  const skillIds = _lessonScoreSkillIds(l);
  const filledCount = skillIds.filter(id => l[id] != null).length;
  if (filledCount === 0) return false;

  const cfg = _getTraineeSummaryConfig();
  const lessonNum = (l.lessonNums && l.lessonNums.length) ? Math.max(...l.lessonNums) : null;

  let cutoff = null; // null = אין סף לשלב הזה — מילוי חלקי תמיד מספיק (כמו קודם)
  // מסלולים ספרינט 1: לפי שלב (אין כאן הקשר חניך → מסלול ברירת מחדל, כמו קודם).
  const _cutRole = _trackRoleOfMission(null, l.mission);
  if (_cutRole === 'main') {
    cutoff = cfg.sitadisFullScoreFrom;
  } else if (_cutRole === 'conv') {
    cutoff = cfg.orbusFullScoreFrom;
  }

  if (cutoff === null || lessonNum === null || lessonNum < cutoff) return true;

  const required = Math.floor((cfg.partialScorePct / 100) * skillIds.length);
  return filledCount >= required;
}

function _lessonScoreAvg(l) {
  if (!_lessonMeetsScoreThreshold(l)) return null;
  const skillIds = _lessonScoreSkillIds(l);
  const vals = skillIds.map(id => l[id]).filter(v => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

// ═══════════════════════════════════════════════════════════
// גרף SVG פשוט (בלי ספריות חיצוניות) — משמש לגרף "ציון לאורך שיעורים" בתיק
// חניך. 2026-08-30, לפי בקשת לביא: שאר 3 הגרפים (התפלגות שלבים/ציונים,
// התקדמות קורס) הוסרו — לא נמצאו שימושיים, וכדי לא להעמיס את הקוד.
// ═══════════════════════════════════════════════════════════

// גרף קו כרונולוגי. points: [{x:'תווית', y:number}]
function _svgLineChart(points, opts) {
  opts = opts || {};
  if (!points || points.length < 2) {
    return '<div style="color:#aaa;font-size:12px;text-align:center;padding:24px;">אין מספיק נתונים לאורך זמן להצגת גרף (צריך לפחות 2 נקודות זמן)</div>';
  }
  var w = opts.width || 560, h = opts.height || 200;
  var padL = 34, padR = 14, padT = 14, padB = 26;
  var chartW = w - padL - padR, chartH = h - padT - padB;
  var minY = opts.minY != null ? opts.minY : Math.min.apply(null, points.map(function(p){ return p.y; }));
  var maxY = opts.maxY != null ? opts.maxY : Math.max.apply(null, points.map(function(p){ return p.y; }));
  if (maxY === minY) { maxY += 1; minY -= 1; }
  var stepX = chartW / (points.length - 1);
  function px(i){ return padL + i * stepX; }
  function py(v){ return padT + chartH - ((v - minY) / (maxY - minY)) * chartH; }
  var pathD = points.map(function(p, i){ return (i===0?'M':'L') + px(i).toFixed(1) + ',' + py(p.y).toFixed(1); }).join(' ');
  var color = opts.color || '#2980b9';
  var dots = points.map(function(p, i){ return '<circle cx="' + px(i).toFixed(1) + '" cy="' + py(p.y).toFixed(1) + '" r="3.5" fill="' + color + '"><title>' + _esc(String(p.x)) + ': ' + p.y.toFixed(1) + '</title></circle>'; }).join('');
  var showEvery = Math.max(1, Math.ceil(points.length / 6));
  var xLabels = points.map(function(p, i){
    if (i % showEvery !== 0 && i !== points.length - 1) return '';
    return '<text x="' + px(i).toFixed(1) + '" y="' + (h - 8) + '" font-size="10" text-anchor="middle" fill="#888">' + _esc(String(p.x)) + '</text>';
  }).join('');
  var grid = [minY, (minY + maxY) / 2, maxY].map(function(v){
    var y = py(v);
    return '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '" stroke="#eee" stroke-width="1"></line>'
      + '<text x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" font-size="10" text-anchor="end" fill="#999">' + v.toFixed(1) + '</text>';
  }).join('');
  return '<svg viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="' + h + '" style="max-width:100%;">' + grid
    + '<path d="' + pathD + '" fill="none" stroke="' + color + '" stroke-width="2.5"></path>' + dots + xLabels + '</svg>';
}

// 2026-08-19: תג רמה/סטטוס בתיק החניך עצמו — היה קיים רק על הכרטיס ברשימה
// הראשית (level-red/yellow/green), לא בתיק הפרטני. אותו חישוב וספים בדיוק.
function _renderDetailLevelBadge(t) {
  const el = document.getElementById('det-level-badge');
  if (!el) return;
  const scored = (t.lessons || []).filter(l => _lessonScoreAvg(l) !== null);
  if (!scored.length) { el.innerHTML = ''; return; }
  const avg = scored.reduce((s, l) => s + _lessonScoreAvg(l), 0) / scored.length;
  const cfg = (typeof _getTraineeSummaryConfig === 'function')
    ? _getTraineeSummaryConfig() : { lowScoreRed: 5, lowScoreOrange: 8 };
  const [label, bg, fg] = avg < cfg.lowScoreRed    ? ['🔴 מתקשה', '#fdecea', '#c0392b']
                         : avg < cfg.lowScoreOrange ? ['🟡 בינוני', '#fef9e7', '#b7860b']
                         :                            ['🟢 מתקדם', '#eafaf1', '#1e8449'];
  el.innerHTML = `<span style="background:${bg};color:${fg};font-size:13px;font-weight:bold;padding:4px 12px;border-radius:14px;">${label} · ${avg.toFixed(1)}</span>`;
}

// 2026-08-30, לפי בקשת לביא: גרף אישי לחניך — ציון (ממוצע מיומנויות, 0–10)
// לאורך שיעורים בפועל, בסדר כרונולוגי לפי תאריך. מציג חזותית את אותה מגמה
// שכבר מחושבת כטקסט/חץ (t.trend) בדשבורד הכללי, אבל בתיק החניך הפרטני.
// מתקפל, מכווץ כברירת מחדל (אותה תבנית כמו "חלוקת קבוצות תיעדוף").
function _renderTraineeProgressChart(t) {
  const el = document.getElementById('det-progress-chart');
  if (!el) return;
  const scored = (t.lessons || [])
    .filter(l => l.date && _lessonScoreAvg(l) !== null)
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  if (scored.length < 2) { el.innerHTML = ''; window._detProgressPoints = null; return; }
  window._detProgressPoints = scored.map((l, i) => ({ x: i + 1, y: _lessonScoreAvg(l) }));
  el.innerHTML = '<div style="background:#fafbfc;border:1px solid #edf2f7;border-radius:10px;padding:10px 14px;">'
    + '<button onclick="try{_toggleDetProgressChart();}catch(e){}" style="width:100%;background:none;border:none;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:space-between;font-family:inherit;">'
    + '<span style="font-size:0.85em;font-weight:700;color:#718096;">📈 ציון לאורך שיעורים</span>'
    + '<span id="det-progress-arrow" style="font-size:10px;color:#aaa;">&#9654;</span></button>'
    + '<div id="det-progress-body" style="display:none;margin-top:10px;"></div>'
    + '</div>';
}

function _toggleDetProgressChart() {
  const body  = document.getElementById('det-progress-body');
  const arrow = document.getElementById('det-progress-arrow');
  if (!body) return;
  const open = body.style.display === 'block';
  if (open) {
    body.style.display = 'none';
    if (arrow) arrow.innerHTML = '&#9654;';
    return;
  }
  body.style.display = 'block';
  if (arrow) arrow.innerHTML = '&#9660;';
  if (window._detProgressPoints) body.innerHTML = _svgLineChart(window._detProgressPoints, { minY: 0, maxY: 10 });
}

function _getTraineeSummaryConfig() {
  const defaults = {
    inactiveDaysAlert:   21,
    lowScoreRed:         5,
    lowScoreOrange:      8,
    extraHoursRiskCount: 2,
    // 2026-08-19: מילוי חלקי של מיומנויות מותר עד שיעור מסוים בכל שלב (ללא מינימום),
    // ומהשיעור שאחריו ואילך נדרש אחוז מיומנויות (partialScorePct) לפחות כדי שהשיעור
    // ייחשב "מדווח כראוי" ויוכנס לחישוב הממוצע/רמה/מגמה.
    sitadisFullScoreFrom: 11,  // 1-10 בסיטאדיס: מילוי חלקי חופשי. מ-11 ואילך: נדרש האחוז.
    orbusFullScoreFrom:   4,   // 1-3 באורבוס: מילוי חלקי חופשי. מ-4 ואילך: נדרש האחוז.
    partialScorePct:      80,  // אחוז המיומנויות הנדרש (מעוגל למטה) מהשיעור-סף ואילך
  };
  try {
    const saved = JSON.parse(
      localStorage.getItem(TRAINEE_SUMMARY_CONFIG_KEY) || '{}'
    );
    return { ...defaults, ...saved };
  } catch(e) {
    return defaults;
  }
}

// 2026-12-20, #298: שלבים ידניים אחרי החניכה (t.postStage, מסומן ע"י מנהל בתיק החניך).
const _POST_STAGE_LABEL = { independent: 'נהיגה עצמאית', certification: 'מעבר למחלקת נהגים' };

// 2026-08-23, לפי בקשת לביא: חונכים (mentor) רואים ברשימת "ניהול חניכים" רק
// חניכים שהגיעו בפועל לשלב החניכה (שלב מאוחד, #297) — לא לפני.
// אותו חישוב בדיוק כמו "stage" ב-_generateTraineeSummary למטה, כדי שהשתיים
// יישארו תואמות (מי שנחשב "בחניכה" בדשבורד הוא בדיוק מי שיוצג לחונך).
function _traineeStageIsChinuch(t) {
  try {
    const passMap = window._milestonePassMap || {};
    const lessons = t.lessons || [];
    // מסלולים ספרינט 1: שלבים לפי המסלול של החניך.
    const maxSitadis = _trackMaxLesson(t, 'main', { mathMax: true });
    const maxOrbus = _trackMaxLesson(t, 'conv', { mathMax: true });
    const msEntry = passMap[(typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey(t.id) : String(t.id)] || {}; // 2026-10-06, #259
    // 2026-09-09, לפי בקשת לביא: chinuch-ms הוסר (כפילות ל-testOrbus). מקור
    // האמת היחיד לזכאות-לחניכה הוא כעת testOrbus (ידני או אוטומטי לפי סף אורבוס).
    const _thrOrbGate = _trackMilestoneThreshold(t, 'testOrbus'); // מסלולים ספרינט 2
    // מסלולים ספרינט 3: מסלול ללא חניכה — החניך לא מופיע לחונכים. מסלול בלי
    // הסבה — השער הוא טסט הסיום של ההכשרה לנהג.
    if (!_trackHasChinuch(t)) return false;
    const chinuchMs = _trackStage(t, 'conv')
      ? !!(msEntry['testOrbus'] || maxOrbus >= _thrOrbGate)
      : _trackFinalPassed(t, msEntry);
    const maxChinuch = lessons.reduce((acc, l) => {
      if (l.mission === 'חניכה') acc += (l.lessonNums || []).length;
      return acc;
    }, 0);
    // 2026-12-19, #297: שלב "חניכה" מאוחד — חונך רואה כל מי שעבר את טסט הסיום/אורבוס (גם בלי שיעור חניכה עדיין).
    return !!chinuchMs;
  } catch(e) { return false; }
}

function _generateTraineeSummary() {
  // Guard
  if (typeof TraineeSystem === 'undefined' || !TraineeSystem.trainees) {
    return { _error: 'TraineeSystem not ready', _empty: true };
  }

  const cfg      = _getTraineeSummaryConfig();
  // Fix #78: archived (soft-deleted) trainees no longer count toward the dashboard/alerts --
  // they've left the course, so they shouldn't show up as "active" or trigger risk alerts,
  // even though their record is still preserved in Firebase for history/documentation.
  // #285: כל החניכים בקורס (כולל סטטוס סופי) נספרים ב"חניכים", בממוצעים ובהתפלגויות.
  // "פעילים" = מי שאין לו סטטוס סופי. התרעות פעולה (מתקשה/חוסר פעילות/מידע/מגמה)
  // לא מוצגות לחניך שסיים/נשר — אין עליהן מה לעשות.
  const trainees = (TraineeSystem.trainees || []);
  const passMap  = window._milestonePassMap || {};
  const now      = Date.now();

  const activeTrainees = trainees.filter(t => !t.archived);
  const active = trainees.filter(t => (t.lessons || []).length > 0); // שם היסטורי: "עם דיווחים"

  const perTrainee = active.map(t => {
    const lessons = t.lessons || [];

    // מסלולים ספרינט 1: הכשרה לנהג (main) והסבה לנייד (conv) לפי המסלול.
    // שמות המשתנים maxSitadis/maxOrbus נשמרו — במסלול ברירת המחדל הם זהים.
    const maxSitadis = _trackMaxLesson(t, 'main', { mathMax: true });
    const maxOrbus = _trackMaxLesson(t, 'conv', { mathMax: true });

    // Extra hours
    const extraHoursCount = lessons.filter(l =>
      l.mission === 'כשירות מעשית/ שעות נוספות' ||
      l.mission === 'שעות נוספות'
    ).length;

    // Scores
    const scoredLessons = lessons.filter(l => _lessonScoreAvg(l) !== null);
    const avgScore = scoredLessons.length
      ? scoredLessons.reduce((sum, l) => sum + _lessonScoreAvg(l), 0) / scoredLessons.length
      : null;

    const recentAvg = scoredLessons.length >= 3
      ? scoredLessons.slice(-3).reduce((sum, l) => sum + _lessonScoreAvg(l), 0) / 3
      : avgScore;

    // Trend
    let trend = 'stable';
    if (scoredLessons.length >= 6) {
      const prev3Avg = scoredLessons.slice(-6, -3)
        .reduce((sum, l) => sum + _lessonScoreAvg(l), 0) / 3;
      const diff = (recentAvg || 0) - prev3Avg;
      if (diff >= 1)  trend = 'improving';
      if (diff <= -1) trend = 'declining';
    }

    // Last activity
    const lastLessonDate = lessons
      .map(l => l.date).filter(Boolean).sort().slice(-1)[0] || null;
    const daysSinceLast = lastLessonDate
      ? Math.floor(
          (now - new Date(lastLessonDate + 'T12:00:00').getTime()) / 86400000
        )
      : null;

    // Milestones — OR-based ("הגיע בכל דרך": ידני או סף-שיעורים אוטומטי) — עדיין
    // משמש להתרעות "שעות נוספות תקועות" בלבד (למטה), לא לקביעת stage יותר.
    const msEntry  = passMap[(typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey(t.id) : String(t.id)] || {}; // 2026-10-06, #259
    const _thrOrbGateSum = _trackMilestoneThreshold(t, 'testOrbus'); // מסלולים ספרינט 2
    // 2026-10-01, #254: _thrSitadisTarget = יעד שיעורי סיטאדיס אישי לחניך (ברירת מחדל 50).
    const _thrSitadisTarget = (typeof _sitadisTarget === 'function') ? _sitadisTarget(t) : 50;
    const msStatus = {
      test10:    !!(msEntry.test10    || maxSitadis >= _trackTechEnd(t)),
      test30:    !!(msEntry.test30    || maxSitadis >= _trackOpEnd(t)),
      test50:    !!(msEntry.test50    || maxSitadis >= _thrSitadisTarget),
      chinuchMs: _trackStage(t, 'conv') ? !!(msEntry['testOrbus'] || maxOrbus >= _thrOrbGateSum) : _trackFinalPassed(t, msEntry),
    };
    const _hasConv = !!_trackStage(t, 'conv'); // מסלולים ספרינט 3
    // 2026-09-23, #250, לפי בקשת לביא: הפרדה בין "עבר טסט בפועל" (ידני, msEntry)
    // לבין "רק הגיע לסף שיעורים" (אוטומטי). מי שהגיע לסף אך לא סומן כ"עבר"
    // מקבל דלי-ביניים נפרד "⏳ ממתין לטסט X" במקום לקפוץ ישירות לשלב הבא —
    // כך "מוכן לחניכה"/"שלב תפעול"/וכו' מייצגים רק מי שבאמת אושר.
    const manualMilestones = {
      test10:    !!msEntry.test10,
      test30:    !!msEntry.test30,
      test50:    !!msEntry.test50,
      testOrbus: !!msEntry['testOrbus'],
    };

    // Stage
    const maxChinuch = (t.lessons || []).reduce(function(acc, l) {
      if (l.mission === 'חניכה') acc += (l.lessonNums || []).length;
      return acc;
    }, 0);
    // 2026-10-01, #254: אם היעד האישי (_thrSitadisTarget) נמוך מ-30/10, הטסט
    // הסופי-לפני-אורבוס "מתמזג" עם נקודת הביקורת הנמוכה המתאימה (test10/test30)
    // — כדי שלא תידרש סימון כפול לאותו יעד בפועל (למשל יעד=30: סימון test30
    // אחד מספיק, בלי לדרוש גם test50 בנפרד).
    const _techEnd = _trackTechEnd(t), _opEnd = _trackOpEnd(t); // 2026-11-16: גבולות שלב (תפעולי — אישי)
    const _finalCheckKey = _trackMainFinalKey(t);
    let confirmedLevel; // 0..6 — קידום מאושר-ידנית בלבד
    // מסלולים ספרינט 3: במסלול בלי הסבה, טסט הסיום של ההכשרה לנהג הוא הסיום
    // של המסלול (רמה 5/6), ורמה 4 ("השתלמות") לא קיימת.
    const _finalManual = _hasConv ? manualMilestones.testOrbus : manualMilestones[_finalCheckKey];
    if      (_finalManual && maxChinuch > 0)                               confirmedLevel = 6;
    else if (_finalManual)                                                 confirmedLevel = 5;
    else if (_hasConv && manualMilestones[_finalCheckKey])                 confirmedLevel = 4;
    else if (manualMilestones.test30 && _thrSitadisTarget > _opEnd)        confirmedLevel = 3;
    else if (manualMilestones.test10 && _thrSitadisTarget > _techEnd)      confirmedLevel = 2;
    else if (maxSitadis > 0)                                               confirmedLevel = 1;
    else                                                                   confirmedLevel = 0;
    // 2026-11-12, מסלולים ספרינט 4: "השתלמות אורבוס" → "הסבה לנייד" (הרכב — בריחוף),
    // כי ההסבה יכולה להיות גם בסיטאדיס. תחזוקה/תפעול/נוסעים — לפי ההכשרה לנהג של
    // כל חניך, כל סוגי הרישיון יחד (מחושב לפי שלב מאז ספרינט 1).
    const LEVEL_LABELS = ['קורס עיוני','שלב תחזוקה','שלב תפעול','שלב נוסעים','הסבה לנייד','חניכה','חניכה']; // 2026-12-19, #297: "מוכן לחניכה" (5) ו"בחניכה" (6) אוחדו לשלב "חניכה"; confirmedLevel נשאר 5/6 לשאר הלוגיקה
    let stage = LEVEL_LABELS[confirmedLevel];

    // 2026-08-30, לפי בקשת לביא: "טסט ממתין" — הטסט שהעלה את החניך לשלב
    // הבא הגיע אוטומטית (לפי מספר שיעורים) אבל טרם סומן ידנית ע"י מנהל
    // כ"עבר בפועל". מ-#250 ואילך זה קובע דלי נפרד ("⏳ ממתין לטסט X"),
    // לא רק צביעת שם בכתום בתוך הדלי הבא.
    // 2026-11-16: שמות דליי ההמתנה לפי השלב (תחזוקה/תפעול/נוסעים) — גם כשטסט הסיום
    // מתמזג (יעד נמוך) הוא נקרא בשם המפתח שלו. (קודם "⏳ ממתין לטסט יעד (N)" לא
    // הופיע בשורת הממתינים בדשבורד כי לא היה ב-pOrder.)
    const _finalLabel = '⏳ ממתין ל' + _trackTestName(_finalCheckKey);
    let pendingTest = false;
    if      (confirmedLevel === 1 && _thrSitadisTarget > _techEnd  && maxSitadis >= _techEnd)          { pendingTest = true; stage = '⏳ ממתין לטסט תחזוקה'; }
    else if (confirmedLevel === 1 && _thrSitadisTarget <= _techEnd && maxSitadis >= _thrSitadisTarget) { pendingTest = true; stage = _finalLabel; }
    else if (confirmedLevel === 2 && _thrSitadisTarget > _opEnd    && maxSitadis >= _opEnd)            { pendingTest = true; stage = '⏳ ממתין לטסט תפעול'; }
    else if (confirmedLevel === 2 && _thrSitadisTarget <= _opEnd   && maxSitadis >= _thrSitadisTarget) { pendingTest = true; stage = _finalLabel; }
    else if (confirmedLevel === 3 && maxSitadis >= _thrSitadisTarget)                          { pendingTest = true; stage = _finalLabel; }
    else if (confirmedLevel === 4 && maxOrbus  >= _thrOrbGateSum)                              { pendingTest = true; stage = '⏳ ממתין לטסט הסבה'; }
    // 2026-10-06, #261: חניך שמסומן "לא ממשיך לחניכה" ועבר את טסט האורבוס — סיים את
    // המסלול שלו בפועל. דלי נפרד מ"מוכן לחניכה", כדי שהמנהל יזהה שנותר רק לסמן סיום.
    // 2026-12-19, #296 (דשבורד חדש), לפי לביא: חניך שממתין לטסט נספר בתוך השלב שבו הוא נמצא
    // (טכני = טרם סומן שעבר טסט תחזוקה וכו'), עם סימון ⏳ — לא בדלי נפרד. הדלי הישן נשמר ב-pendingLabel.
    const pendingLabel = pendingTest ? stage : null;
    stage = LEVEL_LABELS[confirmedLevel];
    if (_trackNoChinuch(t) && confirmedLevel >= 5) { stage = '🎓 השלים מסלול'; pendingTest = false; } // ספרינט 3: גם מסלול ללא חניכה
    // 2026-12-20, #298: סימון ידני של המנהל (נהיגה עצמאית / הסמכה) גובר על השלב המחושב — רק לחניך פעיל.
    const postStage = (!t.archived && _POST_STAGE_LABEL[t.postStage]) ? t.postStage : null;
    if (postStage) { stage = _POST_STAGE_LABEL[postStage]; pendingTest = false; }
    // 2026-11-08, #267: איזה טסט בדיוק ממתין — לסימון מרוכז מהדשבורד. רמה 1→test10,
    // 2→test30, 3→test50, 4→testOrbus. במקרים שבהם היעד האישי נמוך, _finalCheckKey
    // מתמזג בדיוק לאותם מפתחות (יעד≤10 ברמה 1 = test10, יעד≤30 ברמה 2 = test30).
    const pendingTestKey = !pendingTest ? null
      : confirmedLevel === 1 ? 'test10' : confirmedLevel === 2 ? 'test30'
      : confirmedLevel === 3 ? 'test50' : confirmedLevel === 4 ? 'testOrbus' : null;


    // Risk Score
    // 2026-08-19: הסיווג "מתקשה" מבוסס אך ורק על ציונים — לביא ביקש להוציא שעות
    // נוספות ומגמת ירידה מהסיווג ולהפוך אותן להתרעות מידע בלבד (לא קובעות atRisk).
    const riskReasons = [];  // סיבות לסיווג "מתקשה" — ציונים בלבד
    const infoNotes   = [];  // התרעות מידע למנהל — לא משפיעות על הסיווג

    if (avgScore !== null && avgScore < cfg.lowScoreRed) {
      riskReasons.push('ממוצע ציון נמוך מאוד (' + avgScore.toFixed(1) + ')');
    }
    if (avgScore !== null && avgScore < cfg.lowScoreOrange && trend === 'declining') {
      infoNotes.push('ממוצע ' + avgScore.toFixed(1) + ' עם מגמת ירידה');
    }
    // 2026-08-23, לפי בקשת לביא: התרעת מידע כשחניך מתקרב לסף "מתקשים" (ציון
    // lowScoreRed, בברירת מחדל 5) מלמעלה — לפני שהוא בפועל חוצה אותו. לא משפיע
    // על riskLevel/atRisk (עדיין ציונים בלבד, כבר-מתחת-לסף), רק מידע מקדים למנהל.
    if (avgScore !== null && avgScore >= cfg.lowScoreRed && avgScore < cfg.lowScoreRed + 1) {
      infoNotes.push('מתקרב לסף "מתקשים" — ממוצע ' + avgScore.toFixed(1) + ' (הסף: ' + cfg.lowScoreRed + ')');
    }
    if (!msStatus.test10 && extraHoursCount >= cfg.extraHoursRiskCount) {
      infoNotes.push('לא עבר טסט 10, קיבל ' + extraHoursCount + ' שעות נוספות/כשירות');
    }
    if (msStatus.test10 && !msStatus.test30 && extraHoursCount >= cfg.extraHoursRiskCount) {
      infoNotes.push('לא עבר טסט 30, קיבל ' + extraHoursCount + ' שעות נוספות/כשירות');
    }
    if (msStatus.test30 && !msStatus.test50 && extraHoursCount >= cfg.extraHoursRiskCount) {
      infoNotes.push('לא עבר טסט 50, קיבל ' + extraHoursCount + ' שעות נוספות/כשירות');
    }

    // Fix #83: a single skill rating of 1-2 in ANY lesson forces an alert, regardless of
    // stage or overall average -- a trainee whose average looks fine can still have had one
    // very bad lesson worth the manager's attention, and averaging would hide that.
    // (זהו עדיין מבוסס-ציונים — דירוג בודד — ולכן ממשיך להשפיע על סיווג "מתקשה".)
    const lowSkillHits = [];
    lessons.forEach(l => {
      [['s1',l.s1],['s2',l.s2],['s3',l.s3],['s4',l.s4],['s5',l.s5]].forEach(([k,v]) => {
        if (v === 1 || v === 2) lowSkillHits.push({ date: l.date, skill: k, value: v });
      });
    });
    const forcedAlert = lowSkillHits.length > 0;
    if (forcedAlert) {
      const worst = lowSkillHits[lowSkillHits.length - 1];
      riskReasons.push(
        'קיבל דירוג ' + worst.value + ' במיומנות בשיעור מתאריך ' + (worst.date || '—') +
        (lowSkillHits.length > 1 ? (' (וב-' + (lowSkillHits.length - 1) + ' דירוגים נמוכים נוספים)') : '')
      );
    }

    // מתקשה = ממוצע נמוך מהסף האדום, או דירוג בודד 1-2 בכל מיומנות — ציונים בלבד.
    const isAtRisk  = (avgScore !== null && avgScore < cfg.lowScoreRed) || forcedAlert;
    const riskLevel = forcedAlert ? 'high' : isAtRisk ? 'medium' : 'none';

    return {
      id:              t.id,
      name:            t.name,
      lessonCount:     lessons.length,
      maxSitadis,
      sitadisTarget:   _thrSitadisTarget,
      maxOrbus,
      // מסלולים ספרינט 4: לריחוף בדשבורד — תווית מסלול רק מחוץ לברירת המחדל.
      trackLabel:      _getTrack(t).isDefault ? null : _trackLabelForTrainee(t),
      mainVehicle:     _trackStageVehicleLabel(t, 'main'),
      convVehicle:     _trackStageVehicleLabel(t, 'conv'),
      convTarget:      _trackStage(t, 'conv') ? _trackStageTarget(t, 'conv') : null,
      extraHoursCount,
      avgScore:        avgScore  !== null ? +avgScore.toFixed(2)  : null,
      recentAvg:       recentAvg !== null ? +recentAvg.toFixed(2) : null,
      trend,
      daysSinceLast,
      lastLessonDate,
      milestones:      msStatus,
      manualMilestones,
      stage,
      postStage,
      pendingTest,
      pendingLabel,
      pendingTestKey,
      riskLevel,
      riskReasons,
      infoNotes,
      atRisk:          isAtRisk,
      // 2026-08-19: התרעת חוסר-פעילות עצמאית — סף אחד פשוט לכולם, לא תלוי שלב,
      // ולא משפיע יותר על atRisk (הוסר ביוזמת לביא).
      inactiveAlert:   !t.archived && !postStage && daysSinceLast !== null && daysSinceLast >= cfg.inactiveDaysAlert, // #298: בנהיגה עצמאית/הסמכה אין דיווח שיעורים רגיל
      finalStatus:     t.archived ? ((t.archiveReason && t.archiveReason.category) || 'other') : null,
    };
  });

  // Aggregates
  // 2026-12-19, #296: התפלגות שלבים = מי שנמצא בשלב *כרגע* — חניך עם סטטוס סופי (סיים/נשר)
  // יצא מהפעילים ונספר בכרטיסי "סיימו בהצלחה"/"נשרו" בלבד. ממתינים לטסט נספרים בתוך השלב
  // שלהם (pendingByStage = כמה מהם ממתינים).
  const byStage = {};
  const pendingByStage = {};
  perTrainee.filter(t => !t.finalStatus).forEach(t => {
    byStage[t.stage] = (byStage[t.stage] || 0) + 1;
    if (t.pendingTest) pendingByStage[t.stage] = (pendingByStage[t.stage] || 0) + 1;
  });
  // 2026-12-19, #296: פעילים בלי אף שיעור (לא ב-perTrainee) נספרים ב"קורס עיוני", כדי שסכום כרטיסי
  // השלבים יהיה שווה ל"פעילים". נשמרים ברשימה נפרדת — לא נכנסים לממוצעים ולרמות.
  const noLessonTrainees = activeTrainees
    .filter(t => (t.lessons || []).length === 0)
    .map(t => ({ id: t.id, name: t.name, stage: _POST_STAGE_LABEL[t.postStage] || 'קורס עיוני', finalStatus: null, pendingTest: false, pendingTestKey: null }));
  noLessonTrainees.forEach(t => { byStage[t.stage] = (byStage[t.stage] || 0) + 1; });

  // בקשה 2026-08-19: התפלגות רמות (אדום/צהוב/ירוק) — אותם ספים מוגדרים
  // כמו צביעת תיקי חניכים (#79) ואיתור מתקשים, כדי שכל המקומות יישארו מסונכרנים.
  const levelDistribution = perTrainee.reduce((acc, t) => {
    if (t.avgScore === null) return acc;
    const lvl = t.avgScore < cfg.lowScoreRed    ? 'מתקשים'
              : t.avgScore < cfg.lowScoreOrange ? 'בינוניים'
              : 'מתקדמים';
    acc[lvl] = (acc[lvl] || 0) + 1;
    return acc;
  }, {});

  const milestoneStats = {
    test10:    perTrainee.filter(t => t.milestones.test10).length,
    test30:    perTrainee.filter(t => t.milestones.test30).length,
    test50:    perTrainee.filter(t => t.milestones.test50).length,
    chinuchMs: perTrainee.filter(t => t.milestones.chinuchMs).length,
    // 2026-09-23, #250: מונה מפוצל — כמה מתוך ה-OR למעלה הם "עברו בפועל" (ידני)
    test10Passed:    perTrainee.filter(t => t.manualMilestones.test10).length,
    test30Passed:    perTrainee.filter(t => t.manualMilestones.test30).length,
    test50Passed:    perTrainee.filter(t => t.manualMilestones.test50).length,
    chinuchMsPassed: perTrainee.filter(t => t.manualMilestones.testOrbus).length,
  };

  const scored = perTrainee.filter(t => t.avgScore !== null);
  const globalAvgScore = scored.length
    ? +(scored.reduce((s, t) => s + t.avgScore, 0) / scored.length).toFixed(2)
    : null;

  const atRisk = perTrainee
    .filter(t => t.atRisk && !t.finalStatus && !t.postStage) // #298
    .sort((a, b) => (b.riskLevel === 'high') - (a.riskLevel === 'high') || (a.avgScore ?? 99) - (b.avgScore ?? 99));

  const inactive = perTrainee
    .filter(t => t.inactiveAlert)
    .sort((a, b) => b.daysSinceLast - a.daysSinceLast);

  // 2026-08-19: התרעות מידע למנהל (שעות נוספות תקועות / מגמת ירידה) — לא קובעות
  // "מתקשה", רק מוצגות למידע. מוצג בנפרד גם אם החניך כבר מופיע כ"מתקשה".
  const infoAlerts = perTrainee
    .filter(t => !t.finalStatus && !t.postStage && t.infoNotes && t.infoNotes.length); // #298

  const improving = perTrainee
    .filter(t => !t.finalStatus && t.trend === 'improving');

  const declining = perTrainee
    .filter(t => !t.finalStatus && t.trend === 'declining');

  return {
    generatedAt:    new Date().toISOString(),
    totalTrainees:  trainees.length,
    activeTrainees: activeTrainees.length,
    perTrainee,
    byStage,
    pendingByStage,
    noLessonTrainees,
    levelDistribution,
    milestoneStats,
    globalAvgScore,
    atRisk,
    inactive,
    infoAlerts,
    improving,
    declining,
  };
}

// Cache wrapper — invalidated on TraineeSystem.persist()
window._traineeSummaryCache = null;

function _getTraineeSummary() {
  if (!window._traineeSummaryCache) {
    window._traineeSummaryCache = _generateTraineeSummary();
  }
  return window._traineeSummaryCache;
}

// 2026-08-19: לחיצה על פיל "התפלגות שלבים"/"התפלגות רמות" פותחת רשימת חניכים
// (accordion פשוט — סגירה בלחיצה חוזרת על אותו מפתח).
function _levelOf(t) {
  if (t.avgScore === null || t.avgScore === undefined) return null;
  var cfg = _getTraineeSummaryConfig();
  return t.avgScore < cfg.lowScoreRed    ? 'מתקשים'
       : t.avgScore < cfg.lowScoreOrange ? 'בינוניים'
       : 'מתקדמים';
}
function _toggleTsBucket(kind, key) {
  var contId = kind === 'stage' ? 'ts-stage-detail' : kind === 'trend' ? 'ts-trend-detail' : 'ts-level-detail';
  var cont = document.getElementById(contId);
  if (!cont) return;
  if (cont.getAttribute('data-key') === key && cont.style.display !== 'none') {
    cont.style.display = 'none';
    cont.setAttribute('data-key', '');
    return;
  }
  var list = (window._tsPerTrainee || []).concat(kind === 'stage' ? (window._tsNoLessons || []) : []).filter(function(t) {
    if (kind === 'stage') return t.stage === key && !t.finalStatus;
    if (kind === 'trend') return t.trend === key;
    return _levelOf(t) === key;
  });
  // 2026-08-19: עיצוב קומפקטי — צ'יפים עוטפים (לא שורה מלאה-רוחב לכל חניך),
  // ולחיצה על השם עצמו פותחת את התיק ישירות (לא כפתור נפרד "פתח תיק").
  // 2026-08-30, לפי בקשת לביא: חניך שהגיע אוטומטית לטסט של השלב הנוכחי שלו
  // אבל טרם סומן ידנית ע"י מנהל (t.pendingTest) — השם שלו מוצג בכתום, כדי
  // לזהות בקלות מי עדיין ממתין לאישור ידני. אותה משמעות כתומה כמו בתיק
  // החניך עצמו (_renderDetailMilestoneBadges).
  window._tsBulk = null; // פתיחה/החלפה של דלי = יציאה ממצב סימון מרוכז
  var htm = list.length
    ? '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + list.map(function(t) {
        var pending = !!t.pendingTest;
        var style = pending
          ? 'background:#fef9ec;border:1.5px solid #f0ad4e;color:#a6690b;'
          : 'background:#eef3fb;border:1px solid #b5d4f4;color:#2c3e50;';
        var title = pending ? ' title="טסט הגיע אוטומטית לפי מספר שיעורים — טרם סומן ידנית כ\'עבר\' ע״י מנהל"' : '';
        return '<button' + title + ' onclick="try{_setTraineeSubView(\'files\');}catch(ex0){}try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.openTrainee&&TraineeSystem.openTrainee(' + JSON.stringify(t.id) + ');}catch(ex){}" style="width:auto;margin:0;padding:5px 12px;' + style + 'border-radius:16px;cursor:pointer;font-size:12px;font-family:inherit;font-weight:' + (pending?'bold':'normal') + ';white-space:nowrap;">' + (pending?'⏳ ':'') + _esc(t.name) + '</button>';
      }).join('') + '</div>'
    : '<div style="padding:6px 4px;color:#888;font-size:12px;">אין חניכים</div>';
  // 2026-11-08, #267, לפי בקשת לביא: סימון "עבר" מרוכז לכמה חניכים מתוך דלי
  // "⏳ ממתין לטסט X" — בלי להיכנס לכל תיק בנפרד. מנהל בלבד.
  var _isAdm = (typeof currentRole === 'undefined' || currentRole === 'admin');
  if (kind === 'stage' && _isAdm && list.some(function(t){ return t.pendingTestKey; })) {
    htm += '<div style="margin-top:10px;"><button onclick="_tsBulkStart(' + JSON.stringify(key).replace(/"/g,'&quot;') + ')" style="width:auto !important;margin:0;padding:5px 12px;background:#27ae60;color:white;border:none;border-radius:8px;cursor:pointer;font-size:12px;font-weight:bold;">✅ סימון "עבר" לכמה חניכים</button></div>';
  }
  cont.innerHTML = htm;
  cont.setAttribute('data-key', key);
  cont.style.display = 'block';
}

var _TS_TEST_LABEL = { test10:'טסט תחזוקה', test30:'טסט תפעול', test50:'טסט נוסעים', testOrbus:'טסט הסבה' }; // 2026-11-16
function _tsBulkStart(key) {
  window._tsBulk = { key: key, sel: {} };
  _tsBulkRender();
}
function _tsBulkList() {
  var B = window._tsBulk; if (!B) return [];
  return (window._tsPerTrainee || []).filter(function(t){ return t.stage === B.key && !t.finalStatus && t.pendingTestKey; });
}
function _tsBulkRender() {
  var B = window._tsBulk, cont = document.getElementById('ts-stage-detail');
  if (!B || !cont) return;
  var list = _tsBulkList();
  var n = list.filter(function(t){ return B.sel[String(t.id)]; }).length;
  var keys = {}; list.forEach(function(t){ keys[t.pendingTestKey] = 1; });
  var testLbl = Object.keys(keys).map(function(k){ return _TS_TEST_LABEL[k] || k; }).join(' / ');
  cont.innerHTML =
    '<div style="font-size:12px;color:#555;margin-bottom:8px;">בחר את החניכים שעברו <b>' + _esc(testLbl) + '</b> (לחיצה על שם = בחירה):</div>' +
    '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + list.map(function(t) {
      var on = !!B.sel[String(t.id)];
      var st = on ? 'background:#27ae60;border:1.5px solid #1e8449;color:white;font-weight:bold;' : 'background:#fff;border:1.5px dashed #b5c4d4;color:#2c3e50;';
      return '<button onclick="_tsBulkToggle(' + JSON.stringify(String(t.id)).replace(/"/g,'&quot;') + ')" style="width:auto;margin:0;padding:5px 12px;' + st + 'border-radius:16px;cursor:pointer;font-size:12px;font-family:inherit;white-space:nowrap;">' + (on ? '✓ ' : '') + _esc(t.name) + '</button>';
    }).join('') + '</div>' +
    '<div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
      '<button onclick="_tsBulkAll()" style="width:auto !important;margin:0;padding:5px 12px;background:#fff;border:1px solid #ccd;border-radius:8px;cursor:pointer;font-size:12px;">' + (n === list.length && n ? 'נקה הכל' : 'בחר הכל') + '</button>' +
      '<button id="ts-bulk-go" onclick="_tsBulkApply()" ' + (n ? '' : 'disabled ') + 'style="width:auto !important;margin:0;padding:5px 14px;background:' + (n ? '#27ae60' : '#b8c4cc') + ';color:white;border:none;border-radius:8px;cursor:' + (n ? 'pointer' : 'default') + ';font-size:12px;font-weight:bold;">✅ סמן ' + n + ' כ"עבר"</button>' +
      '<button onclick="var k=window._tsBulk&&window._tsBulk.key;window._tsBulk=null;var c=document.getElementById(\'ts-stage-detail\');if(c)c.setAttribute(\'data-key\',\'\');_toggleTsBucket(\'stage\',k)" style="width:auto !important;margin:0;padding:5px 12px;background:none;border:none;color:#888;cursor:pointer;font-size:12px;">ביטול</button>' +
    '</div>';
}
function _tsBulkToggle(id) {
  var B = window._tsBulk; if (!B) return;
  if (B.sel[id]) delete B.sel[id]; else B.sel[id] = true;
  _tsBulkRender();
}
function _tsBulkAll() {
  var B = window._tsBulk; if (!B) return;
  var list = _tsBulkList();
  var all = list.length && list.every(function(t){ return B.sel[String(t.id)]; });
  B.sel = {};
  if (!all) list.forEach(function(t){ B.sel[String(t.id)] = true; });
  _tsBulkRender();
}
async function _tsBulkApply() {
  var B = window._tsBulk; if (!B) return;
  var chosen = _tsBulkList().filter(function(t){ return B.sel[String(t.id)]; });
  if (!chosen.length) return;
  var names = chosen.map(function(t){ return t.name + ' — ' + (_TS_TEST_LABEL[t.pendingTestKey] || t.pendingTestKey); }).join('\n');
  if (!confirm('לסמן "עבר" עבור ' + chosen.length + ' חניכים?\n\n' + names)) return;
  var btn = document.getElementById('ts-bulk-go'); if (btn) { btn.disabled = true; btn.textContent = '⏳ שומר...'; }
  if (!window._milestonePassMap) window._milestonePassMap = {};
  var upd = {};
  chosen.forEach(function(t) {
    var fk = (typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey(t.id) : String(t.id).replace(/[.#$/\[\]]/g, '_');
    upd[fk + '/' + t.pendingTestKey] = true;
    if (!window._milestonePassMap[fk]) window._milestonePassMap[fk] = {};
    window._milestonePassMap[fk][t.pendingTestKey] = true;
  });
  var ok = true;
  if (window._fbDb) {
    try { await window._fbDb.ref('settings/milestones').update(upd); }
    catch(e) { ok = false; console.warn('bulk milestone update:', e); }
  }
  try { localStorage.setItem('v100_milestones', JSON.stringify(window._milestonePassMap)); } catch(e) {}
  try { if (typeof _logAction === 'function') _logAction('bulk_milestones', 'סימון "עבר" מרוכז: ' + chosen.map(function(t){ return t.name + ' (' + t.pendingTestKey + ')'; }).join(', ')); } catch(e) {}
  window._tsBulk = null;
  window._traineeSummaryCache = null;
  try { _renderTraineeSummaryPanel(); } catch(e) {}
  try { if (typeof TraineeSystem !== 'undefined' && TraineeSystem._renderMilestoneTrainees) TraineeSystem._renderMilestoneTrainees(); } catch(e) {}
  showToast(ok ? ('✅ ' + chosen.length + ' חניכים סומנו כ"עבר"') : '⚠️ נשמר רק מקומית — לא עלה ל-Firebase (ר׳ קונסול)', ok ? 'success' : 'warning');
}

// 2026-10-04, #258, לפי בקשת לביא: ריחוף עכבר (מחשב בלבד) על פיל "התפלגות
// שלבים/רמות" — מציג רשימת שמות בלי ללחוץ. אותה לוגיקת סינון בדיוק כמו
// _toggleTsBucket (לא כפול-קוד — רק תצוגה שונה: צף ליד הסמן, לא accordion).
let _tsHoverTipHideTimer = null;
function _tsShowHoverTip(ev, kind, key) {
  if (!window.matchMedia || !window.matchMedia('(hover:hover) and (pointer:fine)').matches) return;
  if (_tsHoverTipHideTimer) { clearTimeout(_tsHoverTipHideTimer); _tsHoverTipHideTimer = null; }
  const tip = document.getElementById('ts-hover-tip');
  if (!tip) return;
  const list = (window._tsPerTrainee || []).concat(kind === 'stage' ? (window._tsNoLessons || []) : []).filter(function(t) {
    if (kind === 'stage') return t.stage === key && !t.finalStatus;
    return _levelOf(t) === key;
  });
  tip.innerHTML = list.length
    ? list.map(function(t) {
        // מסלולים ספרינט 4: בדליי ההסבה — רכב ההסבה ומונה שיעוריה; בשאר — שיעור
        // בהכשרה לנהג. תווית מסלול רק לחניכים מחוץ למסלול ברירת המחדל.
        const _isConvKey = kind === 'stage' && key === 'הסבה לנייד';
        const metric = kind === 'stage'
          ? (_isConvKey && t.convVehicle
              ? (t.convVehicle + ' ' + (t.maxOrbus || 0) + '/' + (t.convTarget || 7))
              : ((t.maxSitadis || 0) + '/' + (t.sitadisTarget || 50)))
          : (t.avgScore != null ? t.avgScore.toFixed(1) : '—');
        const trk = t.trackLabel ? '<div style="font-size:10.5px;color:#8a9bb0;">' + _esc(t.trackLabel) + '</div>' : '';
        return '<div class="ts-hover-row"><span>' + (t.pendingTest ? '⏳ ' : '') + _esc(t.name) + trk + '</span><span style="color:#999;">' + metric + '</span></div>';
      }).join('')
    : '<div class="ts-hover-empty">אין חניכים</div>';
  const r = ev.currentTarget.getBoundingClientRect();
  tip.style.display = 'block';
  // 2026-10-04, #258 תיקון: גובה דינמי לפי המקום הפנוי בפועל מעל/מתחת לפיל —
  // כדי שרשימות קצרות-בינוניות יוצגו *במלואן* בלי גלילה כלל; גלילה (overflow-y:auto)
  // נשארת רק כרשת-ביטחון לרשימות ארוכות במיוחד שבאמת לא יכולות להיכנס למסך.
  const margin = 10;
  const spaceBelow = window.innerHeight - r.bottom - margin;
  const spaceAbove = r.top - margin;
  const fitsBelow = spaceBelow >= Math.min(260, spaceAbove + 9999) || spaceBelow >= spaceAbove;
  tip.style.maxHeight = Math.max(80, (fitsBelow ? spaceBelow : spaceAbove)) + 'px';
  tip.style.top = (fitsBelow ? (r.bottom + 6) : (r.top - 6)) + 'px';
  tip.style.transform = fitsBelow ? '' : 'translateY(-100%)';
  tip.style.right = Math.max(8, window.innerWidth - r.right) + 'px';
}
// 2026-10-04, #258 תיקון: לביא דיווח שהעכבר לא "מצליח לסמן את הגלילה" — השורש:
// mouseleave על הפיל ירה מיד כשהעכבר זז לכיוון הטולטיפ עצמו (אין overlap בין
// השניים), כך שהטולטיפ נסגר *לפני* שהעכבר בכלל מגיע אליו. תוקן בשני חלקים:
// 1) השהיה קצרה לפני סגירה בפועל (_tsScheduleHideHoverTip), כדי לתת לעכבר זמן
//    לנוע מהפיל לטולטיפ בלי שהוא ייסגר תוך כדי המעבר.
// 2) הטולטיפ עצמו מבטל את ההשהיה כשנכנסים אליו (_tsCancelHideHoverTip) — כך
//    שאפשר לגלול בתוכו (אם בכל זאת נדרשת גלילה ברשימה ארוכה) בלי שהוא ייעלם.
function _tsScheduleHideHoverTip() {
  if (_tsHoverTipHideTimer) clearTimeout(_tsHoverTipHideTimer);
  _tsHoverTipHideTimer = setTimeout(_tsHideHoverTipNow, 180);
}
function _tsCancelHideHoverTip() {
  if (_tsHoverTipHideTimer) { clearTimeout(_tsHoverTipHideTimer); _tsHoverTipHideTimer = null; }
}
function _tsHideHoverTipNow() {
  const tip = document.getElementById('ts-hover-tip');
  if (tip) tip.style.display = 'none';
  _tsHoverTipHideTimer = null;
}
// שם ישן נשמר כ-alias (נקרא ממקומות קיימים) — מתנהג כעת כסגירה-מתוזמנת, לא מיידית.
function _tsHideHoverTip() { _tsScheduleHideHoverTip(); }

// 2026-10-06, #261, לפי בקשת לביא: דוח קורס — כמה התחילו/סיימו/נשרו, שעות נוספות/כשירות,
// זמן ממוצע לסיום, ציונים (מסיימים מול נושרים), עמידה בטסט בניסיון ראשון, עומס לפי מדריך,
// סיבות נשירה, וטבלת חניכים מלאה. כולל חניכים עם סטטוס סופי (archived) — זה כל הטעם.
function _openCourseReport(courseId) {
  if (typeof TraineeSystem === 'undefined') return;
  const TS = TraineeSystem;
  const course = (TS.courses || []).find(c => c.id === (courseId || TS.currentCourseId));
  if (!course) { if (typeof showToast === 'function') showToast('לא נמצא קורס', 'warning'); return; }
  // הקורס הפתוח כרגע: TS.trainees הוא העותק העדכני ביותר בזיכרון.
  const trainees = (course.id === TS.currentCourseId ? (TS.trainees || []) : (course.trainees || []));
  const isExtra = l => l.mission === 'כשירות מעשית/ שעות נוספות' || l.mission === 'שעות נוספות';

  const catOf   = t => t.archived ? ((t.archiveReason && t.archiveReason.category) || 'other') : 'active';
  const CAT_LABEL = { active:'פעיל', completed:'סיים בהצלחה', dropout:'נשר', transfer:'עבר מסלול/קורס', other:'אחר' };
  const avg = arr => arr.length ? arr.reduce((a,b)=>a+b,0) / arr.length : null;
  const fmt = (v, d) => v === null || v === undefined || isNaN(v) ? '—' : (+v).toFixed(d === undefined ? 1 : d);
  const dayMs = 86400000;

  const insMap = {};       // מדריך → {lessons, extraHours}
  const firstAttempt = {}; // testKey → {n, pass}
  let totalLessons = 0, extraSessions = 0, extraHours = 0, testAttempts = 0;
  const rows = trainees.map(t => {
    const lessons = t.lessons || [];
    totalLessons += lessons.length;
    let tExtraH = 0, tExtraN = 0;
    lessons.forEach(l => {
      const ins = l.ins || l.instructor || '—';
      if (!insMap[ins]) insMap[ins] = { lessons: 0, extraHours: 0 };
      insMap[ins].lessons++;
      if (isExtra(l)) {
        const h = parseFloat(l.extraHours) || 0;
        tExtraN++; tExtraH += h; insMap[ins].extraHours += h;
      }
      if (l.testKey) testAttempts++;
    });
    extraSessions += tExtraN; extraHours += tExtraH;
    // ניסיון ראשון לכל טסט (לפי תאריך)
    const byKey = {};
    lessons.filter(l => l.testKey).forEach(l => { (byKey[l.testKey] = byKey[l.testKey] || []).push(l); });
    Object.keys(byKey).forEach(k => {
      const first = byKey[k].slice().sort((a,b) => (a.date||'').localeCompare(b.date||''))[0];
      if (!firstAttempt[k]) firstAttempt[k] = { n: 0, pass: 0 };
      firstAttempt[k].n++;
      if (first.testResult === 'pass') firstAttempt[k].pass++;
    });
    const sitNums = _trackLessonNums(t, 'main', { excludeTests: true }); // מסלולים ספרינט 1
    const orbNums = _trackLessonNums(t, 'conv', { excludeTests: true });
    const scores = lessons.map(l => (typeof _lessonScoreAvg === 'function') ? _lessonScoreAvg(l) : null).filter(v => v !== null);
    const dates = lessons.map(l => l.date).filter(Boolean).sort();
    const startMs = dates.length ? new Date(dates[0] + 'T12:00:00').getTime()
                  : (course.startDate ? new Date(course.startDate + 'T12:00:00').getTime() : null);
    const cat = catOf(t);
    const days = (cat !== 'active' && t.archivedAt && startMs) ? Math.max(0, Math.round((t.archivedAt - startMs) / dayMs)) : null;
    return {
      name: t.name || '', cat, catLabel: CAT_LABEL[cat] || cat,
      sit: sitNums.length ? Math.max(...sitNums) : 0,
      target: (typeof _sitadisTarget === 'function') ? _sitadisTarget(t) : 50,
      orb: orbNums.length ? Math.max(...orbNums) : 0,
      lessons: lessons.length, extraN: tExtraN, extraH: tExtraH,
      avgScore: avg(scores), days,
      reason: (t.archiveReason && t.archiveReason.text) || ''
    };
  });

  const count = c => rows.filter(r => r.cat === c).length;
  // 2026-12-19, #296, לפי לביא: "נשרו" = כל מי שיצא מהקורס בלי לסיים בהצלחה (נשירה + מעבר + אחר) —
  // אותה הגדרה כמו בדשבורד. dropN/transfer/other נשארים כפירוט.
  const started = rows.length, done = count('completed'), dropN = count('dropout'),
        transfer = count('transfer'), other = count('other'), active = count('active');
  const drop = dropN + transfer + other;
  const decided = started - active;
  const doneRows = rows.filter(r => r.cat === 'completed');
  const dropRows = rows.filter(r => r.cat === 'dropout' || r.cat === 'transfer' || r.cat === 'other');
  const avgDays = avg(doneRows.map(r => r.days).filter(v => v !== null));
  const avgScoreDone = avg(doneRows.map(r => r.avgScore).filter(v => v !== null));
  const avgScoreDrop = avg(dropRows.map(r => r.avgScore).filter(v => v !== null));
  const faN = Object.values(firstAttempt).reduce((a,b)=>a+b.n,0);
  const faP = Object.values(firstAttempt).reduce((a,b)=>a+b.pass,0);
  const pct = (a,b) => b ? Math.round((a/b)*100) + '%' : '—';
  const TEST_LBL = { test10:'טסט תחזוקה', test30:'טסט תפעול', test50:'טסט נוסעים', testOrbus:'טסט הסבה' }; // 2026-11-16

  const statusLine = course.status === 'completed'
    ? '🏁 הקורס הסתיים' + (course.completedAt ? ' ב-' + new Date(course.completedAt).toLocaleDateString('he-IL') : '')
    : (course.status === 'archived' ? '📦 בארכיון' : '🟢 פעיל — ' + active + ' חניכים טרם קיבלו סטטוס סופי');

  const kpi = (lbl, val, sub) => '<div style="background:#f8fafc;border-radius:10px;padding:12px;text-align:center;"><div style="font-size:11px;color:#888;margin-bottom:4px;">' + lbl + '</div><div style="font-size:21px;font-weight:bold;color:#2c3e50;">' + val + '</div>' + (sub ? '<div style="font-size:10.5px;color:#999;margin-top:2px;">' + sub + '</div>' : '') + '</div>';
  const th = 'style="padding:6px 8px;background:#f0f4f8;border-bottom:1px solid #dde3ea;text-align:right;white-space:nowrap;font-size:12px;"';
  const td = 'style="padding:6px 8px;border-bottom:1px solid #eef1f5;font-size:12px;"';
  const catColor = { completed:'#1e8449', dropout:'#c0392b', transfer:'#8e44ad', other:'#7f8c8d', active:'#2980b9' };

  const insRows = Object.keys(insMap).filter(k => k !== '—').sort((a,b) => insMap[b].lessons - insMap[a].lessons);
  const body =
    '<div style="font-size:13px;color:#555;margin-bottom:12px;">' + _esc(statusLine) + (course.startDate ? ' &nbsp;·&nbsp; תחילת קורס: ' + _esc(course.startDate) : '') + '</div>'
  + '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px;margin-bottom:16px;">'
  +   kpi('👥 התחילו', started)
  +   kpi('✅ סיימו בהצלחה', done, pct(done, started) + ' מהמתחילים')
  +   kpi('🚪 נשרו', drop, 'אחוז נשירה ' + pct(drop, started) + (drop ? ' · נשירה ' + dropN + ' · מעבר ' + transfer + ' · אחר ' + other : ''))
  +   kpi('⚡ עדיין פעילים', active)
  +   kpi('⏱️ שעות נוספות/כשירות', fmt(extraHours, 1), extraSessions + ' מפגשים')
  +   kpi('📅 ימים ממוצע לסיום', avgDays === null ? '—' : Math.round(avgDays), 'מסיימים בלבד')
  +   kpi('★ ציון ממוצע מסיימים', fmt(avgScoreDone), 'נושרים: ' + fmt(avgScoreDrop))
  +   kpi('🎯 עמידה בטסט בניסיון 1', pct(faP, faN), faN + ' טסטים · ' + testAttempts + ' ניסיונות')
  +   kpi('📚 סה"כ שיעורים מדווחים', totalLessons, started ? 'ממוצע ' + Math.round(totalLessons / started) + ' לחניך' : '')
  + '</div>'
  + (faN ? '<div style="font-size:12px;color:#555;margin:-6px 0 14px;">עמידה בניסיון ראשון לפי טסט: ' + Object.keys(firstAttempt).map(k => _esc(TEST_LBL[k] || k) + ' ' + pct(firstAttempt[k].pass, firstAttempt[k].n) + ' (' + firstAttempt[k].n + ')').join(' · ') + '</div>' : '')
  + '<h4 style="margin:6px 0 8px;font-size:14px;">חניכים</h4>'
  + '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">'
  +   '<tr><th ' + th + '>שם</th><th ' + th + '>סטטוס</th><th ' + th + '>סיטאדיס</th><th ' + th + '>אורבוס</th><th ' + th + '>שיעורים</th><th ' + th + '>שעות נוספות</th><th ' + th + '>ציון ממוצע</th><th ' + th + '>ימים</th></tr>'
  +   rows.slice().sort((a,b) => (a.cat === b.cat ? a.name.localeCompare(b.name, 'he') : a.cat.localeCompare(b.cat))).map(r =>
        '<tr><td ' + td + '>' + _esc(r.name) + '</td>'
      + '<td ' + td + '><span style="color:' + (catColor[r.cat] || '#555') + ';font-weight:bold;">' + _esc(r.catLabel) + '</span></td>'
      + '<td ' + td + '>' + r.sit + '/' + r.target + '</td><td ' + td + '>' + r.orb + '/7</td><td ' + td + '>' + r.lessons + '</td>'
      + '<td ' + td + '>' + (r.extraN ? fmt(r.extraH, 1) + ' ש׳ (' + r.extraN + ')' : '—') + '</td>'
      + '<td ' + td + '>' + fmt(r.avgScore) + '</td><td ' + td + '>' + (r.days === null ? '—' : r.days) + '</td></tr>').join('')
  + '</table></div>'
  + (dropRows.length ? '<h4 style="margin:16px 0 8px;font-size:14px;">סיבות נשירה</h4><ul style="margin:0;padding-right:18px;font-size:12.5px;color:#555;">'
      + dropRows.map(r => '<li><b>' + _esc(r.name) + '</b>' + (r.reason ? ' — ' + _esc(r.reason) : ' — <span style="color:#aaa;">לא פורט</span>') + '</li>').join('') + '</ul>' : '')
  + (insRows.length ? '<h4 style="margin:16px 0 8px;font-size:14px;">עומס לפי מדריך</h4><div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;">'
      + '<tr><th ' + th + '>מדריך</th><th ' + th + '>שיעורים שדווחו</th><th ' + th + '>שעות נוספות/כשירות</th></tr>'
      + insRows.map(k => '<tr><td ' + td + '>' + _esc(k) + '</td><td ' + td + '>' + insMap[k].lessons + '</td><td ' + td + '>' + (insMap[k].extraHours ? fmt(insMap[k].extraHours, 1) : '—') + '</td></tr>').join('')
      + '</table></div>' : '');

  const old = document.getElementById('ts-course-report-overlay');
  if (old) old.remove();
  const overlay = document.createElement('div');
  overlay.id = 'ts-course-report-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;';
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
  overlay.innerHTML = '<div style="background:white;border-radius:16px;padding:22px 24px;width:min(900px,96vw);max-height:90vh;overflow-y:auto;direction:rtl;">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;flex-wrap:wrap;">'
    +   '<h3 style="margin:0;">📋 דוח קורס — ' + _esc(course.name || '') + '</h3>'
    +   '<div style="display:flex;gap:8px;">'
    +     '<button id="ts-cr-csv" style="width:auto;margin:0;padding:6px 12px;background:#f0f4f8;border:1px solid #d5dde6;border-radius:8px;cursor:pointer;font-size:12px;">⬇️ CSV</button>'
    +     '<button id="ts-cr-print" style="width:auto;margin:0;padding:6px 12px;background:#2c3e50;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:12px;">🖨️ הדפס / PDF</button>'
    +     '<button id="ts-cr-close" style="width:auto;margin:0;background:none;border:none;font-size:20px;cursor:pointer;">✕</button>'
    +   '</div></div>'
    + '<div id="ts-cr-body">' + body + '</div></div>';
  document.body.appendChild(overlay);
  overlay.querySelector('#ts-cr-close').onclick = () => overlay.remove();
  overlay.querySelector('#ts-cr-print').onclick = () => {
    const w = window.open('', '_blank');
    if (!w) { if (typeof showToast === 'function') showToast('הדפדפן חסם חלון קופץ — אפשר חלונות קופצים לאתר', 'warning'); return; }
    w.document.write('<html dir="rtl"><head><meta charset="utf-8"><title>דוח קורס — ' + _esc(course.name || '') + '</title><style>body{font-family:Arial,sans-serif;padding:20px;}@media print{button{display:none}}</style></head><body><h2>📋 דוח קורס — ' + _esc(course.name || '') + '</h2>' + overlay.querySelector('#ts-cr-body').innerHTML + '</body></html>');
    w.document.close();
    setTimeout(() => { try { w.focus(); w.print(); } catch(e) {} }, 300);
  };
  overlay.querySelector('#ts-cr-csv').onclick = () => {
    const q = v => '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"';
    const lines = [
      ['קורס', course.name || ''], ['סטטוס', statusLine], ['התחילו', started], ['סיימו בהצלחה', done], ['נשרו', drop],
      ['מתוכם מעבר/אחר', transfer + other], ['פעילים', active], ['שעות נוספות/כשירות', fmt(extraHours, 1)], ['מפגשי שעות נוספות', extraSessions],
      ['ימים ממוצע לסיום', avgDays === null ? '' : Math.round(avgDays)], ['ציון ממוצע מסיימים', fmt(avgScoreDone)], ['ציון ממוצע נושרים', fmt(avgScoreDrop)],
      ['עמידה בטסט בניסיון ראשון', pct(faP, faN)], [], 
      ['שם','סטטוס','סיטאדיס','יעד','אורבוס','שיעורים','שעות נוספות','מפגשי שעות נוספות','ציון ממוצע','ימים','פירוט סיבה']
    ].map(r => r.map(q).join(','));
    rows.forEach(r => lines.push([r.name, r.catLabel, r.sit, r.target, r.orb, r.lessons, fmt(r.extraH, 1), r.extraN, fmt(r.avgScore), r.days === null ? '' : r.days, r.reason].map(q).join(',')));
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'course_report_' + (course.name || course.id).replace(/[\\/:*?"<>|\s]+/g, '_') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}

// 2026-08-19: אזור "התרעות מידע למנהל" מתקפל — מכווץ כברירת מחדל, בנייה עצלה בפתיחה
function _toggleInfoAlerts() {
  var body  = document.getElementById('ts-infoalerts-body');
  var arrow = document.getElementById('ts-infoalerts-arrow');
  if (!body) return;
  var open = body.style.display === 'flex';
  if (open) {
    body.style.display = 'none';
    if (arrow) arrow.innerHTML = '&#9654;';
    return;
  }
  var list = window._tsInfoAlerts || [];
  body.innerHTML = list.map(function(t) {
    var rows = '<div style="border:1px solid #f5e3c3;border-right:4px solid #f39c12;border-radius:8px;padding:8px 14px;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;flex-wrap:wrap;gap:6px;">'
      + '<span style="font-size:14px;font-weight:bold;color:#2c3e50;">' + _esc(t.name) + '</span>'
      + '<button onclick="try{_setTraineeSubView(\'files\');}catch(ex0){}try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.openTrainee&&TraineeSystem.openTrainee(' + JSON.stringify(t.id) + ');}catch(ex){}" style="padding:3px 9px;background:#2980b9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:11px;">פתח תיק ←</button></div>'
      + '<ul style="margin:2px 0 0;padding-right:18px;">'
      + t.infoNotes.map(function(n){ return '<li style="font-size:12px;color:#666;margin-bottom:2px;">'+n+'</li>'; }).join('')
      + '</ul></div>';
    return rows;
  }).join('');
  body.style.display = 'flex';
  if (arrow) arrow.innerHTML = '&#9660;';
}

// 2026-09-14, לפי בקשת לביא: אזור "חניכים מתקשים" מתקפל — מכווץ כברירת מחדל,
// בנייה עצלה בפתיחה. אותו דפוס בדיוק כמו _toggleInfoAlerts (מעליה).
function _toggleAtRisk() {
  var body  = document.getElementById('ts-atrisk-body');
  var arrow = document.getElementById('ts-atrisk-arrow');
  if (!body) return;
  var open = body.style.display === 'flex';
  if (open) {
    body.style.display = 'none';
    if (arrow) arrow.innerHTML = '&#9654;';
    return;
  }
  var list = window._tsAtRisk || [];
  function riskBadge(lvl) {
    var m={high:['#e74c3c','#fdf0ef','גבוה'],medium:['#e67e22','#fef9f0','בינוני'],low:['#f39c12','#fefdf0','נמוך']};
    var c=m[lvl];if(!c)return'';
    return'<span style="background:'+c[1]+';color:'+c[0]+';border:1px solid '+c[0]+';padding:2px 8px;border-radius:10px;font-size:11px;font-weight:bold;">'+c[2]+'</span>';
  }
  function trendArrow(t){
    if(t==='improving')return'<span style="color:#27ae60;font-size:13px;">↑</span>';
    if(t==='declining')return'<span style="color:#e74c3c;font-size:13px;">↓</span>';
    return'<span style="color:#95a5a6;font-size:13px;">→</span>';
  }
  body.innerHTML = list.map(function(t){
    var bc=t.riskLevel==='high'?'#e74c3c':t.riskLevel==='medium'?'#e67e22':'#f39c12';
    var row='<div style="border:1px solid '+bc+';border-right:4px solid '+bc+';border-radius:8px;padding:10px 14px;">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;flex-wrap:wrap;gap:6px;">'
      + '<div style="display:flex;align-items:center;gap:8px;">'+riskBadge(t.riskLevel)+trendArrow(t.trend)+'<span style="font-size:14px;font-weight:bold;color:#2c3e50;">'+_esc(t.name)+'</span></div>'
      + '<div style="display:flex;align-items:center;gap:8px;"><span style="font-size:11px;color:#888;">'+t.stage+'</span><button onclick="try{_setTraineeSubView(\'files\');}catch(ex0){}try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.openTrainee&&TraineeSystem.openTrainee('+JSON.stringify(t.id)+');}catch(ex){}" style="padding:3px 9px;background:#2980b9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:11px;">פתח תיק ←</button></div></div>';
    if (t.riskReasons && t.riskReasons.length) {
      row += '<ul style="margin:2px 0 0;padding-right:18px;">'
        + t.riskReasons.map(function(r){ return '<li style="font-size:12px;color:#666;margin-bottom:2px;">'+r+'</li>'; }).join('')
        + '</ul>';
    }
    row += '</div>';
    return row;
  }).join('');
  body.style.display = 'flex';
  if (arrow) arrow.innerHTML = '&#9660;';
}

// חלוקת קבוצות תיעדוף (א׳/ב׳/ג׳) — לפי קורס נבחר. מנהל: עריכה מלאה (select).
// מדריך: אותה תצוגה, ללא select (צפייה בלבד). חונך לא מגיע לכאן כלל — הפאנל
// כולו מוסתר לחונכים ב-_renderTraineeSummaryPanel (isStaff).
// אזור מתקפל (כברירת מחדל סגור) — בדומה לתבנית "התרעות מידע למנהל".
function _renderResourceGroupsBlock(isAdmin) {
  var h = [];
  h.push(_tsSectionOpen('🗂️','חלוקת קבוצות תיעדוף (א׳/ב׳/ג׳)'
    + (isAdmin ? '' : ' <span style="font-weight:400;color:#aaa;font-size:11px;">(צפייה בלבד)</span>'),
    '#eafaf1','#27ae60','#1e8449',
    ' onclick="try{_toggleResourceGroups();}catch(e){}"','cursor:pointer;justify-content:space-between;'));
  h.push('<span id="ts-groups-arrow" style="font-size:10px;color:#1e8449;">&#9654;</span>');
  h.push(_tsSectionHeadClose());
  h.push('<div id="ts-groups-body" style="display:none;"></div>');
  h.push(_tsSectionClose());
  return h.join('');
}

// 2026-09-03, לפי בקשת לביא: כרטיס "התקדמות חניכים" מקופל כברירת מחדל, אותה
// תבנית בדיוק כמו _toggleResourceGroups — התוכן כבר נבנה מראש (זול לחישוב,
// לא תלוי קורס נבחר כמו קבוצות תיעדוף), רק מוצג/מוסתר בלחיצה.
function _toggleTraineeProgressCard() {
  var body  = document.getElementById('ts-progress-body');
  var arrow = document.getElementById('ts-progress-arrow');
  if (!body) return;
  var open = body.style.display === 'block';
  body.style.display = open ? 'none' : 'block';
  if (arrow) arrow.innerHTML = open ? '&#9654;' : '&#9660;';
}

function _toggleResourceGroups() {
  var body  = document.getElementById('ts-groups-body');
  var arrow = document.getElementById('ts-groups-arrow');
  if (!body) return;
  var open = body.style.display === 'block';
  if (open) {
    body.style.display = 'none';
    if (arrow) arrow.innerHTML = '&#9654;';
    return;
  }
  body.style.display = 'block';
  if (arrow) arrow.innerHTML = '&#9660;';
  _renderResourceGroupsBody();
}

// בונה/מרענן רק את גוף האזור (נקרא גם מ-setTraineeGroup כדי לרענן ללא כיווץ מחדש)
function _renderResourceGroupsBody() {
  var body = document.getElementById('ts-groups-body');
  if (!body) return; // סגור/לא נבנה עדיין — אין מה לרענן
  if (typeof TraineeSystem === 'undefined' || !TraineeSystem.courses) { body.innerHTML = ''; return; }
  var course = TraineeSystem.courses.find(function(c){ return c.id === TraineeSystem.currentCourseId; });
  if (!course) { body.innerHTML = '<div style="font-size:12px;color:#aaa;">אין קורס נבחר</div>'; return; }
  var isAdmin = (typeof currentRole !== 'undefined' && currentRole === 'admin');
  var groups = course.resourceGroups || {};
  var perTraineeMap = {};
  (window._tsPerTrainee || []).forEach(function(t){ perTraineeMap[String(t.id)] = t; });
  var trainees = (TraineeSystem.trainees || []);
  var order  = ['', 'א', 'ב', 'ג'];
  var labels = {'': 'לא משויך', 'א': 'קבוצה א׳', 'ב': 'קבוצה ב׳', 'ג': 'קבוצה ג׳'};
  var shortLabels = {'': '—', 'א': 'א׳', 'ב': 'ב׳', 'ג': 'ג׳'};
  var colors = {'': '#95a5a6', 'א': '#2980b9', 'ב': '#8e44ad', 'ג': '#16a085'};
  var buckets = {'': [], 'א': [], 'ב': [], 'ג': []};
  trainees.forEach(function(t){
    var g = groups[TraineeSystem._fbKey(t.id)] || '';
    if (!buckets[g]) g = '';
    buckets[g].push(t);
  });
  var h = [];
  h.push('<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;">');
  order.forEach(function(g){
    var list = buckets[g] || [];
    var c = colors[g];
    h.push('<div style="border:1px solid ' + c + ';border-radius:8px;padding:6px;background:#fafbfc;">');
    h.push('<div style="font-size:11px;font-weight:bold;color:' + c + ';margin-bottom:5px;">' + labels[g] +
      ' <span style="color:#888;font-weight:400;">(' + list.length + ')</span></div>');
    h.push('<div style="max-height:260px;overflow-y:auto;">');
    if (!list.length) {
      h.push('<div style="font-size:11px;color:#aaa;padding:3px 0;">—</div>');
    } else {
      list.sort(function(a,b){ return (a.name||'').localeCompare(b.name||'', 'he'); });
      list.forEach(function(t){
        var pt = perTraineeMap[String(t.id)];
        var avg = (pt && pt.avgScore != null) ? pt.avgScore.toFixed(1) : '—';
        var lesson = pt ? (pt.maxSitadis || 0) : 0;
        h.push('<div style="display:flex;align-items:center;gap:4px;background:white;border:1px solid #eee;border-radius:6px;padding:3px 5px;margin-bottom:3px;">');
        h.push('<div style="flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;">'
          + '<span style="font-size:11px;font-weight:bold;color:#2c3e50;">' + _esc(t.name) + '</span>'
          + '<span style="font-size:10px;color:#888;"> · ' + avg + ' · שיעור ' + lesson + '</span></div>');
        if (isAdmin) {
          h.push('<select data-tid="' + _esc(String(t.id)) + '" onchange="TraineeSystem.setTraineeGroup(this.dataset.tid,this.value)" style="flex:0 0 auto;width:34px;font-size:10px;padding:1px;border-radius:4px;border:1px solid #ccc;">');
          order.forEach(function(og){
            h.push('<option value="' + og + '" ' + (og === g ? 'selected' : '') + '>' + shortLabels[og] + '</option>');
          });
          h.push('</select>');
        }
        h.push('</div>');
      });
    }
    h.push('</div></div>');
  });
  h.push('</div>');
  body.innerHTML = h.join('');
}

// 2026-08-31, לפי בקשת לביא: היה כותרת-אזור עם רקע צבעוני מלא (יותר מדי צבע) —
// הוחלף לכותרת ניטרלית (טקסט כהה רגיל, בלי רקע) + פס אפור דק בצד ימין של הכרטיס
// כולו, כדי לשמור על הפרדה ברורה בין בלוקים בלי "לצעוק" צבעונית. הצ'יפים עצמם
// (כמה חניכים בכל שלב/רמה) נשארים צבעוניים כפי שהיו — לא נגעתי בהם.
// שים לב: bg/border/text עדיין מתקבלים מכל קריאה (לא נשברו קריאות קיימות) אבל
// לא באים לידי ביטוי בעיצוב יותר — נשמרים ניטרליים בכוונה.
function _tsSectionOpen(icon, title, bg, border, text, extraAttrs, extraStyle) {
  return '<div class="ts-section-card"><div class="ts-section-head" style="'+(extraStyle||'')+'"'+(extraAttrs||'')+'>'
    + '<span style="display:flex;align-items:center;gap:8px;"><span style="font-size:15px;">'+icon+'</span><span class="ts-sh-title" style="color:#2c3e50;">'+title+'</span></span>';
}
function _tsSectionHeadClose() { return '</div><div class="ts-section-body">'; }
function _tsSectionClose() { return '</div></div>'; }

function _renderTraineeSummaryPanel() {
  var panel = document.getElementById('trainee-summary-panel');
  if (!panel) return;
  // Fix (2026-08-23, per Lavi): מדריכים/חונכים רואים כעת את אותו הדשבורד כללי,
  // "התפלגות רמות", "התפלגות שלבים" ואבני הדרך שהמנהל רואה — אבל בלי "התרעות
  // מידע למנהל" ובלי כפתור/פאנל "קריטריונים להתפלגות רמות" (שני אלה חסומים
  // בהמשך הפונקציה מאחורי isAdmin). מי שאינו מחובר בכלל (currentRole לא מוגדר)
  // עדיין לא רואה כלום.
  var isAdmin = (typeof currentRole !== 'undefined' && currentRole === 'admin');
  // Fix (2026-08-23, per Lavi): מדריכים בלבד (currentRole === 'instructor') —
  // לא חונכים (mentor). למרות ש-mentor-mode עושה שימוש חוזר בממשק המדריך.
  var isStaff = isAdmin || (typeof currentRole !== 'undefined' && currentRole === 'instructor');
  if (!isStaff) {
    panel.style.display = 'none';
    // 2026-09-14, לפי בקשת לביא: פיצול-פנימי לטוגל דשבורד/תיקים — לחונך (mentor)
    // אין תוכן דשבורד בכלל (isStaff=false), אז סרגל הטוגל מיותר עבורו; מציגים
    // ישירות את תיקי החניכים בלי סרגל.
    try { _applyTraineeSubViewVisibility(); } catch(e) {}
    return;
  }
  panel.style.display = 'block';
  panel.innerHTML = '';
  var summary = _getTraineeSummary();
  if (!summary || summary._empty) {
    panel.innerHTML =
      '<div style="padding:14px 18px;background:#f8f9fa;border:1px solid #e9ecef;'
      +'border-radius:10px;margin-bottom:14px;direction:rtl;'
      +'display:flex;align-items:center;justify-content:space-between;gap:12px;">'
      +'<span style="color:#888;font-size:14px;">⏳ טוען נתוני סטאטוס חניכים...</span>'
      +'<button onclick="try{window._traineeSummaryCache=null;_renderTraineeSummaryPanel();}catch(e){}"'
      +' style="padding:6px 14px;background:#2980b9;color:white;border:none;'
      +'border-radius:8px;cursor:pointer;font-size:13px;font-weight:bold;">רענן</button></div>';
    try { _applyTraineeSubViewVisibility(); } catch(e) {}
    return;
  }
  function riskBadge(lvl) {
    var m={high:['#e74c3c','#fdf0ef','גבוה'],medium:['#e67e22','#fef9f0','בינוני'],low:['#f39c12','#fefdf0','נמוך']};
    var c=m[lvl];if(!c)return'';
    return'<span style="background:'+c[1]+';color:'+c[0]+';border:1px solid '+c[0]+';padding:2px 8px;border-radius:10px;font-size:11px;font-weight:bold;">'+c[2]+'</span>';
  }
  function trendArrow(t){
    if(t==='improving')return'<span style="color:#27ae60;font-size:13px;">↑</span>';
    if(t==='declining')return'<span style="color:#e74c3c;font-size:13px;">↓</span>';
    return'<span style="color:#95a5a6;font-size:13px;">→</span>';
  }
  var h=[];
  // 2026-08-31 תיקון: #trainee-summary-panel נמצא מחוץ ל-container של TraineeSystem
  // (מוטמע ישירות בדף הראשי, בתוך <details id="traineeSection">) — אז ה-CSS
  // classes האלה חייבים להיות מוזרקים כאן, בתוך ה-innerHTML של הפאנל עצמו,
  // ולא להסתמך על stylesheet חיצוני של .trainee-module שלא בהכרח קיים כשהפאנל
  // הזה נבנה. זה מה שגרם לכל הבלוקים להופיע מוערמים ("מבולגן") למרות שהכותרות
  // הצבעוניות (inline style) כן עבדו.
  h.push('<style>'
    + '#trainee-summary-panel .ts-section-card{background:white;border:1px solid #e8edf5;border-right:3px solid #c3c9d1;border-radius:10px;margin-bottom:12px;overflow:hidden;}'
    + '#trainee-summary-panel .ts-section-head{padding:12px 14px 6px;display:flex;align-items:center;justify-content:space-between;gap:8px;}'
    + '#trainee-summary-panel .ts-section-head span.ts-sh-title{font-size:13px;font-weight:bold;}'
    + '#trainee-summary-panel .ts-section-body{padding:12px 16px;}'
    + '#trainee-summary-panel .ts-dist-col{display:flex;flex-direction:column;}'
    // 2026-10-04, #258, לפי בקשת לביא: ריחוף עכבר (מחשב בלבד — לא מגע) על פילי
    // "התפלגות שלבים/רמות" מציג את שמות החניכים (+ מספר שיעור) בלי צורך ללחיצה.
    + '#ts-hover-tip{position:fixed;display:none;background:white;border:1px solid #d8dde3;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.12);padding:6px 0;min-width:190px;max-width:260px;overflow-y:auto;z-index:9999;}'
    + '#ts-hover-tip .ts-hover-row{padding:5px 14px;font-size:12.5px;display:flex;justify-content:space-between;gap:12px;white-space:nowrap;}'
    + '#ts-hover-tip .ts-hover-row:hover{background:#f5f7fa;}'
    + '#ts-hover-tip .ts-hover-empty{padding:8px 14px;font-size:12px;color:#aaa;}'
    + '</style>');
  h.push('<div id="ts-hover-tip" onmouseenter="try{_tsCancelHideHoverTip();}catch(e){}" onmouseleave="try{_tsScheduleHideHoverTip();}catch(e){}"></div>');
  h.push(_tsSectionOpen('📊','סטטוס כללי','#ebf5fb','#3498db','#2471a3'));
  if (typeof currentRole!=='undefined'&&currentRole==='admin') h.push('<button onclick="try{_openCourseReport();}catch(e){console.warn(e);}" style="width:auto;margin:0;background:#2c3e50;color:#fff;border:none;border-radius:14px;padding:4px 12px;font-size:11px;font-weight:bold;cursor:pointer;font-family:inherit;white-space:nowrap;">📋 דוח קורס</button>'); // 2026-10-06, #261
  h.push(_tsSectionHeadClose());
  // 2026-12-19, #296 (שלב 4 — עיצוב מחדש של דשבורד הסטטוס), לפי המוקאפ של לביא.
  // כרטיסי מדדים: חניכים (כולם בקורס) · נשרו (כל סטטוס סופי שאינו "סיים בהצלחה") ·
  // פעילים (בלי סטטוס סופי) · ממוצע. בשורה נפרדת: סיימו בהצלחה. חניכים = פעילים + סיימו + נשרו.
  var _allT=(typeof TraineeSystem!=='undefined'&&TraineeSystem.trainees)||[];
  var _isAdm=(typeof currentRole!=='undefined'&&currentRole==='admin');
  var _isCompleted=function(t){return !!(t.archived&&t.archiveReason&&t.archiveReason.category==='completed');};
  var _nCompleted=_allT.filter(_isCompleted).length;
  var _nDropped=_allT.filter(function(t){return t.archived&&!_isCompleted(t);}).length;
  function _kpiCard(lbl,val,fg,bg,cat){
    var clickable=_isAdm&&cat;
    if(cat==='tracks') return '<button onclick="var b=document.getElementById(\'ts-track-breakdown\');if(b)b.style.display=b.style.display===\'none\'?\'flex\':\'none\';" '
      +'style="width:auto;margin:0;font-family:inherit;border:none;cursor:pointer;background:'+bg+';border-radius:10px;padding:10px 6px;text-align:center;">'
      +'<div style="font-size:11px;color:#888;margin-bottom:4px;white-space:nowrap;">'+lbl+' <span style="font-size:18px;line-height:0;vertical-align:-1px;color:#2980b9;">▾</span></div>'
      +'<div style="font-size:22px;font-weight:bold;color:'+fg+';">'+val+'</div></button>';
    return '<button '+(clickable?'onclick="try{TraineeSystem.showArchivedTrainees(\''+cat+'\');}catch(e){}" ':'')
      +'style="width:auto;margin:0;font-family:inherit;border:none;cursor:'+(clickable?'pointer':'default')+';background:'+bg+';border-radius:10px;padding:10px 6px;text-align:center;">'
      +'<div style="font-size:11px;color:#888;margin-bottom:4px;white-space:nowrap;">'+lbl+'</div>'
      +'<div style="font-size:22px;font-weight:bold;color:'+fg+';">'+val+'</div></button>';
  }
  // שורה אחת: חניכים · פעילים · סיימו בהצלחה · נשרו · ממוצע (במסך צר עוטפת לשורות).
  h.push('<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px;margin-bottom:4px;direction:rtl;">');
  h.push(_kpiCard('🎓 חניכים',String(summary.totalTrainees),'#2c3e50','#f8fafc','tracks'));
  h.push(_kpiCard('⚡ פעילים',String(summary.activeTrainees),'#2980b9','#f8fafc'));
  h.push(_kpiCard('✅ סיימו בהצלחה',String(_nCompleted),'#1e8449','#eafaf1','completed'));
  h.push(_kpiCard('🚪 נשרו',String(_nDropped),'#c0392b','#fdecea','notcompleted'));
  h.push(_kpiCard('★ ממוצע',summary.globalAvgScore!==null?String(summary.globalAvgScore):'N/A','#8e44ad','#f8fafc'));
  h.push('</div>');
  // #331: רשימת כל החניכים מקובצת לפי סוג ("ללא סוג" אחרון). נפתחת בלחיצה על "חניכים".
  var _byType={};
  _allT.forEach(function(t){var l=(typeof TraineeSystem!=='undefined'&&TraineeSystem.traineeTypeName(t))||'ללא סוג';(_byType[l]=_byType[l]||[]).push(t);});
  h.push('<div id="ts-track-breakdown" style="display:none;flex-direction:column;gap:8px;margin-top:6px;direction:rtl;">'
    +Object.keys(_byType).sort(function(a,b){return (a==='ללא סוג')-(b==='ללא סוג')||_byType[b].length-_byType[a].length||a.localeCompare(b,'he');}).map(function(l){
      var group=_byType[l].slice().sort(function(a,b){return String(a.name).localeCompare(String(b.name),'he');});
      var names=group.map(function(t){
        var open='try{_setTraineeSubView(\'files\');}catch(ex0){}try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.openTrainee&&TraineeSystem.openTrainee('+JSON.stringify(t.id).replace(/"/g,'&quot;')+');}catch(ex){}';
        var mark=_isCompleted(t)?'✅ ':(t.archived?'🚪 ':'');
        return '<button onclick="'+open+'" style="width:auto;margin:0;font-family:inherit;font-size:12px;cursor:pointer;background:transparent;color:inherit;border:1px solid #d5dbe1;border-radius:16px;padding:4px 10px;">'+mark+_esc(t.name)+'</button>';
      }).join('');
      return '<div style="border:1px solid #e1e6eb;border-radius:8px;padding:8px 10px;text-align:right;">'
        +'<div style="font-size:12px;margin-bottom:6px;"><b>'+_esc(l)+'</b> — '+(group.length===1?'חניך אחד':group.length+' חניכים')+'</div>'
        +'<div style="display:flex;flex-wrap:wrap;gap:6px;">'+names+'</div></div>';
    }).join('')+'</div>');
  // 2026-12-19, #296, לפי לביא: כפתורי "מגמת ירידה/שיפור" הוסרו מהדשבורד (חישוב המגמה עצמו
  // נשאר — ההתרעות משתמשות בו).
  h.push(_tsSectionClose());
  window._tsNoLessons = summary.noLessonTrainees || [];
  window._tsPerTrainee = summary.perTrainee; // לשימוש handlers של כרטיסי שלב (לחיצה/ריחוף)

  var distHtml=[];
  var byStage=summary.byStage||{}, pByStage=summary.pendingByStage||{};
  // התפלגות שלבים — כרטיס לכל שלב: מספר חניכים בשלב + (אם יש) כמה מהם ממתינים לטסט הבא.
  // טכני = חניך שטרם סומן לו שעבר טסט תחזוקה, תפעולי = עבר טכני וטרם עבר תפעולי, וכן הלאה.
  var sColors={'קורס עיוני':['#95a5a6','#f4f6f7'],'שלב תחזוקה':['#3498db','#ebf5fb'],'שלב תפעול':['#f39c12','#fef9e7'],'שלב נוסעים':['#8e44ad','#f5eef8'],'הסבה לנייד':['#e67e22','#fdf2e9'],'חניכה':['#27ae60','#eafaf1'],'נהיגה עצמאית':['#16a085','#e8f8f5'],'מעבר למחלקת נהגים':['#b7950b','#fcf3cf'],'🎓 השלים מסלול':['#1e8449','#e9f7ef']};
  var sCore=['קורס עיוני','שלב תחזוקה','שלב תפעול','שלב נוסעים','הסבה לנייד','חניכה','נהיגה עצמאית','מעבר למחלקת נהגים']; // מוצגים תמיד
  var sExtra=['🎓 השלים מסלול'];                                                 // רק כשיש בהם חניכים
  var sShow=sCore.concat(sExtra.filter(function(s){return byStage[s];}));
  function _stageCard(s){
    var c=sColors[s]||['#7f8c8d','#f9f9f9'];
    var n=byStage[s]||0, p=pByStage[s]||0;
    var lbl=s.replace(/^שלב /,'');
    var on=n>0;
    return '<button '+(on?'onclick="try{_toggleTsBucket(\'stage\',\''+s+'\');}catch(e){}" onmouseenter="try{_tsShowHoverTip(event,\'stage\',\''+s+'\');}catch(e){}" onmouseleave="try{_tsHideHoverTip();}catch(e){}" ':'')
      +'style="width:auto;margin:0;font-family:inherit;cursor:'+(on?'pointer':'default')+';background:'+c[1]+';border:1px solid '+c[0]+';border-top:3px solid '+c[0]+';border-radius:10px;padding:8px 6px;text-align:center;opacity:'+(on?'1':'.55')+';">'
      +'<div style="font-size:12px;color:'+c[0]+';font-weight:bold;margin-bottom:2px;">'+lbl+'</div>'
      +'<div style="font-size:22px;font-weight:bold;color:#2c3e50;line-height:1.1;">'+n+'</div>'
      +'<div style="font-size:10.5px;color:#d68910;min-height:14px;margin-top:2px;">'+(p?('⏳ '+p+' ממתינים לטסט'):'')+'</div>'
      +'</button>';
  }
  distHtml.push(_tsSectionOpen('📊','התפלגות שלבים <span style="font-weight:400;color:#aaa;font-size:11px;">(לחיצה מציגה חניכים · ⏳ = הגיע לטסט וטרם סומן שעבר)</span>','#ebf5fb','#3498db','#2471a3'));
  distHtml.push(_tsSectionHeadClose());
  distHtml.push('<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(104px,1fr));gap:8px;direction:rtl;">'+sShow.map(_stageCard).join('')+'</div>');
  distHtml.push('<div id="ts-stage-detail" style="display:none;margin-top:10px;padding-top:10px;border-top:1px dashed #dee2e6;"></div>');
  distHtml.push(_tsSectionClose());

  // התפלגות רמות — שורה לכל רמה, עם שמות החניכים גלויים (לחיצה על שם פותחת את התיק).
  // כל חניך: [שם] [שלב] ובמידת הצורך [סוג הכשרה] (רק למסלול שאינו ברירת מחדל).
  var levelDist=summary.levelDistribution||{};
  if(Object.keys(levelDist).length){
    var lColors={'מתקשים':['#e74c3c','#fdecea'],'בינוניים':['#f1c40f','#fef9e7'],'מתקדמים':['#27ae60','#eafaf1']};
    var lOrder=['מתקשים','בינוניים','מתקדמים'];
    var _fsLbl={completed:'✅ סיים',dropout:'🚪 נשר',transfer:'↪ מעבר',other:'• אחר'};
    var byLvl={};
    (summary.perTrainee||[]).forEach(function(t){var l=_levelOf(t);if(l)(byLvl[l]=byLvl[l]||[]).push(t);});
    function _lvlBox(t){
      var stg=t.finalStatus?(_fsLbl[t.finalStatus]||'• אחר'):(t.stage.replace(/^שלב /,'')+(t.pendingTest?' ⏳':''));
      var open='try{_setTraineeSubView(\'files\');}catch(ex0){}try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.openTrainee&&TraineeSystem.openTrainee('+JSON.stringify(t.id).replace(/"/g,'&quot;')+');}catch(ex){}';
      return '<span style="display:inline-flex;align-items:center;gap:4px;background:#fff;border:1px solid #d6dee8;border-radius:10px;padding:2px 4px;" title="ממוצע '+(t.avgScore!=null?t.avgScore.toFixed(1):'—')+'">'
        +'<button onclick="'+open+'" style="width:auto;margin:0;padding:3px 10px;background:#eef3fb;border:none;border-radius:8px;cursor:pointer;font-size:12px;font-family:inherit;color:#2c3e50;white-space:nowrap;">'+_esc(t.name)+'</button>'
        +'<span style="font-size:11px;background:#f4f6f7;color:#5d6d7e;border-radius:8px;padding:2px 8px;white-space:nowrap;">'+_esc(stg)+'</span>'
        +(t.trackLabel?'<span style="font-size:11px;background:#f5eef8;color:#7d3c98;border-radius:8px;padding:2px 8px;white-space:nowrap;">'+_esc(t.trackLabel)+'</span>':'')
        +'</span>';
    }
    distHtml.push(_tsSectionOpen('🚦','התפלגות רמות','#fef9e7','#f39c12','#b9770e'));
    // 2026-09-17, לפי בקשת לביא (#246): הכפתור יושב בכותרת "התפלגות רמות", בקצה הנגדי לאייקון+כותרת.
    distHtml.push('<button onclick="try{openAllNotesView();}catch(e){}" style="width:auto;margin:0;background:#2980b9;color:#fff;border:none;border-radius:14px;padding:4px 12px;font-size:11px;font-weight:bold;cursor:pointer;font-family:inherit;white-space:nowrap;">📝 כל ההערות</button>');
    distHtml.push(_tsSectionHeadClose());
    distHtml.push('<div style="display:flex;flex-direction:column;gap:8px;direction:rtl;">');
    lOrder.forEach(function(lv){
      var c=lColors[lv], list=(byLvl[lv]||[]).slice().sort(function(a,b){return (a.avgScore||0)-(b.avgScore||0);});
      distHtml.push('<div style="display:flex;gap:10px;align-items:flex-start;background:transparent;border:1.5px solid '+c[0]+';border-radius:10px;padding:8px 10px;">'
        +'<div style="flex:0 0 104px;font-size:12.5px;font-weight:bold;color:#2c3e50;white-space:nowrap;"><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:'+c[0]+';margin-left:5px;"></span>'+lv+' · '+list.length+'</div>'
        +'<div style="flex:1;display:flex;flex-wrap:wrap;gap:6px;">'+(list.length?list.map(_lvlBox).join(''):'<span style="font-size:12px;color:#999;">—</span>')+'</div></div>');
    });
    distHtml.push('</div>');
    // 2026-09-03, לפי בקשת לביא: "אין חניכים מתקשים" — הערה קטנה בתוך "התפלגות רמות".
    if (!summary.atRisk || !summary.atRisk.length) {
      distHtml.push('<div style="margin-top:8px;font-size:12px;color:#27ae60;">✅ אין חניכים מתקשים כרגע</div>');
    }
    distHtml.push(_tsSectionClose());
  }
  // 2026-12-19, #296, לפי לביא: כרטיס "אבני דרך" הוסר — המידע (עברו / ממתינים) עבר להתפלגות השלבים.
  h.push(distHtml.join(''));
  h.push(_renderResourceGroupsBlock(isAdmin));
  // 2026-09-03, לפי בקשת לביא: כרטיס "התקדמות חניכים" — תצוגה גרפית מרוכזת
  // (פסי התקדמות ממוין + נקודת צבע לפי ממוצע ציונים) בדשבורד הקבוע, כדי שרואים
  // מיד מי הכי מתקדם/מפגר בלי ללחוץ על "דוחות". הנתון (maxSitadis) הוא כמות
  // שיעורים שונים שבוצעו בפועל מתוך 50 — לא כמות דיווחים (ראו התיקון המקביל
  // בשם עמודה ב-showReports()). עד 10 חניכים פעילים — רשימה אחת מלאה; מעל כך —
  // 5 המתקדמים + 5 המפגרים בלבד, עם קישור לדוח המלא.
  var progressList = (summary.perTrainee || []).slice().sort(function(a, b) { return (b.maxSitadis || 0) - (a.maxSitadis || 0); });
  if (progressList.length) {
    function _tsProgRow(t) {
      var pct = Math.min(100, Math.round(((t.maxSitadis || 0) / (t.sitadisTarget || 50)) * 100));
      var dot = (t.avgScore === null || t.avgScore === undefined) ? '#bbb' : (t.avgScore >= 8 ? '#27ae60' : t.avgScore >= 5 ? '#e67e22' : '#e74c3c');
      return '<div style="display:flex;align-items:center;gap:8px;margin-bottom:5px;">'
        + '<span style="width:130px;font-size:12px;color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + _esc(t.name) + '</span>'
        + '<div style="flex:1;height:11px;background:#eef1f7;border-radius:4px;overflow:hidden;"><div style="height:100%;width:' + pct + '%;background:#4a7fd6;border-radius:4px;"></div></div>'
        + '<span style="width:36px;font-size:11px;color:#666;text-align:left;">' + (t.maxSitadis || 0) + '/' + (t.sitadisTarget || 50) + '</span>'
        + '<span style="width:8px;height:8px;border-radius:50%;background:' + dot + ';flex-shrink:0;"></span>'
        + '</div>';
    }
    h.push(_tsSectionOpen('📈', 'התקדמות חניכים', '#eef4fc', '#4a7fd6', '#2c4f8a',
      ' onclick="try{_toggleTraineeProgressCard();}catch(e){}"', 'cursor:pointer;justify-content:space-between;'));
    h.push('<span id="ts-progress-arrow" style="font-size:10px;color:#2c4f8a;">&#9654;</span>');
    h.push(_tsSectionHeadClose());
    h.push('<div id="ts-progress-body" style="display:none;">');
    if (progressList.length <= 10) {
      h.push(progressList.map(_tsProgRow).join(''));
    } else {
      h.push('<div style="font-size:11px;color:#888;margin:2px 0 8px;">5 המתקדמים ביותר</div>');
      h.push(progressList.slice(0, 5).map(_tsProgRow).join(''));
      h.push('<div style="font-size:11px;color:#888;margin:12px 0 8px;">5 המפגרים ביותר</div>');
      h.push(progressList.slice(-5).reverse().map(_tsProgRow).join(''));
    }
    h.push('<button onclick="try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.showReports();}catch(e){}" style="width:100%;margin-top:8px;padding:7px;background:#f8fafc;border:1px solid #ccc;border-radius:8px;font-size:12px;color:#2471a3;cursor:pointer;">לדוח המלא — כל ' + progressList.length + ' החניכים ↗</button>');
    h.push('</div>');
    h.push(_tsSectionClose());
  }
  if(summary.atRisk&&summary.atRisk.length){
    // 2026-09-14, לפי בקשת לביא: מתקפל כברירת מחדל (אותו דפוס בדיוק כמו "💡
    // התרעות מידע למנהל" — חץ ▶/▼, בנייה עצלה בפתיחה ע"י _toggleAtRisk). המספר
    // הפך מסוגריים אפורים עמומים לתגית אדומה בולטת, כדי שגם מקופל יהיה ברור
    // מייד שיש בעיה לטפל בה.
    h.push(_tsSectionOpen('⚠️','חניכים מתקשים <span style="font-size:12px;font-weight:800;color:#c0392b;background:#fdecea;border:1px solid #f1a9a0;border-radius:10px;padding:1px 9px;margin-right:4px;">'+summary.atRisk.length+'</span>','#fdecea','#e74c3c','#c0392b',' onclick="try{_toggleAtRisk();}catch(e){}"','cursor:pointer;justify-content:space-between;'));
    h.push('<span id="ts-atrisk-arrow" style="margin-right:auto;font-size:10px;color:#c0392b;">&#9654;</span>');
    h.push(_tsSectionHeadClose());
    h.push('<div id="ts-atrisk-body" style="display:none;flex-direction:column;gap:8px;"></div>');
    h.push(_tsSectionClose());
    window._tsAtRisk = summary.atRisk; // לבנייה עצלה ע"י _toggleAtRisk
  }
  // 2026-08-19: התרעת חוסר-פעילות עצמאית — ווידג'ט נפרד, לא קשור לסיווג "מתקשה"
  if(summary.inactive&&summary.inactive.length){
    h.push(_tsSectionOpen('📅','התרעת חוסר פעילות <span style="font-size:11px;font-weight:400;color:#888;">('+summary.inactive.length+')</span>','#ebf5fb','#3498db','#2471a3'));
    h.push(_tsSectionHeadClose());
    h.push('<div style="display:flex;flex-direction:column;gap:6px;">');
    summary.inactive.forEach(function(t){h.push('<div style="display:flex;align-items:center;justify-content:space-between;border:1px solid #cfe2f3;border-right:4px solid #3498db;border-radius:8px;padding:8px 14px;flex-wrap:wrap;gap:6px;">'+
      '<span style="font-size:14px;font-weight:bold;color:#2c3e50;">'+_esc(t.name)+'</span>'+
      '<span style="display:flex;align-items:center;gap:8px;"><span style="font-size:12px;color:#3498db;font-weight:bold;">'+t.daysSinceLast+' ימים ללא שיעור</span>'+
      '<button onclick="try{_setTraineeSubView(\'files\');}catch(ex0){}try{if(typeof TraineeSystem!==\'undefined\')TraineeSystem.openTrainee&&TraineeSystem.openTrainee('+JSON.stringify(t.id)+');}catch(ex){}" style="padding:3px 9px;background:#2980b9;color:white;border:none;border-radius:6px;cursor:pointer;font-size:11px;">פתח תיק ←</button></span></div>');});
    h.push('</div>');
    h.push(_tsSectionClose());
  }
  // 2026-08-19: התרעות מידע למנהל — שעות נוספות תקועות / מגמת ירידה — לא קובעות
  // "מתקשה" (הוצאו מהסיווג ביוזמת לביא), רק מוצגות למידע. אזור מתקפל (מכווץ כברירת מחדל).
  if(isAdmin && summary.infoAlerts&&summary.infoAlerts.length){
    h.push(_tsSectionOpen('💡','התרעות מידע למנהל <span style="font-size:11px;font-weight:400;color:#888;">('+summary.infoAlerts.length+')</span>','#fef9e7','#f39c12','#b9770e',' onclick="try{_toggleInfoAlerts();}catch(e){}"','cursor:pointer;justify-content:space-between;'));
    h.push('<span id="ts-infoalerts-arrow" style="margin-right:auto;font-size:10px;color:#b9770e;">&#9654;</span>');
    h.push(_tsSectionHeadClose());
    h.push('<div id="ts-infoalerts-body" style="display:none;flex-direction:column;gap:6px;"></div>');
    h.push(_tsSectionClose());
    window._tsInfoAlerts = summary.infoAlerts; // לבנייה עצלה ע"י _toggleInfoAlerts
  }


  // ── Settings toggle button (admin only; per Lavi 2026-08-23) ──────────────
  if (isAdmin) {
  h.push('<div id="tsc-settings-area">');
  h.push('<button onclick="try{_toggleTraineeSummarySettings();}catch(e){}" style="width:100%;padding:8px 14px;background:#f8f9fa;border:1px solid #dee2e6;border-radius:8px;cursor:pointer;font-size:12px;color:#555;direction:rtl;text-align:right;display:flex;align-items:center;gap:6px;" id="tsc-settings-btn">');
  h.push('<span>&#9881;&#65039; קריטריונים להתפלגות רמות</span><span id="tsc-settings-arrow" style="margin-right:auto;font-size:10px;">&#9660;</span></button>');

  // ── Settings panel (hidden by default) ─────────────────
  h.push('<div id="tsc-settings-panel" style="display:none;background:#f8f9fa;border:1px solid #dee2e6;border-top:none;border-radius:0 0 8px 8px;padding:14px 16px;direction:rtl;">');

  // ── 4 קבוצות לפי תפקיד (במקום פיצול "שכיח/מתקדם") ──────
  var _grp = function(icon, title, color) {
    h.push('<div style="font-size:12px;font-weight:bold;color:'+color+';margin-bottom:8px;padding-bottom:5px;border-bottom:1px solid #dee2e6;">'+icon+' '+title+'</div>');
    h.push('<div style="display:flex;flex-direction:column;gap:10px;margin-bottom:16px;">');
  };
  var _endGrp = function(){ h.push('</div>'); };

  // קבוצה 1: התרעת חוסר פעילות (עצמאית — לא משפיעה על "מתקשה")
  _grp('📅', 'התרעת חוסר פעילות', '#2c3e50');
  h.push('<div style="font-size:11px;color:#888;margin:-4px 0 2px;">התרעה בלבד — אינה משפיעה על סיווג "מתקשה".</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#555;flex:1;">התרעה: עברו X ימים ללא שיעור <span style="color:#888;font-size:11px;">(לכל החניכים, בכל שלב)</span></label>');
  h.push('<input type="number" id="tsc-inactiveDaysAlert" min="3" max="90" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">');
  h.push('</div>');
  _endGrp();

  // קבוצה 2: שעות נוספות — התרעת מידע בלבד, לא משפיעה על "מתקשה"
  _grp('⏱️', 'שעות נוספות (מידע בלבד)', '#2c3e50');
  h.push('<div style="font-size:11px;color:#888;margin:-4px 0 2px;">מוצג ב-"💡 התרעות מידע למנהל" — אינו משפיע על סיווג "מתקשה".</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#555;flex:1;">התרעה: הצטברו X שעות כשירות/נוספות בלי מעבר טסט <span style="color:#e67e22;font-size:11px;">(לפי שלב החניך)</span></label>');
  h.push('<input type="number" id="tsc-extraHoursRiskCount" min="1" max="10" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">');
  h.push('</div>');
  _endGrp();

  // קבוצה 3: ציונים (טווחי רמות) — קובעת התפלגות רמות, צביעת תיקים, וסיווג "מתקשה"
  _grp('🔴🟡🟢', 'ציונים — טווחי רמות (קובע גם סיווג "מתקשה")', '#2c3e50');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#e74c3c;flex:1;">🔴 מתקשים: עד ציון</label>');
  h.push('<input type="number" id="tsc-levelRedMax" min="1" max="9" step="1" title="חניך עם ממוצע ציונים עד המספר הזה (כולל) יסווג &quot;מתקשה&quot; — משפיע על תיוג הכרטיס, ההתפלגות בדשבורד, וגם על סיווג &quot;מתקשה&quot; שנשלף מדוחות." oninput="try{_updateLevelMidPreview();}catch(e){}" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">');
  h.push('</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#f1c40f;flex:1;">🟡 בינוניים <span id="tsc-level-mid-preview" style="color:#888;font-size:11px;"></span></label>');
  h.push('</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#27ae60;flex:1;">🟢 מתקדמים: החל מציון</label>');
  h.push('<input type="number" id="tsc-levelGreenMin" min="2" max="10" step="1" title="חניך עם ממוצע ציונים מהמספר הזה ומעלה יסווג &quot;מתקדם&quot;. הטווח שביניהם (מתקשים-עד, מתקדמים-מ) מוצג אוטומטית כ&quot;בינוני&quot; למטה." oninput="try{_updateLevelMidPreview();}catch(e){}" style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">');
  h.push('</div>');
  _endGrp();

  // 2026-08-19: ספי מילוי חלקי — עד איזה שיעור בכל שלב מותר למדריך למלא רק חלק
  // מהמיומנויות, ומאיזה אחוז נדרש מהשיעור-סף ואילך כדי שהשיעור ייכלל בממוצע.
  _grp('📝', 'מילוי חלקי של מיומנויות — לפי שלב', '#2c3e50');
  h.push('<div style="font-size:11px;color:#888;margin:-4px 0 2px;">עד השיעור המצוין — מילוי חלקי תמיד מספיק. אחריו — נדרש האחוז שלמטה.</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#555;flex:1;">בקורס מעשי סיטאדיס: מילוי חלקי חופשי עד שיעור</label>');
  h.push('<input type="number" id="tsc-sitadisFullFrom" min="1" max="49" step="1" title="בשיעורים 1 עד המספר הזה, מדריך יכול למלא רק חלק מהמיומנויות והשיעור עדיין ייחשב בממוצע. משיעור המספר+1 ואילך יידרש האחוז שבשדה למטה." style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">');
  h.push('</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#555;flex:1;">בקורס מעשי אורבוס: מילוי חלקי חופשי עד שיעור</label>');
  h.push('<input type="number" id="tsc-orbusFullFrom" min="1" max="6" step="1" title="אותו עיקרון כמו בסיטאדיס, אבל עבור שלב האורבוס (7 שיעורים בסך הכל)." style="width:70px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;">');
  h.push('</div>');
  h.push('<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;">');
  h.push('<label style="font-size:12px;color:#555;flex:1;">מהשיעור הבא ואילך: אחוז מיומנויות נדרש</label>');
  h.push('<div style="display:flex;align-items:center;gap:4px;"><input type="number" id="tsc-partialScorePct" min="10" max="100" step="5" title="לדוגמה: אם יש 10 מיומנויות ונקבע 80%, נדרש למלא לפחות 8 כדי שהשיעור ייספר (מעוגל למטה)." style="width:60px;padding:5px 8px;border:1px solid #ccc;border-radius:6px;font-size:13px;text-align:center;"><span style="font-size:12px;color:#888;">%</span></div>');
  h.push('</div>');
  _endGrp();

  // -- Action buttons -------------------------------------
  h.push('<div style="display:flex;gap:8px;justify-content:flex-start;align-items:center;padding-top:10px;border-top:1px solid #dee2e6;">');
  h.push('<button onclick="try{_saveTraineeSummaryConfig();}catch(e){}" style="padding:7px 18px;background:#2980b9;color:white;border:none;border-radius:7px;cursor:pointer;font-size:13px;font-weight:bold;">שמור והחל</button>');
  h.push('<button onclick="try{_resetTraineeSummaryConfig();}catch(e){}" style="padding:7px 14px;background:white;color:#7f8c8d;border:1px solid #ccc;border-radius:7px;cursor:pointer;font-size:12px;">אפס לברירת מחדל</button>');
  h.push('</div>');

  h.push('</div>'); // end tsc-settings-panel
  h.push('</div>'); // end tsc-settings-area
  } // end if(isAdmin) settings area

  panel.innerHTML=h.join('');

  // Populate config form with current values after render
  try { _populateTraineeSummaryConfigForm(); } catch(e) {}

  // 2026-09-14, לפי בקשת לביא: מחיל את בחירת הטוגל דשבורד/תיקים בסוף — לאחר
  // כל build-מחדש (הפונקציה הזו נקראת מ-15+ מקומות ברחבי הקוד), כדי שרינדור
  // חוזר של הדשבורד לא "יקפוץ" ויעקוף בחירת-תצוגה נוכחית של המשתמש.
  try { _applyTraineeSubViewVisibility(); } catch(e) {}
}

function _toggleTraineeSummarySettings() {
  var p = document.getElementById('tsc-settings-panel');
  var arrow = document.getElementById('tsc-settings-arrow');
  if (!p) return;
  var open = p.style.display !== 'none';
  p.style.display = open ? 'none' : 'block';
  if (arrow) arrow.innerHTML = open ? '&#9660;' : '&#9650;';
  if (!open) { try { _populateTraineeSummaryConfigForm(); } catch(e) {} }
}

function _populateTraineeSummaryConfigForm() {
  var cfg = _getTraineeSummaryConfig();
  var set = function(id, val) {
    var el = document.getElementById(id);
    if (el) el.value = val;
  };
  set('tsc-inactiveDaysAlert',   cfg.inactiveDaysAlert);
  set('tsc-extraHoursRiskCount', cfg.extraHoursRiskCount);
  set('tsc-levelRedMax',         cfg.lowScoreRed - 1);
  set('tsc-levelGreenMin',       cfg.lowScoreOrange);
  set('tsc-sitadisFullFrom',     cfg.sitadisFullScoreFrom);
  set('tsc-orbusFullFrom',       cfg.orbusFullScoreFrom);
  set('tsc-partialScorePct',     cfg.partialScorePct);
  try { _updateLevelMidPreview(); } catch(e) {}
}

// תצוגת "בינוניים" מחושבת חיה משני שדות הטווח (לא נשמרת בנפרד — נגזרת)
function _updateLevelMidPreview() {
  var elR = document.getElementById('tsc-levelRedMax');
  var elG = document.getElementById('tsc-levelGreenMin');
  var prev = document.getElementById('tsc-level-mid-preview');
  if (!elR || !elG || !prev) return;
  var r = parseInt(elR.value, 10), g = parseInt(elG.value, 10);
  if (isNaN(r) || isNaN(g) || r + 1 > g - 1) { prev.textContent = '(אין טווח בינוני)'; return; }
  prev.textContent = r + 1 === g - 1 ? '(ציון ' + (r + 1) + ')' : '(' + (r + 1) + '–' + (g - 1) + ')';
}

function _saveTraineeSummaryConfig() {
  var get = function(id) { return document.getElementById(id); };
  var cfg = {
    inactiveDaysAlert:   parseInt((get('tsc-inactiveDaysAlert')||{}).value)   || 21,
    extraHoursRiskCount: parseInt((get('tsc-extraHoursRiskCount')||{}).value) || 2,
    lowScoreRed:         (parseInt((get('tsc-levelRedMax')  ||{}).value, 10) || 4) + 1,
    lowScoreOrange:      parseInt((get('tsc-levelGreenMin')||{}).value, 10)   || 8,
    sitadisFullScoreFrom: parseInt((get('tsc-sitadisFullFrom')||{}).value, 10) || 11,
    orbusFullScoreFrom:   parseInt((get('tsc-orbusFullFrom')||{}).value, 10)   || 4,
    partialScorePct:      Math.min(100, Math.max(10, parseInt((get('tsc-partialScorePct')||{}).value, 10) || 80)),
  };
  // Validation
  if (cfg.lowScoreRed > cfg.lowScoreOrange) {
    try{showToast('שגיאה: "מתקשים עד" חייב להיות נמוך מ-"מתקדמים החל מ"','error');}catch(e){alert('שגיאה: "מתקשים עד" חייב להיות נמוך מ-"מתקדמים החל מ"');}
    return;
  }
  try {
    localStorage.setItem(TRAINEE_SUMMARY_CONFIG_KEY, JSON.stringify(cfg));
  } catch(e) {
    try{showToast('שגיאה בשמירת הגדרות','error');}catch(e2){alert('שגיאה בשמירת הגדרות');}
    return;
  }
  window._traineeSummaryCache = null;
  _renderTraineeSummaryPanel();
  try{showToast('הגדרות נשמרו והדשבורד עודכן','success');}catch(e){}
}

function _resetTraineeSummaryConfig() {
  localStorage.removeItem(TRAINEE_SUMMARY_CONFIG_KEY);
  window._traineeSummaryCache = null;
  _renderTraineeSummaryPanel();
  try{showToast('הגדרות אופסו לברירת מחדל','info');}catch(e){}
}
// ── END TRAINEE SUMMARY ANALYTICS ENGINE ─────────────────────────

