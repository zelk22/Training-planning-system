// ═══════════════════════════════════════════════════════════

// STATE

// ═══════════════════════════════════════════════════════════

let trips=[], curRoute=[], editingTripId=null, delayTripId=null;
window._pendingTripDeletes = window._pendingTripDeletes || new Set(); // ר' saveToStorage — #197

let currentDate=_localDateStr(new Date());

let plannerRows=[], plannerRowId=0, plannerResults=[];

// ═══════════════════════════════════════════════════════════

// ROUTE HELPERS

// ═══════════════════════════════════════════════════════════

function segsToRoute(segIds){

  let route=[];

  for(let i=0;i<segIds.length;i++){

    const prev=i>0?segIds[i-1]:null, curr=segIds[i];

    if(prev==='N1'&&curr==='N2') route.push({id:'TURN',t:RULES.TURN,label:'סיבוב נווה יעקב'});

    if(prev==='O2'&&curr==='O1') route.push({id:'TURN',t:RULES.TURN,label:'סיבוב הדסה'});

    if(prev==='L2'&&curr==='L1') route.push({id:'TURN_ORA',t:RULES.TURN_ORA,label:'סיבוב אורה'});

    route.push({id:curr,t:RULES[curr],label:curr});

  }

  return route;

}

function getLastRealSeg(route){

  const r=route.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA');

  return r.length>0?r[r.length-1].id:null;

}

function instrColor(idx){return INSTR_COLORS[idx%INSTR_COLORS.length];}

// ═══════════════════════════════════════════════════════════

// FIREBASE

// ═══════════════════════════════════════════════════════════

const dbPath=()=>'trips/'+currentDate;

const instrPath=()=>'instructors';

function toMinOfDay(v){

  if(typeof v==='number')return v;

  const d=v instanceof Date?v:new Date(v);

  if(isNaN(d))return 0;

  return d.getHours()*60+d.getMinutes();

}

function parseTrip(t){

  const tl=Array.isArray(t.timeline)?t.timeline:Object.values(t.timeline||{});

  const rt=Array.isArray(t.route)?t.route:Object.values(t.route||{});

  return{...t,route:rt,timeline:tl.map(s=>({id:s.id,startMin:typeof s.startMin==='number'?s.startMin:toMinOfDay(s.start),endMin:typeof s.endMin==='number'?s.endMin:toMinOfDay(s.end)})).filter(s=>s.id)};

}

// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: core-data  (Firebase, localStorage, trips)      ║
// ╚══════════════════════════════════════════════════════════╝

let _loadFromStorageLock = false;
let _loadFromStoragePending = false;

async function loadFromStorage(){
  // Concurrency guard: if already loading, queue one more run
  if(_loadFromStorageLock){
    _loadFromStoragePending = true;
    return;
  }
  _loadFromStorageLock = true;
  try{
    // Demo mode or no Firebase: always use localStorage
    if(_isDemoMode()||!window._fbDb){
      try{
        const raw=localStorage.getItem('trips_'+currentDate);
        const parsed=raw?JSON.parse(raw):null;
        trips=parsed?(Array.isArray(parsed)?parsed:Object.values(parsed)).map(t=>{try{return parseTrip(t);}catch(e){return t;}}):[];
      }catch(e){trips=[];}
      try{const _sr=localStorage.getItem('instrStatus_'+currentDate);instrStatuses=_sr?JSON.parse(_sr):{};}catch(e){instrStatuses={};}
      renderLog();renderTimeline();renderCalendar();
      try{renderInstrTripJournal();}catch(e){}
    } else {
      // Firebase (real mode)
      try{
        const snap=await _fbGet(_fbRef(_db,dbPath()));
        trips=snap.exists()?Object.values(snap.val()).map(parseTrip):[];
        renderLog();renderTimeline();renderCalendar();
        try{renderInstrTripJournal();}catch(e){}
      }catch(e){trips=[];console.warn('loadFromStorage Firebase error:',e);}
    }
  }finally{
    _loadFromStorageLock = false;
    if(_loadFromStoragePending){
      _loadFromStoragePending = false;
      // One deferred re-run if something was queued while we were loading
      setTimeout(()=>loadFromStorage(),50);
    }
  }
}

// Fallback: load trips from localStorage when Firebase is unavailable

function loadFromLocalStorage(){

  try{

    const raw=localStorage.getItem('trips_'+currentDate);

    trips=raw?JSON.parse(raw).map(parseTrip):[];

    renderLog();renderTimeline();

  }catch(e){trips=[];}

  try{

    const rawSched=localStorage.getItem('sched');

    if(rawSched) schedData=JSON.parse(rawSched);

  }catch(e){schedData={};}

  try{

    const rawInstrs=localStorage.getItem('instructors');

    if(rawInstrs){

      _instrNames=[...new Set(JSON.parse(rawInstrs))];

      renderInstructorSelects(_instrNames);

    }

  }catch(e){_instrNames=[];}

}



async function saveToStorage(){

  // Fix #105 (Part A): the #1 leak point -- every trip save while demo mode is
  // active used to write straight to the REAL Firebase trips/{date} AND overwrite
  // the REAL history/{date} archive (there is no rebuild path for that archive).
  // Demo mode must never reach Firebase here -- localStorage only, same object-keyed
  // shape ({tripId: trip}) the Firebase branch below and _activateDemoData() use.
  if(_isDemoMode()){
    try{
      const obj={};trips.forEach(t=>{obj[t.id]=t;});
      localStorage.setItem('trips_'+currentDate,JSON.stringify(obj));
      const ind=document.getElementById('savedIndicator');
      if(ind){ind.classList.add('show');setTimeout(()=>ind.classList.remove('show'),2000);}
      renderCalendar();
      try{_bus.emit(EV_TRIPS);}catch(e){}
    }catch(e){}
    return;
  }

  if(!window._fbDb){

    // Fallback: save to localStorage

    try{

      localStorage.setItem('trips_'+currentDate,JSON.stringify(trips));

      localStorage.setItem('sched',JSON.stringify(schedData));

      const ind=document.getElementById('savedIndicator');

      if(ind){ind.classList.add('show');setTimeout(()=>ind.classList.remove('show'),2000);}

      renderCalendar();

    }catch(e){}

    return;

  }

  try{

    const obj={};trips.forEach(t=>{obj[t.id]=t;});

    // 2026-09-07, לפי בקשת לביא: #197 — אותו דפוס-שורש בדיוק כמו הבאג בשיעורי
    // חניכים (persist()/_saveCourses): .set() כאן כתב את *כל* נסיעות היום מהמערך
    // המקומי trips — אם מדריך/מנהל אחר הוסיף נסיעה לאותו יום בו-זמנית, היא הייתה
    // עלולה להימחק בשקט. יש כאן אמנם listener חי שמסנכרן trips ברציפות (חלון
    // הסיכון צר יותר מזה של החניכים), אבל לא אפס. תוקן: .update() במקום .set()
    // — ממזג תוספות/עריכות מקומיות בלי לגעת בנסיעות-אחיות שלא נכללות בו; מחיקה
    // אמיתית (שסומנה במפורש ב-window._pendingTripDeletes בזמן המחיקה עצמה, לא
    // "נעדרת סתם") מתבצעת בנפרד, ממוקדת לפי id.
    const _toRemove = Array.from(window._pendingTripDeletes || []);
    window._pendingTripDeletes = new Set();

    if (Object.keys(obj).length) {
      await _fbRef(_db,dbPath()).update(obj);
    }
    for (const _rid of _toRemove) {
      try { await _fbRef(_db,dbPath()+'/'+_rid).remove(); } catch(e) {}
    }
    // אם כל הנסיעות נמחקו (obj ריק) ולא נותר כלום מקומית — אין מה "לעדכן",
    // אבל המחיקות הממוקדות למעלה כבר מטפלות בכל רשומה שהוסרה בפועל.

    // Archive to permanent history (always save, even if no trips)
    try{
      const dayEntries=schedData[currentDate]||[];
      const histSnap={
        date:currentDate,
        trips:trips.length>0?obj:{},
        schedule:dayEntries.length>0?dayEntries:undefined,
        savedAt:Date.now(),
        savedBy:currentUserName||'system'
      };
      await _fbSet(_fbRef(_db,'history/'+currentDate),histSnap);
    }catch(he){console.warn('History archive:',he);}

    const ind=document.getElementById('savedIndicator');

    if(ind){ind.classList.add('show');setTimeout(()=>ind.classList.remove('show'),2000);}

    renderCalendar();
    _bus.emit(EV_TRIPS);

  }catch(e){
    // Firebase save failed — fall back to localStorage so data isn't lost
    try{
      localStorage.setItem('trips_'+currentDate,JSON.stringify(trips));
      console.warn('[V100] saveToStorage Firebase failed, saved to localStorage:',e);
    }catch(le){console.warn('[V100] saveToStorage localStorage fallback also failed:',le);}
    showToast('⚠️ שמירה לענן נכשלה — נשמר מקומית','warning');
  }

}

let _instrNames=[];

async function saveInstructor(name){
  if(!name||typeof name!=='string')return;
  const trimmed=name.trim();
  if(!trimmed)return;
  // Add to in-memory list if not already there
  if(!_instrNames.includes(trimmed)){
    _instrNames.push(trimmed);
    _instrNames.sort();
  }
  // Persist to localStorage
  try{localStorage.setItem('v100_instructors',JSON.stringify(_instrNames));}catch(e){}
  // Persist to Firebase
  if(window._fbDb){
    try{
      // Store as object keyed by push-key equivalent: use base64 of name as key
      const key='instr_'+btoa(unescape(encodeURIComponent(trimmed))).replace(/[^a-zA-Z0-9]/g,'');
      await _fbSet(_fbRef(_db,instrPath()+'/'+key),trimmed);
    }catch(e){console.warn('saveInstructor Firebase error:',e);}
  }
  // Refresh UI selects
  _bus.emit(EV_INSTRS);
  populateAllInstrSelects();
  _logAction('add_instructor', 'נוסף מדריך: '+trimmed);
}

// 2026-08-19: שם המנהל ניתן לעריכה בטאב "צוות הדרכה" (במקום קבוע קשיח) —
// נטען מ-Firebase עם נפילה חוזרת ל-localStorage, ובברירת מחדל MANAGER_NAME.
async function loadManagerName(){
  try{
    if(window._fbDb){
      const snap=await _fbGet(_fbRef(_db,'settings/managerName'));
      if(snap.exists()&&snap.val()) MANAGER_NAME=snap.val();
      try{localStorage.setItem('v100_managerName',MANAGER_NAME);}catch(e){}
      return;
    }
  }catch(e){console.warn('loadManagerName (Firebase):',e);}
  try{
    const raw=localStorage.getItem('v100_managerName');
    if(raw) MANAGER_NAME=raw;
  }catch(e){}
}

async function saveManagerNameFromSettings(){
  const input=_visibleNameInput('settingsManagerName','si_settingsManagerName');
  if(!input)return;
  const name=input.value.trim();
  if(!name){showToast('יש להזין שם מנהל','warning');input.focus();return;}
  MANAGER_NAME=name;
  try{localStorage.setItem('v100_managerName',MANAGER_NAME);}catch(e){}
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/managerName'),MANAGER_NAME);}catch(e){}
  }
  // אם המשתמש הנוכחי הוא המנהל המחובר — לעדכן את התג למעלה מיידית
  if(currentRole==='admin'){
    currentUserName=MANAGER_NAME;
    const lbl=document.getElementById('userNameLbl');if(lbl)lbl.textContent=MANAGER_NAME;
  }
  _populateManagerNameFields();
  showToast('✅ שם המנהל עודכן','success');
}

function _populateManagerNameFields(){
  const a=document.getElementById('settingsManagerName');if(a)a.value=MANAGER_NAME;
  const b=document.getElementById('si_settingsManagerName');if(b)b.value=MANAGER_NAME;
}

async function loadInstructors(){

  // Try Firebase first
  if(window._fbDb){

    try{

      const snap=await _fbGet(_fbRef(_db,instrPath()));

      if(snap.exists()){

        const val=snap.val();

        // val can be object {key:name,...} or array
        // Fix (2026-08-24, per Lavi): שני מפתחות שונים ב-Firebase יכולים להחזיק
        // בטעות את אותו שם מדריך (למשל אם הוזן פעמיים בעבר) — זו הסיבה שהיה
        // מופיע כפול בבורר "בחר מדריך לתצוגה" ובתפריטים אחרים. מסננים כפילויות
        // בטעינה, לא רק כשמוסיפים/מוחקים.
        _instrNames=[...new Set(Object.values(val).filter(Boolean))].sort();

        // Mirror to localStorage so other environments can see them
        try{localStorage.setItem('v100_instructors',JSON.stringify(_instrNames));}catch(e){}
    _bus.emit(EV_INSTRS);

        // Load hidden instructors
        try{
          const hidSnap=await _fbGet(_fbRef(_db,'settings/hiddenInstrs'));
          _hiddenInstrs=new Set();
          if(hidSnap.exists()){const v=hidSnap.val();Object.keys(v).forEach(k=>{if(v[k])_hiddenInstrs.add(typeof v[k]==='string'?v[k]:k);});}
          try{localStorage.setItem('v100_hiddenInstrs',JSON.stringify([..._hiddenInstrs]));}catch(e){}
        }catch(e){}

        // 2026-08-30, לפי בקשת לביא: הרשאת "בוחן" (מי רשאי לתעד שיעורי טסט) —
        // אותה תבנית בדיוק כמו _hiddenInstrs.
        try{
          const examSnap=await _fbGet(_fbRef(_db,'settings/examinerInstrs'));
          window._examinerInstrs=new Set();
          if(examSnap.exists()){const v=examSnap.val();Object.keys(v).forEach(k=>{if(v[k])window._examinerInstrs.add(typeof v[k]==='string'?v[k]:k);});}
          try{localStorage.setItem('v100_examinerInstrs',JSON.stringify([...window._examinerInstrs]));}catch(e){}
        }catch(e){}

        // 2026-10-07, #264: הרשאת "שליחת הודעות" — אותה תבנית כמו examinerInstrs.
        try{
          const msSnap=await _fbGet(_fbRef(_db,'settings/msgSenderInstrs'));
          window._msgSenderInstrs=new Set();
          if(msSnap.exists()){const v=msSnap.val();Object.keys(v).forEach(k=>{if(v[k])window._msgSenderInstrs.add(typeof v[k]==='string'?v[k]:k);});}
          try{localStorage.setItem('v100_msgSenderInstrs',JSON.stringify([...window._msgSenderInstrs]));}catch(e){}
        }catch(e){}

        populateAllInstrSelects();

        return;

      }

    }catch(e){}

  }

  // Fallback: localStorage
  try{

    const raw=localStorage.getItem('v100_instructors');

    _instrNames=raw?[...new Set(JSON.parse(raw))]:[];

  }catch(e){_instrNames=[];}

  try{const rawH=localStorage.getItem('v100_hiddenInstrs');const hi=rawH?JSON.parse(rawH):[];_hiddenInstrs=new Set(hi);}catch(e){_hiddenInstrs=new Set();}

  try{const rawE=localStorage.getItem('v100_examinerInstrs');const ei=rawE?JSON.parse(rawE):[];window._examinerInstrs=new Set(ei);}catch(e){window._examinerInstrs=new Set();}

  try{const rawM=localStorage.getItem('v100_msgSenderInstrs');const mi=rawM?JSON.parse(rawM):[];window._msgSenderInstrs=new Set(mi);}catch(e){window._msgSenderInstrs=new Set();}

  populateAllInstrSelects();

}


function populateAllInstrSelects(){

  const names=_instrNames;
  // הסתר-משיבוצים חוסם גם כאן (מתכנן נסיעות) — לא רק בלוח השבועי. בורר
  // ההתחברות (populateInstrSelect) נשאר בכוונה לא מסונן.
  const visibleNames=names.filter(n=>!(_hiddenInstrs&&_hiddenInstrs.has(n)));

  const optHtml='<option value="">— בחר מדריך —</option>'+visibleNames.map(n=>`<option value="${n}">${n}</option>`).join('');

  // tID = manual trip entry dropdown
  const tID=document.getElementById('tID');

  if(tID&&tID.tagName==='SELECT'){const cur=tID.value;tID.innerHTML=optHtml;tID.value=cur||'';}

  // instrSel = instructor login dropdown
  populateInstrSelect();

  // instructorList = datalist for text inputs
  const dl=document.getElementById('instructorList');

  if(dl){dl.innerHTML=visibleNames.map(n=>`<option value="${_esc(n)}">`).join('');}

  // planner select (if any)
  document.querySelectorAll('select.instr-pick,[data-instr-select]').forEach(sel=>{

    const cur=sel.value;

    sel.innerHTML=optHtml;

    if(cur)sel.value=cur;

  });

  if(_instrNames.length) renderPlannerTable();

}


// #303: זוכרים לאילו תאריכים מחובר listener, כדי לנתק את הישנים במעבר תאריך
window._tripsPaths = window._tripsPaths || new Set();
function _detachTripsListeners(){
  window._tripsPaths.forEach(p=>{try{_fbRef(_db,p).off('value');}catch(e){}});
  window._tripsPaths.clear();
}

function startRealtimeSync(){
  if(!window._fbDb)return;
  try{
    window._tripsPaths.add(dbPath());
    _fbOnValue(_fbRef(_db,dbPath()),snap=>{
      try{
        trips=snap.exists()?Object.values(snap.val()).map(parseTrip):[];
        renderLog();renderTimeline();renderCalendar();
      }catch(e){console.warn('realtimeSync handler:',e);}
    });
  }catch(e){showToast('שגיאת סנכרון בזמן אמת','warning');console.error('startRealtimeSync:',e);}
}

// ═══════════════════════════════════════════════════════════

// DATE NAV

// ═══════════════════════════════════════════════════════════

function updateDateLabel(){

  const d=new Date(currentDate+'T12:00:00');

  const label=d.toLocaleDateString('he-IL',{weekday:'long',year:'numeric',month:'long',day:'numeric'});

  document.getElementById('logDateLabel').textContent=label;

  document.getElementById('dateSelector').value=currentDate;

  const dl=document.getElementById('dashDateLbl');

  if(dl)dl.textContent=d.toLocaleDateString('he-IL',{weekday:'long'});

  const isReallyToday=(currentDate===_localDateStr(new Date()));
  const navLbl=document.getElementById('dashNavDateLbl');
  const backBtn=document.getElementById('dashBackToTodayBtn');
  if(navLbl){
    navLbl.textContent=d.toLocaleDateString('he-IL',{day:'numeric',month:'numeric',year:'numeric'});
    navLbl.style.color=isReallyToday?'var(--primary)':'#b8860b';
  }
  if(backBtn)backBtn.style.display=isReallyToday?'none':'inline-block';

}

function changeDate(delta){

  const d=new Date(currentDate+'T12:00:00');d.setDate(d.getDate()+delta);

  currentDate=_localDateStr(d);

  // 2026-08-31 תיקון (#168): היה איפוס גורף של כל window._taskReportsCache כאן —
  // לא רק את הדוחות של currentDate. מיותר ומזיק: loadTaskReportsForDate() כבר
  // מנקה בעצמה כל מפתח לא-תקף עבור התאריך שהיא טוענת (ר' validKeys שם). האיפוס
  // הגורף מחק גם דוחות של תאריכים אחרים שכבר נטענו לזיכרון — כולל "אתמול/שלשול"
  // האמיתיים שעליהם מסתמכת התרעת "🚨 טפסי סיכום יום חסרים" — ובלי שאף דבר
  // טוען אותם מחדש אחרי הניווט, ההתרעה למנהל לא התעדכנה יותר אחרי כל שינוי תאריך.
  updateDateLabel();

  resubscribeTripsListener();

  hidePlannerPreview();
  // Explicitly refresh dashboard content for the newly selected date
  // (schedData for this date may already be cached locally, so the EV_SCHED/EV_TRIPS
  // events that normally drive these renders might not fire on their own).
  try{renderDashboard();}catch(e){}
  try{renderDailyScheduleSummary();}catch(e){}
  // Refresh today tasks after date change
  try{
    loadTaskReportsForDate(currentDate).then(()=>renderTodayTasks()).catch(()=>renderTodayTasks());
  }catch(e){}
  // #168: לוודא שהתרעת "טפסים חסרים" (תלויה בתאריך אמיתי, לא ב-currentDate) מתעדכנת
  // בכל ניווט בין תאריכים, לא רק כשה-listener של schedule/ מ-Firebase נדלק במקרה.
  try{_renderMissingDailyReportWarnings();}catch(e){}
}


function onDateChange(){

  currentDate=document.getElementById('dateSelector').value||currentDate;

  // #168: איפוס גורף של הקאש הוסר — ר' הסבר מפורט ב-changeDate() מעלה.
  updateDateLabel();

  resubscribeTripsListener();

  hidePlannerPreview();

  try{_renderMissingDailyReportWarnings();}catch(e){}

}

// Re-attach the Firebase trips listener to the new currentDate.
function resubscribeTripsListener(){
  // Demo mode: always read from localStorage
  if(_isDemoMode()||!window._fbDb){
    try{
      const raw=localStorage.getItem('trips_'+currentDate);
      const parsed=raw?JSON.parse(raw):null;
      trips=parsed?(Array.isArray(parsed)?parsed:Object.values(parsed)).map(t=>{try{return parseTrip(t);}catch(e){return t;}}):[];
    }catch(e){trips=[];}
    try{const _sr=localStorage.getItem('instrStatus_'+currentDate);instrStatuses=_sr?JSON.parse(_sr):{};}catch(_e){instrStatuses={};}
    renderLog();renderTimeline();renderCalendar();
    return;
  }
  // Live Firebase subscription
  _detachTripsListeners();
  try{
    window._tripsPaths.add(dbPath());
    _fbRef(_db,dbPath()).on('value',snap=>{
      try{
        trips=snap.exists()?Object.values(snap.val()).map(parseTrip):[];
        renderLog();renderTimeline();
        // 2026-08-30, לפי בקשת לביא: זה היה חסר — כשנתוני הנסיעות של התאריך
        // החדש בפועל מגיעים מ-Firebase (א-סינכרוני, אחרי שה-listener כבר
        // הוחלף), הדשבורד לא התרענן שוב. changeDate() כן קורא ל-renderDashboard()
        // באופן מיידי, אבל זה קורה *לפני* שהנתונים החדשים בכלל הגיעו — כך
        // שהדשבורד תמיד הציג את הנתונים הישנים (מהתאריך הקודם) עד לפעולה
        // אחרת שמזדמן שתרענן אותו.
        try{renderDashboard();}catch(e2){}
        try{if(typeof tsdDecorate==='function')tsdDecorate();}catch(e4){} // #305
        try{if(typeof _daySummaryOpen!=='undefined'&&_daySummaryOpen)renderDaySummary();}catch(e3){}
      }catch(e){console.warn('tripsListener handler:',e);}
    });
  }catch(e){showToast('שגיאה בחיבור לנסיעות — נסה לרענן','warning');console.error('resubscribeTripsListener:',e);}
  // #303: ליומן המדריך יש listener משלו (כולל סטטוסים) — מחברים אותו לתאריך החדש
  if(currentRole==='instructor'&&typeof startInstrSync==='function')startInstrSync();
}

// ═══════════════════════════════════════════════════════════

// UTIL

// ═══════════════════════════════════════════════════════════

function minToHHMM(m){

  m=((m%1440)+1440)%1440;

  return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');

}

const toHHMM=minToHHMM;

function timeToMin(str){const[h,m]=str.split(':').map(Number);return h*60+m;}

// 2026-08-27, לפי בקשת לביא: תצוגת סיכומי עיכוב (בדקות) — מרגע ש-60 דק' ומעלה
// מציג "X שעות Y דקות" במקום מספר דקות גולמי. לא נוגע בערך המספרי המאוחסן,
// רק בעיצוב התצוגה.
function _fmtDelayMinutes(totalMin){
  const m = Math.round(totalMin || 0);
  if (m < 60) return m + ' דק׳';
  const h = Math.floor(m / 60);
  const rem = m % 60;
  const hLabel = h + (h === 1 ? ' שעה' : ' שעות');
  return rem > 0 ? (hLabel + ' ו-' + rem + ' דק׳') : hLabel;
}

function buildTimeline(startStr,route){

  let cur=timeToMin(startStr),tl=[];

  route.forEach(s=>{const ss=cur;cur+=s.t;if(s.id!=='TURN'&&s.id!=='TURN_ORA')tl.push({id:s.id,startMin:ss,endMin:cur});});

  return tl;

}

function buildTimelineFromMin(startMin,route){

  let cur=startMin,tl=[];

  route.forEach(s=>{const ss=cur;cur+=s.t;if(s.id!=='TURN'&&s.id!=='TURN_ORA')tl.push({id:s.id,startMin:ss,endMin:cur});});

  return tl;

}

// 2026-08-27, לפי בקשת לביא: מקור אחד ויחיד לחישוב "כמה שיעורים/דקות" נסיעה
// מייצגת בפועל — במקום החזרה על אותו נוסחה (route→45 דק'/דיפו→checklist) בעשרות
// מקומות בדשבורדים/דוחות, מה שיצר סיכון שרק חלק יתעדכנו. מוסיף כאן שכבת
// override ידנית אופציונלית (t.lessonsOverride) לנסיעה שבה מספר השיעורים
// שבוצע בפועל שונה ממה שהמסלול המתוכנן (t.route) משתמע ממנו — למשל עקב עיכוב
// שגרם לביצוע שיעורים נוספים בפועל. ה-override הוא שדה תצוגה/סטטיסטיקה בלבד:
// הוא לא נוגע ב-t.route/t.timeline/startStr, ולכן לא משפיע על תכנון המסלול,
// זיהוי התנגשויות, הלוח השבועי, או כלי "עיכוב" (applyDelay) — כולם ממשיכים
// לעבוד בדיוק כפי שעבדו.
function _tripLessonStats(t){
  if (t && t.lessonsOverride != null && t.lessonsOverride !== '') {
    const lessons = Number(t.lessonsOverride) || 0;
    return { minutes: lessons * 45, lessons };
  }
  if (t && t.isDepotLesson) {
    const lessons = (t.depotChecklist || []).filter(x => x && x.done).length;
    return { minutes: lessons * 45, lessons };
  }
  const minutes = ((t && t.route) || []).reduce((a, r) => a + (r.t || 0), 0);
  return { minutes, lessons: minutes / 45 };
}

// ═══════════════════════════════════════════════════════════

// MANUAL MAP SELECTION

// ═══════════════════════════════════════════════════════════

function sel(id){

  const lastReal=curRoute.length>0?getLastRealSeg(curRoute):'START';

  const last=lastReal||'START';

  // 2026-08-30, לפי בקשת לביא: לחיצה על המקטע שהוא כרגע *האחרון* במסלול
  // מסירה אותו (במקום להוסיף עוד מופע) — כולל מקטע ה"סיבוב" (TURN/TURN_ORA)
  // שהוכנס אוטומטית ממש לפניו, אם קיים, כי הוא שייך אך ורק למעבר הזה. אחרי
  // ההסרה, מה שהיה לפני זה הופך ל"אחרון" החדש — כך שלחיצה חוזרת ממשיכה
  // להסיר אחורה, מקטע-מקטע (בדיוק כמו "בטל פעולה" חוזר). לחיצה על מקטע
  // שאינו האחרון הנוכחי ממשיכה להתנהג כרגיל (הוספה קדימה, בכפוף ל-MATRIX).
  // לביא ביקש שאדע בדיוק מה לבטל אם זה יסתבך: הביטול הוא הבלוק הבא (עד
  // ה-return;) בלבד — שאר sel() (ההוספה) נשאר בדיוק כפי שהיה.
  if(curRoute.length>0&&lastReal===id){
    curRoute.pop(); // מסיר את המופע האחרון של המקטע שנלחץ
    if(curRoute.length>0&&(curRoute[curRoute.length-1].id==='TURN'||curRoute[curRoute.length-1].id==='TURN_ORA')){
      curRoute.pop(); // מסיר גם את סימון הסיבוב הצמוד, אם הוכנס בשביל המעבר הזה
    }
    updateUI();val();
    return;
  }

  if(MATRIX[last]&&MATRIX[last].includes(id)){

    if(last==='N1'&&id==='N2')curRoute.push({id:'TURN',t:RULES.TURN,label:'סיבוב נווה יעקב'});

    if(last==='O2'&&id==='O1')curRoute.push({id:'TURN',t:RULES.TURN,label:'סיבוב הדסה'});

    if(last==='L2'&&id==='L1')curRoute.push({id:'TURN_ORA',t:RULES.TURN_ORA,label:'סיבוב אורה'});

    curRoute.push({id,t:RULES[id],label:id});

    const tSInput=document.getElementById('tS');
    if(tSInput && !tSInput.value){
      const now=new Date();
      tSInput.value=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0');
    }

    updateUI();val();

    document.getElementById('manualSection').open=true;

  }

}

function updateUI(){

  const isEdit=editingTripId!==null;

  document.querySelectorAll('.segment,.seg-h').forEach(el=>{

    el.classList.remove('active','edit-active');

    const b=el.querySelector('.click-counter');b.style.display='none';b.classList.remove('edit-mode');

  });

  let tot=0;

  curRoute.forEach((s,i)=>{

    const el=document.getElementById(s.id);

    if(el){el.classList.add(isEdit?'edit-active':'active');const b=el.querySelector('.click-counter');b.innerText=i+1;b.style.display='flex';if(isEdit)b.classList.add('edit-mode');}

    tot+=s.t;

  });

  document.getElementById('totalMin').innerText=tot;

  document.getElementById('lessonCount').innerText=(tot/45).toFixed(1)+' שיעורים';

  document.getElementById('routePre').innerText='מסלול: '+(curRoute.length?curRoute.map(r=>r.label).join(' ➔ '):'-');

}

let _hasConflict=false;

function val(){

  const startStr=document.getElementById('tS').value;

  const gap=parseInt(document.getElementById('manualGapV').value)||40;

  const forecastDiv=document.getElementById('forecast');

  const statusBox=document.getElementById('statusMsg');

  const occWarn=document.getElementById('occWarn');

  const conflictWarn=document.getElementById('conflictWarn');

  const saveB=document.getElementById('saveB');

  const overrideB=document.getElementById('saveOverrideB');

  statusBox.style.display='none';statusBox.innerHTML='';

  occWarn.classList.remove('show');

  conflictWarn.classList.remove('show');conflictWarn.innerHTML='';

  overrideB.classList.remove('show');

  _hasConflict=false;

  if(!startStr||curRoute.length===0){forecastDiv.innerHTML='<i>בחר מסלול...</i>';saveB.disabled=false;return;}

  const startMin=timeToMin(startStr);

  if(isSouthDeparture(curRoute)&&isD4Restricted(startMin)){

    occWarn.classList.add('show');

  }

  let myTl=[],html='<b>לו"ז חזוי:</b><br>';

  let cur=startMin;

  curRoute.forEach(s=>{

    const ss=cur;cur+=s.t;

    if(s.id!=='TURN'&&s.id!=='TURN_ORA'){html+=`<div class="forecast-entry"><span>${s.id}</span><b>${toHHMM(cur)}</b></div>`;myTl.push({id:s.id,startMin:ss,endMin:cur});}

    else html+=`<div class="forecast-entry" style="color:var(--danger)"><span>${_esc(s.label)}</span><b>${toHHMM(cur)}</b></div>`;

  });

  forecastDiv.innerHTML=html;

  let conflictMsg='';

  trips.forEach(t=>{

    // 2026-08-30, לפי בקשת לביא: תוקן באג התנגשות-עצמית — editingTripId
    // נשמר כמחרוזת (String(tripId)) אבל t.id הוא מספר (Date.now()), אז
    // ההשוואה עם === נכשלה תמיד ומעולם לא החריגה בפועל את הנסיעה הנערכת
    // מעצמה. כתוצאה מכך, נסיעה בעריכה "התנגשה" עם כל מקטע של עצמה (פער 0
    // דק') בכל פעם שנפתחה לעריכה.
    if(String(t.id)===String(editingTripId))return;

    t.timeline.forEach(old=>{myTl.forEach(curr=>{

      if(old.id===curr.id&&Math.abs(curr.startMin-old.startMin)<gap){

        _hasConflict=true;

        conflictMsg+=`התנגשות עם <b>${_esc(t.name)}</b> ב-${curr.id} (פרש ${Math.round(Math.abs(curr.startMin-old.startMin))} דק')<br>`;

      }

    });});

  });

  if(_hasConflict){

    conflictWarn.innerHTML='⚠️ '+conflictMsg;conflictWarn.classList.add('show');

    if(editingTripId){

      document.getElementById('editSaveB').disabled=true;

      document.getElementById('editSaveOverrideB').style.display='block';

    } else {

      saveB.disabled=true;

      overrideB.classList.add('show');

    }

  } else {

    saveB.disabled=false;

    document.getElementById('editSaveB').disabled=false;

    document.getElementById('editSaveOverrideB').style.display='none';

  }

}

function resetS(){

  curRoute=[];_hasConflict=false;

  updateUI();val();

  document.getElementById('occWarn').classList.remove('show');

  document.getElementById('conflictWarn').classList.remove('show');

  document.getElementById('saveOverrideB').classList.remove('show');

  document.getElementById('editSaveOverrideB').style.display='none';

  document.getElementById('editSaveB').disabled=false;

  document.getElementById('saveB').disabled=false;

  // 2026-08-27: שדה "מספר שיעורים בפועל" רלוונטי רק בעריכת נסיעה קיימת —
  // מוסתר ומתאפס בכל יצירת/איפוס טופס נסיעה חדשה.
  const _lob=document.getElementById('lessonsOverrideBox');
  if(_lob) _lob.style.display='none';
  const _loi=document.getElementById('tripLessonsOverride');
  if(_loi) _loi.value='';

  // 2026-08-30, לפי בקשת לביא: נסיעה חדשה של מדריך תמיד משויכת אוטומטית
  // אליו — אין לו צורך/אפשרות לבחור מדריך אחר. מנהל כן בוחר (הבורר פעיל,
  // ריק, מחייב בחירה — ר' _doSaveTrip). לא נוגע ב-tID בזמן עריכה — זה
  // מטופל בנפרד ב-openTripEditModal/applyTripEditFromManual.
  const _tID=document.getElementById('tID');
  if(_tID){
    if(typeof currentRole!=='undefined'&&currentRole==='instructor'){
      _tID.value=currentUserName||'';
      _tID.disabled=true;
    } else {
      _tID.disabled=false;
    }
  }

}

// ═══════════════════════════════════════════════════════════

// TRIP CRUD (point 3 - sync to schedule)

// ═══════════════════════════════════════════════════════════

function _doSaveTrip(){

  // 2026-08-30, לפי בקשת לביא: מדריך תמיד יוצר נסיעה עבור עצמו (הבורר נעול
  // וכבר מוגדר ל-currentUserName ב-resetS) — אין טעם/אפשרות לבחור מישהו
  // אחר. מנהל בוחר בפועל מהבורר, וחובה עליו לבחור מישהו (לא ברירת מחדל
  // שקטה ל-"מדריך" כמו קודם — זה יצר נסיעות רפאים לא משויכות לאף אחד).
  let nameVal;
  if(typeof currentRole!=='undefined'&&currentRole==='instructor'){
    nameVal=currentUserName;
  } else {
    nameVal=document.getElementById('tID').value.trim();
    if(!nameVal){
      showToast('⚠️ יש לבחור מדריך לפני שמירת הנסיעה','warning');
      return;
    }
  }

  saveInstructor(nameVal);

  try{logAudit('שמירת נסיעה',`מדריך: ${nameVal} | ${currentDate}`);}catch(e){}

  const name=nameVal;

  const startStr=document.getElementById('tS').value;

  if(!startStr||curRoute.length===0)return;

  const route=[...curRoute];

  const newTrip={id:Date.now(),name,route,timeline:buildTimeline(startStr,route),startStr,delayMin:0};

  trips.push(newTrip);

  saveToStorage();renderLog();resetS();
  if(typeof tsdLinkCurrent==='function')tsdLinkCurrent([newTrip.id]); // #306
  showToast('✅ נסיעה נוספה בהצלחה','success');;

  // Point 3: auto-create approved schedule entry

  autoCreateScheduleEntryFromTrip(newTrip);

}

function saveTrip(){

  if(_hasConflict)return;

  _doSaveTrip();

}

function saveTripForce(){

  _doSaveTrip();

}

function startEdit(tripId){

  const trip=trips.find(t=>String(t.id)===String(tripId));if(!trip)return;

  // Instructors can only edit their own trips, not completed ones
  if(currentRole==='instructor'){

    if(trip.name!==currentUserName){showToast('⛔ אינך רשאי למחוק נסיעה של מדריך אחר','warning');return;}

    const now=new Date().getHours()*60+new Date().getMinutes();

    const tripEnd=timeToMin(trip.startStr||'00:00')+(trip.route||[]).reduce((a,r)=>a+(r.t||0),0);

    if(tripEnd<now&&currentDate===new Date().toISOString().slice(0,10)){

      showToast('⛔ לא ניתן לערוך נסיעה שהסתיימה','warning');return;

    }

  }

  editingTripId=tripId;curRoute=[...trip.route];

  const tID=document.getElementById('tID');

  if(tID){

    if(![...tID.options].some(o=>o.value===trip.name)){

      const o=document.createElement('option');o.value=trip.name;o.textContent=trip.name;tID.appendChild(o);

    }

    tID.value=trip.name;

  }

  document.getElementById('tS').value=trip.startStr;

  document.getElementById('saveB').style.display='none';

  document.getElementById('editSaveB').style.display='block';

  document.getElementById('editBannerName').innerText=trip.name;

  document.getElementById('editBanner').classList.add('visible');

  // For instructor: temporarily show the manual section even though managerView is hidden
  if(currentRole==='instructor'){

    const ms=document.getElementById('manualSection');

    if(ms){

      ms.open=true;

      // Force the manual section's parent chain visible
      let parent=ms;

      while(parent&&parent!==document.body){

        if(parent.style.display==='none')parent.style.display='block';

        parent=parent.parentElement;

      }

      ms.scrollIntoView({behavior:'smooth',block:'start'});

    }

  }else{

    document.getElementById('manualSection').open=true;

    window.scrollTo({top:0,behavior:'smooth'});

  }

  v100RevealManual();updateUI();val();

}

function saveEditedTrip(){

  if(!editingTripId)return;

  if(_hasConflict)return;

  _doSaveEditedTrip();

}

function saveEditedTripForce(){

  if(!editingTripId)return;

  _doSaveEditedTrip();

}

function _doSaveEditedTrip(routeReason){

  const name=document.getElementById('tID').value.trim()||'מדריך';

  const startStr=document.getElementById('tS').value;

  const route=[...curRoute];

  if(editingTripId&&window._originalRouteHash!==undefined){const newHash=_routeHash(route);if(newHash!==window._originalRouteHash&&routeReason===undefined){_showRouteChangeBox(r=>_doSaveEditedTrip(r));return;}}
  const isVariant=!!(routeReason);
  trips=trips.map(t=>t.id===editingTripId?{...t,name,route,timeline:buildTimeline(startStr,route),startStr,delayMin:0,routeVariant:isVariant?1:0,routeReason:routeReason||''}:t);

  saveToStorage();renderLog();cancelEdit();
  showToast('✅ הנסיעה עודכנה בהצלחה','success');

  // Point 3: re-sync to schedule

  renderCalendar();

}

const _routeHash=route=>(route||[]).map(r=>(r.id||r.seg||'')+':'+(r.n||1)).join(',');
let _pendingSaveCallback=null;
function _showRouteChangeBox(onConfirm){_pendingSaveCallback=onConfirm;const box=document.getElementById('routeChangeBox');const inp=document.getElementById('routeChangeReason');if(box){box.style.display='block';if(inp){inp.value='';setTimeout(()=>inp.focus(),50);}}}
function _confirmRouteChange(){const reason=(document.getElementById('routeChangeReason')?.value||'').trim();if(!reason){showToast('נא הזן סיבה','warning');return;}const box=document.getElementById('routeChangeBox');if(box)box.style.display='none';if(_pendingSaveCallback)_pendingSaveCallback(reason);_pendingSaveCallback=null;window._originalRouteHash=undefined;}
function _cancelRouteChange(){const box=document.getElementById('routeChangeBox');if(box)box.style.display='none';_pendingSaveCallback=null;showToast('שינוי המסלול בוטל','info');}

let _traineeAssignTripId = null;
let _traineeAssignCourseIdx = 0; // which course is currently shown

// Load courses directly from localStorage/demo — no need for TraineeSystem.init()
function _loadCoursesForAssign() {
  if (typeof TraineeSystem !== 'undefined' && TraineeSystem.courses && TraineeSystem.courses.length) {
    return TraineeSystem.courses.filter(c => c.status !== 'archived');
  }
  // Fallback: read directly from storage
  try {
    const isDemoMode = typeof _isDemoMode === 'function' && _isDemoMode();
    if (isDemoMode) {
      const d = _loadDemoTraineeData();
      if (d) {
        const trainees = d.trainees || [];
        if (trainees.length) return [{ id: 'default', name: 'קורס ראשי', trainees, isDefault: true }];
      }
    }
    const raw = localStorage.getItem('trainee_courses');
    if (raw) {
      const courses = JSON.parse(raw);
      const active = courses.filter(c => c.status !== 'archived');
      if (active.length) return active;
    }
  } catch(e) {}
  return [];
}

// #303: אם מסך החניכים עוד לא נפתח — קוראים את הקורסים ישירות מ-Firebase (קריאה בלבד)
async function _loadCoursesForAssignAsync() {
  const loaded = typeof TraineeSystem !== 'undefined' && TraineeSystem.courses && TraineeSystem.courses.length;
  const demo = typeof _isDemoMode === 'function' && _isDemoMode();
  if (!loaded && !demo && typeof TraineeSystem !== 'undefined') {
    try {
      if (!TraineeSystem.coursesRef) TraineeSystem.initFirebase();
      const snap = await TraineeSystem.coursesRef.once('value');
      const list = Object.entries(snap.val() || {})
        .map(([id, c]) => Object.assign({ id }, c, { trainees: Object.values((c && c.trainees) || {}) }))
        .filter(c => c.status !== 'archived');
      if (list.length) return list;
    } catch (e) { console.warn('_loadCoursesForAssignAsync:', e); }
  }
  return _loadCoursesForAssign();
}

// 2026-08-30, לפי בקשת לביא: התווית "X שיעורים" ליד כל חניך ברשימת "שיוך
// חניכים" הייתה סופרת בפועל את *מספר רשומות המשוב* הגולמי של החניך
// (tr.lessons.length) — לא את שלב ההתקדמות שלו. זה לא מדויק ומטעה (שתי
// רשומות משוב יכולות לתעד את אותו שיעור, או לתעד "שעות נוספות" בלי שום
// התקדמות בכלל). עכשיו מציגים את "השיעור הנוכחי" (המספר הגבוה ביותר
// שהושלם בקורס מעשי סיטאדיס) — אותו חישוב המשמש בכל שאר הדשבורדים
// (למשל בווידג'ט חלוקת הקבוצות).
function _traineeCurrentLessonNum(tr) {
  return _trackMaxLesson(tr, 'main'); // מסלולים ספרינט 1
}

function _renderTraineeAssignList(courses, courseIdx, assigned) {
  const list = document.getElementById('traineeAssignList');
  const courseBar = document.getElementById('traineeAssignCourseBar');
  if (!list) return;

  const course = courses[courseIdx] || courses[0];
  let trainees = course ? (course.trainees || []) : [];

  // Course selector bar — show only if >1 course
  if (courseBar) {
    if (courses.length > 1) {
      courseBar.style.display = 'flex';
      courseBar.innerHTML = courses.map((c, i) =>
        `<button onclick="_traineeAssignCourseIdx=${i};_renderTraineeAssignList(window._taCourses,${i},window._taAssigned)" style="padding:5px 12px;border-radius:20px;border:1.5px solid ${i===courseIdx?'#8e44ad':'#ddd'};background:${i===courseIdx?'#8e44ad':'white'};color:${i===courseIdx?'white':'#555'};cursor:pointer;font-size:12px;font-weight:${i===courseIdx?'bold':'normal'};width:auto;">
          ${_esc(c.name)}${c.isDefault?' ⭐':''}
        </button>`
      ).join('');
    } else {
      courseBar.style.display = 'none';
    }
  }

  // #304: המשובצים אצל המדריך ראשונים, גם אם הם מקורס אחר
  const sug = window._taSuggested || new Set();
  if (sug.size) {
    const first = courses.flatMap(c => c.trainees || []).filter(t => sug.has(String(t.id)));
    trainees = first.concat(trainees.filter(t => !sug.has(String(t.id))));
  }

  if (!trainees.length) {
    list.innerHTML = '<div style="color:#aaa;text-align:center;padding:24px;font-size:13px;">אין חניכים בקורס זה.</div>';
    return;
  }

  list.innerHTML = trainees.map(tr =>
    `<label style="display:flex;align-items:center;gap:10px;padding:10px 12px;border:1.5px solid ${assigned.includes(String(tr.id))?'#8e44ad':'#eee'};border-radius:9px;cursor:pointer;background:${assigned.includes(String(tr.id))?'#f9f0ff':'white'};">
      <input type="checkbox" value="${tr.id}" ${assigned.includes(String(tr.id))?'checked':''} style="width:16px;height:16px;accent-color:#8e44ad;" onchange="_taToggle(this.value,this.checked);this.closest('label').style.borderColor=this.checked?'#8e44ad':'#eee';this.closest('label').style.background=this.checked?'#f9f0ff':'white';">
      <span style="font-weight:600;">${_esc(tr.name)}</span>${sug.has(String(tr.id))?'<span style="color:#8e44ad;font-size:11px;">משובץ אצל המדריך</span>':''}
      <span style="color:#888;font-size:12px;margin-right:auto;">שיעור נוכחי: ${_traineeCurrentLessonNum(tr)}</span>
    </label>`
  ).join('');
}

async function openTraineeAssign(tripId) {
  _traineeAssignTripId = tripId;
  const trip = trips.find(t=>String(t.id)===String(tripId));
  if (!trip) return;
  const modal = document.getElementById('traineeAssignModal');
  if (!modal) return;

  const assigned = trip.assignedTrainees || [];
  const courses = await _loadCoursesForAssignAsync();
  if (_traineeAssignTripId !== tripId) return;

  // Find default course index
  const defIdx = courses.findIndex(c => c.isDefault);
  _traineeAssignCourseIdx = defIdx >= 0 ? defIdx : 0;

  // #304: אם אין עדיין שיוך — מציעים את החניכים ששובצו אצל מדריך הנסיעה (נשמר רק באישור)
  const suggested = typeof tsdSuggestedIds === 'function' ? await tsdSuggestedIds(currentDate, trip.name, courses) : [];
  if (_traineeAssignTripId !== tripId) return;
  window._taSuggested = new Set(suggested);

  // Store on window so inline onclick can access
  window._taCourses = courses;
  window._taAssigned = (assigned.length ? assigned : suggested).map(String); // #306: עותק — נשמר במעבר בין קורסים

  _renderTraineeAssignList(courses, _traineeAssignCourseIdx, window._taAssigned);
  modal.style.display = 'flex';
}
function _taToggle(id, on) {
  const list = (window._taAssigned || []).filter(x => x !== String(id));
  if (on) list.push(String(id));
  window._taAssigned = list;
}
function closeTraineeAssign() { const m=document.getElementById('traineeAssignModal');if(m)m.style.display='none';_traineeAssignTripId=null; }
// ═════════════════════════════════════════════════════════════
// DEPOT LESSONS — שיעורי דיפו לחניכים בשלב תחזוקה (שיעורים 1-10)
// ═════════════════════════════════════════════════════════════

function _isTraineeInTechnicalStage(traineeId) {
  const same = tr => String(tr.id) === String(traineeId);
  const t = (typeof TraineeSystem !== 'undefined' && (TraineeSystem.trainees || []).find(same))
    || (window._taCourses || []).flatMap(c => c.trainees || []).find(same);
  if (!t) return false;
  const maxSitadis = _trackMaxLesson(t, 'main', { mathMax: true }); // מסלולים ספרינט 1
  const msEntry = (window._milestonePassMap || {})[traineeId] || {};
  const test10 = !!(msEntry.test10 || maxSitadis >= 10);
  return maxSitadis > 0 && !test10;
}

function _routeLabel(trip) {
  if (trip && trip.isDepotLesson) {
    const done = (trip.depotChecklist || []).filter(x => x && x.done).length;
    return `🏭 שיעור דיפו (${done}/6 בוצעו)`;
  }
  return (trip && trip.timeline || []).map(x => x.id).join('➤');
}

function _convertTripToDepot(tripId) {
  const idx = trips.findIndex(t => String(t.id) === String(tripId));
  if (idx < 0) return false;
  const trip = trips[idx];
  let startMin = (trip.timeline && trip.timeline.length) ? trip.timeline[0].startMin : timeToMin(trip.startStr || '00:00');
  let endMin = (trip.timeline && trip.timeline.length) ? trip.timeline[trip.timeline.length - 1].endMin : startMin;
  // Fix (2026-08-23, per Lavi — תיקון שני): הטווח שהיה בשימוש עד עכשיו הוא
  // טווח הנסיעה הבודדת שהומרה — לא טווח המשמרת המלאה של המדריך. אם קיים
  // שיבוץ אמיתי (schedData) לאותו מדריך/תאריך, משתמשים בשעות המשמרת שהוגדרו
  // שם, כדי שהנסיעה תשקף את זמן העבודה האמיתי ולא רק את קטע-המשנה שהיה לה
  // מסלול (שיכול להיות קצר בהרבה מהמשמרת כולה, כמו 06:00-08:50 מתוך משמרת
  // 06:00-14:00).
  try {
    const dayEntries = (typeof schedData !== 'undefined' && schedData[currentDate]) || [];
    const shEntry = dayEntries.find(e => e.name === trip.name && (e.status === 'approved' || e.status === 'pending') && taskDefs.find(td => td.id === e.task)?.isTrip);
    if (shEntry) {
      const sh = SHIFT_HOURS[shEntry.shift] || { s: shEntry.startTime || null, e: shEntry.endTime || null };
      const sStr = shEntry.shift === 'custom' ? shEntry.startTime : sh.s;
      const eStr = shEntry.shift === 'custom' ? shEntry.endTime : sh.e;
      if (sStr && eStr) {
        let sMin = timeToMin(sStr), eMin = timeToMin(eStr);
        if (eMin <= sMin) eMin += 24 * 60;
        startMin = sMin; endMin = eMin;
      }
    }
  } catch(e) { console.warn('_convertTripToDepot shift lookup:', e); }
  // שיעורי דיפו כבר לא רצים לפי שעות משלהם. הנסיעה שומרת על טווח הזמן (כעת:
  // טווח המשמרת המלאה) כדי שתמשיך להופיע נכון בציר הזמן/Gantt, והמסלול
  // המקורי נמחק (כפי שאושר) ומוחלף בבלוק דיפו יחיד לאותו טווח. בתוך הנסיעה
  // מנוהלת רשימת 6 "שיעורים" בלי שעות — המדריך מסמן אותם כבוצעו בקצב שלו.
  trip.isDepotLesson = true;
  trip.route = [{ id: 'DEPOT', t: (endMin - startMin) || 45, label: 'שיעור דיפו' }];
  trip.timeline = [{ id: 'DEPOT', startMin, endMin: endMin > startMin ? endMin : startMin + 45 }];
  trip.startStr = toHHMM(startMin);
  if (!Array.isArray(trip.depotChecklist) || trip.depotChecklist.length !== 6) {
    trip.depotChecklist = Array.from({ length: 6 }, () => ({ done: false }));
  }
  return true;
}

// Fix (2026-08-23, per Lavi): פותח/סוגר את רשימת 6 שיעורי הדיפו לסימון.
function toggleDepotChecklist(tripId, ctx) {
  // Fix (2026-08-24, per Lavi): הטבלה של המנהל (logBody) והטבלה של המדריך
  // (myTripsList) יכולות שתיהן להיות בדף בו-זמנית (אחת מוסתרת ב-CSS לפי
  // תפקיד) — לכן שורת ה-checklist מקבלת מזהה ייחודי לפי הקשר (admin/instr),
  // כדי שלא יתנגשו שני אלמנטים עם אותו ID.
  const trip = trips.find(t => String(t.id) === String(tripId));
  if (!trip || !trip.isDepotLesson) return;
  const el = document.getElementById('depotChecklist_' + (ctx || 'admin') + '_' + tripId);
  if (el) el.style.display = (el.style.display === 'none' || !el.style.display) ? 'table-row' : 'none';
}

function toggleDepotItem(tripId, itemIdx) {
  const trip = trips.find(t => String(t.id) === String(tripId));
  if (!trip || !trip.isDepotLesson) return;
  if (!Array.isArray(trip.depotChecklist)) trip.depotChecklist = Array.from({ length: 6 }, () => ({ done: false }));
  if (!trip.depotChecklist[itemIdx]) trip.depotChecklist[itemIdx] = { done: false };
  trip.depotChecklist[itemIdx].done = !trip.depotChecklist[itemIdx].done;
  saveToStorage();
  renderLog();
  // Fix (2026-08-24, per Lavi): מדריך צריך לראות את הסימון מתעדכן גם ב"יומן
  // הנסיעות שלי" (טבלה נפרדת מזו של המנהל), לא רק ב-renderLog של הניהול.
  try { if (typeof renderInstrTripJournal === 'function') renderInstrTripJournal(); } catch(e) {}
}

function _manualConvertToDepot(tripId) {
  const trip = trips.find(t => String(t.id) === String(tripId));
  if (!trip) return;
  if (trip.isDepotLesson) { showToast('נסיעה זו כבר מסומנת כשיעור דיפו', 'info'); return; }
  // Fix (2026-08-23, per Lavi): נסיעת דיפו אחת כבר מכילה עד 6 שיעורים (checklist),
  // אז המגבלה השתנתה מ"6 נסיעות דיפו נפרדות למשמרת" ל"נסיעת דיפו אחת בלבד
  // למדריך/יום" — אם כבר קיימת, מסמנים שיעורים בתוכה במקום ליצור נוספת.
  const existingDepot = trips.find(t => t.name === trip.name && t.isDepotLesson);
  if (existingDepot) {
    showToast('⚠️ כבר קיימת נסיעת דיפו למדריך הזה היום — ניתן לסמן עד 6 שיעורים בתוכה, לא ליצור נסיעה נוספת', 'warning');
    return;
  }
  _convertTripToDepot(tripId);
  saveToStorage();
  renderLog();
  showToast('🏭 הנסיעה הומרה לשיעור דיפו', 'success');
}

async function saveTraineeAssign() {
  if (!_traineeAssignTripId) return;
  const tripId = String(_traineeAssignTripId);
  // #306: הבחירה נשמרת מכל הקורסים, לא רק מהלשונית הפתוחה
  let selected = [...new Set((window._taAssigned || []).map(String))];
  closeTraineeAssign();
  const before = trips.find(t=>String(t.id)===tripId);
  if (before && typeof tsdSyncFromTrip === 'function') {
    const had = new Set((before.assignedTrainees || []).map(String));
    try { selected = await tsdSyncFromTrip(currentDate, before, selected, selected.filter(x => !had.has(x))); }
    catch (e) { console.warn('tsdSyncFromTrip:', e); }
  }
  const idx = trips.findIndex(t=>String(t.id)===tripId);
  if (idx>=0) {
    trips[idx].assignedTrainees = selected;
    const wasDepot = !!trips[idx].isDepotLesson;

    if (selected.length && !trips[idx].isDepotLesson) {
      const statuses = selected.map(_isTraineeInTechnicalStage);
      const allTechnical = statuses.every(Boolean);
      const anyTechnical = statuses.some(Boolean);

      if (allTechnical) {
        // Fix (2026-08-23, per Lavi): אותה מגבלה חדשה — נסיעת דיפו אחת בלבד
        // למדריך/יום (מכילה עד 6 שיעורים בפנים), לא ספירת נסיעות דיפו נפרדות.
        const existingDepot = trips.find(t => t.name === trips[idx].name && t.isDepotLesson);
        if (existingDepot) {
          showToast('⚠️ כבר קיימת נסיעת דיפו למדריך הזה היום — לא בוצעה המרה נוספת', 'warning');
        } else if (confirm('כל החניכים המשויכים בשלב תחזוקה.\nלהמיר את הנסיעה לשיעור דיפו?\n\nאישור - המרה לדיפו\nביטול - הנסיעה נשארת נסיעת קו')) { // #309
          _convertTripToDepot(trips[idx].id);
          showToast('🏭 הנסיעה הומרה לשיעור דיפו — חניך בשלב תחזוקה', 'success');
        }
      } else if (anyTechnical) {
        showToast('⚠️ החניכים המשויכים בשלבים שונים — בדוק ידנית אם נדרשת המרה לדיפו', 'warning');
      }
    }

    saveToStorage();
    renderLog();
    if (wasDepot || !trips[idx].isDepotLesson) showToast('✅ החניכים שויכו', 'success'); // #303: גם בנסיעת דיפו קיימת
  }
}

function cancelEdit(){

  editingTripId=null;
  window._originalRouteHash=undefined;
  const _rcb=document.getElementById('routeChangeBox');if(_rcb)_rcb.style.display='none';

  document.getElementById('saveB').style.display='block';

  document.getElementById('editSaveB').style.display='none';

  document.getElementById('editBanner').classList.remove('visible');

  resetS();

}

function openDelayModal(tripId){

  const trip=trips.find(t=>String(t.id)===String(tripId));if(!trip)return;

  delayTripId=tripId;

  document.getElementById('delayMinutes').value=0;

  document.getElementById('delayTripInfo').innerText=`מדריך: ${trip.name} | יציאה: ${trip.startStr}`;

  const _dnEl=document.getElementById('delayNote');
  if(_dnEl)_dnEl.value=trip.delayNote||'';
  const noteEl=document.getElementById('delayNote');
  if(noteEl)noteEl.value=trip.delayNote||'';
  previewDelay();document.getElementById('delayModal').classList.add('open');

}

function previewDelay(){

  const mins=parseInt(document.getElementById('delayMinutes').value)||0;

  const trip=trips.find(t=>String(t.id)===String(delayTripId));

  if(!trip||!trip.timeline.length)return;

  const origEnd=trip.timeline[trip.timeline.length-1].endMin||0;

  document.getElementById('delayPreview').innerHTML=

    `<b>סיום מקורי:</b> ${toHHMM(origEnd)} → <b>סיום חדש:</b> ${toHHMM(origEnd+mins)}<br>

     <b>נסיעה הבאה:</b> ${toHHMM(origEnd+75)} → <b>${toHHMM(origEnd+mins+75)}</b>`;

}

function applyDelay(){
  const mins=parseInt(document.getElementById('delayMinutes').value)||0;
  const note=(document.getElementById('delayNote')?.value||'').trim();
  trips=trips.map(t=>{
    if(t.id!==delayTripId)return t;
    const tl=t.timeline.map(s=>({...s,startMin:(s.startMin||0)+mins,endMin:(s.endMin||0)+mins}));
    const delayNote=note||(t.delayNote||'');
    return{...t,timeline:tl,startStr:toHHMM((t.timeline[0].startMin||0)+mins),delayMin:(t.delayMin||0)+mins,delayNote};
  });
  saveToStorage();renderLog();closeModal();
}

function closeModal(){document.getElementById('delayModal').classList.remove('open');delayTripId=null;}

async function delTrip(id){

  const trip=trips.find(t=>String(t.id)===String(id));

  if(!trip){showToast('נסיעה לא נמצאה','warning');return;}

  // Instructors can only delete their OWN trips, and only if still in the future
  if(currentRole==='instructor'){

    if(trip.name!==currentUserName){showToast('⛔ אינך רשאי למחוק נסיעה של מדריך אחר','warning');return;}

    const now=new Date().getHours()*60+new Date().getMinutes();

    const tripEnd=timeToMin(trip.startStr||'00:00')+(trip.route||[]).reduce((a,r)=>a+(r.t||0),0);

    if(tripEnd<now){showToast('⛔ לא ניתן למחוק נסיעה שהסתיימה','warning');return;}

  }

  if(!confirm('למחוק נסיעה זו?'))return;
  const _delName=trips.find(t=>String(t.id)===String(id))?.name||'?';
  window._pendingTripDeletes.add(String(id));
  trips=trips.filter(t=>String(t.id)!==String(id));

  // Save to Firebase synchronously so instructor sync listener gets deletion immediately
  try{await saveToStorage();}catch(e){}

  renderLog();

  // Also update instructor timeline immediately
  try{if(currentRole==='instructor'&&typeof renderInstrView==='function')renderInstrView();}catch(e){}
  try{if(typeof renderGanttInto==='function'){renderGanttInto('ganttGrid');renderGanttInto('ganttGridInstr');}}catch(e){}

  if(typeof val==='function')val();

  showToast('🗑️ נסיעה נמחקה','success');

}

function openClearModal(){document.getElementById('confirmClearModal').classList.add('open');}

function closeClearModal(){document.getElementById('confirmClearModal').classList.remove('open');}

async function resetAll(){
  openRangeResetModal('all');
}

async function resetTripsOnly(){
  openRangeResetModal('trips');
}

async function resetFirebaseHistory(){
  // Fix #105 (additional finding, caught during the post-fix sweep for this same bug
  // class): this admin "נקה היסטוריה" button had NO demo-mode guard at all -- clicking
  // it while demo mode was active would permanently delete the REAL Firebase history/
  // node. Per Lavi's explicit instruction, demo mode must never be able to delete real
  // data, so this action is simply blocked while demo mode is active.
  if(_isDemoMode()){showToast('פעולה זו חסומה במצב דמו כדי להגן על נתוני האמת','warning');return;}
  if(!confirm('מחיקת כל ההיסטוריה מהשרת (Firebase history/).\nהדשבורד החודשי יוצג ריק.\n\nלהמשיך?'))return;
  if(!window._fbDb){showToast('אין חיבור ל-Firebase','warning');return;}
  showToast('🔄 מוחק היסטוריה מהשרת...','info');
  try{
    await _fbRef(_db,'history').remove();
    try{if(window._clearMonthCache)window._clearMonthCache();}catch(e){}
    const tbody=document.getElementById('monthlyInstrBody');
    if(tbody)tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#aaa;padding:20px;">אין נתוני נסיעות לחודש זה בהיסטוריה</td></tr>';
    const kpi=document.getElementById('monthlyKPIs');
    if(kpi)kpi.innerHTML='';
    showToast('✅ ההיסטוריה נמחקה בהצלחה','success');
  }catch(e){showToast('שגיאה: '+e.message,'warning');}
}

function confirmClearAll(){trips.forEach(t=>window._pendingTripDeletes.add(String(t.id)));trips=[];closeClearModal();saveToStorage();renderLog();renderCalendar();}

// ═══════════════════════════════════════════════════════════

// POINT 3: AUTO-CREATE SCHEDULE ENTRY FROM TRIP

// ═══════════════════════════════════════════════════════════

async function autoCreateScheduleEntryFromTrip(trip){

  if(!window._fbDb) return;

  const date = currentDate;

  const yearMonth = date.substring(0,7);

  const path = `schedule/${yearMonth}/${date}`;

  try{

    const snap = await _fbGet(_fbRef(_db, path));

    let entries = snap.exists() ? Object.values(snap.val()) : [];

    // If already has entry for this instructor, skip

    if(entries.some(e => e.name === trip.name)) return;

    const entry = {

      id: 'trip_'+Date.now(),

      name: trip.name,

      shift: 'custom',

      task: 'training',

      startTime: trip.startStr,

      endTime: toHHMM(trip.timeline[trip.timeline.length-1].endMin),

      note: 'נוצר אוטומטית מנסיעה',

      status: 'approved',

      submittedBy: 'system',

      createdAt: Date.now()

    };

    await _fbSet(_fbRef(_db, path+'/'+entry.id), entry);

    renderCalendar();

  }catch(e){}

}

// ═══════════════════════════════════════════════════════════

// INSTRUCTOR MANAGEMENT MODAL

// ═══════════════════════════════════════════════════════════

async function openInstrModal(){

  document.getElementById('instrModal').classList.add('open');

  await renderInstrList();

}

function closeInstrModal(){document.getElementById('instrModal').classList.remove('open');}

async function renderInstrList(){

  const listEl=document.getElementById('instrList');

  if(!window._fbDb){listEl.innerHTML='<div style="padding:14px;font-size:13px;color:#aaa;text-align:center;">Firebase לא זמין</div>';return;}

  try{

    const snap=await _fbGet(_fbRef(_db,instrPath()));

    if(!snap.exists()||!Object.keys(snap.val()).length){

      listEl.innerHTML='<div style="padding:14px;font-size:13px;color:#aaa;text-align:center;">אין מדריכים שמורים</div>';

      return;

    }

    const names=snap.val();

    listEl.innerHTML=Object.entries(names).map(([key,name])=>

      `<div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:0.5px solid #f0f0f0;">

        <span style="font-size:14px;">${_esc(name)}</span>

        <div style="display:flex;gap:4px;">

        <button class="instr-rename-btn" data-key="${key}" data-name="${_esc(name)}" title="שינוי שם" style="background:none;border:1px solid #ccc;border-radius:50%;width:24px;height:24px;padding:0;cursor:pointer;font-size:12px;line-height:1;color:#888;display:flex;align-items:center;justify-content:center;margin:0;transition:.15s;"

          onmouseover="this.style.borderColor='var(--secondary)';this.style.color='var(--secondary)'"

          onmouseout="this.style.borderColor='#ccc';this.style.color='#888'">✏️</button>

        <button onclick="removeInstructor('${key}')" style="background:none;border:1px solid #ccc;border-radius:50%;width:24px;height:24px;padding:0;cursor:pointer;font-size:14px;line-height:1;color:#888;display:flex;align-items:center;justify-content:center;margin:0;transition:.15s;"

          onmouseover="this.style.borderColor='var(--danger)';this.style.color='var(--danger)'"

          onmouseout="this.style.borderColor='#ccc';this.style.color='#888'">×</button>

        </div>

      </div>`

    ).join('');

    // Fix #72: delegated click handler for the rename (✏️) button — reads name via dataset
    // instead of string-interpolating it into an inline onclick, so names with quotes/apostrophes
    // can't break the generated HTML.
    listEl.onclick=(e)=>{
      const btn=e.target.closest('.instr-rename-btn');
      if(btn) renameInstructorPrompt(btn.dataset.key, btn.dataset.name);
    };

  }catch(e){listEl.innerHTML='<div style="padding:14px;font-size:13px;color:var(--danger);">שגיאה בטעינה</div>';}

}

async function removeInstructor(key){

  // Find name by key in _instrNames (key may be index or name itself)
  const name=_instrNames[key]||key;

  _instrNames=_instrNames.filter(n=>n!==name);

  try{localStorage.setItem('v100_instructors',JSON.stringify(_instrNames));}catch(e){}

  populateAllInstrSelects();

  if(typeof renderInstrList==='function')renderInstrList();

  if(!window._fbDb)return;

  try{

    await _fbRef(_db,instrPath()+'/'+key).remove();

  }catch(e){}

}

// ═══════════════════════════════════════════════════════════
// Fix #72: rename an instructor everywhere their name is stored as plain text.
// Instructor identity in this app is just the name string (no stable ID) — so a rename is
// inherently a find-and-replace across every place that string was ever written. Covers, in
// one pass: the instructor roster + hidden-from-scheduling flag, schedule assignments (every
// month), trips (every date), task/day reports (every date), trainee lesson history in
// courses_v20 (separate 'trainee' Firebase app), and notes (specific-visibility lists +
// personal-note authorship). Every write uses a scoped multi-path .update() with exact keys —
// never a full-tree .set() — so it can't clobber unrelated concurrent changes (the exact
// clobber bug fixed in #64/#67/#68 for courses_v20; the same discipline applies here).
// Deliberately NOT migrated: instrStatuses (today's live on-trip/returned status) — that's
// transient same-day state that resets every day, not worth the added risk/complexity.
// ═══════════════════════════════════════════════════════════

async function renameInstructorPrompt(oldKey, oldName){
  const input=prompt('שם חדש למדריך:',oldName);
  if(input===null)return;
  const newName=input.trim();
  if(!newName){showToast('יש להזין שם','warning');return;}
  if(newName===oldName)return;
  if(_instrNames.includes(newName)){showToast('כבר קיים מדריך בשם הזה','warning');return;}
  if(!confirm(`לשנות את השם "${oldName}" ל-"${newName}"?\n\nהפעולה תעדכן את כל השיבוצים, הנסיעות, דיווחי המשימות, היסטוריית החניכים והפתקים הקיימים של ${oldName} — הם יישארו מקושרים, רק תחת השם החדש. זה יכול לקחת כמה שניות.\n\nמומלץ לביצוע כשאין מדריכים/מנהלים אחרים פעילים במערכת במקביל.`))return;
  showToast('🔄 מעדכן שם מדריך במערכת...','info');
  try{
    const result=await renameInstructorEverywhere(oldName,newName,oldKey);
    showToast(`✅ השם עודכן ל-"${newName}" — עודכנו ${result.sched} שיבוצים, ${result.trips} נסיעות, ${result.reports} דיווחי משימות, ${result.lessons} רשומות חניכים, ${result.notes} פתקים, ${result.traineeSched||0} שיבוצי חניכים`,'success');
  }catch(e){
    console.error('renameInstructorEverywhere failed:',e);
    showToast('❌ שגיאה בעדכון השם — '+(e&&e.message||e),'error');
  }
  if(typeof renderInstrList==='function')renderInstrList();
}

async function renameInstructorEverywhere(oldName,newName,oldKey){
  const counts={sched:0,trips:0,reports:0,lessons:0,notes:0};
  const isDemo=(typeof _isDemoMode==='function'&&_isDemoMode());

  // 1. Instructor roster + hidden-from-scheduling flag
  _instrNames=_instrNames.filter(n=>n!==oldName);
  if(!_instrNames.includes(newName))_instrNames.push(newName);
  _instrNames.sort();
  try{localStorage.setItem('v100_instructors',JSON.stringify(_instrNames));}catch(e){}
  if(window._fbDb&&!isDemo){
    try{
      const newKey='instr_'+btoa(unescape(encodeURIComponent(newName))).replace(/[^a-zA-Z0-9]/g,'');
      const rosterUpdates={};
      rosterUpdates['instructors/'+newKey]=newName;
      if(oldKey)rosterUpdates['instructors/'+oldKey]=null;
      if(_hiddenInstrs&&_hiddenInstrs.has(_msgKey(oldName))){
        rosterUpdates['settings/hiddenInstrs/'+_msgKey(oldName)]=null;
        rosterUpdates['settings/hiddenInstrs/'+_msgKey(newName)]=true;
        _hiddenInstrs.delete(_msgKey(oldName));
        _hiddenInstrs.add(_msgKey(newName));
        try{localStorage.setItem('v100_hiddenInstrs',JSON.stringify([..._hiddenInstrs]));}catch(e){}
      }
      await _db.ref().update(rosterUpdates);
    }catch(e){console.warn('renameInstructor roster update failed:',e);}
  }
  populateAllInstrSelects();
  try{_bus.emit(EV_INSTRS);}catch(e){}

  if(isDemo||!window._fbDb)return counts;

  // 2. Schedule assignments — schedule/{YYYY-MM}/{date}/{entryId}.name — every month at once
  try{
    const snap=await _fbGet(_fbRef(_db,'schedule'));
    if(snap.exists()){
      const updates={};
      Object.entries(snap.val()||{}).forEach(([ym,days])=>{
        Object.entries(days||{}).forEach(([date,entries])=>{
          Object.entries(entries||{}).forEach(([entryId,entry])=>{
            if(entry&&entry.name===oldName){
              updates[`schedule/${ym}/${date}/${entryId}/name`]=newName;
              counts.sched++;
            }
          });
        });
      });
      if(Object.keys(updates).length)await _db.ref().update(updates);
    }
  }catch(e){console.warn('renameInstructor schedule scan failed:',e);}

  // 3. Trips — trips/{date}/{tripId}.name
  try{
    const snap=await _fbGet(_fbRef(_db,'trips'));
    if(snap.exists()){
      const updates={};
      Object.entries(snap.val()||{}).forEach(([date,dayTrips])=>{
        Object.entries(dayTrips||{}).forEach(([tripId,trip])=>{
          if(trip&&trip.name===oldName){
            updates[`trips/${date}/${tripId}/name`]=newName;
            counts.trips++;
          }
        });
      });
      if(Object.keys(updates).length)await _db.ref().update(updates);
    }
  }catch(e){console.warn('renameInstructor trips scan failed:',e);}

  // 4. Task/day reports — taskReports/{date}/{entryId}.instructorName
  try{
    const snap=await _fbGet(_fbRef(_db,'taskReports'));
    if(snap.exists()){
      const updates={};
      Object.entries(snap.val()||{}).forEach(([date,dayReports])=>{
        Object.entries(dayReports||{}).forEach(([rid,r])=>{
          if(r&&r.instructorName===oldName){
            updates[`taskReports/${date}/${rid}/instructorName`]=newName;
            counts.reports++;
          }
        });
      });
      if(Object.keys(updates).length)await _db.ref().update(updates);
    }
  }catch(e){console.warn('renameInstructor taskReports scan failed:',e);}

  // 5. Notes — notes/{YYYY-MM}/{noteId} — specific-visibility lists + personal-note authorship
  try{
    const snap=await _fbGet(_fbRef(_db,'notes'));
    if(snap.exists()){
      const updates={};
      Object.entries(snap.val()||{}).forEach(([ym,monthNotes])=>{
        Object.entries(monthNotes||{}).forEach(([nid,n])=>{
          if(!n)return;
          if(Array.isArray(n.specificInstrs)&&n.specificInstrs.includes(oldName)){
            updates[`notes/${ym}/${nid}/specificInstrs`]=n.specificInstrs.map(x=>x===oldName?newName:x);
            counts.notes++;
          }
          if(n.authorName===oldName){
            updates[`notes/${ym}/${nid}/authorName`]=newName;
            counts.notes++;
          }
        });
      });
      if(Object.keys(updates).length)await _db.ref().update(updates);
    }
  }catch(e){console.warn('renameInstructor notes scan failed:',e);}

  // 6. Trainee lesson history — separate 'trainee' Firebase app:
  //    courses_v20/{courseId}/trainees/{traineeId}/lessons[].ins
  try{
    if(typeof TraineeSystem!=='undefined'){
      if(!TraineeSystem.coursesRef)TraineeSystem.initFirebase();
      const snap=await TraineeSystem.coursesRef.once('value');
      if(snap.exists()){
        const updates={};
        Object.entries(snap.val()||{}).forEach(([cid,course])=>{
          Object.entries((course&&course.trainees)||{}).forEach(([tid,trainee])=>{
            const lessonsRaw=trainee&&trainee.lessons;
            if(!lessonsRaw)return;
            const entries=Array.isArray(lessonsRaw)?lessonsRaw.map((l,i)=>[i,l]):Object.entries(lessonsRaw);
            entries.forEach(([idx,lesson])=>{
              if(!lesson)return;
              // 2026-09-14, לפי בקשת לביא: השדה שבאמת נשמר על כל שיעור הוא
              // .ins (ר' addLessonFromExternal/saveLesson) — הבדיקה כאן בדקה
              // שם שדה שגוי (.instructor) מאז ומעולם, ולכן שינוי שם מדריך
              // מעולם לא התעדכן בפועל בתיקי חניכים (קוד מת, לא רגרסיה).
              // .instructor נשאר כגיבוי — הגנתי בלבד, למקרה של רשומת legacy
              // חריגה שכן משתמשת בשם הישן (ר' גם הגיבוי הזהה ב-_lbCollectAllLessons).
              if(lesson.ins===oldName){
                updates[`courses_v20/${cid}/trainees/${tid}/lessons/${idx}/ins`]=newName;
                counts.lessons++;
              }
              if(lesson.instructor===oldName){
                updates[`courses_v20/${cid}/trainees/${tid}/lessons/${idx}/instructor`]=newName;
                counts.lessons++;
              }
            });
          });
        });
        if(Object.keys(updates).length)await TraineeSystem.db.ref().update(updates);
      }
    }
  }catch(e){console.warn('renameInstructor trainee lessons scan failed:',e);}

  // 7. Trainee scheduling (#301) — traineeSched/
  try{
    if(typeof tsRenameInstructor==='function')counts.traineeSched=await tsRenameInstructor(oldName,newName);
  }catch(e){console.warn('renameInstructor traineeSched failed:',e);}

  return counts;
}

// ═══════════════════════════════════════════════════════════

// RENDER LOG

// ═══════════════════════════════════════════════════════════

