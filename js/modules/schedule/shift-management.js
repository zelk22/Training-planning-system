// ═══════════════════════════════════════════════════════════
// FIX 1+2: SHIFT MANAGEMENT — dynamic add/delete/custom
// ═══════════════════════════════════════════════════════════

// Shift display helpers (supplement existing SHIFT_LABELS)
if(!window.SHIFT_COLORS) window.SHIFT_COLORS={morning:'#fde8a0',afternoon:'#aed6f1',evening:'#d7bde2'};
if(!window.SHIFT_BORDERS) window.SHIFT_BORDERS={morning:'#e6a817',afternoon:'#2980b9',evening:'#8e44ad'};
const SHIFT_COLORS=window.SHIFT_COLORS;
const SHIFT_BORDERS=window.SHIFT_BORDERS;

function renderShiftsDefList(){
  const container=document.getElementById('shiftsDefList');
  if(!container)return;
  const shiftKeys=Object.keys(SHIFT_HOURS).filter(k=>k!=='custom');
  container.innerHTML=shiftKeys.map(key=>{
    const sh=SHIFT_HOURS[key];
    const catStyle=_shiftColorStyle(key);
    const bg=catStyle.bg, border=catStyle.border;
    const isHidden=!!sh.hidden;
    return`<div style="background:${bg};border-radius:10px;padding:12px 14px;border:1px solid ${border};position:relative;${isHidden?'opacity:0.55;':''}">
      <button onclick="deleteShiftDef('${key}')" style="position:absolute;top:6px;left:6px;background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:50%;width:26px;height:26px;cursor:pointer;font-size:14px;color:#e74c3c;padding:0;line-height:1;display:flex;align-items:center;justify-content:center;font-weight:bold;">×</button>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">
        <input type="text" value="${_shiftIcon(key)}" maxlength="8" title="סמל" onchange="updateShiftTime('${key}','icon',this.value);renderShiftsDefList();" style="width:34px;padding:4px;border:1.5px solid #ddd;border-radius:6px;font-size:15px;text-align:center;">
        <input type="text" value="${_esc(_shiftName(key))}" onchange="updateShiftName('${key}',this.value);renderShiftsDefList();" style="flex:1;min-width:80px;padding:5px 8px;border:1.5px solid #ddd;border-radius:6px;font-size:13px;font-weight:bold;color:${catStyle.text};background:white;">
        ${isHidden?'<span style="font-size:10px;color:#e74c3c;font-weight:normal;">🙈 מוסתר</span>':''}
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
        <div class="sfield"><label>התחלה</label><input type="time" id="sh_${key}_s" value="${sh.s}" onchange="updateShiftTime('${key}','s',this.value);renderShiftsDefList();"></div>
        <div class="sfield"><label>סיום</label><input type="time" id="sh_${key}_e" value="${sh.e}" onchange="updateShiftTime('${key}','e',this.value);renderShiftsDefList();"></div>
      </div>
      <label style="display:flex;align-items:center;gap:6px;margin-top:8px;font-size:11px;color:#e74c3c;cursor:pointer;">
        <input type="checkbox" ${isHidden?'checked':''} onchange="updateShiftTime('${key}','hidden',this.checked);renderShiftsDefList();" style="width:14px;height:14px;cursor:pointer;">
        הסתר מהבחירה
      </label>
    </div>`;
  }).join('');
  const si=document.getElementById('si_shiftsDefList');
  if(si) si.innerHTML=container.innerHTML;
}

// ── Shift definition persistence ──────────────────────
async function _saveShiftsToStorage(){
  const data={
    hours:SHIFT_HOURS,
    labels:SHIFT_LABELS,
    colors:SHIFT_COLORS,
    borders:SHIFT_BORDERS
  };
  // Save to localStorage immediately
  try{
    localStorage.setItem('v100_shifts_def',JSON.stringify(data));
  }catch(e){console.warn('shifts localStorage save failed:',e);}
  // Save to Firebase with proper error handling
  if(window._fbDb){
    try{
      await _fbSet(_fbRef(_db,'shifts_def'),data);
      console.log('✅ Shifts saved to Firebase');
    }catch(e){
      console.error('❌ Shifts Firebase save FAILED:',e);
      showToast('⚠️ שמירה לענן נכשלה — נשמר מקומית בלבד','warning');
    }
  } else {
    console.log('ℹ️ Firebase not available — saved to localStorage only');
  }
}

async function _loadShiftsFromStorage(){
  // Try Firebase first
  if(window._fbDb){
    try{
      const snap=await _fbGet(_fbRef(_db,'shifts_def'));
      if(snap.exists()){
        const d=snap.val();
        if(d.hours)Object.assign(SHIFT_HOURS,d.hours);
        if(d.labels)Object.assign(SHIFT_LABELS,d.labels);
        if(d.colors)Object.assign(SHIFT_COLORS,d.colors);
        if(d.borders)Object.assign(SHIFT_BORDERS,d.borders);
        // Mirror to localStorage
        try{localStorage.setItem('v100_shifts_def',JSON.stringify(d));}catch(e){}
        console.log('✅ Shifts loaded from Firebase');
        return;
      }
    }catch(e){console.warn('Firebase shifts load failed:',e);}
  }
  // Fallback to localStorage
  try{
    const raw=localStorage.getItem('v100_shifts_def');
    if(raw){
      const d=JSON.parse(raw);
      if(d.hours)Object.assign(SHIFT_HOURS,d.hours);
      if(d.labels)Object.assign(SHIFT_LABELS,d.labels);
      if(d.colors)Object.assign(SHIFT_COLORS,d.colors);
      if(d.borders)Object.assign(SHIFT_BORDERS,d.borders);
      console.log('✅ Shifts loaded from localStorage');
    }
  }catch(e){console.warn('localStorage shifts load failed:',e);}
}

async function updateShiftTime(key,field,val){
  if(SHIFT_HOURS[key]){
    SHIFT_HOURS[key][field]=val;
    try{await _saveShiftsToStorage();}catch(e){}
  }
}

async function updateShiftName(key,newName){
  const name=(newName||'').trim();
  if(!name)return; // don't allow blanking the name entirely
  SHIFT_LABELS[key]=`${_shiftIcon(key)} ${name}`;
  try{await _saveShiftsToStorage();}catch(e){}
}

async function deleteShiftDef(key){
  if(!confirm(`למחוק את המשמרת "${SHIFT_LABELS[key]||key}"?`))return;
  delete SHIFT_HOURS[key];
  delete SHIFT_LABELS[key];
  delete SHIFT_COLORS[key];
  delete SHIFT_BORDERS[key];
  try{await _saveShiftsToStorage();}catch(e){}
  renderShiftsDefList();
  showToast(`🗑️ המשמרת נמחקה`,'success');
}

async function addCustomShiftDef(){
  const name=prompt('שם המשמרת החדשה (לדוגמה: "לילה"):');
  if(!name||!name.trim())return;
  const key='shift_'+name.trim().replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_֐-׿]/g,'');
  if(SHIFT_HOURS[key]){showToast('משמרת בשם זה כבר קיימת','warning');return;}
  SHIFT_HOURS[key]={s:'06:00',e:'14:00'};
  SHIFT_LABELS[key]='⏰ '+name.trim();
  SHIFT_COLORS[key]='#f0fff4';
  SHIFT_BORDERS[key]='#a0d8b3';
  try{await _saveShiftsToStorage();}catch(e){}
  renderShiftsDefList();
  showToast(`✅ המשמרת "${name}" נוספה`,'success');
}

// ─── FIX 2: Custom shift in sched modal dropdown ──────────
function buildShiftOptions(currentVal){
  const baseOpts=Object.keys(SHIFT_HOURS)
    .filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden)
    .map(k=>`<option value="${k}"${currentVal===k?' selected':''}>${SHIFT_LABELS[k]||k}</option>`)
    .join('');
  const customOpt=`<option value="custom"${currentVal==='custom'?' selected':''}>⏰ משמרת מותאמת</option>`;
  return `<option value="none">—</option>${baseOpts}${customOpt}`;
}

function jumpToToday(){
  currentDate=_localDateStr(new Date());
  window._taskReportsCache={};window._taskReportsCacheDate=null;
  try{updateDateLabel();}catch(e){}
  try{renderInstrTripJournal();}catch(e){}
  try{loadTaskReportsForDate(currentDate).then(()=>renderTodayTasks()).catch(()=>renderTodayTasks());}catch(e){renderTodayTasks();}
  try{renderCalendar();}catch(e){}
  try{renderDashboard();}catch(e){}
  try{renderDailyScheduleSummary();}catch(e){}
}
// ─── FIX 4+5: Instructor trip journal ────────────────────

function renderInstrTripJournal(){
  const tbody=document.getElementById('myTripsList');
  if(!tbody)return;

  // Update date label
  const lblEl=document.getElementById('instrDateLabel');
  const isToday=(currentDate===_localDateStr(new Date()));
  const backBtn=document.getElementById('instrBackToTodayBtn');
  if(backBtn)backBtn.style.display=isToday?'none':'inline-block';
  if(lblEl){
    const d=new Date(currentDate+'T12:00:00');
    const dStr=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'long',year:'numeric'});
    lblEl.innerHTML=isToday?dStr:`${dStr} <span style="background:#fff3cd;color:#8a6d1a;border-radius:5px;padding:1px 6px;font-size:11px;font-weight:bold;margin-right:4px;">לא היום</span>`;
    lblEl.style.color=isToday?'var(--primary)':'#b8860b';
  }

  // Filter trips for this instructor
  const myTrips=trips.filter(t=>t.name===currentUserName).sort((a,b)=>{
    const aM=(a.timeline&&a.timeline[0])?(a.timeline[0].startMin??a.timeline[0].start??999):999;
    const bM=(b.timeline&&b.timeline[0])?(b.timeline[0].startMin??b.timeline[0].start??999):999;
    return aM-bM;
  });

  if(!myTrips.length){
    tbody.innerHTML=`<tr><td colspan="7" style="text-align:center;color:#aaa;padding:18px;">אין נסיעות ביום זה</td></tr>`;
    return;
  }

  const nowM=new Date().getHours()*60+new Date().getMinutes();
  const today=new Date().toISOString().slice(0,10);

  const myKey=currentUserName.replace(/[.#$[\]/]/g,'_');
  const mySt=instrStatuses[myKey]||{status:'idle',tripIdx:-1};

  tbody.innerHTML=myTrips.map((t,tIdx)=>{
    if(!t.timeline||!t.timeline.length){
      return`<tr><td colspan="7" style="color:#aaa;font-size:12px;">נסיעה ללא נתוני מסלול</td>
        <td><button class="btn-sm del" onclick="delTrip('${t.id}')">🗑️</button></td></tr>`;
    }
    const last=t.timeline[t.timeline.length-1];
    const endMin=last.endMin||0;
    const loc=t.isDepotLesson?'דיפו':(last.id.includes('N')?'נווה יעקב':last.id.includes('O')?'הדסה':'דיפו');
    const routeStr=_routeLabel(t);
    const lessons=_tripLessonStats(t).lessons.toFixed(1);
    const delayTag=t.delayMin>0?`<span style="color:var(--warning);font-size:11px;"> (+${t.delayMin} דק')</span>`:'';
    const tripStartMin=timeToMin(t.startStr||'00:00');
    const isStarted=currentDate===today&&tripStartMin<=nowM;
    const isEnded=currentDate===today&&endMin<=nowM;
    const isOnThis=mySt.status==='on-trip'&&mySt.tripIdx===tIdx;
    const isOnOther=mySt.status==='on-trip'&&mySt.tripIdx!==tIdx;

    // Status column logic
    const _confSet=mySt.confirmedTrips||{};
    const isReturned=!!_confSet[tIdx]||(mySt.status==='returned'&&mySt.tripIdx===tIdx);
    const tripStarted=currentDate===today&&tripStartMin<=nowM;
    const tripPast=currentDate===today&&endMin<nowM;
    const effectiveIsReturned=isReturned&&(currentDate!==today||endMin<=nowM);
    const _stl='width:82px;padding:5px 0;border:none;border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold;';

    let statusBtn='';
    if(effectiveIsReturned){
      statusBtn='<span style="font-size:12px;color:#27ae60;font-weight:bold;">✓ בוצע</span>';
    } else if(isOnThis){
      statusBtn='<button onclick="_doChazarti('+tIdx+')" style="'+_stl+'background:#e74c3c;color:white;">🏁 חזרתי</button>';
    } else if(tripPast&&!isOnOther){
      statusBtn='<button onclick="_confirmTripRetro('+tIdx+')" style="'+_stl+'background:#e74c3c;color:white;font-size:11px;">⚠️ אשר נסיעה</button>';
    } else if(tripStarted&&!isOnOther){
      statusBtn='<button onclick="_trySetOnTrip('+tIdx+')" style="'+_stl+'background:#27ae60;color:white;">✅ יצאתי</button>';
    } else if(isOnOther){
      statusBtn='<span style="font-size:10px;color:#aaa;text-align:center;display:block;">בנסיעה<br>אחרת</span>';
    }

    return`<tr id="instr-row-${t.id}">
      <td data-label="מסלול">${t.isDepotLesson
        ? `<small style="cursor:pointer;color:#16a085;text-decoration:underline dotted;" onclick="toggleDepotChecklist('${t.id}','instr')" title="לחץ לסימון שיעורי דיפו">${_esc(routeStr)}</small>`
        : `<small title="${routeStr}">${routeStr.length>22?routeStr.slice(0,22)+'…':routeStr}</small>`}</td>
      <td data-label="יציאה">${t.startStr}${delayTag}</td>
      <td data-label="סיום">${toHHMM(endMin)}</td>
      <td style="color:var(--danger);font-weight:bold;font-size:12px;">${toHHMM(endMin+75)}</td>
      <td data-label="שיעורים" style="font-weight:bold;color:var(--primary);">${lessons}</td>
      <td data-label="מיקום">${loc}</td>
      <td style="text-align:center;padding:4px;">${statusBtn}</td>
      <td data-label="פעולות">
        <button class="btn-sm edit" onclick="openTripEditModal('${t.id}')" title="ערוך מסלול">✏️</button>
        ${isStarted?`<button class="btn-sm delay" onclick="openDelayModal('${t.id}')" title="הוסף עיכוב" style="background:#fff3cd;border:1px solid #f0ad4e;color:#856404;">⏱️</button>`:''}
        <button class="btn-sm del" onclick="delTrip('${t.id}')" title="מחק נסיעה">🗑️</button>
        <button class="btn-sm" onclick="openTraineeAssign('${t.id}')" title="שייך חניכים לנסיעה" style="background:#8e44ad;color:white;border-color:#8e44ad;">🎓</button>
      </td>
    </tr>${t.isDepotLesson ? `<tr id="depotChecklist_instr_${t.id}" style="display:none;background:#f4fdf9;">
      <td colspan="8" style="padding:10px 16px;">
        <div style="font-size:12px;color:#16a085;font-weight:bold;margin-bottom:6px;">🏭 שיעורי דיפו — סמן שיעורים שביצעת בפועל (ללא שעות קבועות):</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${Array.from({length:6}, (_,i)=>{
              const item=(t.depotChecklist&&t.depotChecklist[i])||{done:false};
              return `<label style="display:flex;align-items:center;gap:5px;font-size:12px;background:${item.done?'#d4f7e8':'white'};border:1px solid ${item.done?'#27ae60':'#ddd'};border-radius:7px;padding:5px 10px;cursor:pointer;">
                <input type="checkbox" ${item.done?'checked':''} onchange="toggleDepotItem('${t.id}',${i})" style="width:14px;height:14px;margin:0;accent-color:#27ae60;">
                שיעור ${i+1}
              </label>`;
            }).join('')}
        </div>
      </td>
    </tr>` : ''}`;
  }).join('');
}

// ─── FIX 5: Full edit actions in admin trip journal ───────

function openEditTripModal(id){
  // Full edit: route + delay
  startEdit(id);
  const ms=document.getElementById('manualSection');
  if(ms)ms.open=true;
  const plannerSection=document.querySelector('.day-planner-section');
  if(plannerSection)plannerSection.scrollIntoView({behavior:'smooth',block:'start'});
  showToast('✏️ ניתן לערוך את המסלול ולשמור','info');
}

// ─── Hook into renderLog to call instructor version too ───

// Hook renderLog to also update instructor journal
const _renderLogOrig=window.renderLog;
window.renderLog=function(){
  if(_renderLogOrig) _renderLogOrig();
  if(currentRole==='instructor') renderInstrTripJournal();
};
renderLog=window.renderLog;

// Hook openSettings to render shifts panel
document.addEventListener('click',e=>{
  if(e.target.closest&&e.target.closest('[onclick*="openSettings"]')){
    setTimeout(()=>renderShiftsDefList(),80);
  }
});



