// ══ Unified shift color-coding: morning=yellow, evening=blue, night(overnight)=green, other(flex/vacation)=grey ══
function _isFlexShift(key){return /חופש|גמיש/.test((typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[key])||key||'');}
function _shiftStartOf(key){return key==='custom'?null:(SHIFT_HOURS[key]?.s||null);}
function _shiftEndOf(key){return key==='custom'?null:(SHIFT_HOURS[key]?.e||null);}
function _shiftCategory(key){
  if(_isFlexShift(key))return 'other';
  const s=_shiftStartOf(key), e=_shiftEndOf(key);
  if(!s||!e)return 'other';
  const sh=parseInt(s.split(':')[0],10), eh=parseInt(e.split(':')[0],10);
  if(eh<sh)return 'night'; // wraps past midnight — ends "after midnight"
  if(eh>=18)return 'evening';
  return 'morning';
}
const SHIFT_CATEGORY_STYLE={
  morning:{bg:'#fff8dd',border:'#e8c94a',text:'#8a6d0a'},
  evening:{bg:'#eaf0fb',border:'#a9c2ea',text:'#2c4f8a'},
  night:{bg:'#e3f5e8',border:'#7fc99a',text:'#1e7a45'},
  other:{bg:'#f2f2f2',border:'#cfcfcf',text:'#666'}
};
const SHIFT_CATEGORY_STYLE_DARK={
  morning:{bg:'#4a3f18',border:'#e8c94a',text:'#f3dd8f'},
  evening:{bg:'#20304c',border:'#6a8bc2',text:'#bcd2f5'},
  night:{bg:'#193a28',border:'#5fae7a',text:'#a8e0bc'},
  other:{bg:'#333338',border:'#5a5a62',text:'#c8c8ce'}
};
function _catStyleMap(){return document.body.classList.contains('dark-mode')?SHIFT_CATEGORY_STYLE_DARK:SHIFT_CATEGORY_STYLE;}
function _shiftColorStyle(key){return _catStyleMap()[_shiftCategory(key)];}
// Entry-level variant: same categorization, but for a schedule ENTRY object (handles shift==='custom',
// whose actual hours live on the entry itself — e.startTime/e.endTime — not on a shared SHIFT_HOURS key).
function _entryShiftCategory(entry){
  if(!entry)return 'other';
  if(entry.shift!=='custom')return _shiftCategory(entry.shift);
  if(_isFlexShift(entry.shift))return 'other';
  const s=entry.startTime, e=entry.endTime;
  if(!s||!e)return 'other';
  const sh=parseInt(s.split(':')[0],10), eh=parseInt(e.split(':')[0],10);
  if(eh<sh)return 'night';
  if(eh>=18)return 'evening';
  return 'morning';
}
function _entryShiftColorStyle(entry){return _catStyleMap()[_entryShiftCategory(entry)];}
function _colorShiftSelect(sel){
  if(!sel)return;
  const val=sel.value;
  if(!val||val==='none'){sel.style.background='';sel.style.borderColor='';sel.style.color='';return;}
  let cat;
  if(val==='custom'){
    const s=sel.dataset.customStart||sel.dataset.start||'07:00';
    const e=sel.dataset.customEnd||sel.dataset.end||'15:30';
    const sh=parseInt(s.split(':')[0],10), eh=parseInt(e.split(':')[0],10);
    cat=(eh<sh)?'night':(eh>=18?'evening':'morning');
  } else {
    cat=_shiftCategory(val);
  }
  const st=SHIFT_CATEGORY_STYLE[cat];
  sel.style.background=st.bg;sel.style.borderColor=st.border;sel.style.color=st.text;
}

let taskDefs=[

  {id:'training',  icon:'🚇',label:'הדרכה',         color:'#2980b9',isTrip:true, trainees:'',message:''},

  {id:'orbus',     icon:'🚌',label:'קורס מעשי אורבוס',color:'#16a085',isTrip:true, trainees:'',message:'',durationHours:7,mentorHidden:true},

  {id:'maintenance',icon:'🔧',label:'אחזקה',         color:'#7f8c8d',isTrip:false,trainees:'',message:''},

  {id:'drivers',  icon:'🚌',label:'הדרכת נהגים',    color:'#27ae60',isTrip:false,trainees:'',message:''},

  {id:'passengers',icon:'👥',label:'הדרכת נוסעים',  color:'#8e44ad',isTrip:false,trainees:'',message:''},

  {id:'rest',     icon:'💤',label:'מנוחה',           color:'#95a5a6',isTrip:false,trainees:'',message:''},

  {id:'other',    icon:'📋',label:'אחר',             color:'#e67e22',isTrip:false,trainees:'',message:''},

];

const HE_DAYS=['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳'];

let schedYear=new Date().getFullYear();

let schedMonth=new Date().getMonth();

let _calViewMode='month'; // 'month' | 'week'

// Fix #74: instructor's own schedule calendar — toggle between "just me" (default, unchanged
// behavior) and "team view" (see every instructor's assignments, like the admin board).
let _instrTeamView=false;
function setInstrTeamView(isTeam){
  _instrTeamView=!!isTeam;
  const wrap=document.getElementById('teamViewToggleInstr');
  if(wrap){
    wrap.querySelectorAll('button').forEach(b=>b.classList.toggle('active', (b.dataset.mode==='team')===_instrTeamView));
  }
  const titleEl=document.getElementById('instrSchedTitle');
  if(titleEl)titleEl.textContent=_instrTeamView?'🗓️ שיבוצי הצוות':'🗓️ השיבוצים שלי';
  try{renderCalendar();}catch(e){}
}

let _weekAnchorDate=null; // date string (YYYY-MM-DD) inside the currently-shown week

let schedData={};
let _schedSyncQueryRef=null; // 2026-09-07: עוקב אחרי אובייקט ה-query הפעיל, כדי ש-.off() יתנתק מהאובייקט הנכון (לא מ-ref גולמי שונה) — ר' startSchedSync

let schedEditId=null;

let schedEditDate=null;

let _schedTableMode='instructor'; // 'instructor' | 'mentor' — matches data-sched-role values

function setSchedTableMode(mode){
  _schedTableMode=mode;
  const btnInstr=document.getElementById('schedModeInstrBtn');
  const btnMentor=document.getElementById('schedModeMentorBtn');
  if(btnInstr && btnMentor){
    if(mode==='instructor'){
      btnInstr.style.background='var(--secondary)';
      btnInstr.style.color='white';
      btnInstr.style.borderColor='var(--secondary)';
      btnMentor.style.background='white';
      btnMentor.style.color='#8e44ad';
      btnMentor.style.borderColor='#8e44ad';
    } else {
      btnInstr.style.background='white';
      btnInstr.style.color='var(--secondary)';
      btnInstr.style.borderColor='var(--secondary)';
      btnMentor.style.background='#8e44ad';
      btnMentor.style.color='white';
      btnMentor.style.borderColor='#8e44ad';
    }
  }

  const header=document.getElementById('schedTableNameHeader');
  if(header) header.textContent = (mode==='mentor')?'שם חונך':'שם מדריך';

  const addBtn=document.getElementById('schedAddCustomBtn');
  if(addBtn) addBtn.textContent = (mode==='mentor')?'+ הוסף חונך (שם חופשי)':'+ הוסף מדריך (שם חופשי)';

  // Re-render the table to show the correct list for the selected mode
  if(_schedModalActiveDate){
    renderSchedAssignTable(_schedModalActiveDate);
  } else {
    const rows = document.querySelectorAll('#schedAssignBody .sched-assign-row');
    rows.forEach(row => {
      const role = row.dataset.schedRole || 'instructor';
      row.style.display = (role === mode) ? '' : 'none';
    });
  }
}

// Returns the Firebase path for a specific date (not the viewed month)
function schedPathForDate(dateISO){

  const ym=dateISO?dateISO.slice(0,7):`${schedYear}-${String(schedMonth+1).padStart(2,'0')}`;

  return `schedule/${ym}`;

}

// Schedule stored per-date, not per-month — so data never disappears when navigating months
const schedPath=()=>`schedule`; // flat path; individual dates are sub-keys

// ── localStorage helpers for schedule data ──────────────

function lsSaveSched(){

  try{

    const existing=JSON.parse(localStorage.getItem('v100_sched_all')||'{}');

    Object.assign(existing,schedData);

    localStorage.setItem('v100_sched_all',JSON.stringify(existing));
    _bus.emit(EV_SCHED);

  }catch(e){}

}

function lsLoadSched(){
  try{
    const _tmp={};
    const all=JSON.parse(localStorage.getItem('v100_sched_all')||'{}');
    Object.assign(_tmp,all);
    Object.keys(localStorage).filter(k=>k.startsWith('v100_sched_')&&k!=='v100_sched_all').forEach(k=>{
      try{const d=JSON.parse(localStorage.getItem(k)||'{}');Object.assign(_tmp,d);}catch(ex){}
    });
    schedData=_tmp; // atomic swap
  }catch(e){}
  renderCalendar();
}

// ─────────────────────────────────────────────────────────

// 2026-09-07, לפי בקשת לביא: תיקון-שורש לתופעת "שיבוץ חלקי מוצג ואז מתקן את
// עצמו אחרי כמה רענונים" — ה-listener על 'schedule' משך את *כל* ההיסטוריה
// (מאז ומעולם) בכל טעינת דף/ניווט חודש, ובעץ גדול זה יכול היה להגיע חלקי/
// באיטיות. מוגבל עכשיו לחלון של 3 חודשים אחורה + 2 קדימה, ממורכז סביב החודש
// שנצפה כרגע בלוח השנה (schedYear/schedMonth) — רחב בהרבה מהצורך המתועד
// הרחב ביותר שנמצא באודיט (פאנל אישורי שיבוץ, "-2/+1 חודשים"), כך שלא נדרש
// שינוי בשום צרכן אחר. \uf8ff בקצה העליון = טווח-לפי-prefix תקני ב-Firebase,
// כדי לא לחתוך בטעות נתוני legacy שטוחים (schedule/{date}/... ולא
// schedule/{YYYY-MM}/{date}/...) בסוף החודש העליון בטווח.
function _schedRangeKeys(centerYear, centerMonth){
  const y = (typeof centerYear === 'number') ? centerYear : schedYear;
  const m = (typeof centerMonth === 'number') ? centerMonth : schedMonth;
  const ymKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
  const startKey = ymKey(new Date(y, m-3, 1));
  const endKey   = ymKey(new Date(y, m+2, 1));
  return { startKey, endKey };
}

// #206: a legacy flat schedule/{date} node can still coexist with the current nested
// schedule/{YYYY-MM}/{date} node for the same date (old data pre-migration, or a stale
// cached tab that saved via the old flat path) — the merge above would then show the
// same real assignment twice. Collapse by id first; if two entries share no id but are
// otherwise identical (same name/shift/task/times — the visible symptom), keep one,
// preferring an 'approved' copy over a 'pending' one.
function _dedupeSchedData(sched){
  Object.keys(sched).forEach(date=>{
    const arr=sched[date];
    if(!Array.isArray(arr)||arr.length<2)return;
    const byId=new Map();
    arr.forEach(e=>{ if(e&&e.id!=null) byId.set(e.id,e); else if(e) byId.set(Symbol(),e); });
    const seen=new Map();
    const out=[];
    byId.forEach(e=>{
      const key=[e.name,e.shift,e.task,e.startTime||'',e.endTime||''].join('|');
      const prev=seen.get(key);
      if(!prev){ seen.set(key,e); out.push(e); return; }
      if(prev.status!=='approved'&&e.status==='approved'){
        const idx=out.indexOf(prev); if(idx>=0) out[idx]=e;
        seen.set(key,e);
      }
    });
    sched[date]=out;
  });
  return sched;
}

function startSchedSync(){
  try{startNotesSync();}catch(e){}
  setTimeout(()=>{try{checkCoverageAlerts();}catch(e){}},2000);

  // In demo mode: always use localStorage schedule data
  if(_isDemoMode()||!window._fbDb){lsLoadSched();return;}

  // 2026-09-07: ניתוק ה-listener הקודם לפני הרשמה מחדש — היה חסר לגמרי, כך
  // שכל קריאה חוזרת ל-startSchedSync (כל ניווט חודש בלוח השנה!) הוסיפה עוד
  // listener על אותו נתיב בלי להסיר את הקודם — עומס מצטבר לאורך הסשן.
  try{ if(_schedSyncQueryRef) _schedSyncQueryRef.off('value'); }catch(e){}

  try{
    const {startKey,endKey} = _schedRangeKeys();
    _schedSyncQueryRef = _fbRef(_db,'schedule').orderByKey().startAt(startKey).endAt(endKey+'\uf8ff');
    _schedSyncQueryRef.on('value',snap=>{
      try{
        const _newSched={};
        if(snap.exists()){
          const val=snap.val();
          Object.entries(val).forEach(([key,val2])=>{
            if(!val2||typeof val2!=='object')return;
            if(/^\d{4}-\d{2}-\d{2}$/.test(key)){
              _newSched[key]=Object.values(val2).filter(e=>e&&typeof e==='object');
            } else {
              Object.entries(val2).forEach(([date,entries])=>{
                if(!entries||typeof entries!=='object')return;
                if(!_newSched[date])_newSched[date]=[];
                const newEntries=Object.values(entries).filter(e=>e&&typeof e==='object');
                _newSched[date].push(...newEntries);
              });
            }
          });
        }
        schedData=_dedupeSchedData(_newSched); // atomic swap — calendar never sees half-written state
        renderCalendar();
        try{if(currentRole==='instructor')setTimeout(renderTodayTasks,100);}catch(e){}
        try{if(typeof _daySummaryOpen!=='undefined'&&_daySummaryOpen)renderDaySummary();}catch(e2){}
      }catch(e){console.warn('schedSync handler:',e);}
    });
  }catch(e){showToast('שגיאת סנכרון לוח שיבוצים — נסה לרענן','warning');console.error('startSchedSync:',e);}

}


// ══ Recurring task tracking (last-assigned date per instructor per task) ══
let _recurringLastDate={}; // {name: {taskId: 'YYYY-MM-DD'}}
function _rtKey(name){return btoa(unescape(encodeURIComponent(name))).replace(/[^a-zA-Z0-9]/g,'');}
async function _updateRecurringTaskTracking(date,entry){
  try{
    const tDef=(typeof taskDefs!=='undefined'?taskDefs:[]).find(t=>t.id===entry.task);
    if(!tDef||!tDef.recurring||!entry.name)return;
    if(!_recurringLastDate[entry.name])_recurringLastDate[entry.name]={};
    const prev=_recurringLastDate[entry.name][entry.task];
    if(prev&&prev>=date)return; // only track the most recent occurrence
    _recurringLastDate[entry.name][entry.task]=date;
    try{localStorage.setItem('v100_recurringLastDate',JSON.stringify(_recurringLastDate));}catch(e){}
    if(window._fbDb){
      try{await _fbSet(_fbRef(_db,'recurringTracking/'+entry.task+'/'+_rtKey(entry.name)),{name:entry.name,date});}catch(e){}
    }
  }catch(e){console.warn('_updateRecurringTaskTracking:',e);}
}
async function _loadRecurringTaskTracking(){
  _recurringLastDate={};
  try{
    const raw=localStorage.getItem('v100_recurringLastDate');
    if(raw)_recurringLastDate=JSON.parse(raw);
  }catch(e){_recurringLastDate={};}
  if(!window._fbDb)return;
  try{
    const snap=await _fbGet(_fbRef(_db,'recurringTracking'));
    if(snap.exists()){
      const all=snap.val();
      Object.keys(all).forEach(taskId=>{
        Object.values(all[taskId]||{}).forEach(v=>{
          if(!v||!v.name||!v.date)return;
          if(!_recurringLastDate[v.name])_recurringLastDate[v.name]={};
          const prev=_recurringLastDate[v.name][taskId];
          if(!prev||v.date>prev)_recurringLastDate[v.name][taskId]=v.date;
        });
      });
      try{localStorage.setItem('v100_recurringLastDate',JSON.stringify(_recurringLastDate));}catch(e){}
    }
  }catch(e){console.warn('_loadRecurringTaskTracking:',e);}
}
// Compute overdue/soon-due recurring-task warnings for one instructor (or all, if name omitted)
function _getRecurringTaskWarnings(forName){
  const warnings=[];
  const today=_localDateStr(new Date());
  const names=forName?[forName]:(typeof _instrNames!=='undefined'?_instrNames:[]);
  const recurringDefs=(typeof taskDefs!=='undefined'?taskDefs:[]).filter(t=>t.recurring&&t.recurrenceDays);
  names.forEach(name=>{
    recurringDefs.forEach(tDef=>{
      const lastDate=_recurringLastDate[name]?.[tDef.id];
      if(!lastDate)return; // never assigned yet — nothing to compare against
      const daysSince=Math.floor((new Date(today+'T12:00:00')-new Date(lastDate+'T12:00:00'))/86400000);
      if(daysSince<tDef.recurrenceDays-1)return; // not due yet (warn from 1 day before the full period elapses)
      // Check today's schedule for a conflict (already has a shift, or on vacation)
      const todaysEntries=(schedData[today]||[]).filter(e=>e.name===name);
      let conflict=null;
      if(todaysEntries.some(e=>_isVacationShiftKey(e.shift))) conflict='בחופש';
      else if(todaysEntries.length) conflict='תפוס ביום זה';
      warnings.push({name,taskId:tDef.id,taskLabel:tDef.label,taskIcon:tDef.icon,daysSince,frequency:tDef.recurrenceDays,conflict});
    });
  });
  return warnings;
}
function _renderRecurringTaskWarnings(){
  const fmtRow=(w)=>{
    const conflictNote=w.conflict?` <span style="color:#e74c3c;font-weight:bold;">(${w.conflict})</span>`:'';
    return `<div style="padding:6px 10px;font-size:12.5px;">⚠️ <b>${_esc(w.name)}</b> — ${w.daysSince} ימים בלי ${_esc(w.taskIcon||'')} ${_esc(w.taskLabel)} (תדירות: כל ${w.frequency} ימים)${conflictNote}</div>`;
  };
  const adminEl=document.getElementById('recurringTaskWarnings');
  if(adminEl){
    const warnings=_getRecurringTaskWarnings();
    adminEl.innerHTML=warnings.length?`<div style="background:#fff9e6;border:1px solid #f0d98c;border-radius:8px;margin-bottom:12px;overflow:hidden;">${warnings.map(fmtRow).join('<div style="border-top:1px solid #f5e9c0;"></div>')}</div>`:'';
  }
  const instrEl=document.getElementById('recurringTaskWarningsInstr');
  if(instrEl){
    const warnings=(typeof currentUserName!=='undefined'&&currentRole!=='admin')?_getRecurringTaskWarnings(currentUserName):[];
    instrEl.innerHTML=warnings.length?`<div style="background:#fff9e6;border:1px solid #f0d98c;border-radius:8px;margin-bottom:10px;overflow:hidden;">${warnings.map(fmtRow).join('<div style="border-top:1px solid #f5e9c0;"></div>')}</div>`:'';
  }
}

// 2026-08-24, לפי בקשת לביא: התרעה בולטת (לא רק "מעקב יזום") כשמדריך לא מילא
// "סיכום יום" עבור יום שהיה משובץ בו לנסיעה. בודקת אתמול והיום-קודם (2 ימים
// אחורה) מול schedData (מי היה משובץ למשימת-נסיעה) לעומת taskReports (מי
// הגיש unified_daily). "היום" עצמו לא נבדק — המשמרת עוד לא הסתיימה בהכרח.
// 2026-08-24, לפי בקשת לביא: פונקציית עזר משותפת — "האם מדריך X היה משובץ
// למשימת נסיעה/קורס מעשי בתאריך Y" — משמשת גם להתרעת "טפסים חסרים" וגם
// לדרישת המשוב בטופס עצמו (רק אם היה משובץ לקורס מעשי אותו יום, לא לכל יום).
function _wasAssignedToTripTaskOnDate(name, dateStr){
  const dayEntries=(typeof schedData!=='undefined'?schedData[dateStr]:null)||[];
  return dayEntries.some(e=>{
    if(e.name!==name)return false;
    if(e.status!=='approved'&&e.status!=='pending')return false;
    if(typeof _isVacationShiftKey==='function'&&_isVacationShiftKey(e.shift))return false;
    const tDef=(typeof taskDefs!=='undefined')?taskDefs.find(t=>t.id===e.task):null;
    return tDef?tDef.isTrip:false;
  });
}

// 2026-09-07, לפי בקשת לביא: גרסה "טרייה" של הבדיקה למעלה — לשימוש רק בשתי
// נקודות הוולידציה הקריטיות בטופס סיכום יום (חובת "שעות הדרכה קלה" + חובת
// "משוב חניך אחד"). התגלה: schedData נטען דרך listener אחד ענק על *כל* עץ
// ה-schedule (כל ההיסטוריה מאז ומעולם) — בטעינת דף הוא יכול להגיע חלקי/באיטיות,
// ובאותו חלון זמן הבדיקה המקומית פשוט לא מוצאת את השיבוץ בכלל (לא עניין של
// "נסיעות" מסומן/לא — השורה של המדריך עדיין חסרה לגמרי ב-schedData). כאן:
// קריאה ממוקדת וחד-פעמית ישירות מ-Firebase לתאריך הספציפי בלבד (זול — יום
// אחד, לא כל ההיסטוריה), כדי שהוולידציה לא תסתמך על מצב-ביניים חלקי. נופל
// חזרה לבדיקה המקומית הרגילה אם אין חיבור Firebase (מצב דמו/אופליין).
async function _wasAssignedToTripTaskOnDateFresh(name, dateStr){
  if (typeof window._fbDb === 'undefined' || !window._fbDb || (typeof _isDemoMode === 'function' && _isDemoMode())) {
    return _wasAssignedToTripTaskOnDate(name, dateStr);
  }
  try {
    const snap = await _fbGet(_fbRef(_db, schedPathForDate(dateStr) + '/' + dateStr));
    const dayEntries = snap.exists() ? Object.values(snap.val()).filter(e => e && typeof e === 'object') : [];
    return dayEntries.some(e => {
      if (e.name !== name) return false;
      if (e.status !== 'approved' && e.status !== 'pending') return false;
      if (typeof _isVacationShiftKey === 'function' && _isVacationShiftKey(e.shift)) return false;
      const tDef = (typeof taskDefs !== 'undefined') ? taskDefs.find(t => t.id === e.task) : null;
      return tDef ? tDef.isTrip : false;
    });
  } catch(e) {
    console.warn('_wasAssignedToTripTaskOnDateFresh, falling back to local schedData:', e);
    return _wasAssignedToTripTaskOnDate(name, dateStr);
  }
}

// 2026-08-30, לפי בקשת לביא: גרסה רחבה יותר — לצורך התרעת "טופס סיכום יום
// חסר" בלבד. משבצת "נסיעה/קורס מעשי" ממשיכה להשתמש ב-_wasAssignedToTripTaskOnDate
// (חובת משוב חניך לפני שמירת הטופס — לא השתנתה, עדיין רק קורס מעשי/נסיעה).
// כאן: כל סוג משימה משובצת (לא רק נסיעה) — למעט חופש/היעדרות — נחשבת "יום
// עבודה" שדורש הגשת "סיכום יום", כדי שההתרעה תכסה גם ימי עיון/atp/משרד וכו'.
function _wasAssignedToAnyTaskOnDate(name, dateStr){
  const dayEntries=(typeof schedData!=='undefined'?schedData[dateStr]:null)||[];
  return dayEntries.some(e=>{
    if(e.name!==name)return false;
    if(e.status!=='approved'&&e.status!=='pending')return false;
    if(typeof _isVacationShiftKey==='function'&&_isVacationShiftKey(e.shift))return false;
    return !!e.task; // כל משימה משובצת בפועל (לא שורה ריקה)
  });
}

// 2026-09-01, לפי בקשת לביא: הורחב מ-2 ימים לשבוע — קבוע יחיד כדי שיהיה קל
// לכוון בעתיד. התרעה על דוח חסר תישאר מוצגת עד 7 ימים אחורה (היום עצמו
// לעולם לא נבדק/מוצג, ר' back=1 כתחילת הטווח).
const MISSING_REPORT_LOOKBACK_DAYS = 7;

function _getMissingDailyReportWarnings(forName){
  const warnings=[];
  const names=forName?[forName]:(typeof _instrNames!=='undefined'?_instrNames:[]);
  const excl=(typeof _settings!=='undefined'&&_settings&&_settings.missingReportExclusions)||{};
  for(let back=1;back<=MISSING_REPORT_LOOKBACK_DAYS;back++){
    const d=new Date(); d.setDate(d.getDate()-back);
    const dateStr=_localDateStr(d);
    names.forEach(name=>{
      if(!_wasAssignedToAnyTaskOnDate(name,dateStr))return;
      // 2026-09-01, לפי בקשת לביא: החרגה ידנית ("לא נדרש דוח" ליום הזה) — ר' _dismissMissingReportWarning
      if(excl[_msgKey(dateStr+'__'+name)])return;
      const reportKey=`${dateStr}__${name}__unified`;
      const hasReport=!!(window._taskReportsCache&&window._taskReportsCache[reportKey]);
      if(!hasReport)warnings.push({name,date:dateStr});
    });
  }
  return warnings;
}

async function _renderMissingDailyReportWarnings(){
  // Ensure recent task reports are loaded into the cache before checking.
  try{
    if(!window._taskReportsCache)window._taskReportsCache={};
    for(let back=1;back<=MISSING_REPORT_LOOKBACK_DAYS;back++){
      const d=new Date(); d.setDate(d.getDate()-back);
      const dateStr=_localDateStr(d);
      if(typeof loadTaskReportsForDate==='function')await loadTaskReportsForDate(dateStr);
    }
  }catch(e){console.warn('_renderMissingDailyReportWarnings load:',e);}

  // 2026-09-01, לפי בקשת לביא: כפתור ✕ ל"לא נדרש דוח" ליום הזה — admin בלבד
  // (מדריך עם הרשאת מעקב יכול *לראות* את ההתרעה על כל הצוות, אבל לא להשתיק
  // אותה עבור אחרים — זו החלטה של המנהל).
  const fmtRow=(w, allowDismiss)=>{
    const d=new Date(w.date+'T12:00:00');
    const dayLabel=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});
    const dismissBtn=allowDismiss?`<button onclick="try{_dismissMissingReportWarning('${_esc(w.name).replace(/'/g,"\\'")}','${w.date}');}catch(e){}" title="לא נדרש דוח ליום הזה" style="width:auto;margin-inline-start:8px;background:none;border:none;color:#c0392b;cursor:pointer;font-size:13px;padding:0 4px;">✕</button>`:'';
    return `<div style="padding:7px 12px;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:6px;"><span>🚨 <b>${_esc(w.name)}</b> לא מילא "סיכום יום" עבור ${dayLabel}</span>${dismissBtn}</div>`;
  };

  // 2026-11-29, #287, לפי בקשת לביא: (1) מנהל/מעקב צוות — שורה אחת מקופלת עם מספר
  // ההתרעות, ובפתיחה קיבוץ לפי מדריך (ימים כשבבים). (2) מדריך — קישור "לחץ להוספת
  // סיכום חסר" שפותח את הטופס על התאריך החסר; רק לשורות שלו עצמו.
  const _dayLbl=date=>new Date(date+'T12:00:00').toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});
  const _openBtn=(date,label)=>`<button onclick="try{openUnifiedReport('${date}');}catch(e){}" title="פתיחת טופס סיכום יום לתאריך הזה" style="width:auto;background:#fff;border:1.5px solid #c0392b;color:#c0392b;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;padding:3px 10px;white-space:nowrap;">${label}</button>`;
  const groupedBlock=(warnings,{title,allowDismiss,selfName,openKey})=>{
    const byName={};
    warnings.forEach(w=>{(byName[w.name]=byName[w.name]||[]).push(w);});
    const names=Object.keys(byName).sort((a,b)=>byName[b].length-byName[a].length||a.localeCompare(b,'he'));
    const rows=names.map(name=>{
      const list=byName[name].slice().sort((a,b)=>b.date.localeCompare(a.date));
      const isSelf=selfName&&name===selfName;
      const chips=list.map(w=>{
        const dis=allowDismiss?`<button onclick="try{_dismissMissingReportWarning('${_esc(w.name).replace(/'/g,"\\'")}','${w.date}');}catch(e){}" title="לא נדרש דוח ליום הזה" style="width:auto;background:none;border:none;color:#c0392b;cursor:pointer;font-size:12px;padding:0 0 0 2px;">✕</button>`:'';
        const lbl=_esc(_dayLbl(w.date));
        return isSelf
          ? `<span onclick="try{openUnifiedReport('${w.date}');}catch(e){}" title="לחץ להוספת סיכום חסר" style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:10px;background:#fff;border:1.5px solid #c0392b;color:#c0392b;font-size:12px;cursor:pointer;">📝 ${lbl}</span>`
          : `<span style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:10px;background:#fff;border:1px solid #f5b7b1;color:#7b241c;font-size:12px;">${lbl}${dis}</span>`;
      }).join(' ');
      return `<div style="padding:7px 12px;font-size:12.5px;display:flex;align-items:center;flex-wrap:wrap;gap:6px;border-top:1px solid #fadbd8;"><b>${_esc(name)}</b><span style="color:#888;">— ${list.length} ${list.length===1?'יום':'ימים'}:</span>${chips}</div>`;
    }).join('');
    const isOpen=!!(window._mdrwOpen&&window._mdrwOpen[openKey]);
    return `<details ${isOpen?'open':''} ontoggle="window._mdrwOpen=window._mdrwOpen||{};window._mdrwOpen['${openKey}']=this.open;" style="background:#fdecea;border:1.5px solid #f5b7b1;border-radius:8px;margin-bottom:12px;overflow:hidden;">
      <summary style="padding:7px 12px;font-weight:bold;color:#c0392b;font-size:12.5px;cursor:pointer;">🚨 ${title} (${warnings.length}) <span style="font-weight:normal;color:#a04a40;">· ${names.length} ${names.length===1?'מדריך':'מדריכים'} · לחץ להצגה</span></summary>
      ${rows}
    </details>`;
  };

  const adminEl=document.getElementById('missingDailyReportWarnings');
  if(adminEl){
    const warnings=_getMissingDailyReportWarnings();
    adminEl.innerHTML=warnings.length?groupedBlock(warnings,{title:'טפסי סיכום יום חסרים',allowDismiss:true,selfName:null,openKey:'admin'}):'';
  }

  // Fix (2026-08-24, per Lavi): מדריך שקיבל הרשאת "מעקב מילוי טפסים" (מוגדר
  // ע"י המנהל בהגדרות) רואה את אותה התרעה בדיוק — על כל המדריכים, לא רק על
  // עצמו — למרות שהוא לא admin. הרשאת-צפייה חריגה, מוקצית לפי בחירת המנהל.
  // 2026-09-06, לפי בקשת לביא: בנוסף — **כל** מדריך (גם בלי הרשאת המעקב) רואה
  // עכשיו את ההתרעה **על עצמו בלבד** (לא על כל הצוות). _getMissingDailyReportWarnings
  // כבר תומכת בסינון לפי שם (forName) — לא נדרש שינוי שם בפונקציה עצמה.
  const instrEl=document.getElementById('missingDailyReportWarningsInstr');
  if(instrEl){
    const canTrack=(typeof currentUserName!=='undefined'&&currentRole==='instructor'
      &&typeof _settings!=='undefined'&&Array.isArray(_settings.formTrackingInstructors)
      &&_settings.formTrackingInstructors.includes(currentUserName));
    if(canTrack){
      const warnings=_getMissingDailyReportWarnings();
      const mine=warnings.filter(w=>w.name===currentUserName);
      // הימים של המדריך עצמו — תמיד גלויים עם קישור; הצוות — מקופל ומקובץ.
      instrEl.innerHTML=(mine.length?`<div style="background:#fdecea;border:1.5px solid #f5b7b1;border-radius:8px;margin-bottom:10px;overflow:hidden;">
        <div style="padding:7px 12px;font-weight:bold;color:#c0392b;font-size:12.5px;border-bottom:1px solid #f5b7b1;">🚨 יש לך ${mine.length} טפסי "סיכום יום" חסרים</div>
        ${mine.sort((a,b)=>b.date.localeCompare(a.date)).map(w=>`<div style="padding:7px 12px;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:6px;border-top:1px solid #fadbd8;"><span>🚨 לא מילאת "סיכום יום" עבור ${_esc(_dayLbl(w.date))}</span>${_openBtn(w.date,'📝 לחץ להוספת סיכום חסר')}</div>`).join('')}
      </div>`:'')
      +(warnings.length?groupedBlock(warnings,{title:'טפסי סיכום יום חסרים — כל הצוות',allowDismiss:false,selfName:currentUserName,openKey:'team'}):'');
    } else if(typeof currentUserName!=='undefined'&&currentRole==='instructor'){
      const warnings=_getMissingDailyReportWarnings(currentUserName);
      instrEl.innerHTML=warnings.length?`<div style="background:#fdecea;border:1.5px solid #f5b7b1;border-radius:8px;margin-bottom:10px;overflow:hidden;">
        <div style="padding:7px 12px;font-weight:bold;color:#c0392b;font-size:12.5px;border-bottom:1px solid #f5b7b1;">🚨 יש לך ${warnings.length} טפסי "סיכום יום" חסרים</div>
        ${warnings.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(w=>`<div style="padding:7px 12px;font-size:12.5px;display:flex;align-items:center;justify-content:space-between;gap:6px;border-top:1px solid #fadbd8;"><span>🚨 לא מילאת "סיכום יום" עבור ${_esc(_dayLbl(w.date))}</span>${_openBtn(w.date,'📝 לחץ להוספת סיכום חסר')}</div>`).join('')}
      </div>`:'';
    } else {
      instrEl.innerHTML='';
    }
  }
}

async function saveSchedEntry(date,entry){
  _updateRecurringTaskTracking(date,entry); // fire-and-forget, cheap tracking update
  // 1. Update in-memory
  if(!schedData[date])schedData[date]=[];
  const idx=schedData[date].findIndex(e=>e.id===entry.id);
  if(idx>=0)schedData[date][idx]=entry;
  else schedData[date].push(entry);

  // 2. Persist to localStorage
  lsSaveSched();

  // Fix #105 (Part A): saveSchedEntry() (used by e.g. the daily-plan note editor)
  // had no demo-mode guard -- a note edited while testing in demo mode would write
  // straight into the real Firebase schedule/{date} node.
  if(_isDemoMode()){renderCalendar();return;}

  // 3. Save to Firebase if available
  if(!window._fbDb){renderCalendar();return;}

  try{
    const path=schedPathForDate(date)+'/'+date+'/'+entry.id;
    await _fbSet(_fbRef(_db,path),entry);
    renderCalendar();
  }catch(e){
    console.warn('saveSchedEntry Firebase:',e);
    renderCalendar();
  }
}


async function deleteSchedEntry(date,id){

  // 1. Remove from in-memory immediately
  if(schedData[date])schedData[date]=schedData[date].filter(e=>e.id!==id);

  // 2. Persist to localStorage
  lsSaveSched();

  // Fix #105 (Part A): same demo guard as saveSchedEntry() above.
  if(_isDemoMode()){renderCalendar();return;}

  if(!window._fbDb){renderCalendar();return;}

  // 3. Pause Firebase listener so deleted entry doesn't come back while modal is open
  try{if(_schedSyncQueryRef)_schedSyncQueryRef.off('value');}catch(e){}

  // 4. Delete from Firebase
  try{

    await _fbRef(_db,schedPathForDate(date)+'/'+date+'/'+id).remove();

  }catch(e){console.warn('deleteSchedEntry:',e);}

  // 5. Re-attach listener only after modal is closed (not while user is still editing)
  // Flag that we need to re-sync when modal closes
  window._schedNeedsResync = true;

}
async function updateSchedStatus(date,id,status){

  if(schedData[date]){const e=schedData[date].find(x=>x.id===id);if(e)e.status=status;}

  // Fix #105 (Part A): same demo guard as saveSchedEntry() above.
  if(_isDemoMode()){lsSaveSched();renderCalendar();return;}

  if(!window._fbDb){lsSaveSched();renderCalendar();return;}

  try{await _fbSet(_fbRef(_db,schedPathForDate(date)+'/'+date+'/'+id+'/status'),status);}catch(e){}

}

function setCalViewMode(mode){

  _calViewMode=mode;

  if(mode==='week'&&!_weekAnchorDate){
    _weekAnchorDate=(typeof currentDate!=='undefined'&&currentDate)?currentDate:_localDateStr(new Date());
  }

  document.querySelectorAll('.cal-view-toggle button').forEach(b=>{
    b.classList.toggle('active',b.dataset.mode===mode);
  });

  renderCalendar();

}

function navCal(delta){

  if(_calViewMode==='week'){
    const base=_weekAnchorDate||_localDateStr(new Date());
    const d=new Date(base+'T12:00:00');
    d.setDate(d.getDate()+delta*7);
    _weekAnchorDate=_localDateStr(d);
    // #323: כשהשבוע עובר לחודש אחר — לטעון את נתוני אותו חודש
    const diff=(d.getFullYear()-schedYear)*12+d.getMonth()-schedMonth;
    if(diff) changeSchedMonth(diff); else renderCalendar();
  } else {
    changeSchedMonth(delta);
  }

}

function changeSchedMonth(delta){

  schedMonth+=delta;

  if(schedMonth<0){schedMonth=11;schedYear--;}

  if(schedMonth>11){schedMonth=0;schedYear++;}

  schedData={};

  if(!window._fbDb){lsLoadSched();}else{startSchedSync();}

  renderCalendar();

}

function renderCalendar(){
  const _reqBtn=document.getElementById('instrSchedReqBtn');   // #311
  if(_reqBtn) _reqBtn.textContent=currentRole==='mentor'?'📅 משמרות פנויות':'📅 בקשות שיבוץ';

  // Update approval badge count
  try{updateApprovalBadge();}catch(e){}
  try{checkCoverageAlerts();}catch(e){}
  try{_renderRecurringTaskWarnings();}catch(e){}
  try{_renderMissingDailyReportWarnings();}catch(e){}

  const managerCal=document.getElementById('calGrid');

  const instrCal=document.getElementById('calGridInstr');

  const isWeek=_calViewMode==='week';

  const monthLabel=isWeek?'':new Date(schedYear,schedMonth,1).toLocaleDateString('he-IL',{month:'long',year:'numeric'});

  const weekAnchor=_weekAnchorDate||_localDateStr(new Date());

  const _waD=new Date(weekAnchor+'T12:00:00');

  const weekStart=new Date(_waD);weekStart.setDate(_waD.getDate()-_waD.getDay());

  const weekEnd=new Date(weekStart);weekEnd.setDate(weekStart.getDate()+6);

  const weekLabel=isWeek?`${weekStart.getDate()}.${weekStart.getMonth()+1}–${weekEnd.getDate()}.${weekEnd.getMonth()+1}.${weekEnd.getFullYear()}`:'';

  ['schedMonthLabel','schedMonthLabelInstr'].forEach(id=>{const el=document.getElementById(id);if(el)el.textContent=isWeek?weekLabel:monthLabel;});

  // #330: סימון שבוע/חודש שאינו הנוכחי (לוח המנהל)
  const _now=new Date(_localDateStr(new Date())+'T12:00:00');
  const _away=isWeek
    ?!(_now>=new Date(_localDateStr(weekStart)+'T00:00:00')&&_now<=new Date(_localDateStr(weekEnd)+'T23:59:59'))
    :(_now.getFullYear()!==schedYear||_now.getMonth()!==schedMonth);
  const _todayBtn=document.querySelector('#scheduleSection .cal-today-btn');
  if(_todayBtn){_todayBtn.textContent=_away?`⤺ חזור ל${isWeek?'שבוע':'חודש'} הנוכחי`:'היום';_todayBtn.classList.toggle('cal-away',_away);}
  document.getElementById('schedMonthLabel')?.classList.toggle('cal-away',_away);

  // Force display:grid (fixes CodePen iframe CSS inheritance issues)
  ['calHeader','calHeaderInstr','calGrid','calGridInstr'].forEach(id=>{

    const el=document.getElementById(id);

    if(el){el.style.display='grid';el.style.gridTemplateColumns='repeat(7,1fr)';el.style.gap='3px';}

  });

  const HE_DAYS_SUN_FIRST=['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳']; // Sun=א׳...Sat=ש׳

  const headerHtml=HE_DAYS_SUN_FIRST.map(d=>`<div class="cal-header">${d}</div>`).join('');

  ['calHeader','calHeaderInstr'].forEach(id=>{const el=document.getElementById(id);if(el)el.innerHTML=headerHtml;});

  const today=_localDateStr(new Date());

  const cells=[];

  if(isWeek){

    // Week view: exactly 7 days (Sun→Sat) around the anchor date — plenty of vertical room, so
    // buildCell() below is told (via weekMode) to skip the 4-entry cap and "+N עוד" truncation.
    for(let i=0;i<7;i++){
      const d=new Date(weekStart);d.setDate(weekStart.getDate()+i);
      cells.push({date:_localDateStr(d),otherMonth:false});
    }

  } else {

    const firstDay=new Date(schedYear,schedMonth,1);

    const lastDay=new Date(schedYear,schedMonth+1,0);

    // Israel: Sunday=0 is first day of week — getDay() already gives 0 for Sunday

    const startOffset=firstDay.getDay(); // 0=Sun, 1=Mon ... 6=Sat

    for(let i=0;i<startOffset;i++){

      const d=new Date(firstDay);d.setDate(d.getDate()-(startOffset-i));

      cells.push({date:_localDateStr(d),otherMonth:true});

    }

    for(let d=1;d<=lastDay.getDate();d++){

      const dt=new Date(schedYear,schedMonth,d);

      cells.push({date:_localDateStr(dt),otherMonth:false});

    }

    while(cells.length%7!==0){

      const last=new Date(cells[cells.length-1].date+'T12:00:00');

      last.setDate(last.getDate()+1);

      cells.push({date:_localDateStr(last),otherMonth:true});

    }

  }

  function buildCell(cell,forInstructor){
    const entries=schedData[cell.date]||[];
    // ── SIMPLE RULE: admin sees all; instructor/mentor sees only their own —
    // UNLESS the instructor turned on "team view" (fix #74), in which case they see everyone
    // too, same as admin, but still only inside their own calendar (calGridInstr), and clicking
    // a day still only opens THEIR OWN simple shift-request form (openSchedModal already
    // branches on role for that), so this is view-only and can't be used to edit others' shifts.
    const isAdmin = (currentRole === 'admin');
    const showAll = isAdmin || (forInstructor && _instrTeamView);
    // Fix (2026-08-24, per Lavi): בקשת שיבוץ שנדחתה לא צריכה להמשיך להופיע על
    // הלוח בכלל (לא רק את סימון ה-❌) — היא כבר לא רלוונטית.
    const filtered = (showAll ? entries : entries.filter(e=>e.name===currentUserName))
      .filter(e=>e.status!=='rejected');

    // Sort by actual shift CATEGORY (same categorization used for the color/badge) — not by the raw
    // shift key. The raw key ('custom', named variants, etc.) doesn't reliably map to morning/evening/
    // night, which is why entries used to interleave with mismatched colors.
    const _so={morning:0,evening:1,night:2,other:3};
    const _sorted=[...filtered].sort((a,b)=>(_so[_entryShiftCategory(a)]??3)-(_so[_entryShiftCategory(b)]??3));

    const cellD=new Date(cell.date+'T12:00:00');
    const _isToday=cell.date===today;
    const _isPast=cell.date<today;
    const _dayNum=cellD.getDate();

    let _entryHtml='';
    // Fix #74: in team view there can be several instructors' entries in one cell, like the
    // admin board — use the same dense name-list layout instead of the single-person pill.
    const useInstructorLayout = forInstructor && !isAdmin && !(forInstructor && _instrTeamView);
    // Sticky notes for this cell (computed early — needed to decide entry-pill layout below)
    const cellNotesEarly=cell.otherMonth?[]:_getNotesForCell(cell.date,forInstructor);
    const hasNotesEarly=cellNotesEarly.length>0;
    if(useInstructorLayout&&_sorted.length>=1){
      // Instructor: normally position entry vertically by shift category (absolute, staggered by time-of-day).
      // But when a note is ALSO present, stack everything in normal flow instead — absolute positioning plus
      // a note fighting for the same space is what caused entries/notes to overlap and hide each other.
      const topMap={morning:'22px',evening:'42%',night:'66%',other:'42%'};
      _entryHtml=_sorted.map(e=>{
        const catStyle=_entryShiftColorStyle(e);
        const col=catStyle.bg, bdr=catStyle.border;
        const ico={approved:'✅',pending:'⏳',rejected:'❌'}[e.status||'pending']||'❓';
        const cat=_entryShiftCategory(e);
        const top=topMap[cat]||'22px';
        const s=e.shift==='custom'?e.startTime:SHIFT_HOURS[e.shift]?.s;
        const en=e.shift==='custom'?e.endTime:SHIFT_HOURS[e.shift]?.e;
        const hoursLbl=(s&&en)?`${s}–${en}`:'';
        const tDefI=e.task?(taskDefs.find(td=>td.id===e.task)||{label:e.task}):null;
        const wrapStyle=(hasNotesEarly||isWeek)?'margin-bottom:3px;':`position:absolute;top:${top};left:3px;right:3px;z-index:1;`;
        return `<div style="${wrapStyle}">
          <div class="cal-entry" style="background:${col};border-right:4px solid ${bdr};font-size:11px;padding:3px 5px;border-radius:4px;font-weight:700;color:${catStyle.text};line-height:1.35;">
            <div>${_shiftName(e.shift)} ${ico}</div>
            ${hoursLbl?`<div style="font-size:10px;font-weight:600;">${hoursLbl}</div>`:''}
            ${(isWeek&&tDefI)?`<div style="font-size:10px;font-weight:500;opacity:.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${_esc(tDefI.label)}</div>`:''}
          </div>
        </div>`;
      }).join('');
    } else {
      // Manager: sorted pills with dashed separator between shift groups.
      // In week view there's a whole row's worth of vertical room per cell (only 7 cells shown,
      // not 5-6 rows), so show every entry in full — no cap, no "+N עוד".
      // 2026-12-02, #288, לפי בקשת לביא: בתצוגה חודשית כל השיבוצים נכנסים ל-DOM;
      // 4 הראשונים גלויים (קובעים את גובה השורה כמו קודם), והשאר מוסתרים ונחשפים
      // אחרי הרינדור ע"י _fitCalCellEntries — כמה שנכנס בגובה המשבצת, בלי לשנות אותו.
      let _lastCat=null;
      const _visible=_sorted;
      let _idx=0;
      _entryHtml=_visible.map(e=>{
        const cat=_entryShiftCategory(e);
        const catStyle=_entryShiftColorStyle(e);
        const col=catStyle.bg, bdr=catStyle.border;
        const ico={approved:'✅',pending:'⏳',rejected:'❌'}[e.status||'pending']||'❓';
        const sep=(_lastCat!==null&&_lastCat!==cat)?'<div style="border-top:1px dashed #dde;margin:2px 0;"></div>':'';
        _lastCat=cat;
        let extraLine='';
        if(isWeek){
          const s=e.shift==='custom'?e.startTime:SHIFT_HOURS[e.shift]?.s;
          const en=e.shift==='custom'?e.endTime:SHIFT_HOURS[e.shift]?.e;
          const hoursLbl=(s&&en)?`${s}–${en}`:'';
          const tDefM=e.task?(taskDefs.find(td=>td.id===e.task)||{label:e.task}):null;
          const bits=[hoursLbl,tDefM?_esc(tDefM.label):''].filter(Boolean).join(' · ');
          extraLine=bits?`<div style="font-size:10px;opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${bits}</div>`:'';
        }
        const _hid=(!isWeek&&_idx>=4);
        _idx++;
        return `<div class="cal-entry-wrap"${_hid?' data-cal-hidden="1" style="display:none;"':''}>`+sep+`<div class="cal-entry status-${e.status||'pending'}" style="background:${col};border-right:3px solid ${bdr};padding:2px 5px;margin:1px 0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${ico} ${e.name||''}${extraLine}</div></div>`;
      }).join('');
    }

    const moreHtml=(!isWeek&&!useInstructorLayout&&_sorted.length>4)?`<div class="cal-more">+${_sorted.length-4} עוד</div>`:'';
    // Sticky notes for this cell
    const cellNotes=cellNotesEarly;
    const _noteColors={'#fef08a':['#713f12','#ca8a04'],'#fce7f3':['#831843','#db2777'],'#dcfce7':['#14532d','#16a34a'],'#dbeafe':['#1e3a8a','#2563eb'],'#ffedd5':['#7c2d12','#ea580c'],'#f3e8ff':['#581c87','#9333ea']};
    const hasEntryPill=useInstructorLayout&&_sorted.length>=1;
    const notesHtml=cellNotes.map(n=>{
      const bg=n.color||'#fef08a';
      const [tc,bc]=_noteColors[bg]||['#444','#888'];
      const isMine=n.authorName===currentUserName&&currentUserName;
      // If there's a shift pill above AND it's using absolute positioning (i.e. no note was detected — shouldn't
      // normally happen since cellNotes is non-empty here, but kept as a safe default), pin to bottom.
      // In the normal (note-present) case above, the pill already switched to flow layout, so the note
      // just continues in flow too — truncated so a long note can't grow the cell indefinitely.
      const textStyle=hasEntryPill?'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;':'';
      return`<div class="cal-note${isMine?' cal-note-personal':''}" style="margin-top:2px;background:${bg};border-left:3px solid ${bc};color:${tc};box-shadow:2px 3px 8px rgba(0,0,0,.22),inset 3px 0 0 rgba(0,0,0,.1);" onclick="event.stopPropagation();openNotesModal('${n.date}')" title="${n.text}"><span class="cal-note-text" style="${textStyle}">${n.text}</span></div>`;
    }).join('');
    const cellClass=['cal-cell',cell.otherMonth?'other-month':'',_isPast&&!_isToday?'past':'',_isToday?'today':''].filter(Boolean).join(' ');
    const hasNotes=cellNotes.length>0;
    const posStyle=(forInstructor&&_sorted.length>=1)||hasNotes?`position:relative;min-height:${(useInstructorLayout&&hasEntryPill&&hasNotes)?125:90}px;`:'';
    const canClick=!cell.otherMonth;
    return`<div class="${cellClass}" style="${posStyle}" ${canClick?`onclick="openSchedModal('${cell.date}')"`:''}><div class="cal-day-num">${cell.otherMonth?'':_dayNum}</div>${_entryHtml}${moreHtml}${notesHtml}</div>`;
  }

  const managerHtml=cells.map(c=>buildCell(c,false)).join('');

  const instrHtml=cells.map(c=>buildCell(c,true)).join('');

  if(managerCal)managerCal.innerHTML=managerHtml;
  _renderMgrWeekView(isWeek,cells);

  if(instrCal)instrCal.innerHTML=instrHtml;

  // #288: חשיפת שיבוצים נוספים לפי המקום הפנוי במשבצת
  requestAnimationFrame(()=>{ _fitCalCellEntries(managerCal); _fitCalCellEntries(instrCal); });
}

// #323: טאב "שבועי" של המנהל — עמודה לכל יום, שמות מקובצים לפי משמרת. לצפייה בלבד.
function _renderMgrWeekView(isWeek,cells){
  const box=document.getElementById('mgrWeekView');
  if(!box)return;
  const show=isWeek&&currentRole==='admin';
  box.style.display=show?'':'none';
  const edit=document.getElementById('schedEditWeekBtn');
  if(edit)edit.style.display=show?'inline-block':'none';
  ['calHeader','calGrid'].forEach(id=>{const el=document.getElementById(id);if(el&&show)el.style.display='none';});
  if(!show){box.innerHTML='';return;}
  const today=_localDateStr(new Date());
  const labels={morning:'בוקר',evening:'ערב',night:'לילה',other:'אחר'};
  const status={approved:'מאושר',pending:'ממתין לאישור'};
  const head=cells.map(c=>{
    const d=new Date(c.date+'T12:00:00');
    const notes=_getNotesForCell(c.date,false);
    const note=notes.length?` <span class="mwk-note" title="${_esc(notes.map(n=>n.text).join('\n'))}" onclick="event.stopPropagation();openNotesModal('${c.date}')">📌</span>`:'';
    return `<th class="${c.date===today?'mwk-today':''}" title="שיבוץ ליום זה" onclick="openSchedModal('${c.date}')">${HE_DOW_SHORT[d.getDay()]} ${d.getDate()}/${d.getMonth()+1}${note}</th>`;
  }).join('');
  const body=cells.map(c=>{
    const list=(schedData[c.date]||[]).filter(e=>e.status!=='rejected');
    const html=Object.keys(labels).map(cat=>{
      const mine=list.filter(e=>(labels[_entryShiftCategory(e)]?_entryShiftCategory(e):'other')===cat)
        .sort((a,b)=>(a.role==='mentor')-(b.role==='mentor')||String(a.name).localeCompare(String(b.name),'he'));
      if(!mine.length)return '';
      return `<div class="mwk-sec">${labels[cat]}</div>`+mine.map(e=>{
        const st=_entryShiftColorStyle(e);
        const s=e.shift==='custom'?e.startTime:SHIFT_HOURS[e.shift]?.s;
        const en=e.shift==='custom'?e.endTime:SHIFT_HOURS[e.shift]?.e;
        const task=e.task?(taskDefs.find(t=>t.id===e.task)||{label:e.task}).label:'';
        const tip=[_shiftName(e.shift),(s&&en&&!_isFlexShift(e.shift))?`${s}–${en}`:'',task,status[e.status||'pending']].filter(Boolean).join(' · ');
        return `<div class="mwk-chip${e.status==='approved'?'':' mwk-pending'}" style="background:${st.bg};color:${st.text};border-color:${st.border};" title="${_esc(tip)}">${e.role==='mentor'?'🎓 ':''}${_esc(e.name||'')}</div>`;
      }).join('');
    }).join('');
    return `<td onclick="openSchedModal('${c.date}')">${html||'<span class="mwk-none">—</span>'}</td>`;
  }).join('');
  box.innerHTML=`<div class="mwk-scroll"><table class="mwk"><thead><tr>${head}</tr></thead><tbody><tr>${body}</tr></tbody></table></div>`;
}

function schedToday(){
  const t=new Date(_localDateStr(new Date())+'T12:00:00');
  _weekAnchorDate=_localDateStr(t);
  const diff=(t.getFullYear()-schedYear)*12+t.getMonth()-schedMonth;
  if(diff) changeSchedMonth(diff); else renderCalendar();
}

// #288 (2026-12-02, לפי בקשת לביא): משבצת בלוח החודשי מציגה כמה שיבוצים שנכנסים
// בגובה שלה — הגובה נקבע כמו קודם (4 שיבוצים / פתק), ננעל, ואז נחשפים שיבוצים
// נוספים לפי הסדר עד שנגמר המקום. מה שלא נכנס נשאר ב-"+N עוד". פתק נשאר במקומו.
function _fitCalCellEntries(grid){
  if(!grid)return;
  grid.querySelectorAll('.cal-cell').forEach(cell=>{
    const hidden=[...cell.querySelectorAll('.cal-entry-wrap[data-cal-hidden]')];
    if(!hidden.length)return;
    const h=cell.offsetHeight;
    if(!h)return; // הלוח לא גלוי כרגע — נשאר המצב הבסיסי (4 + עוד)
    cell.style.boxSizing='border-box';
    cell.style.height=h+'px';
    const more=cell.querySelector('.cal-more');
    const fits=()=>cell.scrollHeight<=cell.clientHeight+1;
    let shown=0;
    for(const w of hidden){
      w.style.display='';
      const isLast=(shown===hidden.length-1);
      if(isLast&&more)more.style.display='none';
      if(!fits()){
        w.style.display='none';
        if(more)more.style.display='';
        break;
      }
      w.removeAttribute('data-cal-hidden');
      shown++;
    }
    const left=hidden.length-shown;
    if(more){
      if(left>0)more.textContent=`+${left} עוד`;
      else more.style.display='none';
    }
  });
}

// ═══════════════════════════════════════════════════════════

// SCHEDULE MODAL (points 1,6)

// ═══════════════════════════════════════════════════════════

function openSchedModalForName(date,name){
  openSchedModal(date);
  setTimeout(()=>{
    const findRow=()=>[...document.querySelectorAll('#schedAssignBody tr.sched-assign-row')].find(r=>r.dataset.name===name);
    let row=findRow();
    if(row&&row.style.display==='none'){
      // Row exists but is filtered out by the current instructor/mentor toggle — switch to the right mode
      setSchedTableMode(row.dataset.schedRole||'instructor');
      row=findRow();
    }
    if(row){
      row.scrollIntoView({behavior:'smooth',block:'center'});
      const origBg=row.style.background;
      row.style.transition='background 0.3s';
      row.style.background='#fff3cd';
      setTimeout(()=>{row.style.background=origBg;},1500);
    }
  },80);
}
function openSchedModal(date){

  schedEditDate=date;

  schedEditId=null;

  initSchedModalDates(date);

  const d=new Date(date+'T12:00:00');

  document.getElementById('schedModalTitle').textContent=
    d.toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'long',year:'numeric'});

  renderSchedEntriesList(date);

  const instrForm = document.getElementById('schedInstrSimpleForm');
  const mgrForm = document.getElementById('schedManagerTableForm');

  // 2026-08-19: בתצוגת "צוות" (לא "שלי"), לחיצה על יום צריכה להראות פרטי שיבוץ
  // מלאים לצפייה בלבד — לא טופס בקשת שיבוץ (זה שייך רק לתצוגה האישית "שלי").
  const isTeamViewClick=(currentRole==='instructor'||currentRole==='mentor')
    && typeof _instrTeamView!=='undefined' && _instrTeamView;
  if(isTeamViewClick){
    const titleEl2=document.getElementById('schedModalTitle');
    if(titleEl2) titleEl2.textContent+=' — תצוגת צוות (לצפייה)';
    const addFormWrap=document.getElementById('schedAddForm');
    if(addFormWrap) addFormWrap.style.display='none';
    if(instrForm) instrForm.style.display='none';
    if(mgrForm) mgrForm.style.display='none';
    const list=document.getElementById('schedEntriesList');
    const arrow=document.getElementById('schedEntriesArrow');
    if(list) list.style.display='block'; // פתוח אוטומטית — זה התוכן העיקרי של החלון במצב הזה
    if(arrow) arrow.textContent='▾';
  } else if(currentRole==='instructor'||currentRole==='mentor'){

    const addFormWrap2=document.getElementById('schedAddForm');
    if(addFormWrap2) addFormWrap2.style.display='';
    if(instrForm) instrForm.style.display='block';
    if(mgrForm) mgrForm.style.display='none';

    const shiftInstr = document.getElementById('schedShiftInstr');
    if(shiftInstr){
      // Build options dynamically from SHIFT_HOURS (same as weekly schedule)
      shiftInstr.innerHTML = Object.keys(SHIFT_HOURS)
        .filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden)
        .map(k=>`<option value="${k}">${(typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[k])||k}</option>`)
        .join('') + '<option value="custom">⏰ משמרת מותאמת</option>';
      shiftInstr.value = Object.keys(SHIFT_HOURS).filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden)[0] || 'morning';
    }
    const noteInstr = document.getElementById('schedNoteInstr');
    if(noteInstr) noteInstr.value='';
    const customTimesInstr = document.getElementById('schedCustomTimesInstr');
    if(customTimesInstr) customTimesInstr.style.display='none';

    // Fix #76: this form always ADDS a new shift request — it never reflected whatever's
    // already assigned to the instructor that day, so the default shown here (always the
    // first shift type) could look completely unrelated to their real assignment on the
    // calendar. Detect an existing entry for this user+date and mirror it, plus warn clearly
    // that submitting still creates an ADDITIONAL request rather than editing the existing one.
    const existingNotice = document.getElementById('schedInstrExistingNotice');
    const myExisting = (schedData[date]||[]).filter(e=>e.name===currentUserName);
    if(existingNotice && myExisting.length){
      const statusLabel={pending:'ממתין לאישור',approved:'מאושר',rejected:'נדחה'};
      const mine = myExisting.find(e=>e.status!=='rejected') || myExisting[0];
      const mineSh = mine.shift==='custom' ? {s:mine.startTime,e:mine.endTime} : (SHIFT_HOURS[mine.shift]||{});
      const mineLabel = (typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[mine.shift])||mine.shift||'';
      existingNotice.innerHTML = `⚠️ יש לך כבר שיבוץ ליום זה: <b>${mineLabel}</b>`
        + (mineSh.s&&mineSh.e?` (${mineSh.s}–${mineSh.e})`:'')
        + ` — ${statusLabel[mine.status]||mine.status}`
        + (myExisting.length>1?` וכן ${myExisting.length-1} רשומות נוספות`:'')
        + `.<br>הטופס למטה מוסיף בקשת שיבוץ <b>נוספת</b> — הוא לא עורך את השיבוץ הקיים.`;
      existingNotice.style.display='block';
      if(shiftInstr && Object.prototype.hasOwnProperty.call(SHIFT_HOURS, mine.shift)){
        shiftInstr.value = mine.shift;
      }
    } else if(existingNotice){
      existingNotice.style.display='none';
    }

  } else {

    const addFormWrap3=document.getElementById('schedAddForm');
    if(addFormWrap3) addFormWrap3.style.display='';
    if(instrForm) instrForm.style.display='none';
    if(mgrForm) mgrForm.style.display='block';

    _schedTableMode = 'instructor'; // set mode BEFORE render so rows show correctly
    renderSchedAssignTable(date);
    setSchedTableMode('instructor'); // update toggle button styles

  }

  const footer=document.getElementById('schedFooter');

  if(isTeamViewClick){

    footer.innerHTML=`<button onclick="closeSchedModal()" style="padding:10px 14px;background:#f5f5f5;color:#666;border:none;border-radius:8px;font-size:13px;cursor:pointer;margin:0;">סגור</button>`;

  } else if(currentRole==='admin'){

    footer.innerHTML=`

      <button class="btn-sched-save" style="background:var(--success);" onclick="submitAllSchedTabs(true)">✅ שמור ואשר</button>

      <button class="btn-sched-save" onclick="submitAllSchedTabs(false)">📨 שמור ממתין</button>

      <button onclick="copyPrevDayToCurrentTab()" style="padding:10px 14px;background:#f0e8ff;color:#8e44ad;border:1px solid #c39bd3;border-radius:8px;font-size:13px;cursor:pointer;margin:0;font-weight:bold;">📋 העתק יום קודם</button>

      <button onclick="closeSchedModal()" style="padding:10px 14px;background:#f5f5f5;color:#666;border:none;border-radius:8px;font-size:13px;cursor:pointer;margin:0;">ביטול</button>`;

  } else {

    footer.innerHTML=`

      <button class="btn-sched-save" onclick="submitSchedEntry(false)">📨 שלח לאישור</button>

      <button onclick="closeSchedModal()" style="padding:10px 14px;background:#f5f5f5;color:#666;border:none;border-radius:8px;font-size:13px;cursor:pointer;margin:0;">ביטול</button>`;

  }

  // Date shown in schedModalTitle (set above)

  document.getElementById('schedModal').classList.add('open');

}

// Populate the table with all registered instructors + pre-fill existing entries

function renderSchedAssignTable(date){

  const tbody=document.getElementById('schedAssignBody');

  if(!tbody)return;

  const existing=schedData[date]||[];

  // Fix #80: show each shift's exact hours next to its name (e.g. "בוקר 2 (06:00–14:30)")
  // so the admin doesn't have to open settings just to see the shift times.
  const shiftOpts=(sel)=>`<option value="none"${sel==='none'?' selected':''}>— לא משובץ —</option>`+
    Object.keys(SHIFT_HOURS).filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden)
      .map(k=>{
        const _lbl=(typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[k])||k;
        const _hrs=SHIFT_HOURS[k];
        const _hrsTxt=(_hrs&&_hrs.s&&_hrs.e)?` (${_hrs.s}–${_hrs.e})`:'';
        return `<option value="${k}"${sel===k?' selected':''}>${_lbl}${_hrsTxt}</option>`;
      })
      .join('')+
    `<option value="custom"${sel==='custom'?' selected':''}>⏰ משמרת מותאמת</option>`;

  const taskOpts=(selTask)=>'<option value=""'+((!selTask||selTask===''||selTask==='_none_')?' selected':'')+'>— ללא משימה —</option>'
    +(taskDefs.length
      ?taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}"${t.id===selTask?' selected':''}>${_esc(t.icon||'')} ${_esc(t.label)}</option>`).join('')
      :`<option value="training">🚇 הדרכה</option>`)
    +'<option value="_custom_task_">✏️ הגדר משימה</option>';

  const names = [
    ...(_instrNames.length ? _instrNames
        .filter(n=>!(_hiddenInstrs&&_hiddenInstrs.has(n)))
        .map(n => ({name: n, role: 'instructor'})) : []),
    ...(_mentorNames.length ? _mentorNames
        .filter(n=>!(_hiddenMentors&&_hiddenMentors.has(n)))
        .map(n => ({name: n, role: 'mentor'})) : [])
  ];

  // Merge schedData + pendingSaves: pendingSaves takes priority for unsaved changes
  const _pending=(_schedModalPendingSaves&&_schedModalPendingSaves[date])||[];

  tbody.innerHTML=names.map(({name, role})=>{
    // Support multiple entries per instructor (tasks[])
    const instrEntries=existing.filter(e=>e.name===name && (role==='mentor' ? e.role==='mentor' : e.role!=='mentor'));
    const entry=instrEntries[0]||null;
    const extraEntries=instrEntries.slice(1);

    // Prefer pending (unsaved) state over saved schedData
    const pendingEntry=_pending.find(s=>s.name===name&&!s._extraTask)||null;
    const shift=pendingEntry?pendingEntry.shift:(entry?entry.shift:'none');
    const task=pendingEntry?pendingEntry.task:(entry?entry.task:'');
    const note=pendingEntry?pendingEntry.note:(entry?entry.note||'':'');
    const savedStart=pendingEntry?pendingEntry.startTime:(entry?entry.startTime:'');
    const savedEnd=pendingEntry?pendingEntry.endTime:(entry?entry.endTime:'');
    const hasShift=shift&&shift!=='none';
    const encodedName=name.replace(/"/g,'&quot;');

    // Extra task rows HTML (additional tasks same instructor)
    const extraRows=extraEntries.map((ex,xi)=>`
      <tr class="sched-extra-task-row" data-extra-name="${encodedName}" data-extra-idx="${xi}" style="${role === _schedTableMode ? '' : 'display:none;'}">
        <td></td><td style="color:#888;font-size:11px;padding-right:8px;">└ משימה נוספת</td>
        <td><select class="sched-extra-task" data-extra-for="${encodedName}" onchange="_schedCheckDupTask(this,this.closest('tr').dataset.extraName);onWeeklyTaskChange(this)">${taskOpts(ex.task)}</select></td>
        <td><input type="text" class="sched-extra-note" placeholder="הערה..." value="${(ex.note||'').replace(/"/g,'&quot;')}"></td>
        <td><button onclick="_schedDelExtraTask(this)" title="הסר משימה" style="font-size:15px;padding:3px 10px;width:auto !important;border:1.5px solid #e74c3c;border-radius:6px;color:#e74c3c;background:#fdf2f2;cursor:pointer;">✕</button></td>
      </tr>`).join('');

    const prefix = role === 'mentor' ? '🎓 ' : '';
    const bgStyle = role === 'mentor' ? 'background:#fdf5ff;' : (hasShift?'background:#f0fff6;':'');
    const displayStyle = (role === _schedTableMode) ? '' : 'display:none;';

    return`<tr class="sched-assign-row" data-name="${encodedName}" data-sched-role="${role}"
      style="${bgStyle} ${displayStyle}">
      <td class="sched-assign-name">${prefix}${_esc(name)}</td>
      <td><select class="sched-row-shift" data-start="${savedStart||''}" data-end="${savedEnd||''}" onchange="handleSchedRowShiftChange(this)">${shiftOpts(shift)}</select></td>
      <td><select class="sched-row-task" onchange="onWeeklyTaskChange(this)">${taskOpts(task)}</select></td>
      <td><input type="text" class="sched-row-note" placeholder="הערה..." value="${note.replace(/"/g,'&quot;')}"></td>
      <td><button class="sched-add-task-btn" onclick="_schedAddExtraTask(this,'${encodedName}')" title="הוסף משימה נוספת">+ משימה</button></td>
    </tr>${extraRows}`;
  }).join('');

  if(!names.length){

    tbody.innerHTML=`<tr><td colspan="5" style="text-align:center;padding:14px;color:#aaa;font-size:13px;">אין מדריכים או חונכים מוגדרים. הוסף אותם בהגדרות.</td></tr>`;

  }

  // Init sticky row highlight after every render
  setTimeout(_initSchedRowHighlight, 0);

}

// ── Row sticky highlight for schedule tables ──
function _initSchedRowHighlight(){
  const tbody=document.getElementById('schedAssignBody');
  if(!tbody)return;
  // Remove old listeners by cloning
  const newTbody=tbody.cloneNode(true);
  tbody.parentNode.replaceChild(newTbody,tbody);
  const tb=document.getElementById('schedAssignBody');

  // Click on any input/select/row — lock highlight on that row
  tb.addEventListener('mousedown',e=>{
    const row=e.target.closest('tr.sched-assign-row');
    if(!row)return;
    tb.querySelectorAll('tr.sched-row-active').forEach(r=>r.classList.remove('sched-row-active'));
    row.classList.add('sched-row-active');
  });

  // Change event on any input/select — also locks highlight
  tb.addEventListener('change',e=>{
    const row=e.target.closest('tr.sched-assign-row');
    if(!row)return;
    tb.querySelectorAll('tr.sched-row-active').forEach(r=>r.classList.remove('sched-row-active'));
    row.classList.add('sched-row-active');
  });

  // Hover shows preview highlight only if no row is locked
  tb.addEventListener('mouseover',e=>{
    if(tb.querySelector('tr.sched-row-active'))return; // already locked
    const row=e.target.closest('tr.sched-assign-row');
    if(!row)return;
    tb.querySelectorAll('tr.sched-row-hover').forEach(r=>r.classList.remove('sched-row-hover'));
    row.classList.add('sched-row-hover');
  });
  tb.addEventListener('mouseleave',()=>{
    tb.querySelectorAll('tr.sched-row-hover').forEach(r=>r.classList.remove('sched-row-hover'));
  });

  // The clone+replace above orphans any MutationObserver that was watching the old tbody node,
  // which is what keeps shift-select colors (and the task-missing warning) applied after every
  // re-render. Re-sweep explicitly now, and re-attach a fresh observer on the new node.
  try{_sweepTaskMissing(tb);}catch(e){}
  try{
    if(window._schedRowObserver)window._schedRowObserver.disconnect();
    window._schedRowObserver=new MutationObserver(()=>{try{_sweepTaskMissing(tb);}catch(e){}});
    window._schedRowObserver.observe(tb,{childList:true,subtree:true});
  }catch(e){}
}

function _initWeeklyRowHighlight(){
  const container=document.getElementById('weeklySchedTable');
  if(!container)return;
  const table=container.querySelector('table tbody');
  if(!table)return;

  table.addEventListener('mousedown',e=>{
    const row=e.target.closest('tr.wsched-instr-row');
    if(!row)return;
    table.querySelectorAll('tr.wsched-row-active').forEach(r=>r.classList.remove('wsched-row-active'));
    row.classList.add('wsched-row-active');
  });

  table.addEventListener('change',e=>{
    const row=e.target.closest('tr.wsched-instr-row');
    if(!row)return;
    table.querySelectorAll('tr.wsched-row-active').forEach(r=>r.classList.remove('wsched-row-active'));
    row.classList.add('wsched-row-active');
  });

  table.addEventListener('mouseover',e=>{
    if(table.querySelector('tr.wsched-row-active'))return;
    const row=e.target.closest('tr.wsched-instr-row');
    if(!row)return;
    table.querySelectorAll('tr.wsched-row-hover').forEach(r=>r.classList.remove('wsched-row-hover'));
    row.classList.add('wsched-row-hover');
  });
  table.addEventListener('mouseleave',()=>{
    table.querySelectorAll('tr.wsched-row-hover').forEach(r=>r.classList.remove('wsched-row-hover'));
  });
}

// ── Extra task management in schedule table ──
function _schedAddExtraTask(btn, instrName) {
  const tbody = document.getElementById('schedAssignBody');
  if (!tbody) return;

  // Get existing task for this instructor's main row
  const mainRow=document.querySelector(`#schedAssignBody .sched-assign-row[data-name="${CSS.escape(instrName)}"]`);
  const mainTask=mainRow?.querySelector('.sched-row-task')?.value||'';

  // Collect all tasks already assigned (main + existing extra rows)
  const usedTasks=new Set();
  if(mainTask)usedTasks.add(mainTask);
  tbody.querySelectorAll(`.sched-extra-task-row[data-extra-name="${instrName}"]`).forEach(r=>{
    const t=r.querySelector('.sched-extra-task')?.value;
    if(t)usedTasks.add(t);
  });

  const taskOpts = taskDefs.length
    ? taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}">${_esc(t.icon||'')} ${_esc(t.label)}</option>`).join('')
    : `<option value="training">🚇 הדרכה</option>`;
  // Find the last row for this instructor to insert after
  const allRows = [...tbody.querySelectorAll('tr')];
  const btnRow = btn.closest('tr');
  let insertAfter = btnRow;
  // Find last extra-task row for this instructor
  allRows.forEach(r => {
    if(r.dataset.extraName === instrName) insertAfter = r;
  });
  // Pre-select first unused task
  const _firstUnused = taskDefs.find(t => !usedTasks.has(t.id));
  const _defaultTask = _firstUnused?.id || (taskDefs[0]?.id || '');
  const taskOptsDefault = taskDefs.length
    ? taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}" ${t.id===_defaultTask?'selected':''}>${_esc(t.icon||'')} ${_esc(t.label)}</option>`).join('')
    : '<option value="training">הדרכה</option>';

  const newRow = document.createElement('tr');
  newRow.className = 'sched-extra-task-row';
  newRow.dataset.extraName = instrName;
  newRow.dataset.extraIdx = Date.now();
  newRow.style.display = btnRow.style.display;
  // Fix (2026-08-25, per Lavi): שם עם גרש (כמו "ג'רמי עזר") שבר את ה-escaping
  // הידני הישן ב-onclick — data attribute + _esc() לא תלוי בהחלט בתו המפריד.
  newRow.innerHTML = `<td></td><td style="color:#888;font-size:11px;padding-right:8px;">└ משימה נוספת</td>
    <td><select class="sched-extra-task" data-instr-name="${_esc(instrName)}" onchange="_schedCheckDupTask(this,this.dataset.instrName)">${taskOptsDefault}</select></td>
    <td><input type="text" class="sched-extra-note" placeholder="הערה..."></td>
    <td><button class="sched-del-task-btn" onclick="_schedDelExtraTask(this)" title="הסר" style="font-size:16px;padding:3px 10px;width:auto !important;border:1.5px solid #e74c3c;border-radius:6px;color:#e74c3c;background:#fdf2f2;cursor:pointer;">✕</button></td>`;
  insertAfter.after(newRow);
  collectCurrentTabState();
}

function _schedCheckDupTask(sel, instrName) {
  const task = sel.value;
  const mainRow = document.querySelector(`#schedAssignBody .sched-assign-row[data-name="${CSS.escape(instrName)}"]`);
  const mainTask = mainRow?.querySelector('.sched-row-task')?.value||'';
  const usedTasks = new Set([mainTask]);
  document.querySelectorAll(`#schedAssignBody .sched-extra-task-row[data-extra-name="${instrName}"] .sched-extra-task`).forEach(s=>{
    if(s!==sel && s.value) usedTasks.add(s.value);
  });
  if(usedTasks.has(task)){
    const taskLabel = taskDefs.find(t=>t.id===task)?.label || task;
    showToast(`⚠️ המדריך כבר משובץ ל"${taskLabel}" במשמרת זו`, 'warning');
    // Reset to first unused task
    const unused = taskDefs.find(t=>!usedTasks.has(t.id));
    if(unused) sel.value = unused.id;
  }
}

function _schedDelExtraTask(btn) {
  btn.closest('tr')?.remove();
  collectCurrentTabState();
}

function handleSchedRowShiftChange(sel){

  const row = sel.closest('tr');
  if(!row) return;
  if(sel.value && sel.value !== 'none'){
    const catStyle=_shiftColorStyle(sel.value);
    sel.style.background=catStyle.bg;
    sel.style.borderColor=catStyle.border;
    sel.style.color=catStyle.text;
  } else {
    sel.style.background='';
    sel.style.borderColor='';
    sel.style.color='';
  }

  // Show/hide custom time inputs in same row
  let customCell = row.querySelector('.sched-row-custom-times');
  if(sel.value === 'custom'){
    if(!customCell){
      // Insert custom time cell after shift cell
      const shiftCell = sel.closest('td');
      customCell = document.createElement('td');
      customCell.className = 'sched-row-custom-times';
      customCell.style.cssText = 'padding:4px;white-space:nowrap;';
      const startVal=sel.dataset.start||'07:00';
      const endVal=sel.dataset.end||'15:30';
      customCell.innerHTML = `<input type="time" class="sched-row-start-time" value="${startVal}" onchange="_recolorCustomShiftSelect(this)" style="width:76px;padding:4px;border:1.5px solid #ddd;border-radius:6px;font-size:13px;">
        <span style="color:#888;font-size:11px;margin:0 2px;">–</span>
        <input type="time" class="sched-row-end-time" value="${endVal}" onchange="_recolorCustomShiftSelect(this)" style="width:76px;padding:4px;border:1.5px solid #ddd;border-radius:6px;font-size:13px;">`;
      shiftCell.after(customCell);
    }
    customCell.style.display='';
    // Color immediately using whatever custom times are currently shown
    _recolorCustomShiftSelect(customCell.querySelector('.sched-row-start-time'));
  } else {
    if(customCell) customCell.style.display='none';
  }

}
function _recolorCustomShiftSelect(timeInput){
  const cell=timeInput.closest('.sched-row-custom-times');
  const sel=cell?.previousElementSibling?.querySelector('.sched-row-shift');
  if(!sel)return;
  const s=cell.querySelector('.sched-row-start-time')?.value;
  const e=cell.querySelector('.sched-row-end-time')?.value;
  if(!s||!e)return;
  const sh=parseInt(s.split(':')[0],10), eh=parseInt(e.split(':')[0],10);
  const cat=(eh<sh)?'night':(eh>=18?'evening':'morning');
  const st=SHIFT_CATEGORY_STYLE[cat];
  sel.style.background=st.bg;sel.style.borderColor=st.border;sel.style.color=st.text;
}

function closeSchedModal(){

  document.getElementById('schedModal').classList.remove('open');

  schedEditId=null;schedEditDate=null;

  // Re-attach Firebase listener if a delete was performed while modal was open
  if(window._schedNeedsResync){
    window._schedNeedsResync=false;
    setTimeout(()=>startSchedSync(),300);
  }

}

function toggleSchedEntriesList(){
  const list=document.getElementById('schedEntriesList');
  const arrow=document.getElementById('schedEntriesArrow');
  if(!list)return;
  const isOpen=list.style.display!=='none';
  list.style.display=isOpen?'none':'';
  if(arrow)arrow.textContent=isOpen?'▸':'▾';
}
function renderSchedEntriesList(date){

  const list=document.getElementById('schedEntriesList');

  // Collapsed by default every time the day changes — this area is used rarely
  list.style.display='none';
  const arrow=document.getElementById('schedEntriesArrow');
  if(arrow)arrow.textContent='▸';

  let entries=schedData[date]||[];

  // ── SIMPLE RULE: admin sees all; instructor/mentor sees only their own —
  // 2026-08-19: אלא אם התצוגה כרגע "צוות" (_instrTeamView), ואז רואים את כולם
  // (לצפייה בלבד — לא לעריכה, זה נאכף למטה ב-openSchedModal ובכפתורי הפעולה).
  if(currentRole !== 'admin' && !(typeof _instrTeamView!=='undefined' && _instrTeamView)){
    entries = entries.filter(e=>e.name===currentUserName);
  }

  const countEl=document.getElementById('schedEntriesCount');
  if(countEl)countEl.textContent=entries.length?`(${entries.length})`:'(0)';

  if(!entries.length){list.innerHTML='<div style="color:#aaa;font-size:13px;padding:6px 0;margin-bottom:8px;">אין שיבוצים ביום זה</div>';return;}

  // Group entries by instructor name
  const grouped={};
  entries.forEach(e=>{if(!grouped[e.name])grouped[e.name]=[];grouped[e.name].push(e);});

  list.innerHTML=Object.entries(grouped).map(([name,instrEntries])=>{
    const mainEntry=instrEntries[0];
    const extraEntries=instrEntries.slice(1);
    const times=mainEntry.shift==='custom'?`${mainEntry.startTime}–${mainEntry.endTime}`:(SHIFT_HOURS[mainEntry.shift]?`${SHIFT_HOURS[mainEntry.shift].s}–${SHIFT_HOURS[mainEntry.shift].e}`:'');
    const statusLabel={pending:'ממתין',approved:'מאושר',rejected:'נדחה'}[mainEntry.status]||'ממתין';
    const canApprove=currentRole==='admin'&&mainEntry.status==='pending';
    const canDelete=currentRole==='admin'||(mainEntry.name===currentUserName&&mainEntry.status==='pending');
    const canAssign=currentRole==='admin'&&mainEntry.status==='approved'&&taskDefs.find(t=>t.id===mainEntry.task)?.isTrip;
    const alreadyPlanned=checkTripsPlanned(date,name);
    const assignBtn=canAssign?`<button onclick="openAssignTripsModal('${date}','${mainEntry.id}')"
      style="font-size:11px;padding:4px 8px;background:${alreadyPlanned?'#eafaf1':'#eaf2fb'};border:1px solid ${alreadyPlanned?'var(--success)':'var(--secondary)'};color:${alreadyPlanned?'var(--success)':'var(--secondary)'};border-radius:6px;cursor:pointer;margin:0;white-space:nowrap;">${alreadyPlanned?'✅ נסיעות שובצו':'⚡ שבץ נסיעות'}</button>`:'';
    // Extra tasks inline (below main)
    const extraHtml=extraEntries.map(ex=>`
      <div style="display:flex;align-items:center;gap:8px;margin-top:6px;padding:5px 10px;background:#f0f4ff;border-radius:7px;border-right:3px solid #3498db;">
        <span style="font-size:10px;color:#3498db;font-weight:600;white-space:nowrap;">➕ משימה נוספת</span>
        <span class="task-badge" style="font-size:11px;">${taskDefs.find(t=>t.id===ex.task)?.label||ex.task}</span>
        ${ex.note?`<span style="font-size:11px;color:#888;">· ${_esc(ex.note)}</span>`:''}
        <span style="flex:1;"></span>
        ${currentRole==='admin'?`<button onclick="deleteEntry('${date}','${ex.id}')" title="הסר משימה נוספת"
          style="width:auto !important;padding:2px 9px;font-size:15px;font-weight:bold;border:1.5px solid #e74c3c;border-radius:6px;color:#e74c3c;background:#fdf2f2;cursor:pointer;line-height:1;">×</button>`:''}
      </div>`).join('');
    return`<div style="background:white;border:1.5px solid #e0e8f5;border-radius:12px;padding:10px 14px;margin-bottom:8px;direction:rtl;">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <div style="flex:1;min-width:140px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:14px;font-weight:700;color:#1a2a3a;">${_esc(name)}</span>
            <span class="task-badge">${taskDefs.find(t=>t.id===mainEntry.task)?.label||mainEntry.task}</span>
            <span class="sched-status-badge ${mainEntry.status||'pending'}" style="font-size:11px;">${statusLabel}</span>
          </div>
          <div style="font-size:11px;color:#888;margin-top:4px;">${_shiftName(mainEntry.shift)} <span style="color:#555;">${times}</span>${mainEntry.note?` · ${_esc(mainEntry.note)}`:''}</div>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-shrink:0;">
          ${assignBtn}
          ${canApprove?`<button class="btn-sched-approve" style="font-size:11px;padding:5px 10px;" onclick="approveEntry('${date}','${mainEntry.id}')">✅</button><button class="btn-sched-reject" style="font-size:11px;padding:5px 10px;" onclick="rejectEntry('${date}','${mainEntry.id}')">❌</button>`:''}
          ${canDelete?`<button onclick="deleteEntry('${date}','${mainEntry.id}')" title="מחק שיבוץ" style="width:auto !important;padding:4px 10px;font-size:18px;font-weight:bold;background:#fdf2f2;border:1.5px solid #e74c3c;color:#e74c3c;border-radius:8px;cursor:pointer;line-height:1;">×</button>`:''}
        </div>
      </div>
      ${extraHtml}
    </div>`;
  }).join('');

}

function checkTripsPlanned(date,name){

  if(date===currentDate) return trips.some(t=>t.name===name);

  return false;

}

function updateTaskInfoBox(){

  // Legacy function — no-op in new table-based sched modal design

}

document.addEventListener('DOMContentLoaded',()=>{

  // Instructor simple form — custom time toggle
  const shiftInstr=document.getElementById('schedShiftInstr');

  if(shiftInstr)shiftInstr.addEventListener('change',()=>{

    const ct=document.getElementById('schedCustomTimesInstr');

    if(ct)ct.style.display=shiftInstr.value==='custom'?'grid':'none';

  });

  // Auto-load all data on app start (after Firebase ready or 500ms timeout)
  let _dataLoaded=false;
  const _doInitialLoad=async()=>{
    if(_dataLoaded)return;
    _dataLoaded=true;
    console.log('🔄 Initial data load starting...');
    try{await loadSettings();}catch(e){console.warn('loadSettings:',e);}
    try{await loadManagerName();}catch(e){console.warn('loadManagerName:',e);}
    try{await loadInstructors();}catch(e){console.warn('loadInstructors:',e);}
    try{await loadMentors();}catch(e){console.warn('loadMentors:',e);}
    try{await _loadShiftsFromStorage();}catch(e){console.warn('loadShifts:',e);}
    try{await loadFromStorage();}catch(e){console.warn('loadFromStorage:',e);}
    // 2026-08-30, לפי בקשת לביא: זה היה חסר לגמרי — _loadMilestonePassMap()
    // הייתה מוגדרת אבל אף פעם לא נקראה משום מקום. window._milestonePassMap
    // (סימוני "עבר טסט" ידניים) התחיל ריק בכל טעינת עמוד, ורק התמלא לאט תוך
    // כדי הסשן הנוכחי כשמנהל לחץ לסמן — כך שכל סימון שנעשה בסשן קודם (ונשמר
    // בהצלחה ל-Firebase!) "נעלם" בכל רענון/כניסה מחדש, וחניכים שכבר סומנו
    // כעברו טסט המשיכו להיראות "כתום"/"טרם אושר" עד שמישהו סימן אותם שוב
    // באותו סשן ספציפי בלבד.
    try{await _loadMilestonePassMap();}catch(e){console.warn('loadMilestonePassMap:',e);}
    console.log('✅ Initial data load complete');
    // Re-render any open settings UI
    try{if(typeof renderSettingsInstrList==='function')renderSettingsInstrList();}catch(e){}
    try{if(typeof renderSettingsMentorList==='function')renderSettingsMentorList();}catch(e){}
    try{if(typeof renderShiftsDefList==='function')renderShiftsDefList();}catch(e){}
    try{if(typeof renderTaskDefsList==='function')renderTaskDefsList();}catch(e){}
    try{if(typeof loadFavoriteRoutes==='function')loadFavoriteRoutes();}catch(e){}
    try{if(typeof renderSavedRoutesList==='function')renderSavedRoutesList();}catch(e){}
    try{populateAllInstrSelects();}catch(e){}
    // Auto-login if session exists
    try{await _tryAutoLogin();}catch(e){}
  };

  // Try to load when Firebase is ready
  window.addEventListener('firebaseReady',_doInitialLoad);
  // Also force load after 1.5s in case Firebase isn't ready
  setTimeout(_doInitialLoad,1500);

});

// ═══════════════════════════════════════════════════════════

// SCHED ENTRY SUBMISSION — handles both instructor simple form and manager table

// ═══════════════════════════════════════════════════════════

