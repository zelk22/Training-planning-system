// ═══════════════════════════════════════════════════════════
// RESET FUNCTIONS
// ═══════════════════════════════════════════════════════════

// ═══════════════════════════════════════════════════════════

// RANGE RESET MODAL

// ═══════════════════════════════════════════════════════════

let _rangeResetMode='all'; // 'all' | 'trips'

function openRangeResetModal(mode){

  _rangeResetMode=mode;

  const titleEl=document.getElementById('rangeResetTitle');

  const descEl=document.getElementById('rangeResetDesc');

  const btnEl=document.getElementById('rangeResetConfirmBtn');

  if(mode==='all'){

    titleEl.textContent='⚠️ איפוס כללי';

    descEl.innerHTML='מחיקת <b>נסיעות וכל השיבוצים</b> בטווח שתבחר.<br>ניתן לבחור כל הזמנים, חודש ספציפי, או טווח תאריכים.';

    btnEl.textContent='⚠️ אפס הכל';

    btnEl.style.background='var(--danger)';

  }else{

    titleEl.textContent='🗑️ איפוס נסיעות';

    descEl.innerHTML='מחיקת <b>נסיעות בלבד</b> בטווח שתבחר (שיבוצים יישארו).<br>ניתן לבחור כל הזמנים, חודש ספציפי, או טווח תאריכים.';

    btnEl.textContent='🗑️ מחק נסיעות';

    btnEl.style.background='#e67e22';

  }

  // Set default dates
  const today=new Date().toISOString().slice(0,10);

  const monthStart=today.slice(0,7);

  const el=document.getElementById('resetFromDate');if(el)el.value=today.slice(0,8)+'01';

  const el2=document.getElementById('resetToDate');if(el2)el2.value=today;

  const el3=document.getElementById('resetMonthInput');if(el3)el3.value=monthStart;

  // Reset to "all" scope
  const allRadio=document.querySelector('input[name="resetScope"][value="all"]');

  if(allRadio){allRadio.checked=true;onResetScopeChange();}

  document.getElementById('rangeResetModal').classList.add('open');

}

function closeRangeResetModal(){

  document.getElementById('rangeResetModal').classList.remove('open');

}

function onResetScopeChange(){

  const scope=document.querySelector('input[name="resetScope"]:checked')?.value||'all';

  document.getElementById('resetMonthPicker').style.display=scope==='month'?'block':'none';

  document.getElementById('resetRangePicker').style.display=scope==='range'?'block':'none';

  const summaryEl=document.getElementById('rangeResetSummary');

  if(scope==='all') summaryEl.textContent='כל הנתונים מכל הזמנים יימחקו.';

  else if(scope==='month') summaryEl.textContent='כל הנתונים מהחודש שנבחר יימחקו.';

  else summaryEl.textContent='כל הנתונים בטווח התאריכים שנבחר יימחקו.';

}

async function confirmRangeReset(){
  try{logAudit('איפוס',`סוג: ${_rangeResetMode||'all'}`);}catch(e){}


  if(currentRole!=='admin'){showToast('⛔ פעולה זו מוגבלת למנהל בלבד','warning');closeRangeResetModal();return;}

  const scope=document.querySelector('input[name="resetScope"]:checked')?.value||'all';

  const mode=_rangeResetMode;

  const modeLabel=mode==='all'?'נסיעות ושיבוצים':'נסיעות בלבד';

  let fromDate=null,toDate=null,monthStr=null;

  if(scope==='month'){

    monthStr=document.getElementById('resetMonthInput')?.value;

    if(!monthStr){showToast('יש לבחור חודש','warning');return;}

  }else if(scope==='range'){

    fromDate=document.getElementById('resetFromDate')?.value;

    toDate=document.getElementById('resetToDate')?.value;

    if(!fromDate||!toDate){showToast('יש לבחור תאריכי התחלה וסיום','warning');return;}

    if(fromDate>toDate){showToast('תאריך ההתחלה חייב להיות לפני תאריך הסיום','warning');return;}

  }

  const scopeLabel=scope==='all'?'כל הזמנים':scope==='month'?`חודש ${monthStr}`:`${fromDate} עד ${toDate}`;

  if(!safeConfirm(`⚠️ מחיקת ${modeLabel} — ${scopeLabel}\nפעולה בלתי הפיכה!`)){return;}

  closeRangeResetModal();

  showToast('🔄 מבצע איפוס...','info');

  // Detach Firebase listeners
  // Fix #105 (Part A): confirmRangeReset() had NO demo-mode awareness at all -- an
  // admin testing "איפוס" while demo mode was active would wipe real production
  // schedule/trips/history in Firebase. The localStorage-side deletion below already
  // runs unconditionally and correctly clears the demo's own fake data either way, so
  // every Firebase-touching block in this function is now additionally gated on
  // `!_isDemoMode()` -- demo mode only ever touches localStorage here.
  if(window._fbDb&&!_isDemoMode()){

    try{if(_schedSyncQueryRef)_schedSyncQueryRef.off('value');}catch(e){}

    try{_fbRef(_db,dbPath()).off('value');}catch(e){}

  }

  // Build list of dates/months to delete
  let datesToDelete=[];

  let monthsToDelete=[];

  if(scope==='all'){

    // All months from 2024 to 2027
    for(let yr=2024;yr<=2027;yr++){

      for(let mo=1;mo<=12;mo++){

        monthsToDelete.push(`${yr}-${String(mo).padStart(2,'0')}`);

      }

    }

  }else if(scope==='month'){

    monthsToDelete=[monthStr];

  }else{

    // Range: collect all dates
    let d=new Date(fromDate+'T12:00:00');

    const end=new Date(toDate+'T12:00:00');

    while(d<=end){

      datesToDelete.push(d.toISOString().slice(0,10));

      d.setDate(d.getDate()+1);

    }

    monthsToDelete=[...new Set(datesToDelete.map(d=>d.slice(0,7)))];

  }

  // ── SCHEDULE RESET ──────────────────────────────────────

  if(mode==='all'){

    // Delete from in-memory

    if(scope==='all'){

      schedData={};

    }else if(scope==='month'){

      Object.keys(schedData).filter(d=>d.startsWith(monthStr)).forEach(d=>delete schedData[d]);

    }else{

      datesToDelete.forEach(d=>delete schedData[d]);

    }

    // Delete from localStorage

    if(scope==='all'){

      Object.keys(localStorage).filter(k=>k.startsWith('v100_sched')).forEach(k=>localStorage.removeItem(k));

      localStorage.setItem('v100_sched_all','{}');

    }else{

      // Merge approach: remove matching dates
      try{

        const all=JSON.parse(localStorage.getItem('v100_sched_all')||'{}');

        const keys=scope==='month'

          ?Object.keys(all).filter(d=>d.startsWith(monthStr))

          :datesToDelete;

        keys.forEach(d=>delete all[d]);

        localStorage.setItem('v100_sched_all',JSON.stringify(all));

      }catch(e){}

    }

    // Delete from Firebase

    if(window._fbDb&&!_isDemoMode()){

      for(const ym of monthsToDelete){

        if(scope==='all'||scope==='month'){

          try{await _fbRef(_db,'schedule/'+ym).remove();}catch(e){}

        }else{

          for(const d of datesToDelete.filter(dd=>dd.startsWith(ym))){

            try{await _fbRef(_db,'schedule/'+ym+'/'+d).remove();}catch(e){}

          }

        }

      }

    }

  }

  // ── TRIPS RESET ─────────────────────────────────────────

  if(scope==='all'){

    trips=[];

    await saveToStorage();

    // Delete all trip dates from localStorage

    Object.keys(localStorage).filter(k=>k.startsWith('trips_')).forEach(k=>localStorage.removeItem(k));

    if(window._fbDb&&!_isDemoMode()){

      try{await _fbRef(_db,'trips').remove();}catch(e){}
      try{await _fbRef(_db,'history').remove();}catch(e){}

    }

  }else{

    // Delete trips only for specific dates/month

    const tripDates=scope==='month'

      ?Object.keys(localStorage).filter(k=>k.startsWith('trips_')&&k.includes(monthStr))

      :datesToDelete.map(d=>'trips_'+d);

    tripDates.forEach(k=>localStorage.removeItem(k));

    if(window._fbDb&&!_isDemoMode()){

      for(const ym of monthsToDelete){

        const datesInMonth=scope==='month'

          ?null // delete whole month

          :datesToDelete.filter(d=>d.startsWith(ym));

        if(!datesInMonth){

          try{await _fbRef(_db,'trips/'+ym).remove();}catch(e){}

          // Also try flat path

          for(let day=1;day<=31;day++){

            const d=`${ym}-${String(day).padStart(2,'0')}`;

            try{await _fbRef(_db,'trips/'+d).remove();}catch(e){}
            try{await _fbRef(_db,'history/'+d).remove();}catch(e){}

          }

        }else{

          for(const d of datesInMonth){

            try{await _fbRef(_db,'trips/'+d).remove();}catch(e){}
            try{await _fbRef(_db,'history/'+d).remove();}catch(e){}

          }

        }

      }

    }

    // If current date is in range, clear in-memory trips too

    if(datesToDelete.includes(currentDate)||(scope==='month'&&currentDate.startsWith(monthStr))){

      trips=[];

      await saveToStorage();

    }

  }

  // ── FORCE IMMEDIATE CLEAR AND RE-RENDER (works in all environments including Claude viewer) ──
  trips=[];
  schedData=mode==='all'?(scope==='all'?{}:schedData):schedData;

  // Clear monthly dashboard cache so next open fetches fresh data from Firebase
  try{if(window._clearMonthCache)window._clearMonthCache();}catch(e){}

  renderLog();
  renderCalendar();

  // Show clear success message prominently
  const scopeLabel2=scope==='all'?'כל הזמנים':scope==='month'?`חודש ${monthStr}`:`${fromDate}–${toDate}`;
  showToast(`✅ האיפוס בוצע: ${modeLabel} — ${scopeLabel2}`,'success');

  // Re-attach Firebase listener
  if(window._fbDb&&!_isDemoMode()) setTimeout(()=>{startSchedSync();resubscribeTripsListener();},600);
}





