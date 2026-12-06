// ═══════════════════════════════════════════════════════════
// TRIP EDIT MODAL — replaces inline manualSection editing
// Works for BOTH manager and instructor views
// ═══════════════════════════════════════════════════════════

let _editState={tripId:null,forInstructor:null}; // unified edit state (replaces _editState.tripId + _editState.forInstructor)
let _modalEditRoute=[];

function openTripEditModal(tripId){
  const trip=trips.find(t=>String(t.id)===String(tripId));
  if(!trip){showToast('נסיעה לא נמצאה','warning');return;}

  if(currentRole==='instructor'&&trip.name!==currentUserName){
    showToast('⛔ אינך רשאי לערוך נסיעה של מדריך אחר','warning');return;
  }

  _editState.tripId=tripId;
  editingTripId=String(tripId); // also set old var so val() excludes this trip from conflict check
  _editState.forInstructor=trip.name; // track which instructor owns this edit

  // Load trip route into curRoute
  curRoute=JSON.parse(JSON.stringify(trip.route||[]));
  window._originalRouteHash=_routeHash(trip.route||[]);

  // 2026-08-27, לפי בקשת לביא: שדה "מספר שיעורים בפועל" — רלוונטי רק כשעורכים
  // נסיעה קיימת (למשל אחרי עיכוב שגרם לביצוע יותר שיעורים ממה שהמסלול
  // המתוכנן משתמע). לא נוגע ב-route/timeline עצמם — תצוגה/סטטיסטיקה בלבד.
  const _lob=document.getElementById('lessonsOverrideBox');
  if(_lob) _lob.style.display='block';
  const _loi=document.getElementById('tripLessonsOverride');
  if(_loi) _loi.value=(trip.lessonsOverride!=null&&trip.lessonsOverride!=='')?trip.lessonsOverride:'';

  // Set form fields
  const tS=document.getElementById('tS');if(tS)tS.value=trip.startStr||'07:00';
  const tID=document.getElementById('tID');
  if(tID){
    tID.value=trip.name||'';
    // 2026-08-30, לפי בקשת לביא: מנהל יכול לשייך את הנסיעה למדריך אחר תוך
    // כדי עריכה (הבורר פעיל, applyTripEditFromManual קורא את הערך בפועל).
    // מדריך יכול לערוך רק את הנסיעה של עצמו ולא לשייך אותה למישהו אחר —
    // הבורר נעול על השם המקורי.
    tID.disabled=(typeof currentRole!=='undefined'&&currentRole==='instructor');
  }

  // updateUI() sets 'active' class on all current route segments (visual highlight)
  // and val() recalculates forecast. These are the standard routines.
  updateUI();
  val();

  // Show the manual section and tag it with the instructor
  const ms=document.getElementById('manualSection');
  if(ms){
    ms.open=true;
    ms.setAttribute('data-editing-for', trip.name||'');
  }

  // Scroll to manual section
  const scrollTarget=ms;
  if(scrollTarget)setTimeout(()=>scrollTarget.scrollIntoView({behavior:'smooth',block:'start'}),100);

  // Override save button to UPDATE instead of CREATE
  const saveB=document.getElementById('saveB');
  if(saveB){
    saveB.textContent='✅ עדכן נסיעה';
    saveB.style.background='#2980b9';
    saveB.onclick=()=>applyTripEditFromManual();
  }

  if(currentRole==='instructor'){
    const icon=document.getElementById('manualToggleIcon');
    if(icon)icon.textContent='▼';
  }

  showToast('✏️ ערוך את המסלול ולחץ "עדכן נסיעה"','info');
}

function applyTripEditFromManual(){
  if(!_editState.tripId)return;
  const trip=trips.find(t=>String(t.id)===String(_editState.tripId));
  if(!trip){showToast('נסיעה לא נמצאה','warning');return;}

  if(!curRoute.length){showToast('המסלול ריק — הוסף לפחות מקטע אחד','warning');return;}

  const startStr=document.getElementById('tS')?.value;
  if(!startStr){showToast('יש להזין שעת יציאה','warning');return;}

  // 2026-08-30, לפי בקשת לביא: זו הייתה הבעיה האמיתית — עריכת נסיעה מעולם
  // לא קראה בפועל את הבורר (tID) ולא עדכנה את trip.name, אז גם אם המנהל
  // בחר מדריך אחר בזמן עריכה, זה נדרס בשקט ונשאר עם השם המקורי. עכשיו,
  // מנהל בלבד יכול לשייך את הנסיעה למדריך אחר דרך עריכה (הבורר נעול
  // למדריך בזמן עריכה — ר' openTripEditModal — כי הוא לא רשאי לשייך את
  // הנסיעה של עצמו למישהו אחר).
  if(typeof currentRole!=='undefined'&&currentRole==='admin'){
    const nameVal=document.getElementById('tID')?.value.trim();
    if(!nameVal){showToast('⚠️ יש לבחור מדריך','warning');return;}
    if(nameVal!==trip.name){ try{saveInstructor(nameVal);}catch(e){} }
    trip.name=nameVal;
  }

  trip.route=JSON.parse(JSON.stringify(curRoute));
  trip.startStr=startStr;
  trip.timeline=buildTimeline(startStr,curRoute);

  // 2026-08-27: שמירת "מספר שיעורים בפועל" (override ידני, לא חובה). ריק =
  // ביטול ה-override וחזרה לחישוב האוטומטי מ-route/checklist.
  const _loi=document.getElementById('tripLessonsOverride');
  const _loVal=_loi?_loi.value.trim():'';
  if(_loVal!==''&&!isNaN(parseFloat(_loVal))) trip.lessonsOverride=parseFloat(_loVal);
  else delete trip.lessonsOverride;

  _editState.tripId=null;
  editingTripId=null;
  _editState.forInstructor=null;
  try{const _ms=document.getElementById('manualSection');if(_ms){_ms.removeAttribute('data-editing-for');_ms.removeAttribute('open');}}catch(e){}

  // Restore save button
  const saveB=document.getElementById('saveB');
  if(saveB){
    saveB.textContent='✅ אשר ושמור נסיעה';
    saveB.style.background='';
    saveB.onclick=null;
  }

  saveToStorage();
  renderLog();
  resetS();
  hideManualForInstr();
  showToast('✅ הנסיעה עודכנה בהצלחה','success');
}


function closeTripEditModal(){
  document.getElementById('tripEditModal').classList.remove('open');
  _editState.tripId=null;
  _editState.forInstructor=null;
  try{const _ms=document.getElementById('manualSection');if(_ms){_ms.removeAttribute('data-editing-for');_ms.removeAttribute('open');}}catch(e){}
  _modalEditRoute=[];
}

function renderTripEditSegments(){
  const container=document.getElementById('tripEditSegments');
  if(!_modalEditRoute.length){
    container.innerHTML='<div style="color:#aaa;font-size:12px;padding:10px;">אין מקטעים — בחר מקטעים למטה</div>';
    return;
  }
  // Horizontal layout: chips with → arrow between them
  container.innerHTML=_modalEditRoute.map((s,i)=>{
    const isTurn=s.id==='TURN'||s.id==='TURN_ORA';
    const bg=isTurn?'#fef9e7':'#eaf4fd';
    const border=isTurn?'#f0c050':'#4a90d9';
    const textColor=isTurn?'#856404':'#1a5276';
    const arrow=i<_modalEditRoute.length-1?`<span style="color:#bbb;font-size:16px;align-self:center;">→</span>`:'';
    return`<span style="display:inline-flex;align-items:center;gap:4px;">
      <span style="background:${bg};border:2px solid ${border};border-radius:20px;padding:5px 10px;display:inline-flex;align-items:center;gap:5px;white-space:nowrap;">
        <span style="font-weight:bold;font-size:13px;color:${textColor};">${s.id}</span>
        <span style="font-size:10px;color:#aaa;">${s.t}'</span>
        <button onclick="removeTripEditSeg(${i})" title="הסר" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;font-weight:bold;padding:0 0 0 2px;line-height:1;">×</button>
      </span>
      ${arrow}
    </span>`;
  }).join('');
}

function renderTripEditAvailableSegs(){
  const container=document.getElementById('tripEditAvailableSegs');
  const lastSeg=_modalEditRoute.length?_modalEditRoute.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').slice(-1)[0]:null;
  const lastId=lastSeg?lastSeg.id:null;
  // Horizontal button grid
  container.innerHTML=SEG_OPTIONS.map(id=>{
    const validNext=!lastId||(SUGGESTED_FROM[lastId]||[]).includes(id);
    const bg=validNext?'#eaf4fd':'#f5f5f5';
    const border=validNext?'#4a90d9':'#ddd';
    const color=validNext?'#1a5276':'#bbb';
    const cursor=validNext?'pointer':'not-allowed';
    const click=validNext?`onclick="addTripEditSeg('${id}')"`:''
    return`<button ${click} style="background:${bg};border:2px solid ${border};color:${color};border-radius:20px;padding:6px 14px;font-size:13px;font-weight:bold;cursor:${cursor};margin:2px;">${id}</button>`;
  }).join('');
}

function addTripEditSeg(id){
  // Auto-insert TURN/TURN_ORA where required (mirror segsToRoute logic)
  const lastReal=_modalEditRoute.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').slice(-1)[0];
  if(lastReal){
    if(lastReal.id==='N1'&&id==='N2') _modalEditRoute.push({id:'TURN',t:RULES.TURN,label:'סיבוב נווה יעקב'});
    if(lastReal.id==='O2'&&id==='O1') _modalEditRoute.push({id:'TURN',t:RULES.TURN,label:'סיבוב הדסה'});
    if(lastReal.id==='L2'&&id==='L1') _modalEditRoute.push({id:'TURN_ORA',t:RULES.TURN_ORA,label:'סיבוב אורה'});
  }
  _modalEditRoute.push({id,t:RULES[id],label:id});
  renderTripEditSegments();
  renderTripEditAvailableSegs();
  updateTripEditPreview();
}

function removeTripEditSeg(i){
  _modalEditRoute.splice(i,1);
  renderTripEditSegments();
  renderTripEditAvailableSegs();
  updateTripEditPreview();
}

function updateTripEditPreview(){
  const el=document.getElementById('tripEditPreview');
  if(!_modalEditRoute.length){el.innerHTML='<i>בחר מקטעים כדי לראות תצוגה מקדימה</i>';return;}
  const total=_modalEditRoute.reduce((a,s)=>a+(s.t||0),0);
  const startStr=document.getElementById('tripEditStartTime').value||'00:00';
  const startM=timeToMin(startStr);
  const endM=startM+total;
  el.innerHTML=`<b>סך הכל:</b> ${total} דקות &nbsp;·&nbsp; <b>סיום:</b> ${toHHMM(endM)} &nbsp;·&nbsp; <b>שיעורים:</b> ${(total/45).toFixed(1)}`;
}

// Re-render preview when start time changes
document.addEventListener('input',e=>{
  if(e.target&&e.target.id==='tripEditStartTime')updateTripEditPreview();
});

function saveTripEdit(){
  if(!_editState.tripId)return;
  const trip=trips.find(t=>String(t.id)===String(_editState.tripId));
  if(!trip)return;
  const newStart=document.getElementById('tripEditStartTime').value;
  if(!newStart){showToast('יש להזין שעת יציאה','warning');return;}
  if(!_modalEditRoute.length){showToast('המסלול ריק — הוסף לפחות מקטע אחד','warning');return;}

  trip.route=JSON.parse(JSON.stringify(_modalEditRoute));
  trip.startStr=newStart;
  // Rebuild timeline
  trip.timeline=buildTimeline(newStart,trip.route);

  saveToStorage();
  renderLog();
  closeTripEditModal();
  showToast('✅ הנסיעה עודכנה בהצלחה','success');
}

function deleteTripFromEdit(){
  if(!_editState.tripId)return;
  const trip=trips.find(t=>String(t.id)===String(_editState.tripId));
  if(!trip)return;
  if(!confirm(`למחוק את הנסיעה של ${trip.name}?`))return;
  window._pendingTripDeletes.add(String(_editState.tripId));
  trips=trips.filter(t=>String(t.id)!==String(_editState.tripId));
  saveToStorage();
  renderLog();
  closeTripEditModal();
  showToast('🗑️ הנסיעה נמחקה','success');
}

// applyTripEditDelay removed — use dedicated delay button ⏱️

// ─── REWIRE renderLog action buttons to use new modal ───
// Wait for DOM load and patch the existing renderLog output

document.addEventListener('click',function(e){
  const target=e.target;
  if(!target||target.tagName!=='BUTTON')return;
  const onclick=target.getAttribute('onclick')||'';

  // Intercept startEdit calls and route to new modal
  const editMatch=onclick.match(/^startEdit\((\d+)\)/);
  if(editMatch&&target.closest('.mgmt-table')){
    e.preventDefault();
    e.stopPropagation();
    openTripEditModal(parseInt(editMatch[1]));
    return false;
  }
});



// ── reloadApp: refresh data without logout ───────────────
async function reloadApp(){
  try{renderDashboard();}catch(e){}
  try{const mdp=document.getElementById('monthlyDashPanel');if(mdp&&mdp.style.display!=='none'&&typeof loadMonthlyDash==='function')loadMonthlyDash();}catch(e){}
  try{renderCalendar();}catch(e){}
  showToast('🔄 מרענן נתונים...','info');
  try{
    trips=[];
    renderLog();
    if(typeof loadSettings==='function') await loadSettings();
    if(typeof loadInstructors==='function') await loadInstructors();
    if(typeof loadFromStorage==='function') await loadFromStorage();
    if(typeof startSchedSync==='function') startSchedSync();
    if(currentRole==='instructor'&&typeof startInstrSync==='function') startInstrSync();
    renderCalendar();
    // 2026-09-03, לפי בקשת לביא: "↺" הכללי לא היה מאפס את מטמון פאנל החניכים
    // (window._traineeSummaryCache), כך שהפאנל יכול היה להישאר עם נתונים ישנים
    // גם אחרי רענון מלא — מה שחייב כפתור "רענן" נפרד בתוך הפאנל עצמו. עכשיו
    // "↺" מטפל גם בזה, וכפתור הרענון הנפרד הוסר (ר' _renderTraineeSummaryPanel).
    window._traineeSummaryCache=null;
    try{if(typeof _renderTraineeSummaryPanel==='function')_renderTraineeSummaryPanel();}catch(e){}
    showToast('✅ הנתונים עודכנו','success');
  }catch(e){
    showToast('⚠️ שגיאה בריענון: '+e.message,'warning');
  }
}


