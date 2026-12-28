// ═══════════════════════════════════════════════════════════
// AUTO-GENERATE TRIPS — MULTI-DAY SELECTION MODAL
// ═══════════════════════════════════════════════════════════

function openAutoGenModal(){
  const datesWithEntries=[];
  Object.keys(schedData).sort().forEach(date=>{
    const entries=(schedData[date]||[]).filter(e=>{
      if(e.status!=='approved'&&e.status!=='pending')return false;
      if(_instrNotInService(e.name,date))return false; // #306
      // Fix (2026-08-23, per Lavi): שיבוצי "חופש" (יום חופש) לא אמורים להופיע כאן
      // בכלל — אין נסיעה לתכנן למישהו שמשובץ לחופש. אותה בדיקה בדיוק שכבר
      // קיימת במקומות אחרים בקוד (_isVacationShiftKey), לא רק isTrip.
      if(typeof _isVacationShiftKey==='function'&&_isVacationShiftKey(e.shift))return false;
      const tDef=taskDefs.find(t=>t.id===e.task);
      return tDef?tDef.isTrip:false;
    });
    if(entries.length) datesWithEntries.push({date,entries});
  });
  if(!datesWithEntries.length){
    showToast('לא נמצאו שיבוצים בלוח. הזן שיבוצים תחילה דרך "שיבוץ שבועי" או לחיצה על יום בלוח.','warning');
    return;
  }
  // Fix (2026-08-23, per Lavi — תיקון שני): הכוונה האמיתית הייתה "היום הנוכחי
  // ראשון ברשימה", לא "מהתאריך העתידי ביותר להיום". המיון הנכון הוא לפי מרחק
  // מוחלט מהיום הנוכחי (הקרוב ביותר להיום — עבר או עתיד — תמיד ראשון), כך
  // שבמערך תאריכים עתידיים בלבד הרשימה תתחיל מהיום/הקרוב אליו ותתקדם קדימה,
  // ובמערך תאריכים שכולם בעבר היא תתחיל מהקרוב ביותר לאחור.
  const _today=currentDate||_localDateStr(new Date());
  const _dayDiff=(d)=>Math.abs(new Date(d+'T12:00:00')-new Date(_today+'T12:00:00'));
  datesWithEntries.sort((a,b)=>_dayDiff(a.date)-_dayDiff(b.date));
  const listEl=document.getElementById('autoGenDateList');
  if(!listEl){showToast('שגיאה: רכיב חסר בדף','warning');return;}
  const SHIFT_LABELS={morning:'בוקר',afternoon:'צהריים',evening:'ערב',custom:'מותאם'};
  listEl.innerHTML=datesWithEntries.map(({date,entries})=>{
    const d=new Date(date+'T12:00:00');
    const label=d.toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
    // Fix: ברירת מחדל — רק היום הנוכחי מסומן ברמת היום; שאר הימים נשארים לא
    // מסומנים עד שלביא יבחר אותם ידנית.
    const dayChecked=(date===currentDate)?'checked':'';
    // Fix: תיבת סימון נפרדת לכל מדריך (מסומנת כברירת מחדל) כדי לאפשר לייצר
    // נסיעות רק לחלק מהמדריכים המשובצים לאותו יום.
    const instrList=entries.map(e=>`<label style="font-size:11px;background:#eaf2fb;border-radius:4px;padding:2px 6px 2px 4px;margin:2px 1px;display:inline-flex;align-items:center;gap:4px;cursor:pointer;">
        <input type="checkbox" class="autogen-instr-cb" data-date="${date}" value="${_esc(e.name)}" checked style="width:13px;height:13px;margin:0;accent-color:var(--secondary);">
        ${_esc(e.name)} (${_esc(SHIFT_LABELS[e.shift]||e.shift)})
      </label>`).join('');
    return`<div style="padding:10px 0;border-bottom:1px solid #f0f4f8;">
      <label style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;">
        <input type="checkbox" class="autogen-date-cb" value="${date}" ${dayChecked} style="width:16px;height:16px;margin-top:2px;accent-color:var(--secondary);flex-shrink:0;">
        <div>
          <div style="font-weight:bold;font-size:13px;color:var(--primary);">${label}</div>
          <div style="margin-top:4px;">${instrList}</div>
        </div>
      </label>
    </div>`;
  }).join('');
  const rp=document.getElementById('autoGenReplan');
  if(rp)rp.checked=false; // #303: תמיד נפתח כ"הוספה בלבד"
  const modal=document.getElementById('autoGenModal');
  if(modal){modal.classList.add('open');showToast(`נמצאו ${datesWithEntries.length} ימים עם שיבוצים`,'info');}
  else showToast('שגיאה: חלונית autoGenModal חסרה בדף','warning');
}

function closeAutoGenModal(){
  const m=document.getElementById('autoGenModal');
  if(m)m.classList.remove('open');
}

function autoGenSelectAll(checked){
  document.querySelectorAll('.autogen-date-cb').forEach(cb=>cb.checked=checked);
  document.querySelectorAll('.autogen-instr-cb').forEach(cb=>cb.checked=checked);
  showToast(checked?'✅ כל הימים והמדריכים נבחרו':'כל הבחירות בוטלו','info');
}

async function runAutoGenSelected(){
  const selected=[...document.querySelectorAll('.autogen-date-cb:checked')].map(cb=>cb.value);
  if(!selected.length){showToast('יש לבחור לפחות יום אחד','warning');return;}
  // Fix (2026-08-23, per Lavi): בנוסף לבחירת הימים, מכבדים גם אילו מדריכים
  // סומנו בפועל לכל יום (ולא כולם בהכרח) — שם+תאריך נאספים מהתיבות הפרטניות.
  const selectedInstrByDate={};
  document.querySelectorAll('.autogen-instr-cb:checked').forEach(cb=>{
    const d=cb.getAttribute('data-date');
    if(!selectedInstrByDate[d])selectedInstrByDate[d]=new Set();
    selectedInstrByDate[d].add(cb.value);
  });
  // #303: ברירת מחדל = הוספה בלבד למי שאין לו נסיעות. תכנון מחדש (מחיקה) רק בבחירה מפורשת ובאישור.
  const replan=!!document.getElementById('autoGenReplan')?.checked;
  const gap=(_settings&&_settings.defaultGap)||40;
  const breakMin_=(_settings&&_settings.minBreak)||75;
  let totalAdded=0,uidCounter=0;
  const baseTs=Date.now();
  const summaryLines=[];
  const skipped=[];
  const nowMin=new Date().getHours()*60+new Date().getMinutes();
  // שלב א': איסוף בלבד — שום דבר לא נכתב לפני האישור
  const plan=[];
  let delTrips=0,delWithTrainees=0;
  const delTrainees=new Set();
  for(const date of selected){
    const _selNames=selectedInstrByDate[date]||new Set(); // אף מדריך לא מסומן = אף אחד (ולא כולם)
    let entries=(schedData[date]||[]).filter(e=>{
      if(e.status!=='approved'&&e.status!=='pending')return false;
      const tDef=taskDefs.find(t=>t.id===e.task);
      if(!tDef?.isTrip)return false;
      return _selNames.has(e.name);
    });
    if(!entries.length)continue;
    let dateTrips=await loadTripsForDate(date);
    const isToday=(date===currentDate);
    const removedIds=[];
    if(replan){
      const names=new Set(entries.map(e=>e.name));
      dateTrips=dateTrips.filter(t=>{
        if(!names.has(t.name))return true; // לא מסומן — לא נוגעים
        if(isToday&&t.timeline&&t.timeline.length&&t.timeline[t.timeline.length-1].endMin<=nowMin)return true; // כבר בוצעה
        removedIds.push(String(t.id));
        delTrips++;
        if(t.assignedTrainees&&t.assignedTrainees.length){delWithTrainees++;t.assignedTrainees.forEach(x=>delTrainees.add(String(x)));}
        return false;
      });
    }else{
      const have=new Set(dateTrips.map(t=>t.name));
      entries.filter(e=>have.has(e.name)).forEach(e=>skipped.push(`${e.name} (${date})`));
      entries=entries.filter(e=>!have.has(e.name));
    }
    if(entries.length)plan.push({date,entries,dateTrips,removedIds});
  }
  if(delTrips>0){
    const msg=`תכנון מחדש ימחק ${delTrips} נסיעות קיימות`+(delWithTrainees?`,\nמתוכן ${delWithTrainees} עם שיוך חניכים (${delTrainees.size} חניכים). השיוך יימחק.`:'.')+'\n\nלהמשיך?';
    if(!confirm(msg)){showToast('התכנון בוטל — לא בוצע שינוי','info');return;}
  }
  closeAutoGenModal();
  if(!plan.length){
    showToast(skipped.length?'לכל המדריכים שנבחרו כבר יש נסיעות — לא בוצע שינוי':'לא נבחרו מדריכים לתכנון','warning');
    return;
  }
  showToast(`🔄 מתכנן נסיעות...`,'info');
  for(const {date,entries,dateTrips,removedIds} of plan){
    const removedIdsThisDate=removedIds;
    const removedCount=removedIds.length;
    let dayAdded=0;
    if(!entries.length){
      // No trip-task entries — just save cleaned trips if something was removed
      if(removedCount>0)try{await saveTripsForDate(date,dateTrips,removedIdsThisDate);}catch(e){}
      continue;
    }
    for(const entry of entries){
      const sh=SHIFT_HOURS[entry.shift]||{s:entry.startTime||'07:00',e:entry.endTime||'15:30'};
      let startMin=timeToMin(entry.shift==='custom'?entry.startTime:sh.s);
      let endMin=timeToMin(entry.shift==='custom'?entry.endTime:sh.e);
      if(endMin<=startMin)endMin+=24*60;
      // Override endMin if task has fixed durationHours
      const _tDefOrbus=taskDefs.find(t=>t.id===entry.task);
      if(_tDefOrbus&&_tDefOrbus.durationHours){endMin=startMin+Math.round(_tDefOrbus.durationHours*60);}
      const existingTls=dateTrips.filter(t=>t.name!==entry.name).map(t=>({name:t.name,timeline:t.timeline}));
      const row={name:entry.name,startMin,endMin,startSeg:'D3',endSeg:'any',breakMin:breakMin_};
      let instrTrips=[];
      try{instrTrips=buildInstructorTrips(row,[...existingTls],gap);}catch(e){console.warn('buildTrips error:',e);}
      instrTrips.forEach(t=>{
        dateTrips.push({id:`${baseTs}_${String(++uidCounter).padStart(5,'0')}`,name:entry.name,route:t.route.slice(),timeline:t.timeline.slice(),startStr:toHHMM(t.startMin),delayMin:0});
        dayAdded++;totalAdded++;
      });
    }
    if(dayAdded>0&&typeof tsdAttachNewTrips==='function')await tsdAttachNewTrips(date,dateTrips.filter(t=>String(t.id).startsWith(baseTs+'_')),dateTrips); // #306
    if(dayAdded>0||removedCount>0){try{await saveTripsForDate(date,dateTrips,removedIdsThisDate);}catch(e){console.warn('saveTripsForDate error:',e);}}
    summaryLines.push(`<b>${date}:</b> ${dayAdded} נסיעות (${entries.map(e=>e.name).join(', ')})`);
  }
  if(plan.some(p=>p.date===currentDate))await loadFromStorage();
  renderCalendar();
  if(totalAdded===0){
    showToast('לא נוצרו נסיעות — בדוק שיש שיבוצים עם מסלולים זמינים','warning');
    return;
  }
  // Show summary in assign modal
  const titleEl=document.getElementById('assignModalTitle');
  const previewEl=document.getElementById('assignPreview');
  const confirmBtn=document.getElementById('assignConfirmBtn');
  if(titleEl)titleEl.innerHTML='⚡ נסיעות נוצרו בהצלחה!';
  if(previewEl)previewEl.innerHTML=`
    <div style="background:#eafaf1;border-radius:9px;padding:14px;">
      <div style="font-size:15px;font-weight:bold;color:var(--success);margin-bottom:8px;">✅ ${totalAdded} נסיעות נוצרו ב-${plan.length} ימים</div>
      <div style="font-size:13px;color:#555;line-height:1.9;">${summaryLines.join('<br>')}</div>
      ${skipped.length?`<div style="font-size:12px;color:#e67e22;margin-top:8px;">לא שונו (כבר יש להם נסיעות): ${_esc(skipped.join(', '))}</div>`:''}
      <div style="font-size:12px;color:#888;margin-top:10px;">ניתן לצפות ולערוך בדפדוף בין ימים ב"תכנון יום הדרכה".</div>
    </div>`;
  if(confirmBtn)confirmBtn.style.display='none';
  // Add prominent close button to success screen
  if(previewEl){
    /* close button removed */
  }
  const assignModal=document.getElementById('assignModal');
  // Add close button to success screen
  if(previewEl){
    /* close button removed */
  }
  if(confirmBtn)confirmBtn.style.display='none';
  if(assignModal)assignModal.classList.add('open');
  showToast(`✅ ${totalAdded} נסיעות נוצרו בהצלחה!`,'success');
}

async function autoGenerateTripsFromSchedule(){
  openAutoGenModal();
}

async function loadTripsForDate(date){
  if(date===currentDate)return [...trips];
  // Fix #105 (Part A): demo mode must read its own localStorage trips, never the
  // real Firebase node -- otherwise auto-generate/copy-day pull real trips into the
  // demo working set and then write the merged result back (two-way contamination).
  if(_isDemoMode()){
    try{const raw=localStorage.getItem('trips_'+date);return raw?Object.values(JSON.parse(raw)).map(parseTrip):[];}catch(e){return [];}
  }
  if(window._fbDb){
    try{const snap=await _fbGet(_fbRef(_db,'trips/'+date));return snap.exists()?Object.values(snap.val()).map(parseTrip):[];}catch(e){return [];}
  }else{
    try{const raw=localStorage.getItem('trips_'+date);return raw?JSON.parse(raw).map(parseTrip):[];}catch(e){return [];}
  }
}

async function saveTripsForDate(date,tripsArr,deletedIds){
  if(date===currentDate){
    if(Array.isArray(deletedIds))deletedIds.forEach(id=>window._pendingTripDeletes.add(String(id)));
    trips=tripsArr;await saveToStorage();return;
  }
  // Fix #105 (Part A): same demo guard as loadTripsForDate() above -- never write a
  // non-today demo date's trips to the real Firebase trips/{date} node.
  if(_isDemoMode()){
    try{const obj={};tripsArr.forEach(t=>{obj[t.id]=t;});localStorage.setItem('trips_'+date,JSON.stringify(obj));}catch(e){}
    return;
  }
  if(window._fbDb){
    // 2026-09-07, לפי בקשת לביא: #197 — אותו תיקון כמו ב-saveToStorage: .update()
    // במקום .set(), כדי לא לדרוס בשקט נסיעות שנוספו לאותו תאריך במקביל ע"י מישהו
    // אחר; מחיקות אמיתיות (deletedIds, מועברות במפורש ע"י הקורא) מתבצעות בנפרד.
    try{
      const obj={};tripsArr.forEach(t=>{obj[t.id]=t;});
      if(Object.keys(obj).length) await _fbRef(_db,'trips/'+date).update(obj);
      if(Array.isArray(deletedIds)){
        for(const id of deletedIds){ try{ await _fbRef(_db,'trips/'+date+'/'+id).remove(); }catch(e){} }
      }
    }catch(e){console.warn('saveTripsForDate Firebase error:',e);}
  }else{
    try{localStorage.setItem('trips_'+date,JSON.stringify(tripsArr));}catch(e){}
  }
}

// ═══════════════════════════════════════════════════════════

function _populateSettingsInline(){
  // Sync current settings values into inline fields
  const getVal=(id)=>{const e=document.getElementById(id);return e?e.value:null;};
  const pairs=[
    ['s_N1','si_N1'],['s_N2','si_N2'],['s_L1','si_L1'],['s_L2','si_L2'],
    ['s_O1','si_O1'],['s_O2','si_O2'],['s_D3','si_D3'],['s_D4','si_D4'],
    ['s_TURN','si_TURN'],['s_TURN_ORA','si_TURN_ORA'],['s_TURN_HADAS','si_TURN_HADAS'],
    ['s_defaultGap','si_defaultGap'],['s_shiftLen','si_shiftLen'],
    ['s_minBreak','si_minBreak'],['s_maxPerSeg','si_maxPerSeg'],
    ['s_checkInBuffer','si_checkInBuffer'],
    ['s_d4Start','si_d4Start'],['s_d4End','si_d4End']
  ];
  // First populate the modal fields (runs existing openSettings logic)
  try{
    const modal=document.getElementById('settingsModal');
    const wasOpen=modal.classList.contains('open');
    if(!wasOpen){
      // Run populate logic without opening modal
      _populateSettingsFields();
    }
  }catch(e){}
  // Then copy modal field values to inline fields
  pairs.forEach(([srcId,dstId])=>{
    const src=document.getElementById(srcId);
    const dst=document.getElementById(dstId);
    if(src&&dst)dst.value=src.value;
  });
  ['si_pass1','si_pass2','si_mentorPass1','si_mentorPass2'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.value='';
  });
  _populateSiShifts();
  _populateSiInstrs();
  try{_populateManagerNameFields();}catch(e){}
  _populateSiMentors();
  _populateSiRoutes();
  // Activate first sub-tab
  const firstBtn=document.querySelector('#settingsSection .stab');
  if(firstBtn)switchSettingsTab('segs',firstBtn);
}

function _populateSiShifts(){
  const src=document.getElementById('shiftsDefList');
  const dst=document.getElementById('si_shiftsDefList');
  if(src&&dst)dst.innerHTML=src.innerHTML;
  const tsrc=document.getElementById('taskDefsList');
  const tdst=document.getElementById('si_taskDefsList');
  if(tsrc&&tdst)tdst.innerHTML=tsrc.innerHTML;
}

function _populateSiInstrs(){
  const src=document.getElementById('settingsInstrList');
  const dst=document.getElementById('si_settingsInstrList');
  if(src&&dst)dst.innerHTML=src.innerHTML;
  const t=document.getElementById('instrListTitle');
  const ti=document.getElementById('si_instrListTitle');
  if(t&&ti)ti.textContent=t.textContent;
}

function _populateSiMentors(){
  renderSettingsMentorList();
  const src=document.getElementById('settingsMentorList');
  const dst=document.getElementById('si_settingsMentorList');
  if(src&&dst)dst.innerHTML=src.innerHTML;
  // Course visibility is now in TraineeSystem mentors tab — not here
  const t=document.getElementById('mentorListTitle');
  const ti=document.getElementById('si_mentorListTitle');
  if(t&&ti)ti.textContent=t.textContent;
}

function _populateSiRoutes(){
  const src=document.getElementById('savedRoutesList');
  const dst=document.getElementById('si_savedRoutesList');
  if(src&&dst)dst.innerHTML=src.innerHTML;
}

function _showTraineeReport(){
  if(typeof TraineeSystem!=='undefined'&&typeof TraineeSystem.showReports==='function'){
    TraineeSystem.showReports();
  } else {
    showToast('יש לפתוח תחילה את טאב חניכים ומשובים','warning');
  }
}

// 2026-08-19: כלי מנהל — דיווחי חניכים ישנים (מלפני התיקון) נשמרו עם ציונים אך
// בלי lessonNums, כך שהרכבת/מד ההתקדמות אף פעם לא זזה בגללם ולא סומנו כ"בוצע".
// הכלי מאתר את כל הדיווחים ה"תקועים" האלה ומאפשר שיוך מספר שיעור בדיעבד.
const NUMBERED_MISSIONS = ['קורס מעשי סיטאדיס','קורס מעשי','קורס','קורס מעשי אורבוס','חניכה'];

function _parseLessonNumsInput(raw){
  const out = [];
  (raw||'').split(',').forEach(part => {
    part = part.trim();
    if (!part) return;
    if (part.includes('-')) {
      const [a,b] = part.split('-').map(s=>parseInt(s.trim(),10));
      if (!isNaN(a) && !isNaN(b)) for (let n=Math.min(a,b); n<=Math.max(a,b); n++) out.push(n);
    } else {
      const n = parseInt(part,10);
      if (!isNaN(n)) out.push(n);
    }
  });
  return [...new Set(out)].sort((a,b)=>a-b);
}

async function openStuckLessonsManager(){
  document.getElementById('stuckLessonsOverlay')?.remove(); // מונע חלוניות כפולות
  showToast('⏳ סורק דיווחים...','info');

  if (typeof TraineeSystem !== 'undefined' && !(TraineeSystem.courses?.length)
      && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
    try {
      if (!TraineeSystem.coursesRef) TraineeSystem.initFirebase();
      await TraineeSystem.loadCourses();
    } catch(e) { console.warn('[stuckLessons] course load failed:', e); }
  }

  const groups = [];
  if (typeof TraineeSystem !== 'undefined') {
    if (Array.isArray(TraineeSystem.courses) && TraineeSystem.courses.length) {
      TraineeSystem.courses.forEach(c => groups.push({ courseId: c.id, trainees: c.trainees||[] }));
    } else if (Array.isArray(TraineeSystem.trainees)) {
      groups.push({ courseId: null, trainees: TraineeSystem.trainees });
    }
  }

  const stuck = [];
  groups.forEach(({courseId, trainees}) => {
    trainees.forEach(t => {
      (t.lessons||[]).forEach((les, idx) => {
        if (!NUMBERED_MISSIONS.includes(les.mission)) return;
        if (les.lessonNums && les.lessonNums.length) return;
        const hasScore = [1,2,3,4,5].some(n => les['s'+n] != null);
        if (!hasScore && !les.note && !les.extraDesc) return;
        stuck.push({ traineeId: t.id, traineeName: t.name, courseId, lesson: les, idx });
      });
    });
  });
  stuck.sort((a,b) => (a.lesson.date||'').localeCompare(b.lesson.date||''));

  window._stuckLessonsData = stuck;

  const overlay = document.createElement('div');
  overlay.id = 'stuckLessonsOverlay';
  overlay.className = 'log-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9800;display:flex;align-items:center;justify-content:center;';

  const rowsHtml = stuck.length ? stuck.map((s,i) => {
    const scoresStr = [1,2,3,4,5].map(n => s.lesson['s'+n]).filter(v=>v!=null).join('/') || '—';
    return `<tr id="stuck-row-${i}" style="border-bottom:1px solid #f0f0f0;">
      <td style="padding:7px 9px;font-size:11px;color:#888;white-space:nowrap;">${_esc(s.lesson.date||'—')}</td>
      <td style="padding:7px 9px;font-size:12px;font-weight:bold;">${_esc(s.traineeName)}</td>
      <td style="padding:7px 9px;font-size:11px;color:#555;">${_esc(s.lesson.ins||'—')}</td>
      <td style="padding:7px 9px;font-size:11px;">${_esc(s.lesson.mission||'')}</td>
      <td style="padding:7px 9px;font-size:11px;text-align:center;">${scoresStr}</td>
      <td style="padding:7px 9px;">
        <div style="display:flex;gap:4px;align-items:center;">
          <input type="text" id="stuck-input-${i}" placeholder="לדוגמה: 23 או 23-24" style="width:100px;padding:4px 6px;border:1.5px solid #ddd;border-radius:6px;font-size:12px;">
          <button onclick="_saveStuckLessonNum(${i})" style="width:auto;padding:4px 10px;background:var(--success);color:white;border:none;border-radius:6px;font-size:11px;font-weight:bold;cursor:pointer;">💾</button>
        </div>
      </td>
    </tr>`;
  }).join('') : `<tr><td colspan="6" style="text-align:center;padding:24px;color:#aaa;">✅ לא נמצאו דיווחים תקועים — כל הדיווחים כוללים מספר שיעור</td></tr>`;

  overlay.innerHTML = `
    <div style="background:white;border-radius:16px;width:min(880px,96vw);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">🔧 שיוך מספרי שיעור לדיווחים ישנים <span style="font-size:11px;font-weight:400;color:#888;">(${stuck.length} דיווחים)</span></h3>
        <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
      </div>
      <div style="padding:10px 20px;font-size:11px;color:#888;">דיווחים עם ציונים/הערות אך בלי מספר שיעור משויך — עד לשיוך, לא נכללים בהתקדמות במסלול. ניתן להזין מספר בודד (23) או טווח (23-24).</div>
      <div style="overflow-y:auto;flex:1;padding:0 20px 16px;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="background:#f8faff;position:sticky;top:0;">
            <th style="padding:7px 9px;text-align:right;font-size:11px;color:#888;">תאריך</th>
            <th style="padding:7px 9px;text-align:right;font-size:11px;color:#888;">חניך</th>
            <th style="padding:7px 9px;text-align:right;font-size:11px;color:#888;">מדריך</th>
            <th style="padding:7px 9px;text-align:right;font-size:11px;color:#888;">משימה</th>
            <th style="padding:7px 9px;text-align:center;font-size:11px;color:#888;">ציונים</th>
            <th style="padding:7px 9px;text-align:right;font-size:11px;color:#888;">מספר שיעור</th>
          </tr></thead>
          <tbody id="stuck-lessons-tbody">${rowsHtml}</tbody>
        </table>
      </div>
    </div>`;
  document.body.appendChild(overlay);
}

async function _saveStuckLessonNum(i){
  const s = window._stuckLessonsData?.[i];
  if (!s) return;
  const input = document.getElementById(`stuck-input-${i}`);
  const nums = _parseLessonNumsInput(input?.value);
  if (!nums.length) { showToast('יש להזין מספר שיעור תקין', 'warning'); return; }

  s.lesson.lessonNums = nums;

  try {
    if (typeof TraineeSystem !== 'undefined') {
      if (typeof _isDemoMode === 'function' && _isDemoMode()) {
        try { _saveDemoTraineeData(TraineeSystem.trainees, TraineeSystem.instructors); } catch(e) {}
      } else if (s.courseId && TraineeSystem.coursesRef) {
        // 2026-08-19: לא persist() הגנרי — הוא שומר רק את this.currentCourseId,
        // וחניך "תקוע" עשוי להיות בקורס אחר לגמרי מזה שפעיל כרגע במסך. שמירה
        // ישירה לקורס הנכון מונעת אובדן שקט של השיוך בטעינה הבאה.
        const course = TraineeSystem.courses.find(c => c.id === s.courseId);
        await TraineeSystem._refreshLessonsBeforeWrite(s.courseId, course?.trainees || [], [s.traineeId]);
        const tData = {};
        (course?.trainees || []).forEach(t => { tData[TraineeSystem._fbKey(t.id)] = t; });
        await TraineeSystem.coursesRef.child(s.courseId).child('trainees').set(tData);
      } else {
        TraineeSystem.persist();
      }
      if (TraineeSystem.currentId === s.traineeId) TraineeSystem.renderDetail();
      TraineeSystem.renderList();
      // 2026-08-19: תיקון באג — התפלגות שלבים/רמות בדשבורד ממוטמנת (window._traineeSummaryCache)
      // ולא מתעדכנת לבד. בלי איפוס מפורש, השיוך "לא נראה" בדשבורד למרות שנשמר בפועל.
      window._traineeSummaryCache = null;
      try { _renderTraineeSummaryPanel(); } catch(e) {}
    }
  } catch(e) { console.warn('save stuck lesson:', e); showToast('שגיאה בשמירה', 'warning'); return; }

  _logAction('fix_stuck_lesson', `שויך מספר שיעור ${nums.join(',')} ל${s.traineeName} (${s.lesson.date})`);
  const row = document.getElementById(`stuck-row-${i}`);
  if (row) { row.style.background = '#eafaf1'; row.style.opacity = '0.6'; if(input) input.disabled = true; }
  showToast('✅ מספר השיעור שויך', 'success');
}

function _populateSettingsFields(){
  // Populate the modal s_* fields from current settings
  const cfg=loadSettings();
  const map={
    s_N1:'N1',s_N2:'N2',s_L1:'L1',s_L2:'L2',
    s_O1:'O1',s_O2:'O2',s_D3:'D3',s_D4:'D4',
    s_TURN:'TURN',s_TURN_ORA:'TURN_ORA',s_TURN_HADAS:'TURN_HADAS',
    s_defaultGap:'defaultGap',s_shiftLen:'shiftLen',
    s_minBreak:'minBreak',s_maxPerSeg:'maxPerSeg',
    s_checkInBuffer:'checkInBuffer',
    s_d4Start:'d4Start',s_d4End:'d4End'
  };
  Object.entries(map).forEach(([elId,key])=>{
    const el=document.getElementById(elId);
    if(el&&cfg[key]!==undefined)el.value=cfg[key];
  });
}

function openSettings(){
  // Navigate to inline settings section instead of modal
  if(typeof v100NavTo==='function'){
    v100NavTo('settings');
    return;
  }

  // Step 1: Open modal immediately — nothing can block this
  const modal=document.getElementById('settingsModal');

  if(!modal){console.error('settingsModal element not found');return;}

  // Highlight settings nav tab (but do NOT overwrite _v100ActiveTab)
  document.querySelectorAll('.v100-nav-tab').forEach(b=>b.classList.remove('v100-nav-active'));
  const settingsBtn = document.getElementById('navTabSettings');
  if(settingsBtn) settingsBtn.classList.add('v100-nav-active');

  // Step 2: Show first tab
  try{

    document.querySelectorAll('.settings-panel').forEach(p=>p.classList.remove('show'));

    document.querySelectorAll('.stab').forEach(b=>b.classList.remove('active'));

    const firstPanel=document.getElementById('stab-segs');

    if(firstPanel)firstPanel.classList.add('show');

    const firstBtn=document.querySelector('.stab');

    if(firstBtn)firstBtn.classList.add('active');

  }catch(e){}

  // Step 3: Populate fields
  try{

    const f=(id,val)=>{const el=document.getElementById(id);if(el&&val!==undefined)el.value=val;};

    const S=_settings||{};

    const D=DEFAULTS||{};

    f('s_N1',S.N1??D.N1);f('s_N2',S.N2??D.N2);

    f('s_L1',S.L1??D.L1);f('s_L2',S.L2??D.L2);

    f('s_O1',S.O1??D.O1);f('s_O2',S.O2??D.O2);

    f('s_D3',S.D3??D.D3);f('s_D4',S.D4??D.D4);

    f('s_TURN',S.TURN??D.TURN);f('s_TURN_ORA',S.TURN_ORA??D.TURN_ORA);

    f('s_TURN_HADAS',S.TURN_HADAS??D.TURN_HADAS);

    f('s_defaultGap',S.defaultGap??D.defaultGap);

    f('s_shiftLen',S.shiftLen??D.shiftLen);

    f('s_minBreak',S.minBreak??D.minBreak);

    f('s_maxPerSeg',S.maxPerSeg??0);

    f('s_checkInBuffer',S.checkInBuffer??D.checkInBuffer);

    f('s_d4Start',S.d4Start||'06:00');f('s_d4End',S.d4End||'19:00');

    f('sh_morning_s',SHIFT_HOURS?.morning?.s);f('sh_morning_e',SHIFT_HOURS?.morning?.e);

    f('sh_afternoon_s',SHIFT_HOURS?.afternoon?.s);f('sh_afternoon_e',SHIFT_HOURS?.afternoon?.e);

    f('sh_evening_s',SHIFT_HOURS?.evening?.s);f('sh_evening_e',SHIFT_HOURS?.evening?.e);

    const p1=document.getElementById('s_pass1');if(p1)p1.value='';

    const p2=document.getElementById('s_pass2');if(p2)p2.value='';

    const pe=document.getElementById('passErr');if(pe)pe.textContent='';

    const sv=document.getElementById('settingsSaved');if(sv)sv.classList.remove('show');

  }catch(e){console.warn('openSettings populate error:',e);}

  // Step 4: Render sub-lists
  try{if(typeof renderTaskDefsList==='function')renderTaskDefsList();}catch(e){}

  try{renderSettingsInstrList();}catch(e){}

  try{renderSavedRoutesList();}catch(e){}

  try{renderShiftsDefList();}catch(e){}

  // Step 5: Open it!
  modal.classList.add('open');

}




