// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: schedule  (sched entries, weekly, copy tools)   ║
// ╚══════════════════════════════════════════════════════════╝

async function submitSchedEntry(approved=false){

  const date=schedEditDate;if(!date)return;

  let savedCount=0;

  if(currentRole==='instructor'||currentRole==='mentor'){

    // Instructor simple form — single row for current user

    const name=currentUserName;

    const shift=document.getElementById('schedShiftInstr')?.value||'morning';

    const note=document.getElementById('schedNoteInstr')?.value.trim()||'';

    const sh=SHIFT_HOURS[shift];

    const startTime=shift==='custom'?document.getElementById('schedStartInstr')?.value||'07:00':sh.s;

    const endTime=shift==='custom'?document.getElementById('schedEndInstr')?.value||'15:30':sh.e;

    const task=currentRole==='mentor'?'':(taskDefs[0]?.id||'training'); // #311

    const id='e_'+Date.now();

    const entry={id,name,shift,task,startTime,endTime,note,status:approved?'approved':'pending',submittedBy:currentUserName,createdAt:Date.now(),role:currentRole};

    await saveSchedEntry(date,entry);

    savedCount=1;

    showToast('✅ בקשת השיבוץ נשלחה בהצלחה!','success');

    renderSchedEntriesList(date);

    // reset instructor form
    if(document.getElementById('schedNoteInstr')) document.getElementById('schedNoteInstr').value='';
    if(document.getElementById('schedShiftInstr')) document.getElementById('schedShiftInstr').value='morning';
    if(document.getElementById('schedCustomTimesInstr')) document.getElementById('schedCustomTimesInstr').style.display='none';

  } else {

    // Manager table form — iterate all rows

    const rows=document.querySelectorAll('#schedAssignBody .sched-assign-row');

    const errors=[];

    for(const row of rows){

      const isCustom=row.classList.contains('sched-custom-row');

      let name='';

      if(isCustom){

        const nameInput=row.querySelector('.sched-row-custom-name');

        name=nameInput?nameInput.value.trim():'';

        if(!name)continue; // skip empty custom rows

      } else {

        name=row.dataset.name||row.querySelector('.sched-assign-name')?.textContent||'';

      }

      const shiftSel=row.querySelector('.sched-row-shift');

      const shift=shiftSel?shiftSel.value:'morning';

      if(!shift||shift==='none')continue; // skip rows with no shift selected

      const taskSel=row.querySelector('.sched-row-task');

      const task=taskSel?taskSel.value:(taskDefs[0]?.id||'training');

      const noteInput=row.querySelector('.sched-row-note');

      const note=noteInput?noteInput.value.trim():'';

      const sh=SHIFT_HOURS[shift];

      const startTime=shift==='custom'?'07:00':(sh?sh.s:'07:00');

      const endTime=shift==='custom'?'15:30':(sh?sh.e:'15:30');

      const id='e_'+Date.now()+'_'+savedCount;

      const entry={id,name,shift,task,startTime,endTime,note,status:approved?'approved':'pending',submittedBy:currentUserName,createdAt:Date.now()};

      await saveSchedEntry(date,entry);

      savedCount++;

    }

    if(savedCount===0){

      alert('לא נבחרו שיבוצים. יש לבחור משמרת לפחות למדריך אחד.');

      return;

    }

    showToast(`✅ ${savedCount} שיבוצים נשמרו בהצלחה!`,'success');

    renderSchedEntriesList(date);

    // Reset table to "לא משובץ" and clear notes

    const allRows=document.querySelectorAll('#schedAssignBody .sched-assign-row');

    allRows.forEach(row=>{

      const shiftSel=row.querySelector('.sched-row-shift');

      if(shiftSel){shiftSel.value='none';row.style.background='';}

      const noteInput=row.querySelector('.sched-row-note');

      if(noteInput) noteInput.value='';

      // Remove custom rows

      if(row.classList.contains('sched-custom-row')) row.remove();

    });

  }

}

// Adds a new row at the bottom with a free-text instructor name input

function addCustomSchedRow(){

  const tbody=document.getElementById('schedAssignBody');

  if(!tbody)return;

  const shiftOpts=`${Object.keys(SHIFT_HOURS).filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden).map(k=>`<option value="${k}">${_shiftFullLabel(k)}</option>`).join('')}<option value="custom">⏰ משמרת מותאמת</option>`;

  const taskOpts='<option value="" selected>— ללא משימה —</option>'
    +(taskDefs.length
      ?taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}">${_esc(t.icon||'')} ${_esc(t.label)}</option>`).join('')
      :'<option value="training">🚇 הדרכה</option>');

  const isMentorModeNow=(_schedTableMode==='mentor');
  const row=document.createElement('tr');

  row.className='sched-assign-row sched-custom-row';
  row.dataset.schedRole=isMentorModeNow?'mentor':'instructor';
  if(isMentorModeNow) row.style.background='#fdf5ff';

  row.innerHTML=`

    <td><input type="text" class="sched-row-custom-name" placeholder="${isMentorModeNow?'שם חונך...':'שם מדריך...'}" style="font-weight:bold;"></td>

    <td><select class="sched-row-shift" onchange="handleSchedRowShiftChange(this)">${shiftOpts}</select></td>

    <td><select class="sched-row-task">${taskOpts}</select></td>

    <td><input type="text" class="sched-row-note" placeholder="הערה..."></td>

    <td><button class="sched-del-row-btn" onclick="this.closest('tr').remove()" title="הסר שורה">×</button></td>`;

  tbody.appendChild(row);

  const nameInput=row.querySelector('.sched-row-custom-name');

  if(nameInput) nameInput.focus();

}

function resetSchedForm(){

  // kept for backwards compat — no-op in new design

}

function addAnotherSchedEntry(){

  addCustomSchedRow();

}



// Point 7: reset day

async function resetDaySchedule(){

  if(!schedEditDate){alert('יש לפתוח שיבוץ של יום ספציפי');return;}

  if(!safeConfirm('⚠️ האם אתה בטוח שברצונך לאפס את כל השיבוצים ליום זה? הפעולה בלתי הפיכה.')) return;

  const date=schedEditDate;

  const yearMonth = date.substring(0,7);

  try{

    await _fbSet(_fbRef(_db,`schedule/${yearMonth}/${date}`),null);

    showToast('✅ כל השיבוצים ליום אופסו', 'success');

    closeSchedModal();

    renderCalendar();

  }catch(e){alert('שגיאה באיפוס');}

}

async function approveEntry(date,id){

  await updateSchedStatus(date,id,'approved');

  showToast('✅ שיבוץ אושר בהצלחה!', 'success'); // point 5

  renderSchedEntriesList(date);

}

async function rejectEntry(date,id){

  await updateSchedStatus(date,id,'rejected');

  renderSchedEntriesList(date);

}

async function deleteEntry(date,id){

  // Find the entry to get the instructor name before deleting
  const entry=(schedData[date]||[]).find(e=>e.id===id);
  const instrName=entry?.name;

  // Check if this instructor has trips on this date
  const instrTrips = date===currentDate
    ? trips.filter(t=>t.name===instrName)
    : await loadTripsForDate(date).then(arr=>arr.filter(t=>t.name===instrName)).catch(()=>[]);

  let deleteTrips=false;
  if(instrName && instrTrips.length>0){
    deleteTrips=confirm(
      `למחוק שיבוץ זה?\n\nשים לב: ל${instrName} יש ${instrTrips.length} נסיעות מתוכננות ביום זה.\nלחץ אישור כדי למחוק גם את הנסיעות, ביטול כדי למחוק שיבוץ בלבד.`
    );
    if(deleteTrips===null)return; // user cancelled entirely — but confirm returns bool, not null
  } else {
    if(!confirm('למחוק שיבוץ זה?'))return;
  }

  await deleteSchedEntry(date,id);

  // Delete instructor's trips for this date if confirmed
  if(deleteTrips && instrName){
    if(date===currentDate){
      trips.filter(t=>t.name===instrName).forEach(t=>window._pendingTripDeletes.add(String(t.id)));
      trips=trips.filter(t=>t.name!==instrName);
      await saveToStorage();
      renderLog();
    } else {
      try{
        const allDateTrips=await loadTripsForDate(date);
        const removedIds=allDateTrips.filter(t=>t.name===instrName).map(t=>String(t.id));
        const remaining=allDateTrips.filter(t=>t.name!==instrName);
        await saveTripsForDate(date,remaining,removedIds);
      }catch(e){console.warn('deleteEntry trips:',e);}
    }
    showToast(`🗑️ השיבוץ ו-${instrTrips.length} נסיעות של ${instrName} נמחקו`,'success');
  } else {
    showToast('🗑️ השיבוץ נמחק בהצלחה!','success');
  }

  renderSchedEntriesList(date);
  renderSchedAssignTable(date);
  renderCalendar();

}

// ═══════════════════════════════════════════════════════════

// POINT 2: AUTO-GENERATE TRIPS FROM SCHEDULE

// ═══════════════════════════════════════════════════════════

// MULTI-DAY SCHED TABS inside daily modal

// ═══════════════════════════════════════════════════════════

let _schedModalDates=[]; // array of date strings currently open in modal

let _schedModalActiveDate=null;

let _schedModalPendingSaves={}; // {date: [{name,shift,task,note},...]}

function initSchedModalDates(startDate){

  _schedModalDates=[startDate];

  _schedModalActiveDate=startDate;

  _schedModalPendingSaves={};

  renderSchedDayTabs();

}

function renderSchedDayTabs(){

  const tabsEl=document.getElementById('schedDayTabs');

  if(!tabsEl)return;

  tabsEl.innerHTML=_schedModalDates.map(date=>{

    const d=new Date(date+'T12:00:00');

    const label=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'numeric'});

    const isActive=date===_schedModalActiveDate;

    const hasEntries=(schedData[date]||[]).length>0||(_schedModalPendingSaves[date]&&_schedModalPendingSaves[date].length>0);

    return`<button onclick="switchSchedDayTab('${date}')" style="padding:6px 12px;border-radius:7px;border:2px solid ${isActive?'var(--secondary)':'#ddd'};background:${isActive?'var(--secondary)':'white'};color:${isActive?'white':'#555'};cursor:pointer;font-size:12px;font-weight:${isActive?'bold':'400'};position:relative;">

      ${label}${hasEntries?'<span style="position:absolute;top:-5px;right:-5px;width:8px;height:8px;border-radius:50%;background:#27ae60;border:1px solid white;"></span>':''}

    </button>`;

  }).join('');

}

function switchSchedDayTab(date){

  // Save current tab state before switching —
  // but only if the DOM actually has filled rows OR existing saves exist,
  // to avoid overwriting a freshly-restored tab with empty state.
  const _leavingDate=_schedModalActiveDate;
  const _domHasData=Array.from(document.querySelectorAll('#schedAssignBody .sched-assign-row'))
    .some(r=>{ const s=r.querySelector('.sched-row-shift'); return s&&s.value&&s.value!=='none'; });
  const _alreadySaved=(_schedModalPendingSaves[_leavingDate]||[]).length>0;
  if(_domHasData||!_alreadySaved) saveCurrentTabState();

  _schedModalActiveDate=date;

  schedEditDate=date;

  // Update modal title

  const d=new Date(date+'T12:00:00');

  document.getElementById('schedModalTitle').textContent=

    '📅 '+d.toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'long'});

  renderSchedEntriesList(date);

  renderSchedAssignTable(date);

  renderSchedDayTabs();

  // Restore AFTER tabs render — avoids Chrome reflow resetting select values
  restoreTabState(date);

}

// ══ Visual warning: flag shift rows with no task selected (red border) ══
// ══ + lock task selection entirely when the shift is a "vacation" type ══
function _isVacationShiftKey(key){
  return /חופש/.test((typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[key])||'');
}
function _applyTaskCellState(shiftVal, taskSel){
  if(!taskSel)return;
  const noShift=(!shiftVal||shiftVal==='none');
  const vac=_isVacationShiftKey(shiftVal);
  taskSel.disabled=vac;
  taskSel.title=vac?'לא רלוונטי — המדריך/חונך משובץ ל"חופש"':'';
  taskSel.classList.toggle('task-locked-vacation',vac);
  if(vac){taskSel.value='';taskSel.classList.remove('task-missing');}
  else if(noShift){taskSel.classList.remove('task-missing');} // no shift assigned at all → nothing to warn about
  else{taskSel.classList.toggle('task-missing', taskSel.value==='');}
}
function _sweepTaskMissing(root){
  root=root||document;
  // Daily table: main row (shift + task in same <tr>)
  root.querySelectorAll('tr.sched-assign-row').forEach(row=>{
    _applyTaskCellState(row.querySelector('.sched-row-shift')?.value, row.querySelector('.sched-row-task'));
    const shiftSel=row.querySelector('.sched-row-shift');
    _colorShiftSelect(shiftSel);
    if(shiftSel&&shiftSel.value==='custom'&&!row.querySelector('.sched-row-custom-times')){
      handleSchedRowShiftChange(shiftSel);
    }
  });
  // Daily table: extra-task rows follow the main row's shift for that instructor
  root.querySelectorAll('tr.sched-extra-task-row').forEach(row=>{
    const name=row.dataset.extraName;
    const mainRow=name&&document.querySelector(`#schedAssignBody tr.sched-assign-row[data-name="${CSS.escape(name)}"]`);
    if(mainRow) _applyTaskCellState(mainRow.querySelector('.sched-row-shift')?.value, row.querySelector('.sched-extra-task'));
  });
  // Weekly table: shift <td> and its next-sibling task <td>
  root.querySelectorAll('select.wsched-shift-sel').forEach(shiftSel=>{
    const taskSel=shiftSel.closest('td')?.nextElementSibling?.querySelector('.wsched-task-sel');
    _applyTaskCellState(shiftSel.value, taskSel);
    _colorShiftSelect(shiftSel);
  });
}
document.addEventListener('change',e=>{
  const sel=e.target;
  if(!sel||!sel.matches)return;
  if(sel.matches('select.sched-row-task, select.sched-extra-task, select.wsched-task-sel, .sched-row-shift, .wsched-shift-sel')){
    _sweepTaskMissing(sel.closest('table')||document);
  }
});
document.addEventListener('DOMContentLoaded',()=>{
  ['schedAssignBody','weeklySchedTable'].forEach(id=>{
    const el=document.getElementById(id);
    if(!el)return;
    _sweepTaskMissing(el);
    new MutationObserver(()=>_sweepTaskMissing(el)).observe(el,{childList:true,subtree:true});
  });
});

function saveCurrentTabState(){

  // Collect current table state into _schedModalPendingSaves

  const rows=document.querySelectorAll('#schedAssignBody .sched-assign-row');

  if(!rows.length||!_schedModalActiveDate)return;

  const saves=[];

  rows.forEach(row=>{
    if(row.classList.contains('sched-extra-task-row'))return; // handled below
    const isCustom=row.classList.contains('sched-custom-row');
    const name=isCustom?(row.querySelector('.sched-row-custom-name')?.value.trim()||'')
      :(row.dataset.name||'');
    const shift=row.querySelector('.sched-row-shift')?.value||'none';
    const task=row.querySelector('.sched-row-task')?.value||'';
    const note=row.querySelector('.sched-row-note')?.value.trim()||'';
    if(name&&shift!=='none') saves.push({name,shift,task,note,isCustom});
  });
  // Collect extra task rows (additional tasks per instructor)
  document.querySelectorAll('#schedAssignBody .sched-extra-task-row').forEach(row=>{
    const name=row.dataset.extraName||'';
    if(!name)return;
    // Find the main row shift for this instructor
    const mainRow=document.querySelector(`#schedAssignBody .sched-assign-row[data-name="${CSS.escape(name)}"]`);
    const shift=mainRow?.querySelector('.sched-row-shift')?.value||'none';
    if(shift==='none')return; // only save extra tasks if main row has a shift
    const task=row.querySelector('.sched-extra-task')?.value||'';
    const note=row.querySelector('.sched-extra-note')?.value.trim()||'';
    // Validate: skip if same task already in saves for this instructor (duplicate prevention)
    const isDup = saves.some(s => s.name===name && s.task===task);
    if(!isDup) saves.push({name,shift,task,note,isCustom:false,_extraTask:true});
  });

  // Only preserve self-added entries for instructors NOT rendered in the table
  // (truly self-added by instructors outside the regular assignment list)
  const _tableNames=new Set(saves.map(s=>s.name));
  const _existingDate = schedData[_schedModalActiveDate] || [];
  _existingDate.forEach(e => {
    if(!e._selfAdded) return; // only preserve instructor self-added entries
    if(_tableNames.has(e.name)) return; // if instructor IS in table, table controls their entries
    // Preserve entry for instructors not in the table at all
    const already = saves.some(s => s.id && s.id===e.id);
    if(!already) saves.push({...e});
  });
  _schedModalPendingSaves[_schedModalActiveDate]=saves;

}

function restoreTabState(date){

  const saved=_schedModalPendingSaves[date];

  if(!saved||!saved.length)return;

  // Re-apply saved selections on top of the rendered table

  saved.forEach(s=>{

    if(s.isCustom){

      // Add a custom row for it

      addCustomSchedRow();

      const tbodyEl=document.getElementById('schedAssignBody');

      const lastRow=tbodyEl?.querySelector('.sched-custom-row:last-child');

      if(lastRow){

        const nameInput=lastRow.querySelector('.sched-row-custom-name');

        if(nameInput)nameInput.value=s.name;

        const shiftSel=lastRow.querySelector('.sched-row-shift');

        if(shiftSel){shiftSel.value=s.shift;handleSchedRowShiftChange(shiftSel);}

        const taskSel=lastRow.querySelector('.sched-row-task');

        if(taskSel)taskSel.value=s.task;

        const noteInput=lastRow.querySelector('.sched-row-note');

        if(noteInput)noteInput.value=s.note;

      }

    } else {

      // Find existing row by name — use dataset comparison to avoid apostrophe/CSS selector issues
      const allRows=Array.from(document.querySelectorAll('#schedAssignBody .sched-assign-row'));
      const row=allRows.find(r=>r.dataset.name===s.name)||null;

      if(row){

        const shiftSel=row.querySelector('.sched-row-shift');

        if(shiftSel){shiftSel.value=s.shift;handleSchedRowShiftChange(shiftSel);}

        const taskSel=row.querySelector('.sched-row-task');

        if(taskSel)taskSel.value=s.task;

        const noteInput=row.querySelector('.sched-row-note');

        if(noteInput)noteInput.value=s.note;

      }

    }

  });

}

function addNextDayTab(){

  saveCurrentTabState();

  const lastDate=_schedModalDates[_schedModalDates.length-1];

  const d=new Date(lastDate+'T12:00:00');

  d.setDate(d.getDate()+1);

  const nextDate=d.toISOString().slice(0,10);

  if(!_schedModalDates.includes(nextDate)){

    _schedModalDates.push(nextDate);

  }

  switchSchedDayTab(nextDate);

}

function copyPrevDayToCurrentTab(){

  const idx=_schedModalDates.indexOf(_schedModalActiveDate);

  if(idx<=0){showToast('אין יום קודם להעתקה','warning');return;}

  const prevDate=_schedModalDates[idx-1];

  // Copy entries from previous day to current tab

  const prevEntries=schedData[prevDate]||[];

  if(!prevEntries.length&&!(_schedModalPendingSaves[prevDate]?.length)){

    showToast('אין שיבוצים ביום הקודם להעתקה','warning');return;

  }

  // Apply prev day's shifts to current table

  const prevSaves=_schedModalPendingSaves[prevDate]||prevEntries.map(e=>({name:e.name,shift:e.shift,task:e.task,note:e.note,isCustom:!_instrNames.includes(e.name)}));

  _schedModalPendingSaves[_schedModalActiveDate]=prevSaves.map(s=>({...s}));

  // Re-render and restore

  renderSchedAssignTable(_schedModalActiveDate);

  restoreTabState(_schedModalActiveDate);

  renderSchedDayTabs();

  showToast('📋 שיבוץ הועתק מהיום הקודם!','success');

}

// Update submitSchedEntry to handle all open tabs

async function submitAllSchedTabs(approved=false){

  // Save current tab first

  saveCurrentTabState();

  let totalSaved=0;

  for(const date of _schedModalDates){

    const saves=_schedModalPendingSaves[date]||[];

    // Also include current day's table rows if on active date

    const rowsForDate=date===_schedModalActiveDate

      ?collectTableRows()

      :saves;

    for(const s of rowsForDate){

      if(!s.name)continue;

      const isMentorRow = s.role === 'mentor';

      // Handle deletion if shift is 'none' or missing
      if(s.shift==='none'||!s.shift){
        const exDel=(schedData[date]||[]).find(e=>e.name===s.name && (isMentorRow ? (e.role==='mentor') : (e.role!=='mentor')));
        if(exDel){
          try{await deleteSchedEntry(date,exDel.id);}catch(err){console.warn('Delete in submitAllTabs:',err);}
        }
        continue;
      }

      const sh=SHIFT_HOURS[s.shift];

      const startTime=s.shift==='custom'?(s.startTime||'07:00'):(sh?sh.s:'07:00');

      const endTime=s.shift==='custom'?(s.endTime||'15:30'):(sh?sh.e:'15:30');

      // Normalize custom task id: _ct_Name → task_Name
      const taskId=(s.task||'').startsWith('_ct_')
        ?'task_'+s.task.slice(4).replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_\u05D0-\u05EA]/g,'')
        :(s.task||'');

      // For extra tasks: match by name + _extraTask + task to avoid overwriting main entry
      const existing = s._extraTask
        ? (schedData[date]||[]).find(e=>e.name===s.name && e._extraTask && e.task===s.task)
        : (schedData[date]||[]).find(e=>e.name===s.name && !e._extraTask && (isMentorRow ? (e.role==='mentor') : (e.role!=='mentor')));

      const entry={
        id: existing ? existing.id : ('e_'+Date.now()+'_'+Math.random().toString(36).slice(2,6)),
        name:s.name, shift:s.shift, task:taskId,
        startTime, endTime, note:s.note||'',
        status: approved?'approved':'pending',
        submittedBy: currentUserName, createdAt: Date.now(),
        _extraTask: s._extraTask || false
      };

      if (isMentorRow) {
        entry.role = 'mentor';
      }

      await saveSchedEntry(date,entry);

      totalSaved++;

    }

  }

  renderCalendar();

  if(totalSaved===0){

    showToast('לא נמצאו שיבוצים לשמירה','warning');

  } else {

    const _extraCount = Object.values(_schedModalPendingSaves).flat().filter(s=>s._extraTask).length;
    if(_extraCount>0 && totalSaved===_extraCount){
      showToast('✅ משימות נוספו בהצלחה!','success');
    } else if(_extraCount>0){
      showToast(`✅ השיבוצים עודכנו (כולל ${_extraCount} משימות נוספות)`, 'success');
    } else {
      showToast(`✅ ${totalSaved} שיבוצים נשמרו בהצלחה!`,'success');
    }

    // Reset pending saves

    _schedModalPendingSaves={};

    _schedModalDates=[_schedModalActiveDate];

    renderSchedDayTabs();

  }

  // Re-attach Firebase listener after all saves complete (was paused during any deletes)
  if(window._schedNeedsResync){
    window._schedNeedsResync=false;
    setTimeout(()=>startSchedSync(),300);
  }

}

function collectTableRows(){

  const rows=document.querySelectorAll('#schedAssignBody .sched-assign-row');

  const result=[];

  rows.forEach(row=>{

    const isCustom=row.classList.contains('sched-custom-row');

    const name=isCustom?(row.querySelector('.sched-row-custom-name')?.value.trim()||'')

      :(row.dataset.name||'');

    const shift=row.querySelector('.sched-row-shift')?.value||'none';

    const task=row.querySelector('.sched-row-task')?.value||'';

    const note=row.querySelector('.sched-row-note')?.value.trim()||'';

    const customCell=row.querySelector('.sched-row-custom-times');
    const startTime=shift==='custom'?(customCell?.querySelector('.sched-row-start-time')?.value||'07:00'):undefined;
    const endTime=shift==='custom'?(customCell?.querySelector('.sched-row-end-time')?.value||'15:30'):undefined;
    const role=row.dataset.schedRole || 'instructor';

    if(name)result.push({name,shift,task,note,isCustom,startTime,endTime,role});

  });

  // Also collect extra task rows
  document.querySelectorAll('#schedAssignBody .sched-extra-task-row').forEach(row=>{
    const name=row.dataset.extraName||'';
    if(!name)return;
    const mainRow=document.querySelector(`#schedAssignBody .sched-assign-row[data-name="${name.replace(/"/g,'\\\"')}"]`);
    const shift=mainRow?.querySelector('.sched-row-shift')?.value||'none';
    const role=mainRow?.dataset.schedRole || 'instructor';
    if(shift==='none')return;
    const task=row.querySelector('.sched-extra-task')?.value||'';
    const note=row.querySelector('.sched-extra-note')?.value.trim()||'';
    const isDupCtr = result.some(s => s.name===name && s.task===task);
    if(!isDupCtr) result.push({name,shift,task,note,isCustom:false,_extraTask:true,role});
  });

  return result;
}

// ═══════════════════════════════════════════════════════════

// COPY PREVIOUS MONTH SCHEDULE

// ═══════════════════════════════════════════════════════════

async function copyPrevMonthSched(){

  // Determine prev month

  let prevYear=schedYear, prevMonth=schedMonth-1;

  if(prevMonth<0){prevMonth=11;prevYear--;}

  const prevMonthKey=`${prevYear}-${String(prevMonth+1).padStart(2,'0')}`;

  const currMonthKey=`${schedYear}-${String(schedMonth+1).padStart(2,'0')}`;

  // Load prev month schedData from localStorage or Firebase

  let prevData={};

  if(window._fbDb){

    try{

      const snap=await _fbGet(_fbRef(_db,`schedule/${prevMonthKey}`));

      if(snap.exists()){

        Object.entries(snap.val()).forEach(([date,entries])=>{

          prevData[date]=Object.values(entries);

        });

      }

    }catch(e){}

  } else {

    try{

      const raw=localStorage.getItem(`v100_sched_${prevYear}_${String(prevMonth+1).padStart(2,'0')}`);

      if(raw)prevData=JSON.parse(raw);

    }catch(e){}

  }

  if(!Object.keys(prevData).length){

    alert(`לא נמצאו שיבוצים בחודש ${new Date(prevYear,prevMonth,1).toLocaleDateString('he-IL',{month:'long',year:'numeric'})}`);

    return;

  }

  // Map each prev-month date to corresponding week-position date in current month

  // Strategy: same day-of-week in same week-number within month

  let copied=0;

  const currFirstDay=new Date(schedYear,schedMonth,1);

  const prevFirstDay=new Date(prevYear,prevMonth,1);

  for(const [prevDateISO,entries] of Object.entries(prevData)){

    if(!entries||!entries.length)continue;

    const prevD=new Date(prevDateISO+'T12:00:00');

    // Which week of prev month (0-based)

    const prevWeekOfMonth=Math.floor((prevD.getDate()-1)/7);

    const dayOfWeek=prevD.getDay(); // 0=Sun..6=Sat

    // Find same DOW in same week of current month

    let currDay=1+prevWeekOfMonth*7;

    const currDayStart=new Date(schedYear,schedMonth,currDay);

    // Find the matching DOW in that week

    let offset=dayOfWeek-currDayStart.getDay();

    currDayStart.setDate(currDayStart.getDate()+offset);

    // Ensure still in current month

    if(currDayStart.getMonth()!==schedMonth)continue;

    const currDateISO=_localDateStr(currDayStart);

    // Copy entries

    for(const e of entries){

      const newEntry={...e,id:'e_'+Date.now()+'_'+copied,createdAt:Date.now(),status:'pending'};

      await saveSchedEntry(currDateISO,newEntry);

      copied++;

    }

  }

  renderCalendar();

  if(copied===0){

    showToast('לא הועתקו שיבוצים (בדוק שיש שיבוצים בחודש הקודם)','warning');

  } else {

    showToast(`✅ ${copied} שיבוצים הועתקו מחודש ${new Date(prevYear,prevMonth,1).toLocaleDateString('he-IL',{month:'long'})} — ניתן לערוך ולהתאים!`,'success');

  }

}

// ═══════════════════════════════════════════════════════════

// WEEKLY SCHEDULING MODAL

// ═══════════════════════════════════════════════════════════

let _weeklySchedStartDate=null; // ISO date string of Monday of the displayed week
let _weeklyTableMode='instructors'; // 'instructors' | 'mentors'

function setWeeklyTableMode(mode){
  _weeklyTableMode=mode;
  const iBtn=document.getElementById('weeklyModeInstrBtn');
  const mBtn=document.getElementById('weeklyModeMentorBtn');
  if(iBtn){
    iBtn.style.background=mode==='instructors'?'var(--secondary)':'white';
    iBtn.style.color=mode==='instructors'?'white':'var(--secondary)';
  }
  if(mBtn){
    mBtn.style.background=mode==='mentors'?'#8e44ad':'white';
    mBtn.style.color=mode==='mentors'?'white':'#8e44ad';
  }
  renderWeeklySchedTable();
}

function getWeekStart(dateStr){

  // Returns ISO string of Sunday (Israeli week start) of the week containing dateStr

  const d=new Date(dateStr+'T12:00:00');

  const dow=d.getDay(); // 0=Sun

  d.setDate(d.getDate()-dow);

  return _localDateStr(d);

}

function getWeekDays(weekStartISO){

  const days=[];

  for(let i=0;i<7;i++){

    const d=new Date(weekStartISO+'T12:00:00');

    d.setDate(d.getDate()+i);

    days.push(_localDateStr(d));
  }
  return days;
}

function openWeeklySchedModal(dateStr){

  const today=new Date().toISOString().slice(0,10);

  _weeklySchedStartDate=getWeekStart(dateStr||today);

  _weeklyTableMode='instructors'; // reset to instructors on open
  // Reset toggle button styles
  const iBtn=document.getElementById('weeklyModeInstrBtn');
  const mBtn=document.getElementById('weeklyModeMentorBtn');
  if(iBtn){iBtn.style.background='var(--secondary)';iBtn.style.color='white';}
  if(mBtn){mBtn.style.background='white';mBtn.style.color='#8e44ad';}

  renderWeeklySchedTable();

  document.getElementById('weeklySchedModal').classList.add('open');

}

function closeWeeklySchedModal(){

  document.getElementById('weeklySchedModal').classList.remove('open');

}

function changeWeeklySchedWeek(delta){

  const d=new Date(_weeklySchedStartDate+'T12:00:00');

  d.setDate(d.getDate()+delta*7);

  _weeklySchedStartDate=d.toISOString().slice(0,10);

  renderWeeklySchedTable();

}

const HE_DOW_SHORT=['א׳','ב׳','ג׳','ד׳','ה׳','ו׳','ש׳'];

function renderWeeklySchedTable(){

  const days=getWeekDays(_weeklySchedStartDate);

  const today=new Date().toISOString().slice(0,10);

  // Update title range

  const first=new Date(days[0]+'T12:00:00');

  const last=new Date(days[6]+'T12:00:00');

  document.getElementById('weeklySchedRange').textContent=

    first.toLocaleDateString('he-IL',{day:'numeric',month:'long'})+' – '+

    last.toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'});

  const shiftOpts=`<option value="none">—</option>${Object.keys(SHIFT_HOURS).filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden).map(k=>`<option value="${k}">${_shiftName(k)}</option>`).join('')}<option value="custom">משמרת מותאמת</option>`;

  const taskOpts=(selTask='')=>'<option value=""'+((!selTask||selTask==='')?' selected':'')+'>— ללא משימה —</option>'
    +(taskDefs.length
      ?taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}"${t.id===selTask?' selected':''}>${_esc(t.label)}</option>`).join('')
      :'<option value="training">הדרכה</option>');

  const isMentorMode=(_weeklyTableMode==='mentors');

  // Build header

  let thead=`<tr>

    <th class="wsched-instr-col">${isMentorMode?'שם חונך':'שם מדריך'}</th>`;

  days.forEach((dateISO,i)=>{

    const d=new Date(dateISO+'T12:00:00');

    const dayNum=d.getDate();

    const isToday=dateISO===today;

    const isPast=dateISO<today;

    const dowLabel=HE_DOW_SHORT[d.getDay()];

    thead+=`<th class="wsched-day-header${isToday?' is-today':''}${isPast?' is-past':''}" data-date="${dateISO}" colspan="2" title="${dateISO}">

      ${dowLabel} ${dayNum}

    </th>`;

  });

  thead+=`</tr><tr><th></th>${days.map(()=>'<th style="font-size:10px;font-weight:500;color:#888;background:#f8faff;">משמרת</th><th style="font-size:10px;font-weight:500;color:#888;background:#f8faff;">משימה</th>').join('')}</tr>`;

  // Choose names list based on mode
  const names=isMentorMode
    ?(_mentorNames.length?_mentorNames.filter(n=>!(_hiddenMentors&&_hiddenMentors.has(n))):[])
    :(_instrNames.length?_instrNames.filter(n=>!(_hiddenInstrs&&_hiddenInstrs.has(n))):[]);

  let tbodyHtml='';

  names.forEach(name=>{

    // For mentors: find existing entry with role:'mentor'; for instructors: without role:'mentor'
    const rowBg=isMentorMode?'background:#fdf5ff;':'';

    tbodyHtml+=`<tr class="wsched-instr-row" data-name="${name.replace(/"/g,'&quot;')}" data-wsched-role="${isMentorMode?'mentor':'instructor'}" style="${rowBg}">

      <td class="wsched-instr-name">${isMentorMode?'🎓 ':''}${_esc(name)}</td>`;

    days.forEach(dateISO=>{

      const dayEntries=schedData[dateISO]||[];
      const existing=isMentorMode
        ?dayEntries.find(e=>e.name===name&&e.role==='mentor')
        :dayEntries.find(e=>e.name===name&&e.role!=='mentor');

      const shiftVal=existing?existing.shift:'none';

      const taskVal=existing?existing.task:'';  // empty = ללא משימה

      const hasEntry=shiftVal!=='none';

      // 2026-08-19: תיקון באג — שעות משמרת "מותאמת" קיימות לא הוטמעו כ-data attributes
      // בבנייה מחדש של הטבלה. כתוצאה, כל שמירה (גם של שורה אחרת לגמרי בטבלה) הייתה
      // מאפסת בשקט שורות "מותאם" שלא נגעו בהן חזרה לברירת המחדל הקשיחה 07:00–15:30,
      // כי saveWeeklySchedEntries קורא מה-dataset ולא מה-DOM/schedData.
      const customAttrs=(shiftVal==='custom'&&existing)
        ?` data-custom-start="${existing.startTime||'07:00'}" data-custom-end="${existing.endTime||'15:30'}"`
        :'';

      tbodyHtml+=`<td class="${hasEntry?'wsched-cell-has-entry':''}" data-date="${dateISO}">

        <select class="wsched-shift-sel" onchange="onWeeklyCellChange(this)"

          data-date="${dateISO}" data-name="${name.replace(/"/g,'&quot;')}"${customAttrs}>

          ${shiftOpts.replace(`value="${shiftVal}"`,`value="${shiftVal}" selected`)}

        </select>

      </td>

      <td data-date="${dateISO}">

        <select class="wsched-task-sel" onchange="onWeeklyTaskChange(this)" style="width:100%;padding:4px 5px;border:1.5px solid #ddd;border-radius:6px;font-size:11px;direction:rtl;min-width:70px;">

          ${taskOpts(taskVal)}

        </select>

      </td>`;

    });

    tbodyHtml+=`</tr>`;

  });

  // Build custom extra rows
  tbodyHtml+=`<tr class="wsched-custom-row" id="weeklyCustomRows" style="display:none;"><td colspan="${days.length+1}"></td></tr>`;

  const html=`<table class="wsched-table">

    <thead>${thead}</thead>

    <tbody>${tbodyHtml}</tbody>

  </table>`;

  document.getElementById('weeklySchedTable').innerHTML=html;

  // Add custom rows button at bottom
  const addBtn=document.getElementById('weeklySchedTable');

  const btnRow=document.createElement('div');

  btnRow.style.cssText='margin-top:8px;';

  const addLabel=isMentorMode?'+ הוסף חונך נוסף (שם חופשי)':'+ הוסף מדריך נוסף (שם חופשי)';
  const addColor=isMentorMode?'#8e44ad':'var(--secondary)';
  const addBg=isMentorMode?'#f5eeff':'#eaf2fb';

  btnRow.innerHTML=`<button onclick="addWeeklyCustomRow()" style="width:100%;padding:8px;border:2px dashed ${addColor};background:${addBg};color:${addColor};border-radius:8px;cursor:pointer;font-size:12px;font-weight:bold;">${addLabel}</button>`;

  addBtn.appendChild(btnRow);

  // Init sticky row highlight after render
  setTimeout(_initWeeklyRowHighlight, 0);

}

function onWeeklyCellChange(sel){
  const td=sel.closest('td');
  if(td){
    if(sel.value&&sel.value!=='none'){
      td.classList.add('wsched-cell-has-entry');
    } else {
      td.classList.remove('wsched-cell-has-entry');
    }
  }
  _colorShiftSelect(sel);
  // Custom hours popup
  if(sel.value==='custom'){
    const existing=sel.dataset.customStart||'07:00';
    const existingEnd=sel.dataset.customEnd||'15:30';
    _openCustomHoursPopup(sel,existing,existingEnd);
  }
}


function addWeeklyCustomRow(){

  const days=getWeekDays(_weeklySchedStartDate);

  const shiftOpts=`<option value="none">—</option>${Object.keys(SHIFT_HOURS).filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden).map(k=>`<option value="${k}">${_shiftName(k)}</option>`).join('')}<option value="custom">משמרת מותאמת</option>`;

  // Define taskOpts locally (was missing — caused silent failure)
  const taskOpts='<option value="" selected>— ללא משימה —</option>'+(taskDefs.length
    ?taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}">${_esc(t.icon||'')} ${_esc(t.label)}</option>`).join('')
    :'<option value="training">🚇 הדרכה</option>');

  const tbody=document.querySelector("#weeklySchedTable table tbody");
  if(!tbody)return;

  const isMentorModeNow=(_weeklyTableMode==='mentors');
  const tr=document.createElement("tr");
  tr.className="wsched-instr-row wsched-custom-row";
  tr.dataset.wschedRole=isMentorModeNow?'mentor':'instructor';
  if(isMentorModeNow) tr.style.background='#fdf5ff';

  let cells=`<td class="wsched-instr-name"><input type="text" placeholder="${isMentorModeNow?'שם חונך...':'שם מדריך...'}" class="wsched-custom-name" style="width:100%;padding:4px 6px;border:1.5px solid #ddd;border-radius:6px;font-size:16px;font-weight:bold;"></td>`;

  days.forEach(dateISO=>{
    cells+=`<td data-date="${dateISO}">
      <select class="wsched-shift-sel" onchange="onWeeklyCellChange(this)" data-date="${dateISO}">
        ${shiftOpts}
      </select>
    </td>
    <td data-date="${dateISO}">
      <select class="wsched-task-sel" style="width:100%;padding:4px 5px;border:1.5px solid #ddd;border-radius:6px;font-size:11px;direction:rtl;">
        ${taskOpts}
      </select>
    </td>`;
  });

  tr.innerHTML=cells;

  const placeholder=tbody.querySelector("#weeklyCustomRows");
  if(placeholder)placeholder.remove();
  tbody.appendChild(tr);
  tr.querySelector(".wsched-custom-name")?.focus();

}


async function saveWeeklySchedEntries(approved=false){

  const rows=document.querySelectorAll('#weeklySchedTable .wsched-instr-row');

  let saved=0,skipped=0,uidCounter=0;

  const baseTs=Date.now();

  const saveBtns=[...document.querySelectorAll('#weeklySchedModal button')];

  saveBtns.forEach(b=>b.disabled=true);

  showToast('🔄 שומר שיבוצים...','info');

  for(const row of rows){

    const isCustom=row.classList.contains('wsched-custom-row');

    let instrName=isCustom

      ?(row.querySelector('.wsched-custom-name')?.value.trim()||'')

      :(row.dataset.name||'');

    if(!instrName){skipped++;continue;}

    // Only iterate cells that have a shift selector
    const shiftTds=[...row.querySelectorAll('td[data-date]')].filter(td=>td.querySelector('.wsched-shift-sel'));

    for(const td of shiftTds){

      const dateISO=td.dataset.date;

      if(!dateISO)continue;

      const shift=td.querySelector('.wsched-shift-sel')?.value||'none';

      const taskTd=td.nextElementSibling;

      const task=taskTd?.querySelector('.wsched-task-sel')?.value||'';

      if(shift==='none'){
        // Delete only the entry matching the current role (mentor vs instructor)
        const _delIsMentor=row.dataset.wschedRole==='mentor'||(_weeklyTableMode==='mentors'&&!isCustom);
        const exDel=(schedData[dateISO]||[]).find(e=>e.name===instrName&&(_delIsMentor?(e.role==='mentor'):(e.role!=='mentor')));
        if(exDel)try{await deleteSchedEntry(dateISO,exDel.id);}catch(err){}

        continue;

      }

      const shiftSel=td.querySelector('.wsched-shift-sel');
      const sh=SHIFT_HOURS[shift];
      const startTime=shift==='custom'?(shiftSel?.dataset.customStart||'07:00'):(sh?sh.s:'07:00');
      const endTime=shift==='custom'?(shiftSel?.dataset.customEnd||'15:30'):(sh?sh.e:'15:30');

      // Find existing entry matching the current role
      const _saveIsMentor=row.dataset.wschedRole==='mentor'||(_weeklyTableMode==='mentors'&&!isCustom);
      const ex=(schedData[dateISO]||[]).find(e=>e.name===instrName&&(_saveIsMentor?(e.role==='mentor'):(e.role!=='mentor')));

      const uniqueId=ex?ex.id:`e_${baseTs}_${String(++uidCounter).padStart(5,'0')}`;

      // Detect if this row is a mentor row
      const rowSchedRole=row.dataset.wschedRole||row.dataset.name&&'instructor';
      const isMentorRow=rowSchedRole==='mentor'||(_weeklyTableMode==='mentors'&&!isCustom)||
        (isCustom&&row.dataset.wschedRole==='mentor');

      // keep fields this table does not edit (the daily note etc.) of an existing entry
      const entry={

        ...(ex||{note:''}),

        id:uniqueId,name:instrName,shift,task,startTime,endTime,

        status:approved?'approved':'pending',

        submittedBy:currentUserName||'',createdAt:baseTs+uidCounter,

        ...(isMentorRow?{role:'mentor'}:{})

      };

      delete entry._extraTask;

      // Each entry saved independently — one failure doesn't block others
      try{await saveSchedEntry(dateISO,entry);saved++;}

      catch(err){console.warn(`saveWeekly ${instrName}/${dateISO}:`,err);skipped++;}

    }

  }

  if(!window._fbDb)lsSaveSched();

  saveBtns.forEach(b=>b.disabled=false);

  renderCalendar();

  if(saved===0){

    showToast('לא נמצאו שיבוצים לשמירה — בחר משמרת עבור לפחות מדריך אחד','warning');

  }else{

    showToast(`✅ ${saved} שיבוצים נשמרו${approved?' ואושרו':' (ממתינים)'}${skipped?` (${skipped} דולגו)`:''}` ,'success');

    _logAction('save_weekly_sched', `${saved} שיבוצים${approved?' (מאושר)':' (ממתין)'}`);

  }

  return saved;

}


async function copyWeekToNextWeek(){

  const days=getWeekDays(_weeklySchedStartDate);

  // First save current week state

  await saveWeeklySchedEntries(false);

  let copied=0;

  for(const dateISO of days){

    const entries=schedData[dateISO]||[];

    const d=new Date(dateISO+'T12:00:00');

    d.setDate(d.getDate()+7);

    const nextDateISO=d.toISOString().slice(0,10);

    for(const e of entries){

      const newEntry={...e,id:'e_'+Date.now()+'_'+copied,createdAt:Date.now(),status:'pending',note:''}; // the daily note belongs to its own date

      await saveSchedEntry(nextDateISO,newEntry);

      copied++;

    }

  }

  showToast(`📋 ${copied} שיבוצים הועתקו לשבוע הבא!`,'success');

  // Navigate to next week

  changeWeeklySchedWeek(1);

}

async function autoGenerateTripsForWeek(){

  const days=getWeekDays(_weeklySchedStartDate);

  // First save any unsaved selections as approved
  const saved=await saveWeeklySchedEntries(true);

  if(saved===0&&!Object.keys(schedData).some(d=>days.includes(d)&&(schedData[d]||[]).length)){

    showToast('אין שיבוצים שמורים לשבוע זה','warning');

    return;

  }

  showToast('🔄 מייצר נסיעות לשבוע...','info');

  let totalAdded=0,uidCounter=0;

  const baseTs=Date.now();

  const gap=_settings?.defaultGap||40;

  const breakMin_=_settings?.minBreak||75;

  const results=[];

  for(const dateISO of days){

    // Only entries whose task has isTrip:true
    const entries=(schedData[dateISO]||[]).filter(e=>{
      if(e.status!=='approved'&&e.status!=='pending')return false;
      const tDef=taskDefs.find(t=>t.id===e.task);
      return tDef?!!tDef.isTrip:false;
    });

    const assignedNames=new Set(entries.map(e=>e.name));
    let dateTrips=await loadTripsForDate(dateISO);
    const isToday=(dateISO===currentDate);
    const nowMin2=new Date().getHours()*60+new Date().getMinutes();
    const removedIdsThisDate=[]; // 2026-09-07, #197: לצורך saveTripsForDate(...,deletedIds) — ר' הערה שם

    // Remove unexecuted trips for instructors no longer assigned a trip-task
    dateTrips=dateTrips.filter(t=>{
      if(assignedNames.has(t.name))return true;
      if(isToday&&t.timeline&&t.timeline.length){
        const tripEnd=t.timeline[t.timeline.length-1].endMin;
        if(tripEnd<=nowMin2)return true;
      }
      removedIdsThisDate.push(String(t.id));
      return false;
    });

    if(!entries.length)continue;

    let dayAdded=0;

    for(const entry of entries){

      const sh=SHIFT_HOURS[entry.shift]||{s:entry.startTime||'07:00',e:entry.endTime||'15:30'};

      let startMin=timeToMin(entry.shift==='custom'?entry.startTime:sh.s);

      let endMin=timeToMin(entry.shift==='custom'?entry.endTime:sh.e);

      if(endMin<=startMin)endMin+=24*60;

      // Remove this instructor's unexecuted trips before regenerating
      dateTrips=dateTrips.filter(t=>{
        if(t.name!==entry.name)return true;
        if(isToday&&t.timeline&&t.timeline.length){
          const tripEnd=t.timeline[t.timeline.length-1].endMin;
          if(tripEnd<=nowMin2)return true;
        }
        removedIdsThisDate.push(String(t.id));
        return false;
      });

      const existingTls=dateTrips.filter(t=>t.name!==entry.name).map(t=>({name:t.name,timeline:t.timeline}));

      const row={name:entry.name,startMin,endMin,startSeg:'D3',endSeg:'any',breakMin:breakMin_};

      let instrTrips=[];

      try{instrTrips=buildInstructorTrips(row,[...existingTls],gap);}

      catch(e){console.warn('buildInstructorTrips error:',e);}

      instrTrips.forEach(t=>{

        const newTrip={

          id:`${baseTs}_${String(++uidCounter).padStart(5,'0')}`,

          name:entry.name,route:t.route.slice(),

          timeline:t.timeline.slice(),startStr:toHHMM(t.startMin),delayMin:0

        };

        dateTrips.push(newTrip);

        dayAdded++;totalAdded++;

      });

    }

    if(dayAdded>0&&typeof tsdAttachNewTrips==='function')await tsdAttachNewTrips(dateISO,dateTrips.filter(t=>String(t.id).startsWith(baseTs+'_')),dateTrips); // #306

    if(dayAdded>0||removedIdsThisDate.length>0){

      try{await saveTripsForDate(dateISO,dateTrips,removedIdsThisDate);}

      catch(e){console.warn('saveTripsForDate error:',e);}

    }

    results.push({dateISO,dayAdded,names:entries.map(e=>e.name)});

  }

  if(totalAdded===0){

    showToast('לא נמצאו מסלולים זמינים — בדוק שיש שיבוצים ושיש מסלולים פנויים','warning');

    return;

  }

  if(days.includes(currentDate))await loadFromStorage();

  renderCalendar();

  // Summary popup
  document.getElementById('assignModalTitle').innerHTML='⚡ נסיעות נוצרו לשבוע!';

  const summaryHtml=results.filter(r=>r.dayAdded>0).map(r=>{

    const d=new Date(r.dateISO+'T12:00:00');

    const label=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'numeric'});

    return`<b>${label}:</b> ${r.dayAdded} נסיעות (${r.names.join(', ')})`;

  }).join('<br>');

  document.getElementById('assignPreview').innerHTML=`

    <div style="background:#eafaf1;border-radius:9px;padding:14px;">

      <div style="font-size:15px;font-weight:bold;color:var(--success);margin-bottom:8px;">✅ ${totalAdded} נסיעות נוצרו</div>

      <div style="font-size:13px;color:#555;line-height:1.8;">${summaryHtml}</div>

      <div style="font-size:12px;color:#888;margin-top:10px;">ניתן לצפות ולערוך בדפדוף בין ימים ב"תכנון יום הדרכה"</div>

    </div>`;

  document.getElementById('assignConfirmBtn').style.display='none';

  document.getElementById('assignModal').classList.add('open');

}


