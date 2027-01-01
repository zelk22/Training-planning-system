// ══ TraineeSystem Demo Data ═══════════════════════════════════
function _generateTraineeDemoData() {
  if (typeof TraineeSystem === 'undefined' || typeof TraineeSystem.renderList !== 'function') return;
  const _ins = ['אחמד עבדלאל','איאד סולימן','דודו היילו','לואי שהין'];
  const _d = (da) => { const dt=new Date(); dt.setDate(dt.getDate()-da); return dt.toISOString().slice(0,10); };
  const _note = (lessonsDone, base) => {
    const next = [10,30,50].find(m => m > lessonsDone);
    const prev = [50,30,10].find(m => m <= lessonsDone);
    if (next && next - lessonsDone <= 3) return (base?base+' ':'')+`⚠️ קרוב לטסט ${next} — נדרשת הכנה ממוקדת.`;
    if (prev && lessonsDone - prev <= 2) return (base?base+' ':'')+`✅ עבר טסט ${prev} בהצלחה.`;
    return base;
  };
  // _l: lesson with scores; mission: 'קורס מעשי סיטאדיס' / 'קורס מעשי אורבוס' / 'כשירות מעשית/ שעות נוספות' / 'חניכה'
  const _l = (da,mission,nums,ins,s1,s2,s3,s4,s5,notes,extra='') => ({date:_d(da),mission,lessonNums:nums,extraDesc:extra,ins,s1,s2,s3,s4,s5,notes});
  const _seq = (from, to) => Array.from({length:to-from+1},(_,i)=>from+i);
  // _lo: lesson without scores (for שעות נוספות which has no chips)
  const _lo = (da,mission,notes) => ({date:_d(da),mission,lessonNums:[],ins:_ins[0],s1:0,s2:0,s3:0,s4:0,s5:0,notes});

  TraineeSystem.trainees = [
    // ── קבוצה G — בחניכה: סיטאדיס 50 + אורבוס 7 + חניכה אקטיבית ──
    {id:1013,name:'אשרף עלי',lessons:[
      _l(220,'קורס מעשי סיטאדיס',_seq(1,10),_ins[3],9,9,8,9,9,_note(10,'כניסה מצוינת.')),
      _l(200,'קורס מעשי סיטאדיס',_seq(11,20),_ins[3],9,9,9,9,9,_note(20,'')),
      _l(180,'קורס מעשי סיטאדיס',_seq(21,30),_ins[1],9,9,9,9,10,_note(30,'טסט 30.')),
      _l(160,'קורס מעשי סיטאדיס',_seq(31,40),_ins[1],10,9,9,10,10,_note(40,'')),
      _l(140,'קורס מעשי סיטאדיס',_seq(41,50),_ins[2],10,10,9,10,10,_note(50,'טסט 50 — עבר!')),
      _l(120,'קורס מעשי אורבוס',_seq(1,4),_ins[2],10,10,10,10,10,_note(4,'')),
      _l(100,'קורס מעשי אורבוס',_seq(5,7),_ins[0],10,10,10,10,10,'השלים אורבוס.'),
      _l(80,'חניכה',_seq(1,1),_ins[0],9,9,10,9,10,'שיעור חניכה ראשון — חניך מצוין.'),
      _l(60,'חניכה',_seq(2,2),_ins[1],9,10,9,10,10,''),
      _l(5,'חניכה',_seq(3,3),_ins[1],10,9,10,9,10,'ביצועים יציבים בחניכה.'),
    ]},

    // ── קבוצה F — מוכן לחניכה: סיטאדיס 50 + אורבוס 7, ללא חניכה ──
    {id:1012,name:'תאמר זעבי',lessons:[
      _l(210,'קורס מעשי סיטאדיס',_seq(1,10),_ins[2],8,8,7,8,8,_note(10,'')),
      _l(185,'קורס מעשי סיטאדיס',_seq(11,20),_ins[2],8,8,8,8,9,_note(20,'')),
      _l(160,'קורס מעשי סיטאדיס',_seq(21,30),_ins[3],9,8,8,9,9,_note(30,'טסט 30.')),
      _l(135,'קורס מעשי סיטאדיס',_seq(31,40),_ins[3],9,9,8,9,9,_note(40,'')),
      _l(110,'קורס מעשי סיטאדיס',_seq(41,50),_ins[0],9,9,9,10,10,_note(50,'טסט 50!')),
      _l(85,'קורס מעשי אורבוס',_seq(1,4),_ins[0],9,9,9,9,10,''),
      _l(9,'קורס מעשי אורבוס',_seq(5,7),_ins[1],9,9,9,10,10,'השלים אורבוס — מוכן לחניכה.'),
    ]},
    {id:1010,name:'נדב ברגר',lessons:[
      _l(230,'קורס מעשי סיטאדיס',_seq(1,10),_ins[1],8,7,7,8,8,_note(10,'טסט 10.')),
      _l(200,'קורס מעשי סיטאדיס',_seq(11,20),_ins[2],8,8,8,8,9,_note(20,'')),
      _l(170,'קורס מעשי סיטאדיס',_seq(21,30),_ins[2],8,8,8,9,9,_note(30,'טסט 30.')),
      _l(140,'קורס מעשי סיטאדיס',_seq(31,40),_ins[0],9,8,8,9,9,_note(40,'')),
      _l(110,'קורס מעשי סיטאדיס',_seq(41,50),_ins[0],9,9,9,9,10,_note(50,'מוכן לחניכה!')),
      _l(90,'קורס מעשי אורבוס',_seq(1,3),_ins[1],9,9,9,9,9,''),
      _l(14,'קורס מעשי אורבוס',_seq(4,7),_ins[1],9,9,9,10,9,'השלים 7 שיעורי אורבוס.'),
    ]},

    // ── קבוצה E — השתלמות אורבוס: סיטאדיס 50 + אורבוס חלקי ──
    {id:1006,name:"ראמי ח'ורי",lessons:[
      _l(200,'קורס מעשי סיטאדיס',_seq(1,10),_ins[1],9,9,5,9,8,_note(10,'טסט 10 בקושי.')),
      _l(175,'קורס מעשי סיטאדיס',_seq(11,20),_ins[1],9,9,6,9,8,_note(20,'')),
      _l(150,'קורס מעשי סיטאדיס',_seq(21,30),_ins[2],9,9,7,9,9,_note(30,'טסט 30 — ביצועים מספקים.')),
      _l(125,'קורס מעשי סיטאדיס',_seq(31,40),_ins[2],9,9,8,9,9,_note(40,'')),
      _l(100,'קורס מעשי סיטאדיס',_seq(41,50),_ins[0],9,9,8,9,9,_note(50,'טסט 50 — פתח אורבוס.')),
      _l(75,'קורס מעשי אורבוס',_seq(1,2),_ins[0],6,6,5,6,6,'ירידה בריכוז לאחרונה.'),
      _l(50,'קורס מעשי אורבוס',_seq(3,4),_ins[3],5,6,5,5,6,'ממשיך להתקשות — מגמת ירידה.'),
    ]},

    // ── קבוצה D — שלב נוסעים: סיטאדיס 30–49 ──
    {id:1011,name:'ירין אבני',lessons:[
      _l(165,'קורס מעשי סיטאדיס',_seq(1,10),_ins[0],8,7,7,8,8,_note(10,'טסט 10.')),
      _l(140,'קורס מעשי סיטאדיס',_seq(11,20),_ins[3],8,8,8,8,9,_note(20,'')),
      _l(115,'קורס מעשי סיטאדיס',_seq(21,30),_ins[3],9,8,8,9,9,_note(30,'טסט 30.')),
      _l(25,'קורס מעשי סיטאדיס',_seq(31,38),_ins[1],9,8,8,9,9,_note(38,'')),
    ]},
    {id:1004,name:'אורי לוי',lessons:[
      _l(150,'קורס מעשי סיטאדיס',_seq(1,10),_ins[0],6,6,6,6,7,_note(10,'טסט 10.')),
      _l(125,'קורס מעשי סיטאדיס',_seq(11,20),_ins[1],7,7,6,7,7,_note(20,'')),
      _l(100,'קורס מעשי סיטאדיס',_seq(21,30),_ins[1],7,7,7,7,8,_note(30,'טסט 30.')),
      _l(6,'קורס מעשי סיטאדיס',_seq(31,35),_ins[0],7,7,7,7,8,_note(35,'')),
    ]},

    // ── קבוצה C — שלב תפעול: סיטאדיס 10–29 ──
    {id:1007,name:'עמית שרון',lessons:[
      _l(120,'קורס מעשי סיטאדיס',_seq(1,10),_ins[0],7,6,6,7,7,_note(10,'טסט 10.')),
      _l(95,'קורס מעשי סיטאדיס',_seq(11,20),_ins[3],8,7,7,8,8,_note(20,'')),
      _l(30,'קורס מעשי סיטאדיס',_seq(21,24),_ins[3],8,7,7,8,8,''),
    ]},
    {id:1014,name:'תום פרידמן',lessons:[
      _l(130,'קורס מעשי סיטאדיס',_seq(1,10),_ins[1],7,7,7,7,7,_note(10,'טסט 10.')),
      _l(3,'קורס מעשי סיטאדיס',_seq(11,18),_ins[0],8,8,7,8,8,_note(18,'')),
    ]},
    {id:1015,name:'שיר גולן',lessons:[
      _l(110,'קורס מעשי סיטאדיס',_seq(1,10),_ins[0],6,6,6,6,7,_note(10,'טסט 10.')),
      _l(45,'קורס מעשי סיטאדיס',_seq(11,16),_ins[2],7,7,6,7,7,''),
    ]},

    // ── קבוצה B — שלב תחזוקה + שעות נוספות ──
    {id:1005,name:"ח'אלד עמר",lessons:[
      _l(60,'קורס מעשי סיטאדיס',_seq(1,4),_ins[3],7,6,4,7,7,_note(4,'סטיק נמוך.')),
      _l(45,'קורס מעשי סיטאדיס',_seq(5,7),_ins[3],7,7,5,7,7,''),
      _lo(30,'כשירות מעשית/ שעות נוספות','תרגול נוסף על מנגנון הבלמים.'),
      _lo(20,'כשירות מעשית/ שעות נוספות','חזרה על נהלי כניסה לתחנה.'),
      _l(10,'קורס מעשי סיטאדיס',_seq(8,9),_ins[0],7,7,5,7,7,'קרוב לטסט 10.'),
    ]},
    {id:1008,name:'גל מזרחי',lessons:[
      _l(90,'קורס מעשי סיטאדיס',_seq(1,5),_ins[2],6,5,5,6,7,''),
      _l(70,'קורס מעשי סיטאדיס',_seq(6,8),_ins[2],6,6,5,6,7,'עבר בקושי.'),
      _lo(55,'כשירות מעשית/ שעות נוספות','שיפור בסטיק — תרגול מגרש.'),
      _lo(12,'כשירות מעשית/ שעות נוספות','תרגול נהלי ביטחון.'),
    ]},

    // ── קבוצה A — שלב תחזוקה: סיטאדיס 1–9 ──
    {id:1003,name:'סמי אבו-גנם',lessons:[
      _l(20,'קורס מעשי סיטאדיס',_seq(1,5),_ins[2],9,8,8,9,9,'כישרון טבעי.'),
      _l(13,'קורס מעשי סיטאדיס',_seq(6,8),_ins[2],9,9,9,9,10,''),
    ]},
    {id:1001,name:'מוחמד חמדאן',lessons:[
      _l(40,'קורס מעשי סיטאדיס',_seq(1,3),_ins[0],5,4,3,4,5,'סטיק נמוך מאוד.'),
      _l(6,'קורס מעשי סיטאדיס',_seq(4,6),_ins[0],4,3,3,4,4,'אין שיפור — ירידה נוספת.'),
    ]},
    {id:1002,name:'רועי כהן',lessons:[
      _l(15,'קורס מעשי סיטאדיס',_seq(1,3),_ins[1],7,6,6,7,8,'שיעור ראשון.'),
    ]},
  ];
  TraineeSystem.instructors = [..._ins];
  // Demo overload alerts are fired via _fireDemoTraineeAlerts() — called on login/demo-activate

  TraineeSystem.trainees.sort((a,b)=>(b.lessons||[]).length-(a.lessons||[]).length);

  // Inject lessons from demo taskReports (unified reports by trip instructors)
  // 2026-08-19: תוקן באג גורף — הקוד קרא מ-'demo_rpts_'+mk שמעולם לא נכתב בפועל
  // (הנתון האמיתי נשמר תחת 'taskReports_'+date לכל יום). כתוצאה, אף משוב חניך
  // מדמו לא הוזרק אף פעם לתיק אף חניך — "לא נמצא פירוט" תמיד, בכל הדוחות.
  try {
    const _today = _localDateStr(new Date());
    const _demoMonths = JSON.parse(localStorage.getItem('demo_months') || '[]');
    _demoMonths.forEach(mk => {
      const [y, m] = mk.split('-').map(Number);
      const daysInMonth = new Date(y, m, 0).getDate();
      for (let d = 1; d <= daysInMonth; d++) {
        const date = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        if (date >= _today) continue; // skip today and future
        let rptMap;
        try { rptMap = JSON.parse(localStorage.getItem('taskReports_' + date) || '{}'); } catch(e) { continue; }
        Object.values(rptMap).forEach(r => {
          if(!r.isUnified || !r.traineeFeedback || !r.traineeFeedback.length) return;
          r.traineeFeedback.forEach(fb => {
            try {
              TraineeSystem.addLessonFromExternal(fb.traineeId, {
                date, instructor: r.instructorName,
                mission: 'קורס מעשי סיטאדיס',
                s1: fb.s1, s2: fb.s2, s3: fb.s3, s4: fb.s4, s5: fb.s5,
                note: fb.note || '',
                _fromDemoReport: true
              });
            } catch(e) {}
          });
        });
      }
    });
  } catch(e) { console.warn('demo trainee lesson inject:', e); }

  TraineeSystem.renderList();
  TraineeSystem.renderInsTags();
  // 2026-08-19: שמירת תמונת מצב טרייה עם savedAt עדכני — כך שטעינות חוזרות תוך 24 שעות
  // ישתמשו בקאש (ולא ייצרו מחדש), אך אחרי 24 שעות ייווצר מחדש עם תאריכים עדכניים.
  try { if(_isDemoMode()) _saveDemoTraineeData(TraineeSystem.trainees, TraineeSystem.instructors); } catch(e) {}
  // Refresh summary dashboard with demo data
  window._traineeSummaryCache = null;
  setTimeout(()=>{ try{ _renderTraineeSummaryPanel(); }catch(e){} }, 300);
}

// ══ V100 Trainee Overload Handler ════════════════════════════
function _updateTraineeAlertBadge(){
  const badge = document.getElementById('traineeAlertBadge');
  if(!badge) return;
  // Only show to admin — hide if role unknown or instructor
  if(typeof currentRole === 'undefined' || currentRole !== 'admin') {
    badge.style.display = 'none';
    return;
  }
  const count = _traineeOverloadAlerts ? _traineeOverloadAlerts.length : 0;
  if(count > 0){
    badge.textContent = '⚠️ ' + count + ' התרע' + (count===1?'ה':'ות') + ' עומס';
    badge.style.display = 'inline-block';
  } else {
    badge.style.display = 'none';
  }
}

function _fireDemoTraineeAlerts(){
  // Only for admin in demo mode, and only if not already fired today
  if(typeof currentRole==='undefined'||currentRole!=='admin') return;
  if(!_isDemoMode()) return;
  const _today=new Date().toISOString().slice(0,10);
  // Avoid duplicates: clear today's demo alerts before re-firing
  _traineeOverloadAlerts=_traineeOverloadAlerts.filter(a=>a.date!==_today||!a._demo);
  const _demoAlerts=[
    {name:'מוחמד חמדאן', actual:3, max:1, level:'חלש מאוד'},
    {name:'ריאד עמאר',    actual:2, max:1, level:'חלש מאוד'},
    {name:"ח'אלד עמר",  actual:4, max:3, level:'חלש'},
  ];
  // Deduplicate by name
  const _seen=new Set(_traineeOverloadAlerts.map(a=>a.name+a.date));
  _demoAlerts.forEach(({name,actual,max,level})=>{
    const key=name+_today;
    if(!_seen.has(key)){
      _traineeOverloadAlerts.push({name,actual,max,level,date:_today,id:Date.now()+Math.random(),_demo:true});
      _seen.add(key);
    }
  });
  try{localStorage.setItem('trainee_overload_alerts',JSON.stringify(_traineeOverloadAlerts));}catch(e){}
  _updateTraineeAlertBadge(); // badge only — full banner renders when section is opened
}

let _traineeOverloadAlerts = [];
window._v100TraineeOverload = function(name, actual, max, level, date) {
  if (typeof currentRole === 'undefined') return;
  if (currentRole === 'instructor') { showToast('⚠️ עומס חניך: ' + name + ' — ' + actual + ' שיעורים ביום ' + date + ' (מותר: ' + max + ')','warning'); return; }
  _traineeOverloadAlerts.push({name, actual, max, level, date, id: Date.now()});
  try{localStorage.setItem('trainee_overload_alerts',JSON.stringify(_traineeOverloadAlerts));}catch(e){}
  _renderTraineeOverloadBanner();
};
function _renderTraineeOverloadBanner() {
  _updateTraineeAlertBadge();
  // Only show banner to admin — hide any existing banner for non-admin
  if(typeof currentRole === 'undefined' || currentRole !== 'admin') {
    const _eb = document.getElementById('traineeOverloadBanner');
    if(_eb) _eb.style.display = 'none';
    return;
  }
  let banner = document.getElementById('traineeOverloadBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'traineeOverloadBanner';
    banner.style.cssText = 'margin:0 0 12px 0;padding:12px 16px;background:#fff3cd;border:1.5px solid #f0ad4e;border-radius:10px;direction:rtl;display:none;';
    // Insert inside the details content, before the TraineeSystem container
    const _tsCont = document.getElementById('traineeSystemContainer');
    if (_tsCont && _tsCont.parentElement) {
      _tsCont.parentElement.insertBefore(banner, _tsCont);
    } else {
      // fallback: before traineeSection
      const ts = document.getElementById('traineeSection');
      if (ts && ts.parentElement) ts.parentElement.insertBefore(banner, ts);
    }
  }
  if (!_traineeOverloadAlerts.length) { banner.style.display='none'; return; }
  banner.style.display = 'block';
  banner.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong style="color:#856404;">⚠️ התרעות עומס חניכים (' + _traineeOverloadAlerts.length + ')</strong><button onclick="_clearTraineeOverloadAlerts()" style="background:none;border:none;cursor:pointer;font-size:12px;color:#888;">× נקה הכל</button></div>' +
    _traineeOverloadAlerts.map(function(a){return '<div style="display:flex;align-items:center;gap:10px;padding:6px 0;border-top:1px solid #f0e68c;"><span>🎓</span><span><strong>' + a.name + '</strong> — ' + a.date + ': <span style="color:#c0392b;">' + a.actual + ' שיעורים</span> | מגבלה לרמת <em>' + a.level + '</em>: עד ' + a.max + '</span><button onclick="_dismissTraineeAlert(' + a.id + ')" style="margin-right:auto;background:none;border:none;cursor:pointer;color:#888;">✕</button></div>';}).join('');
}
function _dismissTraineeAlert(id){_traineeOverloadAlerts=_traineeOverloadAlerts.filter(function(a){return a.id!==id;});try{localStorage.setItem('trainee_overload_alerts',JSON.stringify(_traineeOverloadAlerts));}catch(e){} _renderTraineeOverloadBanner();}
function _clearTraineeOverloadAlerts(){_traineeOverloadAlerts=[];try{localStorage.removeItem('trainee_overload_alerts');}catch(e){} _renderTraineeOverloadBanner();}

window._traineeInitialized = false;

// 2026-09-14, לפי בקשת לביא: טוגל פנימי דשבורד/תיקים בתוך טאב "חניכים
// ומשובים" (היה ארוך פי-2 משאר הטאבים) — לא פיצול לטאב-בר אמיתי בכוונה:
// #traineeSection מוזז כיחידה אחת בין תצוגות מנהל/מדריך/חונך
// (moveManualSectionToInstr/_placeTraineeSectionInManager), ופיצול אמיתי היה
// מצריך לשכפל את כל לוגיקת ההזזה/הרשאות הזו. _applyTraineeSubViewVisibility()
// היא מקור-האמת היחיד לתצוגה הנוכחית — נקראת גם מסוף _renderTraineeSummaryPanel()
// (שמופעלת מ-15+ מקומות ברחבי הקוד) כדי שרינדור-רקע לא "יקפוץ" ויעקוף בחירת-
// תצוגה נוכחית של המשתמש.
// #293, לפי בקשת לביא: בורר הקורס וכפתור ההגדרות של החניכים יושבים בשורת הטאבים
// (דשבורד/תיקים) כי הם משרתים את שני התתי-טאבים. אותם מזהים ואותם אלמנטים —
// רק מועברים בזמן ריצה (הם נבנים בתוך traineeSystemContainer, ור' TraineeSystem.$
// שמחפש אותם גם מחוץ למכל). מדריך/מנהל: בשורת הטאבים. חונך (אין לו שורת טאבים):
// נשארים במקומם המקורי בראש "תיקים". כשתיק חניך פתוח — מוסתרים (כמו כשהיו ברשימה).
function _syncTraineeTopControls() {
  var slot = document.getElementById('trainee-subtab-controls');
  var cont = document.getElementById('traineeSystemContainer');
  if (!slot || !cont) return;
  var isStaff = (typeof currentRole !== 'undefined') && (currentRole === 'admin' || currentRole === 'instructor');
  var wrap = document.getElementById('ts-course-selector-wrap');
  var sbtn = document.getElementById('ts-settings-btn');
  [['course', wrap], ['settings', sbtn]].forEach(function(pair) {
    var key = pair[0], el = pair[1];
    if (!el) return;
    if (isStaff) {
      if (el.parentNode === slot) return;
      if (!cont.querySelector('[data-ts-home="' + key + '"]')) {
        var mk = document.createElement('span');
        mk.setAttribute('data-ts-home', key);
        mk.style.display = 'none';
        el.parentNode.insertBefore(mk, el);
      }
      slot.appendChild(el);
    } else if (el.parentNode === slot) {
      var home = cont.querySelector('[data-ts-home="' + key + '"]');
      if (home && home.parentNode) home.parentNode.insertBefore(el, home);
    }
  });
  var fileOpen = (typeof TraineeSystem !== 'undefined') && !!TraineeSystem.currentId;
  slot.style.display = (isStaff && !fileOpen) ? 'flex' : 'none';
  var bar = document.getElementById('trainee-subtab-bar');
  if (bar) bar.style.display = slot.style.display;
}

function _applyTraineeSubViewVisibility() {
  var panel     = document.getElementById('trainee-summary-panel');
  var filesWrap = document.getElementById('trainee-files-wrap');
  var schedView = document.getElementById('trainee-sched-view');
  var bar       = document.getElementById('trainee-subtab-bar');
  try { _syncTraineeTopControls(); } catch(e) {}
  if (!panel || !filesWrap) return;
  var isStaff = (typeof currentRole !== 'undefined') && (currentRole === 'admin' || currentRole === 'instructor');
  var isAdmin = (typeof currentRole !== 'undefined') && currentRole === 'admin';
  // #324: כפתורי תתי-הטאבים יושבים בשורה שמתחת לסרגל הראשי (מנהל, ומדריך עם סיומת -i)
  var btnSched = document.getElementById('trainee-subtab-sched');
  var btnSchedI = document.getElementById('trainee-subtab-sched-i');
  if (typeof tsdWatchPerm === 'function') tsdWatchPerm();
  var canSched = (typeof tsCanSchedule === 'function') ? tsCanSchedule() : isAdmin;
  [btnSched, btnSchedI].forEach(function(b) { if (b) b.style.display = canSched ? '' : 'none'; });   // #311: מנהל או מדריך מורשה
  if (!isStaff) {
    // חונך: אין לו תוכן דשבורד בכלל (ר' isStaff ב-_renderTraineeSummaryPanel) —
    // בלי סרגל טוגל מיותר, ישר לתיקים.
    if (bar) bar.style.display = 'none';
    panel.style.display = 'none';
    if (schedView) schedView.style.display = 'none';
    filesWrap.style.display = '';
    return;
  }
  if (bar) bar.style.display = 'flex';
  var which = window._traineeActiveSubView || 'dash';
  if (which === 'sched' && !canSched) which = 'files';
  if (which !== 'sched' && typeof tsvLeave === 'function') tsvLeave(); // #333
  if (which !== 'sched' && typeof tsvFilterReset === 'function') tsvFilterReset(); // #338
  panel.style.display     = (which === 'dash') ? 'block' : 'none';
  filesWrap.style.display = (which === 'files') ? '' : 'none';
  if (schedView) schedView.style.display = (which === 'sched') ? 'block' : 'none';
  // בלשונית השיבוץ יש בחירת קורסים משלה
  var controls = document.getElementById('trainee-subtab-controls');
  if (controls && which === 'sched') controls.style.display = 'none';
  if (bar && controls) bar.style.display = controls.style.display === 'none' ? 'none' : 'flex';
  ['dash', 'files', 'sched'].forEach(function(k) {
    ['', '-i'].forEach(function(suf) {
      var btn = document.getElementById('trainee-subtab-' + k + suf);
      if (btn) btn.classList.toggle('v100-sub-active', which === k);
    });
  });
}

function _setTraineeSubView(which) {
  window._traineeActiveSubView = (which === 'files' || which === 'sched') ? which : 'dash';
  _applyTraineeSubViewVisibility();
  if (which === 'sched' && typeof tsvRender === 'function') tsvRender();
}

function _updateTraineeBtnVisibility() {
  const _isInstr = typeof currentRole !== 'undefined' && currentRole === 'instructor';
  const _isAdmin = typeof currentRole !== 'undefined' && currentRole === 'admin';
  _updateTraineeAlertBadge(); // sync badge with current role every time
  // 2026-09-14, לפי בקשת לביא: ברירת מחדל לטוגל דשבורד/תיקים נקבעת מחדש לפי
  // תפקיד בכל פתיחה/סגירה של הסעיף (לא preference נשמר בין ביקורים) — מנהל
  // רואה קודם את הדשבורד, מדריך/חונך רואים קודם את תיקי החניכים.
  window._traineeActiveSubView = _isAdmin ? 'dash' : 'files';
  // Trainee status dashboard (KPI cards, milestones, risk alerts) — admin + instructor
  // (mentor excluded). Must match isStaff logic inside _renderTraineeSummaryPanel itself —
  // this gate was still admin-only and silently re-hid the panel for instructors on every
  // tab switch/init, even though _renderTraineeSummaryPanel() allows them (recurring bug).
  const summaryPanel = document.getElementById('trainee-summary-panel');
  if (summaryPanel) {
    if (_isAdmin || _isInstr) {
      try { _renderTraineeSummaryPanel(); } catch(e) {}
      // 2026-10-01, #257, לפי בקשת לביא: _milestonePassMap נטען פעם אחת בלבד
      // בעליית האפליקציה (_doInitialLoad) — אם בוחן סימן "עבר" בשיעור טסט
      // בסשן/מכשיר נפרד אחרי שהמנהל כבר פתח את האפליקציה, הדשבורד של המנהל
      // המשיך להציג "ממתין לטסט" גם אחרי שהבוחן כבר עדכן (עד רענון מלא F5,
      // שאין לו אפילו כפתור ברור). כעת מתרענן ברקע בכל כניסה/חזרה לסעיף
      // חניכים, ואז מרנדר שוב עם נתונים עדכניים — בלי לחסום את הרנדור הראשוני.
      Promise.all([
        (typeof _loadMilestonePassMap === 'function') ? _loadMilestonePassMap() : Promise.resolve(),
        (typeof TraineeSystem !== 'undefined' && typeof TraineeSystem.loadCourses === 'function') ? TraineeSystem.loadCourses() : Promise.resolve()
      ]).then(() => {
        window._traineeSummaryCache = null;
        try { _renderTraineeSummaryPanel(); } catch(e) {}
      }).catch(() => {});
    }
    // 2026-09-14: חונך — _applyTraineeSubViewVisibility() מטפלת גם בהסתרת
    // סרגל הטוגל וגם בהצגת תיקי החניכים (במקום סתם panel.style.display='none'
    // בלבד, שהיה משאיר את הסרגל/תיקים במצב-תצוגה שאריתי ממקדימה-קודמת כמנהל/מדריך).
    else { try { _applyTraineeSubViewVisibility(); } catch(e) { summaryPanel.style.display = 'none'; } }
  }
  const cont = document.getElementById('traineeSystemContainer');
  if (!cont) return;
  // Reports button — admin only (hide for instructor AND mentor)
  const rb = cont.querySelector('[data-action="show-reports"]');
  if (rb) rb.style.display = _isAdmin ? '' : 'none';
  // Archived trainees button — admin only (same list holds documented drop-out reasons)
  const abtn = cont.querySelector('[data-action="show-archived"]');
  if (abtn) abtn.style.display = _isAdmin ? '' : 'none';
  // Settings button — show only for admin
  const sbtn = document.getElementById('ts-settings-btn'); // #293: עשוי להיות בשורת הטאבים, מחוץ למכל
  if (sbtn) sbtn.style.display = _isAdmin ? '' : 'none';
  // "הוסף חניך" button — admin only (hide for instructor AND mentor)
  const addBtn = cont.querySelector('[data-panel="add-panel"]');
  if (addBtn) addBtn.style.display = _isAdmin ? '' : 'none';
}

function _initTraineeIfNeeded() {
  // Update button visibility + banner on every call (even if already initialized)
  _updateTraineeBtnVisibility();
  setTimeout(_renderTraineeOverloadBanner, 100);
  if (window._traineeInitialized) return;
  window._traineeInitialized = true;
  if (_isDemoMode()) {
    TraineeSystem._origPersist   = TraineeSystem._origPersist   || TraineeSystem.persist;
    TraineeSystem._origLoadData  = TraineeSystem._origLoadData  || TraineeSystem.loadData;
    TraineeSystem.persist = function() {
      if(localStorage.getItem('demo_active')==='1'){_saveDemoTraineeData(this.trainees,this.instructors);}
      else{this._origPersist();}
    };
    TraineeSystem.loadData = function() {
      if(localStorage.getItem('demo_active')==='1'){const d=_loadDemoTraineeData();if(d){this.trainees=d.trainees||[];this.instructors=d.instructors||[];}else{_generateTraineeDemoData();return;}this.renderList();this.renderInsTags();}
      else{this._origLoadData();}
    };
  }
  try {
    if (typeof TraineeSystem !== 'undefined') {
      TraineeSystem.init('traineeSystemContainer');
      if(_isDemoMode()&&!_loadDemoTraineeData()){setTimeout(()=>{try{_generateTraineeDemoData();}catch(e){}},50);}
      setTimeout(_updateTraineeBtnVisibility, 150);
    } else {
      window._traineeInitialized = false;
    }
  } catch(e) {
    const cont = document.getElementById('traineeSystemContainer');
    if (cont) cont.innerHTML = '<div style="padding:20px;color:#e74c3c;text-align:center;">❌ ' + e.message + '</div>';
    window._traineeInitialized = false;
  }
}

function openTraineePanel() { }

document.addEventListener('DOMContentLoaded', () => {
  const ts = document.getElementById('traineeSection');
  if (ts) {
    ts.addEventListener('toggle', () => {
      if (ts.open) {
        _initTraineeIfNeeded();
      }
    });
  }
});

