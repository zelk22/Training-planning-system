// ═══════════════════════════════════════════════════════════════════════
// 2026-11-11, מסלולי הכשרה — ספרינט 1 (שכבת מסלול, ללא שינוי נראה לעין).
// מסלול = תבנית קבועה: "הכשרה לנהג" (role:'main', חובה) + "הסבה לנייד"
// (role:'conv', אופציונלי) + חניכה (אופציונלי). נשמר כרשימת שלבים כדי
// שמבנה הנתונים יישאר פתוח להרחבה. נתוני השיעורים לא משתנים: כל שיעור
// נשאר עם שם משימה לפי רכב; המסלול רק קובע לאיזה שלב הוא שייך.
// בספרינט 1 לאף חניך אין trackId ו-settings.tracks לא קיים → כולם במסלול
// ברירת המחדל, ששווה בדיוק להתנהגות הקודמת (סיטאדיס ← אורבוס 7 ← חניכה).
// ═══════════════════════════════════════════════════════════════════════
function _trackVehicleMissions(vehicle) {
    // אותם שמות בדיוק שנבדקו עד כה בקוד (כולל כינויים ישנים של סיטאדיס).
    if (vehicle === 'sitadis') return ['קורס מעשי סיטאדיס', 'קורס מעשי', 'קורס'];
    if (vehicle === 'orbus')   return ['קורס מעשי אורבוס'];
    return [];
}
function _trackVehicleMissionIds(vehicle) {
    if (vehicle === 'sitadis') return ['course'];
    if (vehicle === 'orbus')   return ['orbus'];
    return [];
}
function _trackDefault() {
    // lessons:null = לפי הסף הגלובלי הקיים (test50 בהכשרה לנהג, chinuch-orbus בהסבה)
    // — כך עד שמנהל שומר את המסלול במסך "מסלולי הכשרה" (ספרינט 5), ואז נשמר מספר
    // מפורש ב-settings.tracks.default והוא המקור היחיד מאותו רגע.
    return {
        id: 'default', isDefault: true, chinuch: true,
        stages: [
            { role: 'main', vehicle: 'sitadis', lessons: null },
            { role: 'conv', vehicle: 'orbus',   lessons: null }
        ]
    };
}
// 2026-11-12, מסלולים ספרינט 3: שלושת המסלולים הנוספים מהמוקאפ, מובנים בקוד.
// בספרינט 5 (מסך עריכת מסלולים) settings.tracks יוכל לדרוס/להוסיף מסלולים —
// _trackList ממזג כבר עכשיו, לפי מזהה.
function _trackBuiltins() {
    return [
        _trackDefault(),
        { id: 'orb50-sit7', chinuch: true,  stages: [ { role: 'main', vehicle: 'orbus', lessons: 50 }, { role: 'conv', vehicle: 'sitadis', lessons: 7 } ] },
        { id: 'orb50',      chinuch: true,  stages: [ { role: 'main', vehicle: 'orbus', lessons: 50 } ] },
        { id: 'orb7',       chinuch: false, stages: [ { role: 'main', vehicle: 'orbus', lessons: 7 } ] }
    ];
}
function _trackIsValid(tr) {
    return !!(tr && Array.isArray(tr.stages) && tr.stages.some(s => s && s.role === 'main'));
}
function _trackList() {
    const list = _trackBuiltins();
    const custom = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings && TraineeSystem.settings.tracks) || null;
    if (custom && typeof custom === 'object') {
        Object.keys(custom).forEach(id => {
            const tr = custom[id];
            if (tr && tr.deleted && id !== 'default') {
                const di = list.findIndex(x => x.id === id);
                if (di >= 0) list.splice(di, 1);
                return;
            }
            if (!_trackIsValid(tr)) return;
            const merged = Object.assign({}, tr, { id: id });
            if (id === 'default') merged.isDefault = true;
            const i = list.findIndex(x => x.id === id);
            if (i >= 0) list[i] = merged; else list.push(merged);
        });
    }
    return list;
}
function _trackById(id) {
    if (!id) return null;
    return _trackList().find(x => x.id === id) || null;
}
// 2026-11-12, מסלולים ספרינט 5: ברירת מחדל ברמת קורס (settings.courseTracks).
function _trackCourseDefault(courseId) {
    const ct = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings && TraineeSystem.settings.courseTracks) || null;
    const id = ct && courseId != null ? ct[String(courseId)] : null;
    return (id && _trackById(id)) || _trackList().find(x => x.isDefault) || _trackDefault();
}
function _trackCourseIdOf(t) {
    if (t && t.courseId != null) return t.courseId;
    return (typeof TraineeSystem !== 'undefined') ? TraineeSystem.currentCourseId : null;
}
function _getTrack(t) {
    const tid = t && t.trackId;
    if (tid) {
        const tr = _trackById(tid);
        if (tr) return tr;
    }
    return _trackCourseDefault(_trackCourseIdOf(t));
}
// תווית צ'יפ טסט בטפסים: טסט ההסבה לפי רכב ההסבה של החניך.
function _trackTestChipLabel(t, d) {
    if (d && _trackTestName(d.key)) return '🎯 ' + _trackTestName(d.key); // שמות לפי שלב
    return d ? d.label : '';
}
// שם המסלול נגזר מהשלבים: "סיטאדיס 50 ← אורבוס 7". personalTarget מחליף את
// מספר השיעורים של ההכשרה לנהג (תווית לחניך עם יעד אישי). בכפילות שם בין שני
// מסלולים — סיומת "· עם חניכה" / "· ללא חניכה".
function _trackBaseName(tr, personalTarget) {
    return (tr.stages || []).filter(Boolean).map(s => {
        let n = parseInt(s.lessons, 10);
        if (s.role === 'main') {
            if (personalTarget > 0) n = personalTarget;
            else if (!(n > 0)) n = _getMilestoneThreshold('test50', 50);
        } else if (!(n > 0)) n = _getMilestoneThreshold('chinuch-orbus', 7);
        return _trackVehicleLabel(s.vehicle) + ' ' + n;
    }).join(' ← ');
}
function _trackName(tr, personalTarget) {
    if (!tr) return '';
    const base = _trackBaseName(tr);
    const dup = _trackList().some(x => x.id !== tr.id && _trackBaseName(x) === base);
    const name = _trackBaseName(tr, personalTarget);
    return dup ? name + (tr.chinuch === false ? ' · ללא חניכה' : ' · עם חניכה') : name;
}
function _trackLabelForTrainee(t) {
    const v = t && parseInt(t.sitadisTarget, 10);
    return _trackName(_getTrack(t), (v && v > 0) ? v : 0);
}
function _trackStages(t) { return (_getTrack(t).stages || []).filter(Boolean); }
function _trackStage(t, role) { return _trackStages(t).find(s => s.role === role) || null; }
function _trackHasChinuch(t) { return _getTrack(t).chinuch !== false; }
// מסלול ללא חניכה, או סימון ידני "לא ממשיך לשלב חניכה" (t.noChinuch, #261).
function _trackNoChinuch(t) { return !!(t && t.noChinuch) || !_trackHasChinuch(t); }
// 2026-11-16, לפי בקשת לביא: שמות טסטים לפי השלב שהם סוגרים (במקום מספרים),
// וסוף שלב התפעול ניתן לשינוי לחניך בודד (t.opEnd; ברירת מחדל = סף test30
// בהגדרות, 30). סוף שלב התחזוקה = סף test10 (10).
function _trackTestName(key) {
    return { test10: 'טסט תחזוקה', test30: 'טסט תפעול', test50: 'טסט נוסעים', testOrbus: 'טסט הסבה' }[key] || '';
}
function _trackTechEnd(t) { return _getMilestoneThreshold('test10', 10); }
function _trackOpEnd(t) {
    const v = t && parseInt(t.opEnd, 10);
    return (v && v > 0) ? v : _getMilestoneThreshold('test30', 30);
}
// טסט הסיום של ההכשרה לנהג. כשהיעד נמוך מ-30/10 הוא "מתמזג" עם נקודת
// הביקורת המתאימה — אותו כלל שכבר קיים בדשבורד (#254, _finalCheckKey).
function _trackMainFinalKey(t) {
    const tg = _trackStageTarget(t, 'main');
    return tg <= _trackTechEnd(t) ? 'test10' : (tg <= _trackOpEnd(t) ? 'test30' : 'test50');
}
// טסט הסיום של השלב האחרון במסלול — הוא השער לחניכה / ל"סיים מסלול".
function _trackFinalKey(t) { return _trackStage(t, 'conv') ? 'testOrbus' : _trackMainFinalKey(t); }
// שם טסט הסיום של השלב האחרון לתצוגה אישית (ספרינט 4): "טסט אורבוס" / "טסט סיטאדיס"
// במסלול עם הסבה, "טסט סיום ההכשרה לנהג" בלי הסבה.
function _trackFinalTestLabel(t) {
    return _trackStage(t, 'conv') ? 'טסט הסבה' : 'טסט סיום ההכשרה לנהג';
}
// האם עבר את טסט הסיום של השלב האחרון (ידני, או אוטומטי לפי מספר שיעורים).
function _trackFinalPassed(t, msEntry) {
    const key = _trackFinalKey(t);
    if (msEntry && msEntry[key]) return true;
    if (key === 'testOrbus') return _trackMaxLesson(t, 'conv') >= _trackMilestoneThreshold(t, 'testOrbus');
    return _trackMaxLesson(t, 'main') >= _trackStageTarget(t, 'main');
}
// האם להציג משימה בבחירת משימה לחניך: משימות רכב — רק רכבים שבמסלול;
// חניכה — רק במסלול עם חניכה; כל השאר (כשירות, מותאמות אישית) — תמיד.
function _trackMissionAllowed(t, missionName, missionId) {
    const isCourse = _trackIsCourseMission(missionName) || missionId === 'course' || missionId === 'orbus';
    if (isCourse) return _trackRoleOfMission(t, missionName, missionId) !== null;
    if (missionName === 'חניכה' || missionId === 'mt1') return _trackHasChinuch(t);
    return true;
}
// סדר משימות הרכב לפי סדר השלבים במסלול (לשימוש במיון רשימות בחירה).
function _trackMissionOrder(t, missionName, missionId) {
    const r = _trackRoleOfMission(t, missionName, missionId);
    return r === 'main' ? 0 : r === 'conv' ? 1 : 2;
}
// לאיזה שלב שייכת משימה אצל החניך: 'main' | 'conv' | null (לא משימת קורס).
function _trackRoleOfMission(t, missionName, missionId) {
    for (const s of _trackStages(t)) {
        if (missionName && _trackVehicleMissions(s.vehicle).includes(missionName)) return s.role;
        if (missionId && _trackVehicleMissionIds(s.vehicle).includes(missionId)) return s.role;
    }
    return null;
}
function _trackIsCourseMission(missionName) {
    return ['sitadis', 'orbus'].some(v => _trackVehicleMissions(v).includes(missionName));
}
// מזהה המשימה (course/orbus) של שלב אצל החניך.
function _trackStageMissionId(t, role) {
    const s = _trackStage(t, role);
    return s ? (_trackVehicleMissionIds(s.vehicle)[0] || null) : null;
}
// יעד השיעורים של שלב: בשלב העיקרי — יעד אישי (t.sitadisTarget) ← יעד המסלול
// ← הסף הגלובלי test50. בהסבה — מספר השיעורים במסלול (7 בברירת המחדל).
function _trackStageTarget(t, role) {
    const s = _trackStage(t, role);
    if (role === 'main') {
        const v = t && parseInt(t.sitadisTarget, 10);
        if (v && v > 0) return v;
        const sl = s && parseInt(s.lessons, 10);
        if (sl && sl > 0) return sl;
        return _getMilestoneThreshold('test50', 50);
    }
    if (!s) return 0;
    const n = parseInt(s.lessons, 10);
    return (n && n > 0) ? n : _getMilestoneThreshold('chinuch-orbus', 7); // ספרינט 5: מקור אחד עם סף הטסט
}
// מספר המשבצות בבחירת שיעורים למשימה: הסבה → יעד ההסבה, אחרת → יעד העיקרי
// (כמו קודם: כל משימה שאינה אורבוס קיבלה את יעד הסיטאדיס).
function _trackChipCount(t, missionName, missionId) {
    return _trackRoleOfMission(t, missionName, missionId) === 'conv'
        ? _trackStageTarget(t, 'conv') : _trackStageTarget(t, 'main');
}
// מספרי השיעורים שדווחו בשלב (שטוח). opts.excludeTests → בלי שיעורי טסט.
function _trackLessonNums(t, role, opts) {
    const ex = opts && opts.excludeTests;
    return ((t && t.lessons) || [])
        .filter(l => !(ex && l.testKey) && _trackRoleOfMission(t, l.mission) === role)
        .flatMap(l => l.lessonNums || []);
}
// מספר השיעור הגבוה ביותר שדווח בשלב. opts.mathMax → Math.max על הרשימה
// (כפי שחושב בחלק מהמקומות), אחרת השוואה ברצף (כפי שחושב בשאר) — נשמרו שתי
// הצורות המקוריות כדי שהתוצאה תהיה זהה בדיוק בכל מקום.
function _trackMaxLesson(t, role, opts) {
    const nums = _trackLessonNums(t, role, opts);
    if (opts && opts.mathMax) return nums.length ? Math.max(...nums) : 0;
    let max = 0;
    nums.forEach(n => { if (n > max) max = n; });
    return max;
}
// ── מסלולים ספרינט 2: אבני דרך לפי תפקיד שלב ─────────────────────────────
// המפתחות הקיימים נשמרו (אין שינוי בנתונים / ב-settings/milestones), ומקבלים
// משמעות של תפקיד: test10/test30 = ביניים בהכשרה לנהג, test50 = סיום ההכשרה
// לנהג (לפי היעד), testOrbus = סיום ההסבה לנייד (= תנאי לחניכה).
function _trackMilestoneRole(key) {
    if (key === 'test10' || key === 'test30' || key === 'test50') return 'main';
    if (key === 'testOrbus') return 'conv';
    return null;
}
// אילו מפתחות רלוונטיים במסלול של החניך (בלי הסבה → אין testOrbus).
// 2026-11-12: טסט ביניים מוצג רק כשהוא קטן מהיעד. כשהיעד ≤10 / ≤30 טסט הסיום
// "מתמזג" לתוך test10 / test30 (_trackMainFinalKey) — כך כבר עבד הדשבורד (#254),
// ועכשיו גם התיק וההתרעות. במסלול 50 (ברירת המחדל) — אין שינוי.
function _trackMilestoneKeys(t) {
    const tg = _trackStageTarget(t, 'main');
    const keys = ['test10'];
    if (tg > _trackTechEnd(t)) keys.push('test30');
    if (tg > _trackOpEnd(t)) keys.push('test50');
    if (_trackStage(t, 'conv')) keys.push('testOrbus');
    return keys;
}
// סף אוטומטי למפתח. בברירת המחדל זהה בדיוק לקודם: 10/30 מההגדרות, test50 =
// יעד ההכשרה, testOrbus = הסף הגלובלי chinuch-orbus (7). במסלול אחר: סיום
// ההסבה = מספר שיעורי ההסבה במסלול (או היעד, אם אין סף מוגדר במסלול).
function _trackMilestoneThreshold(t, key) {
    // טסט הסיום הממוזג — הסף הוא יעד ההכשרה לנהג (למשל "טסט 7" במסלול אורבוס 7).
    if ((key === 'test10' || key === 'test30') && _trackMainFinalKey(t) === key) return _trackStageTarget(t, 'main');
    if (key === 'test10') return _getMilestoneThreshold('test10', 10);
    if (key === 'test30') return _trackOpEnd(t);
    if (key === 'test50') return _trackStageTarget(t, 'main');
    if (key === 'testOrbus') return _trackStage(t, 'conv') ? _trackStageTarget(t, 'conv') : 99;
    return 99;
}
// מונה השיעורים שמול הסף: מספר השיעור הגבוה בשלב שהמפתח שייך אליו.
function _trackMilestoneCount(t, key) {
    const r = _trackMilestoneRole(key);
    return r ? _trackMaxLesson(t, r) : 0;
}
// שם הרכב לתצוגה ושיוך שיעורי טסט (TEST_DEFS.appliesTo) לפי תפקיד שלב.
function _trackVehicleLabel(vehicle) {
    return vehicle === 'orbus' ? 'אורבוס' : vehicle === 'sitadis' ? 'סיטאדיס' : '';
}
function _trackStageVehicleLabel(t, role) {
    const s = _trackStage(t, role);
    return s ? _trackVehicleLabel(s.vehicle) : '';
}
function _trackTestAppliesForRole(role) {
    return role === 'main' ? 'sitadis' : role === 'conv' ? 'orbus' : null;
}
// ═══════════════════════════════════════════════════════════════════════

// 2026-10-01, לפי בקשת לביא (#254): יעד שיעורי סיטאדיס גמיש לחניך (למשל 10/30/50
// או כל מספר אחר), נשמר ב-t.sitadisTarget. ברירת מחדל = הסף הגלובלי של test50
// (50 כברירת מחדל שלו עצמו). משמש לצ'יפים, לדרישת "עבר לפני אורבוס", ולאחוז התקדמות.
// 2026-11-11, מסלולים ספרינט 1: עטיפה ל-_trackStageTarget(t,'main') — שם נשמר לתאימות.
function _sitadisTarget(t) {
    return _trackStageTarget(t, 'main');
}

function _hasMilestonePassed(traineeId, key, lessonCount, traineeObj) {
    // Manual override
    // 2026-10-06, #259: ר' TraineeSystem._toggleMilestonePass — המפתח הפנימי
    // ב-_milestonePassMap הוא כעת תמיד _fbKey(id) (מסונן), לא ה-id הגולמי.
    const _fbk = (typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey(traineeId) : String(traineeId).replace(/[.#$/\[\]]/g, '_');
    if (window._milestonePassMap && window._milestonePassMap[_fbk]?.[key] === true) return true;
    // Auto: based on configurable lesson count threshold
    // 2026-09-09, לפי בקשת לביא: chinuch-ms הוסר (היה כפול ל-testOrbus —
    // ר' תיעוד ב-#213/#214). testOrbus נספר לפי שיעורי אורבוס (chinuch-orbus,
    // ברירת מחדל 7), לא לפי סף נפרד.
    // 2026-10-01, #254: test50 משתמש ביעד האישי של החניך (sitadisTarget) אם הוגדר.
    // 2026-11-11, מסלולים ספרינט 2: הסף נלקח מתפקיד השלב במסלול של החניך.
    const thr = _trackMilestoneThreshold(traineeObj, key);
    return lessonCount >= (thr || 99);
}

// 2026-09-09, לפי בקשת לביא: אחידות בין הפאנל הידני (updateChips) לטופס
// "סיכום יום" — עד כה הבדיקה הייתה קיימת רק בפאנל הידני, וטופס סיכום יום
// (הנתיב שרוב הדיווחים עוברים בו בפועל) לא הציג שום אזהרה. מצב 'block'
// הוסר לחלוטין מהמערכת (ר' _getMilestoneMode) — כאן, כמו שם, זו רק
// אזהרה (טוסט) שלא עוצרת שמירה. נקראת פעם אחת per טרייני אחרי ההזרקה,
// לא per lesson — כדי לא להציף בטוסטים כשיש כמה שורות לאותו חניך בטופס.
function _checkMilestoneWarnings(traineeId) {
    if (typeof showToast !== 'function') return;
    let traineeObj = null;
    if (typeof TraineeSystem !== 'undefined') {
        traineeObj = (TraineeSystem.trainees || []).find(x => String(x.id) === String(traineeId));
        if (!traineeObj && TraineeSystem.courses) {
            for (const c of TraineeSystem.courses) {
                const t = (c.trainees || []).find(x => String(x.id) === String(traineeId));
                if (t) { traineeObj = t; break; }
            }
        }
    }
    if (!traineeObj) return;
    const maxSitadis = _trackMaxLesson(traineeObj, 'main'); // מסלולים ספרינט 1
    const maxOrbus   = _trackMaxLesson(traineeObj, 'conv');
    const pending = [];
    // 2026-09-09, לפי בקשת לביא: chinuch-ms -> testOrbus. חשוב: testOrbus נספר
    // לפי שיעורי אורבוס (maxOrbus), לא סיטאדיס — אותו דפוס-שורש כמו הבאג
    // שתוקן בטולטיפ (_renderDetailMilestoneBadges).
    // מסלולים ספרינט 2: מפתחות ומונים לפי תפקיד השלב במסלול.
    _trackMilestoneKeys(traineeObj).forEach(key => {
        const mode = _getMilestoneMode(key);
        if (mode === 'ignore') return;
        const count = _trackMilestoneRole(key) === 'conv' ? maxOrbus : maxSitadis;
        if (_hasMilestonePassed(traineeId, key, count, traineeObj)) return;
        const label = key === 'testOrbus' ? 'טסט הסבה'
            : _trackTestName(key);
        pending.push(label);
    });
    if (pending.length) {
        showToast(`⚠️ ${_esc(traineeObj.name || '')}: טרם עבר — ${pending.join(', ')}`, 'warning');
    }
}

async function doMentorLogin(){
  const name=document.getElementById('mentorSel').value;
  const pass=document.getElementById('mentorPass').value;
  const errEl=document.getElementById('mentorErr');
  if(!name){errEl.textContent='יש לבחור שם';return;}
  if(!pass){errEl.textContent='יש להכניס סיסמה';return;}
  errEl.textContent='מאמת...';
  try{
    const snap=await _fbGet(_fbRef(_db,'auth/mentor/password'));
    if(!snap.exists()){errEl.textContent='אין סיסמת חונכים מוגדרת. פנה למנהל';return;}
    if(snap.val()!==btoa(pass)){errEl.textContent='סיסמה שגויה';document.getElementById('mentorPass').value='';return;}
    errEl.textContent='';
    // No session for mentors — fresh login each time
    enterMentorView(name);
  }catch(e){
    console.warn('doMentorLogin error:',e);
    errEl.textContent='שגיאת חיבור. נסה שוב';
  }
}

function enterMentorView(name){
  currentRole='mentor';currentUserName=name;
  _updateDemoBtnVisibility();
  document.getElementById('loginOverlay').classList.add('hidden');
  // Badge
  const badge=document.getElementById('userBadge');badge.style.display='flex';
  document.getElementById('userRoleTag').textContent='חונך';
  document.getElementById('userNameLbl').textContent=name;
  // Hide old mentorView, show instrView in mentor-mode
  const _oldMv=document.getElementById('mentorView');if(_oldMv)_oldMv.style.display='none';
  document.getElementById('managerView').style.display='none';
  const iv=document.getElementById('instrView');
  iv.classList.add('show','mentor-mode');
  // Hide admin nav + switch buttons
  const adminNav=document.getElementById('v100AdminNav');if(adminNav)adminNav.style.display='none';
  const swBtn=document.getElementById('switchViewBtn');if(swBtn)swBtn.style.display='none';
  const _smBtnM=document.getElementById('switchMentorBtn');if(_smBtnM)_smBtnM.style.display='none';
  const sbBtn=document.getElementById('switchBackBtn');if(sbBtn)sbBtn.style.display='none';
  // Set mentor header bar — reset to real-mentor state (no admin elements)
  // Mentor header bar — hidden by default for real login (redundant with topbar name/role + logout);
  // shown only during admin preview (see _switchToMentorPreview) where it's the only way back to admin.
  const mib=document.getElementById('mentorInstrBar');if(mib)mib.style.display='none';
  const mrh=document.getElementById('mentorRealHeader');if(mrh)mrh.style.display='flex';
  const miName=document.getElementById('mentorInstrName');if(miName)miName.textContent='מחובר כ: '+name;
  // Always hide admin-only buttons
  const _smPrevBtn=document.getElementById('switchMentorPreviewBtn');if(_smPrevBtn)_smPrevBtn.style.display='none';
  const previewNav=document.getElementById('mentorPreviewNav');if(previewNav)previewNav.style.display='none';
  // Always restore exit button to real logout
  const _mibExitBtn=document.getElementById('mentorLogoutBtn');
  if(_mibExitBtn){
    _mibExitBtn.textContent='יציאה';
    _mibExitBtn.style.cssText='width:auto;padding:5px 12px;background:#fdf2f2;border:1.5px solid var(--danger);color:var(--danger);border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold;';
    _mibExitBtn.onclick=doLogout;
  }
  // Move traineeSection into instrView so mentor can use it
  try{moveManualSectionToInstr();}catch(e){}
  // Reset instructor tab to 'home' — prevent leaked state from prior role/preview
  try{v100InstrNavTo('home');}catch(e){}
  // Refresh TraineeSystem dropdown for mentor role
  try{
    if(typeof TraineeSystem!=='undefined'){
      TraineeSystem.updateInMissionSelect();
      TraineeSystem.updateInsDropdown();
      // Fix (2026-08-23, per Lavi): if TraineeSystem was already initialized/rendered
      // earlier in this same session (e.g. admin previewing as mentor, or switching
      // between mentors), the trainee-card list stays exactly as it was rendered
      // under the PREVIOUS role — nothing here used to force a re-render, so the
      // "only שלב חניכה" filter in renderList() never actually re-ran for mentors
      // who arrived via an existing session rather than a fresh page load.
      if (typeof TraineeSystem.renderList === 'function') TraineeSystem.renderList();
    }
  }catch(e){}
  // Reset open sections
  try{const _tsR=document.getElementById('traineeSection');if(_tsR)_tsR.removeAttribute('open');}catch(e){}
  // Show messages button and start listener for mentor
  const _mdbM=document.getElementById('msgDrawerBtn');if(_mdbM)_mdbM.style.display='inline-flex';
  _startMsgListener();
  _renderUserGreeting(name);
  _logAction('login','כניסת חונך: '+name);
  showToast('ברוך הבא, '+name,'success');
  renderCalendar();
}

async function _buildMentorSkillsFields(){
  const container=document.getElementById('mentorSkillsFields');
  if(!container)return;
  // 2026-09-03, לפי בקשת לביא: הוחלף מ-5 מיומנויות קשיחות עם שמות ישנים/בדויים
  // ("מערכות רכבת"/"מבנה קו"/"תפעול סטיק"/"נהלים"/"משמעת" — לא תואמות בכלל את
  // המיומנויות האמיתיות של המערכת) לאותה רשימה דינמית בדיוק שמשמשת בטופס סיכום
  // יום/תיק חניך (TraineeSystem.settings.skills), עם id יציב לכל מיומנות (לא
  // מחושב לפי מיקום — ראה תיקון ה-id ב-_syncSkillsFromDOM). כך דירוג של חונך
  // נשמר תחת אותו מפתח בדיוק כמו דירוג מדריך, ומשתתף באותו ממוצע חניך אחד.
  // אותו דפוס טעינת-הגדרות-לפי-דרישה כמו בטופס סיכום יום — חונך עלול להיכנס
  // ישירות לטאב הזה בלי ש-TraineeSystem אי-פעם אותחל באותו סשן.
  if (typeof TraineeSystem !== 'undefined' && !(TraineeSystem.settings?.skills?.length)
      && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
    try {
      if (!TraineeSystem.settingsRef) TraineeSystem.initFirebase();
      await TraineeSystem.loadSettings();
    } catch(e) { console.warn('[mentorFeedback] on-demand settings load failed:', e); }
  }
  const skillList = (typeof TraineeSystem!=='undefined' && TraineeSystem.settings?.skills?.length)
    ? TraineeSystem.settings.skills
    : [{id:'s1',name:'מערכות רכבת'},{id:'s2',name:'מבנה דיפו'},{id:'s3',name:'תפעול סטיק'},{id:'s4',name:'נהלים'},{id:'s5',name:'משמעת'}];
  container.innerHTML=skillList.map(sk=>`
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
      <label style="font-size:12px;color:#555;flex:1;">${_esc(sk.name)}</label>
      <input type="number" data-mentor-skill-id="${_esc(sk.id)}" min="1" max="10" placeholder="—"
        style="width:52px;padding:4px 6px;border:1.5px solid #ddd;border-radius:6px;font-size:13px;text-align:center;">
    </div>`).join('');
}

// Load trainees visible to mentors (filtered by mentorVisible courses)
async function _loadMentorTrainees(){
  const sel=document.getElementById('mentorTraineeSel');
  if(!sel)return;
  sel.innerHTML='<option value="">טוען...</option>';
  try{
    // Get mentor-visible course IDs from Firebase
    let visibleCourseIds=null;
    if(window._fbDb){
      try{
        const snap=await _fbGet(_fbRef(_db,'settings/mentorVisibleCourses'));
        if(snap.exists()){
          const val=snap.val();
          visibleCourseIds=Object.keys(val).filter(k=>val[k]===true);
        }
      }catch(e){}
    }
    // Check mentorSeePractical setting
    const _msp = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings?.mentorSeePractical) !== false;
    // Get all trainees from TraineeSystem
    const allCourses=TraineeSystem.courses||[];
    let trainees=[];
    allCourses.forEach(course=>{
      if(course._temp)return;
      // If no visibility settings yet — show all active courses
      if(!visibleCourseIds||visibleCourseIds.includes(String(course.id))){
        (course.trainees||[]).forEach(t=>{
          // If mentorSeePractical is off — show only trainees with 50+ course lessons
          if(!_msp){
            const _courseLessons=new Set();
            (t.lessons||[]).forEach(l=>{
              if(l.mission==='קורס מעשי סיטאדיס'||l.mission==='קורס מעשי'||l.mission==='קורס')
                (l.lessonNums||[]).forEach(n=>_courseLessons.add(n));
            });
            if(_courseLessons.size<50)return; // not yet eligible
          }
          trainees.push({id:t.id,name:t.name,courseId:course.id,courseName:course.name,lessons:t.lessons||[]});
        });
      }
    });
    trainees.sort((a,b)=>a.name.localeCompare(b.name,'he'));
    sel.innerHTML='<option value="">— בחר חניך —</option>'+
      trainees.map(t=>`<option value="${t.id}">${_esc(t.name)} (${_esc(t.courseName)})</option>`).join('');
    // Store for lookup
    window._mentorTrainees=trainees;
  }catch(e){
    sel.innerHTML='<option value="">שגיאה בטעינה</option>';
    console.warn('_loadMentorTrainees:',e);
  }
}

function onMentorTraineeSelect(id){
  const panel=document.getElementById('mentorTraineePanel');
  if(!id){if(panel)panel.style.display='none';return;}
  const t=(window._mentorTrainees||[]).find(x=>String(x.id)===String(id));
  if(!t){if(panel)panel.style.display='none';return;}
  panel.style.display='block';
  // 2026-09-03: היה dead code — הפאנל תמיד הוצג עם תיבת המיומנויות ריקה. עכשיו
  // נבנה בפועל בכל בחירת חניך (גם מרענן אם המיומנויות בהגדרות השתנו בינתיים).
  try{_buildMentorSkillsFields();}catch(e){}
  document.getElementById('mentorTraineeName').textContent=t.name;
  // Calc chinuch progress
  const chinuchDone=new Set();
  (t.lessons||[]).forEach(l=>{
    if(l.mission==='חניכה')(l.lessonNums||[]).forEach(n=>chinuchDone.add(n));
  });
  const chinuchSec=document.getElementById('mentorChinuchSection');
  const noChinuch=document.getElementById('mentorNoChinuch');
  const sub=document.getElementById('mentorTraineeSub');
  sub.textContent=`${(t.lessons||[]).length} דיווחים • חניכה: ${chinuchDone.size}/50`;
  if(chinuchDone.size>0){
    chinuchSec.style.display='block';
    noChinuch.style.display='none';
    const pct=Math.min((chinuchDone.size/50)*100,100);
    document.getElementById('mentorChinuchBar').style.width=pct+'%';
    document.getElementById('mentorChinuchCount').textContent=`${chinuchDone.size} / 50 שיעורים`;
  }else{
    chinuchSec.style.display='none';
    noChinuch.style.display='block';
  }
  _renderMentorHistory(t);
}

function _renderMentorHistory(t){
  const container=document.getElementById('mentorHistoryList');
  if(!container)return;
  const lessons=(t.lessons||[]).filter(l=>l.mission==='חניכה'||l.mission==='כשירות/שעות נוספות');
  if(!lessons.length){container.innerHTML='<div style="color:#aaa;text-align:center;padding:10px;">אין דיווחים עדיין</div>';return;}
  const sorted=[...lessons].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
  container.innerHTML=sorted.map(l=>`
    <div style="padding:8px 10px;border-bottom:1px solid #f0f4f8;">
      <div style="display:flex;justify-content:space-between;font-size:12px;color:#888;margin-bottom:2px;">
        <span>${_esc(l.mission||'')}</span><span>${l.date||''}</span>
      </div>
      <div style="font-size:12px;color:#555;">
        שיעורים: ${(l.lessonNums||[]).join(', ')||'—'}
        ${l.note?` | ${_esc(l.note)}`:''}
      </div>
    </div>`).join('');
}

async function submitMentorFeedback(){
  const errEl=document.getElementById('mentorFeedbackErr');
  const traineeId=document.getElementById('mentorTraineeSel').value;
  if(!traineeId){errEl.textContent='יש לבחור חניך';return;}
  const t=(window._mentorTrainees||[]).find(x=>String(x.id)===String(traineeId));
  if(!t){errEl.textContent='חניך לא נמצא';return;}
  const mission=document.getElementById('mentorMissionSel').value;
  const lessonsRaw=document.getElementById('mentorLessons').value;
  const lessonNums=lessonsRaw.split(/[,\s]+/).map(s=>parseInt(s)).filter(n=>!isNaN(n)&&n>0);
  const note=document.getElementById('mentorNote').value.trim();
  const date=document.getElementById('mentorDate').value;
  if(!date){errEl.textContent='יש לבחור תאריך';return;}
  if(!lessonNums.length){errEl.textContent='יש להזין לפחות שיעור אחד';return;}
  // Collect skills — 2026-09-03: לפי בקשת לביא, אותו עקרון id-יציב כמו בשאר
  // הממשקים. נקרא לפי data-mentor-skill-id (מוזרק דינמית ב-_buildMentorSkillsFields),
  // לא לפי מיקום — כך שהציון נשמר תחת ה-id האמיתי של המיומנות בפועל.
  const skills={};
  document.querySelectorAll('#mentorSkillsFields [data-mentor-skill-id]').forEach(inp=>{
    const v=parseInt(inp.value);
    if(!isNaN(v)&&v>=1&&v<=10) skills[inp.dataset.mentorSkillId]=v;
  });
  const lesson={
    date,mission,lessonNums,note,
    mentor:currentUserName,
    ...skills
  };
  // Save into TraineeSystem
  try{
    const course=TraineeSystem.courses.find(c=>String(c.id)===String(t.courseId));
    if(!course){errEl.textContent='קורס לא נמצא';return;}
    const trainee=course.trainees.find(x=>String(x.id)===String(t.id));
    if(!trainee){errEl.textContent='חניך לא נמצא בקורס';return;}
    if(!trainee.lessons)trainee.lessons=[];
    trainee.lessons.push(lesson);
    // Also update in _mentorTrainees cache
    t.lessons=[...t.lessons,lesson];
    TraineeSystem.persist();
    // Refresh UI
    onMentorTraineeSelect(traineeId);
    // Reset form
    document.getElementById('mentorLessons').value='';
    document.getElementById('mentorNote').value='';
    errEl.textContent='';
    showToast('✅ המשוב נשמר בהצלחה','success');
    _logAction('mentor_feedback',`חונך: ${currentUserName} | חניך: ${t.name} | משימה: ${mission}`);
  }catch(e){
    console.warn('submitMentorFeedback:',e);
    errEl.textContent='שגיאה בשמירה. נסה שוב';
  }
}

