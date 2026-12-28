// ═══════════════════════════════════════════════════════════
// FIX 2: Admin can preview instructor view
// ═══════════════════════════════════════════════════════════

let _adminPreviewMode=false;



function _showInstrPicker(){
  // Build a simple inline picker modal
  const existing=document.getElementById('_instrPickerModal');
  if(existing)existing.remove();

  const modal=document.createElement('div');
  modal.id='_instrPickerModal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;';

  const inner=document.createElement('div');
  inner.style.cssText='background:white;border-radius:14px;padding:20px;width:min(360px,92vw);direction:rtl;box-shadow:0 8px 32px rgba(0,0,0,.2);';

  const header=document.createElement('div');
  header.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;';
  const title=document.createElement('h3');
  title.style.cssText='margin:0;font-size:16px;color:var(--primary);';
  title.textContent='👤 בחר מדריך לתצוגה';
  const closeBtn=document.createElement('button');
  closeBtn.style.cssText='background:none;border:2px solid #ccc;border-radius:50%;width:32px;height:32px;cursor:pointer;font-size:18px;color:#666;padding:0;';
  closeBtn.textContent='×';
  closeBtn.addEventListener('click',()=>modal.remove());
  header.appendChild(title);
  header.appendChild(closeBtn);

  const list=document.createElement('div');
  list.style.cssText='display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto;';
  _instrNames.forEach(name=>{
    const btn=document.createElement('button');
    btn.style.cssText='background:#eaf4fd;border:1.5px solid var(--secondary);color:var(--secondary);border-radius:9px;padding:11px 14px;font-size:14px;font-weight:bold;cursor:pointer;text-align:right;';
    btn.textContent='👤 '+name;
    btn.addEventListener('click',()=>{modal.remove();switchToInstructorView(name);});
    list.appendChild(btn);
  });

  inner.appendChild(header);
  inner.appendChild(list);
  modal.appendChild(inner);
  document.body.appendChild(modal);
}

function _showMentorPicker(){
  if(currentRole!=='admin'&&!_adminPreviewMode&&!window._isMentorPreview)return;
  const existing=document.getElementById('_mentorPickerModal');
  if(existing)existing.remove();

  const modal=document.createElement('div');
  modal.id='_mentorPickerModal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9999;display:flex;align-items:center;justify-content:center;';

  const inner=document.createElement('div');
  inner.style.cssText='background:white;border-radius:14px;padding:20px;width:min(360px,92vw);direction:rtl;box-shadow:0 8px 32px rgba(0,0,0,.2);';

  const header=document.createElement('div');
  header.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;';
  const title=document.createElement('h3');
  title.style.cssText='margin:0;font-size:16px;color:#6c3483;';
  title.textContent='🎓 בחר חונך לתצוגה';
  const closeBtn=document.createElement('button');
  closeBtn.style.cssText='background:none;border:2px solid #ccc;border-radius:50%;width:32px;height:32px;cursor:pointer;font-size:18px;color:#666;padding:0;';
  closeBtn.textContent='×';
  closeBtn.addEventListener('click',()=>modal.remove());
  header.appendChild(title);
  header.appendChild(closeBtn);

  const list=document.createElement('div');
  list.style.cssText='display:flex;flex-direction:column;gap:8px;max-height:300px;overflow-y:auto;';

  const names=(typeof _mentorNames!=='undefined'&&_mentorNames)||[];
  if(!names.length){
    const empty=document.createElement('div');
    empty.style.cssText='text-align:center;color:#aaa;padding:20px;font-size:13px;';
    empty.textContent='אין חונכים מוגדרים. הוסף חונכים בהגדרות ← חונכים.';
    list.appendChild(empty);
  } else {
    names.forEach(name=>{
      const btn=document.createElement('button');
      btn.style.cssText='background:#f3eaf9;border:1.5px solid #8e44ad;color:#6c3483;border-radius:9px;padding:11px 14px;font-size:14px;font-weight:bold;cursor:pointer;text-align:right;';
      btn.textContent='🎓 '+name;
      btn.addEventListener('click',()=>{
        modal.remove();
        // Save admin context, enter mentor view as this mentor
        _switchToMentorPreview(name);
      });
      list.appendChild(btn);
    });
  }

  inner.appendChild(header);
  inner.appendChild(list);
  modal.appendChild(inner);
  document.body.appendChild(modal);
}

function _switchToMentorPreview(name){
  // Save admin/instructor context only if we are NOT already in mentor preview
  if(!window._isMentorPreview){
    window._previewSavedRole=currentRole;
    window._previewSavedName=currentUserName;
  }
  window._isMentorPreview=true;
  window._previewMentorName=name;
  // Enter mentor view (reuses instrView with mentor-mode)
  enterMentorView(name);
  _hideUserGreeting();
  // Override the logout button in mentorInstrBar to return to admin instead of logging out
  const exitBtn=document.getElementById('mentorLogoutBtn');
  if(exitBtn){
    exitBtn.textContent='🔙 חזור למנהל';
    exitBtn.style.cssText='width:auto;padding:5px 12px;background:#fdf2f2;border:1.5px solid var(--danger);color:var(--danger);border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold;';
    exitBtn.onclick=_exitMentorPreview;
  }
  const mib=document.getElementById('mentorInstrBar');
  if(mib){
    mib.style.display='flex';
    // Hide real-mentor header, show clean preview nav (name + arrows) instead
    const mrh=document.getElementById('mentorRealHeader');if(mrh)mrh.style.display='none';
    const previewNameEl=document.getElementById('mentorPreviewName');if(previewNameEl)previewNameEl.textContent=name;
    const _smPrevBtn=document.getElementById('switchMentorPreviewBtn');if(_smPrevBtn)_smPrevBtn.style.display='inline-block';
    // Show preview nav bar!
    const previewNav=document.getElementById('mentorPreviewNav');
    if(previewNav)previewNav.style.display='flex';
  }
}

function switchPreviewMentor(delta){
  if(!window._isMentorPreview||!_mentorNames.length)return;
  const curName=window._previewMentorName||currentUserName;
  const curIdx=_mentorNames.indexOf(curName);
  if(curIdx===-1)return;
  const nextIdx=(curIdx+delta+_mentorNames.length)%_mentorNames.length;
  _switchToMentorPreview(_mentorNames[nextIdx]);
}

function _exitMentorPreview(){
  if(!window._isMentorPreview)return;
  window._isMentorPreview=false;
  window._previewMentorName=null;
  // Hide preview nav bar!
  const previewNav=document.getElementById('mentorPreviewNav');
  if(previewNav)previewNav.style.display='none';
  const role=window._previewSavedRole||'admin';
  const name=window._previewSavedName||currentUserName;
  // Remove mentor-mode
  const iv=document.getElementById('instrView');
  if(iv){iv.classList.remove('show');iv.classList.remove('mentor-mode');}
  const mib=document.getElementById('mentorInstrBar');if(mib)mib.style.display='none';
  // Restore
  if(role==='admin'){
    currentRole='admin';currentUserName=MANAGER_NAME;
    _updateDemoBtnVisibility();
    document.getElementById('managerView').style.display='block';
    const adminNav=document.getElementById('v100AdminNav');if(adminNav)adminNav.style.display='block';
    const swBtn=document.getElementById('switchViewBtn');if(swBtn)swBtn.style.display='inline-block';
    document.getElementById('userRoleTag').textContent='מנהל';
    document.getElementById('userNameLbl').textContent=MANAGER_NAME;
    const _smBtnExit=document.getElementById('switchMentorBtn');if(_smBtnExit)_smBtnExit.style.display='inline-block';
    const _swBtnExit=document.getElementById('switchViewBtn');if(_swBtnExit)_swBtnExit.style.display='inline-block';
    showToast('🔙 חזרת לממשק המנהל','info');
    setTimeout(()=>moveManualSectionToManager(),50);
    // Fix (2026-08-23, per Lavi): restore the full trainee list when leaving mentor
    // preview — same stale-render issue as entering, just in reverse.
    try{ if(typeof TraineeSystem!=='undefined'&&typeof TraineeSystem.renderList==='function') TraineeSystem.renderList(); }catch(e){}
  } else {
    // Was in instructor preview — go back there (don't show mentor button for instructor)
    currentRole=role;currentUserName=name;
    const _smBtnInstrExit=document.getElementById('switchMentorBtn');
    if(_smBtnInstrExit)_smBtnInstrExit.style.display='none';
    switchToInstructorView(name);
  }
  renderCalendar();
}

function switchPreviewInstructor(delta){
  if(!_adminPreviewMode||!_instrNames.length)return;
  const cur=window._adminPreviewIndex||0;
  const next=(cur+delta+_instrNames.length)%_instrNames.length;
  switchToInstructorView(_instrNames[next]);
}

function switchBackToAdmin(){
  if(!_adminPreviewMode)return;
  _adminPreviewMode=false;
  currentRole=window._savedRole||'admin';
  currentUserName=(currentRole==='admin')?MANAGER_NAME:(window._savedName||currentUserName);
  _updateDemoBtnVisibility();
  renderCalendar();
  const _ivBack=document.getElementById('instrView');
  if(_ivBack){_ivBack.classList.remove('show');_ivBack.classList.remove('mentor-mode');}
  const _mibBack=document.getElementById('mentorInstrBar');if(_mibBack)_mibBack.style.display='none';
  document.getElementById('managerView').style.display='block';
  document.getElementById('switchViewBtn').style.display='inline-block';
  const _smBtnBack=document.getElementById('switchMentorBtn');if(_smBtnBack)_smBtnBack.style.display='inline-block';
  const _sb=document.getElementById('switchBackBtn');if(_sb)_sb.style.display='none';
  document.getElementById('userRoleTag').textContent='מנהל';
  document.getElementById('userNameLbl').textContent=currentUserName;
  // Restore admin nav tabs
  const adminNav=document.getElementById('v100AdminNav');
  if(adminNav)adminNav.style.display='block';
  // Reset open sections — prevent instructor's open panels from leaking into admin view
  try{const _tsR=document.getElementById('traineeSection');if(_tsR)_tsR.removeAttribute('open');}catch(e){}
  try{const _msR=document.getElementById('manualSection');if(_msR)_msR.removeAttribute('open');}catch(e){}

  // Restore instrNavBar to hidden
  const _navBar=document.getElementById('instrNavBar');
  if(_navBar)_navBar.style.display='none';
  // Reload trips for current date (fresh fetch after returning from instructor view)
  setTimeout(()=>{try{loadFromStorage().then(()=>renderLog());}catch(e){}},100);
  setTimeout(()=>moveManualSectionToManager(),50);
  try{renderLog();}catch(e){}
  try{renderCalendar();}catch(e){}
  setTimeout(_updateTraineeBtnVisibility, 200);
  showToast('🔙 חזרת לממשק המנהל','info');
}


// ═══════════════════════════════════════════════════════════
// FIX 3: Sched modal date navigation + weekly request
// ═══════════════════════════════════════════════════════════

function schedModalChangeDate(delta){
  if(!schedEditDate)return;
  const d=new Date(schedEditDate+'T12:00:00');
  d.setDate(d.getDate()+delta);
  const newDate=d.toISOString().slice(0,10);
  openSchedModal(newDate);
}

async function submitWeeklySchedRequest(){
  // Submit the current shift for all 7 days starting from schedEditDate
  const shiftEl=document.getElementById('schedShiftInstr');
  const noteEl=document.getElementById('schedNoteInstr');
  const startEl=document.getElementById('schedStartInstr');
  const endEl=document.getElementById('schedEndInstr');

  if(!shiftEl||!shiftEl.value||shiftEl.value==='none'){
    showToast('יש לבחור משמרת תחילה','warning');return;
  }

  const shift=shiftEl.value;
  const note=noteEl?noteEl.value:'';
  const startTime=startEl?startEl.value:'';
  const endTime=endEl?endEl.value:'';

  const baseDate=new Date(schedEditDate+'T12:00:00');
  // Find Sunday of the current week (week starts Sunday)
  const day=baseDate.getDay(); // 0=Sun, 1=Mon
  const monday=new Date(baseDate); // named monday but is actually Sunday
  monday.setDate(baseDate.getDate()-(day%7));

  let savedCount=0;
  for(let i=0;i<7;i++){
    const d=new Date(monday);
    d.setDate(monday.getDate()+i);
    const dateStr=d.toISOString().slice(0,10);
    const entry={
      id:'e_'+Date.now()+'_w'+i,
      name:currentUserName,
      shift,
      note,
      task:_iwmIsMentor()?'':'training',
      status:'pending',
      createdAt:Date.now(),
      role:currentRole
    };
    if(shift==='custom'){ entry.startTime=startTime; entry.endTime=endTime; }
    try{await saveSchedEntry(dateStr,entry); savedCount++;}catch(e){}
    await new Promise(r=>setTimeout(r,50));
  }
  showToast(`✅ נשלחה בקשה לשבוע שלם — ${savedCount} ימים`,'success');
  closeSchedModal();
  renderCalendar();
}

async function copySchedToNextWeek(){
  // Copy current week entries to next week
  const baseDate=new Date(schedEditDate+'T12:00:00');
  const day=baseDate.getDay();
  const monday=new Date(baseDate);
  monday.setDate(baseDate.getDate()-((day+6)%7));

  let copiedCount=0;
  for(let i=0;i<7;i++){
    const srcDate=new Date(monday);
    srcDate.setDate(monday.getDate()+i);
    const srcStr=srcDate.toISOString().slice(0,10);

    const dstDate=new Date(srcDate);
    dstDate.setDate(srcDate.getDate()+7);
    const dstStr=dstDate.toISOString().slice(0,10);

    const srcEntries=(schedData[srcStr]||[]).filter(e=>e.name===currentUserName&&(_iwmIsMentor()?e.role==='mentor':e.role!=='mentor'));
    for(const e of srcEntries){
      const newEntry={...e, id:'e_'+Date.now()+'_cp'+i, status:'pending', createdAt:Date.now()};
      try{await saveSchedEntry(dstStr,newEntry); copiedCount++;}catch(e2){}
      await new Promise(r=>setTimeout(r,50));
    }
  }

  if(copiedCount===0){
    showToast('לא נמצאו שיבוצים לשבוע הנוכחי להעתקה','warning');return;
  }
  showToast(`✅ הועתקו ${copiedCount} שיבוצים לשבוע הבא`,'success');
  closeSchedModal();
  renderCalendar();
}


// ═══════════════════════════════════════════════════════════
// FIX 3: Instructor weekly schedule modal
// ═══════════════════════════════════════════════════════════

function openInstrWeeklyModal(baseDateStr){
  // #203b: fresh open (button click) starts a clean draft; internal week-nav below
  // must NOT reset it, or every "‹"/"›" click silently threw away unsaved selections.
  window._iwmDraft={};
  openInstrWeeklyModalFromDate(baseDateStr||new Date().toISOString().slice(0,10),0);
}

// #311: חונך מזין "משמרות פנויות" (role:'mentor', בלי משימה) — כך הן לא נכנסות
// למאגר המדריכים ולתכנון הנסיעות.
function _iwmIsMentor(){return currentRole==='mentor';}
function _iwmMine(dateStr){
  return (schedData[dateStr]||[]).find(e=>e.name===currentUserName&&(_iwmIsMentor()?e.role==='mentor':e.role!=='mentor'));
}

function openInstrWeeklyModalFromDate(baseDateStr,deltaDays){
  // #203b: capture whatever is currently on-screen into the draft BEFORE tearing down
  // the DOM for a different week — this is the fix for selections disappearing on nav.
  _iwmCaptureVisibleToDraft();
  const existing=document.getElementById('_instrWeekModal');
  if(existing)existing.remove();
  if(!window._iwmDraft)window._iwmDraft={};

  // Calculate monday of week from baseDateStr + deltaDays
  const base=new Date((baseDateStr||new Date().toISOString().slice(0,10))+'T12:00:00');
  base.setDate(base.getDate()+(deltaDays||0));
  window._instrWeekBase=base.toISOString().slice(0,10);

  const dayOfWeek=base.getDay();
  const monday=new Date(base);
  monday.setDate(base.getDate()-((dayOfWeek+6)%7));

  const days=[];
  for(let i=0;i<7;i++){
    const d=new Date(monday);
    d.setDate(monday.getDate()+i);
    days.push(d);
  }

  const weekLabel=monday.toLocaleDateString('he-IL',{day:'numeric',month:'long'})+
    ' – '+days[6].toLocaleDateString('he-IL',{day:'numeric',month:'long'});

  const shiftOpts=Object.keys(SHIFT_HOURS)
    .filter(k=>k!=='custom'&&!SHIFT_HOURS[k].hidden)
    .map(k=>`<option value="${k}">${(typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[k])||k}</option>`)
    .join('')+'<option value="custom">⏰ משמרת מותאמת</option>';

  const dayRows=days.map((d,i)=>{
    const dateStr=d.toISOString().slice(0,10);
    const dayLabel=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});
    const existing=_iwmMine(dateStr);
    return`<tr>
      <td style="font-size:13px;font-weight:bold;white-space:nowrap;padding:8px 6px;">${dayLabel}</td>
      <td style="padding:6px;">
        <select id="_iwm_shift_${i}" data-date="${dateStr}" style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;font-size:16px;" onchange="_iwmToggleCustom(${i});_iwmCaptureRow(${i},'${dateStr}')">
          <option value="none">—</option>
          ${shiftOpts}
        </select>
      </td>
      <td id="_iwm_custom_${i}" style="padding:6px;display:none;">
        <input type="time" id="_iwm_start_${i}" value="07:00" onchange="_iwmCaptureRow(${i},'${dateStr}')" style="width:74px;padding:5px;border:1.5px solid #ddd;border-radius:6px;font-size:16px;">
        <span style="color:#888;font-size:11px;margin:0 2px;">–</span>
        <input type="time" id="_iwm_end_${i}" value="15:30" onchange="_iwmCaptureRow(${i},'${dateStr}')" style="width:74px;padding:5px;border:1.5px solid #ddd;border-radius:6px;font-size:16px;">
      </td>
      ${existing?`<td style="font-size:11px;color:var(--success);padding:6px;white-space:nowrap;">✓ קיים</td>`:'<td></td>'}
    </tr>`;
  }).join('');

  const modal=document.createElement('div');
  modal.id='_instrWeekModal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9000;display:flex;align-items:center;justify-content:center;';
  modal.innerHTML=`
    <div style="background:white;border-radius:16px;padding:20px;width:min(580px,95vw);max-height:90vh;overflow-y:auto;direction:rtl;box-shadow:0 8px 40px rgba(0,0,0,.25);">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h3 style="margin:0;font-size:16px;color:var(--primary);">${_iwmIsMentor()?'📅 משמרות פנויות':'📅 בקשות שיבוץ'}</h3>
        <button onclick="_iwmClose()" style="background:none;border:2px solid #ccc;border-radius:50%;width:34px;height:34px;cursor:pointer;font-size:18px;color:#666;padding:0;">×</button>
      </div>
      <!-- Week navigation -->
      <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:12px;background:#f0f8ff;border-radius:9px;padding:10px;">
        <button onclick="openInstrWeeklyModalFromDate(window._instrWeekBase,-7)" style="background:#fff;border:1.5px solid #ccc;border-radius:6px;width:32px;height:32px;cursor:pointer;font-size:18px;padding:0;font-weight:bold;">‹</button>
        <span style="font-size:13px;font-weight:bold;color:var(--primary);white-space:nowrap;">${weekLabel}</span>
        <button onclick="openInstrWeeklyModalFromDate(window._instrWeekBase,7)" style="background:#fff;border:1.5px solid #ccc;border-radius:6px;width:32px;height:32px;cursor:pointer;font-size:18px;padding:0;font-weight:bold;">›</button>
      </div>
      <div style="font-size:12px;color:#888;margin-bottom:10px;">${_iwmIsMentor()?'בחר את המשמרות שבהן אתה פנוי לחניכה ושלח לאישור המנהל.':'בחר משמרת לכל יום ושלח בקשה לאישור המנהל. אין צורך לציין סוג משימה.'}</div>
      <table style="width:100%;border-collapse:collapse;">
        <thead><tr style="background:#f0f4f8;">
          <th style="padding:8px;font-size:12px;text-align:right;">יום</th>
          <th style="padding:8px;font-size:12px;text-align:right;">משמרת</th>
          <th style="padding:8px;font-size:12px;text-align:right;">שעות מותאמות</th>
          <th style="padding:8px;font-size:12px;"></th>
        </tr></thead>
        <tbody>${dayRows}</tbody>
      </table>
      <div style="margin-top:16px;display:flex;gap:8px;flex-direction:column;">
        <button onclick="_submitInstrWeekly()" style="width:100%;padding:12px;background:#27ae60;color:white;border:none;border-radius:10px;font-size:15px;font-weight:bold;cursor:pointer;">${_iwmIsMentor()?'📨 שלח משמרות פנויות':'📨 שלח בקשות לאישור'}</button>
        <button onclick="_submitInstrWeeklyAndCopyNext()" style="width:100%;padding:11px;background:#eaf4fd;color:var(--secondary);border:1.5px solid var(--secondary);border-radius:10px;font-size:13px;font-weight:bold;cursor:pointer;">📋 שלח + העתק לשבוע הבא</button>
        <button onclick="_iwmClose()" style="width:100%;padding:10px;background:#f5f5f5;color:#666;border:none;border-radius:10px;font-size:13px;cursor:pointer;">ביטול</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  // Pre-fill: an unsaved draft value (carried over from another week the user already
  // touched this session) wins over the already-saved schedData entry, so nothing is
  // ever silently lost or silently overwritten by old saved data while navigating.
  days.forEach((d,i)=>{
    const dateStr=d.toISOString().slice(0,10);
    const draft=window._iwmDraft&&window._iwmDraft[dateStr];
    const ex=_iwmMine(dateStr);
    const src=draft||(ex?{shift:ex.shift,startTime:ex.startTime,endTime:ex.endTime}:null);
    if(src){
      const sel=document.getElementById(`_iwm_shift_${i}`);
      if(sel)sel.value=src.shift||'none';
      _iwmToggleCustom(i);
      if(src.shift==='custom'){
        const s=document.getElementById(`_iwm_start_${i}`);
        const e=document.getElementById(`_iwm_end_${i}`);
        if(s)s.value=src.startTime||'07:00';
        if(e)e.value=src.endTime||'15:30';
      }
    }
  });
}


function _iwmToggleCustom(i){
  const sel=document.getElementById(`_iwm_shift_${i}`);
  const custom=document.getElementById(`_iwm_custom_${i}`);
  if(sel&&custom) custom.style.display=sel.value==='custom'?'table-cell':'none';
}

// #203b: writes one row's current on-screen value into the cross-week draft store.
// Called on every select/time onchange, so nothing depends on the row still being
// visible (i.e. the current week) at the moment the user finally hits "send".
function _iwmCaptureRow(i,dateStr){
  if(!window._iwmDraft)window._iwmDraft={};
  const sel=document.getElementById(`_iwm_shift_${i}`);
  const shift=sel?sel.value:'none';
  if(!shift||shift==='none'){delete window._iwmDraft[dateStr];return;}
  const entry={shift};
  if(shift==='custom'){
    entry.startTime=document.getElementById(`_iwm_start_${i}`)?.value||'07:00';
    entry.endTime=document.getElementById(`_iwm_end_${i}`)?.value||'15:30';
  }
  window._iwmDraft[dateStr]=entry;
}

// #203b: safety net — captures the 7 rows currently on screen into the draft, used
// right before tearing down the DOM for week nav and right before submit, in case a
// browser didn't fire onchange yet (e.g. value set but no blur).
function _iwmCaptureVisibleToDraft(){
  const modal=document.getElementById('_instrWeekModal');
  if(!modal)return;
  modal.querySelectorAll('select[data-date]').forEach(sel=>{
    const idx=sel.id.replace('_iwm_shift_','');
    _iwmCaptureRow(idx,sel.getAttribute('data-date'));
  });
}

function _iwmClose(){
  window._iwmDraft={};
  const m=document.getElementById('_instrWeekModal');
  if(m)m.remove();
}

async function _submitInstrWeekly(copyNext=false){
  // #203b: submit now sends EVERY date the user touched across ALL navigated weeks
  // (the draft), not just the 7 rows currently visible on screen.
  _iwmCaptureVisibleToDraft();
  const modal=document.getElementById('_instrWeekModal');
  const draft=window._iwmDraft||{};
  const dates=Object.keys(draft);
  let saved=0;
  const baseTs=Date.now();

  for(let i=0;i<dates.length;i++){
    const dateStr=dates[i];
    const d=draft[dateStr];
    if(!d||!d.shift||d.shift==='none')continue;

    // #207: the modal pre-fills a day that's already assigned (so the instructor can see
    // it), but re-sending the whole batch used to re-submit that unchanged day too —
    // creating a brand-new duplicate 'pending' request alongside the real (often already
    // 'approved') entry. Skip days where nothing actually changed from what's saved.
    const existing=_iwmMine(dateStr);
    if(existing&&existing.shift===d.shift&&(d.shift!=='custom'||(existing.startTime===d.startTime&&existing.endTime===d.endTime))){
      continue;
    }

    const entry={
      id:`e_${baseTs}_iw${i}`,
      name:currentUserName,
      shift:d.shift,
      task:_iwmIsMentor()?'':'training',
      status:'pending',
      note:'',
      createdAt:baseTs,
      role:currentRole
    };
    if(d.shift==='custom'){
      entry.startTime=d.startTime||'07:00';
      entry.endTime=d.endTime||'15:30';
    }

    try{await saveSchedEntry(dateStr,entry); saved++;}catch(e){}

    if(copyNext){
      const nextD=new Date(dateStr+'T12:00:00');
      nextD.setDate(nextD.getDate()+7);
      const nextStr=nextD.toISOString().slice(0,10);
      const nextEntry={...entry,id:`e_${baseTs}_iwcp${i}`,createdAt:baseTs+1};
      try{await saveSchedEntry(nextStr,nextEntry);}catch(e){}
    }

    await new Promise(r=>setTimeout(r,40));
  }

  window._iwmDraft={}; // cleared only after a successful submit — cross-week selections were sent together
  modal?.remove();
  renderCalendar();
  showToast(_iwmIsMentor()?`✅ נשלחו ${saved} משמרות פנויות לאישור`:`✅ נשלחו ${saved} בקשות שיבוץ לאישור`,'success');
}

async function _submitInstrWeeklyAndCopyNext(){
  await _submitInstrWeekly(true);
}



// Manual section helpers removed — manualSection is now at top level between views



// ═══════════════════════════════════════════════════════════
// MOVE manualSection between manager and instructor views
// ═══════════════════════════════════════════════════════════

let _manualSectionOriginalParent=null;
let _manualSectionOriginalNext=null;

function moveManualSectionToInstr(){
  const ts=document.getElementById('traineeSection');const tph=document.getElementById('traineeSectionInstrPlaceholder');
  if(ts&&tph){ts.style.display='';tph.parentElement.insertBefore(ts,tph.nextSibling);}

  const ms=document.getElementById('manualSection');
  const placeholder=document.getElementById('manualSectionPlaceholder');
  if(!ms||!placeholder)return;
  // Save original location once
  if(!_manualSectionOriginalParent){
    _manualSectionOriginalParent=ms.parentElement;
    _manualSectionOriginalNext=ms.nextSibling;
  }
  // Move the actual element to the placeholder
  placeholder.appendChild(ms);

  // Sync visibility AFTER move
  if (typeof _refreshTabVisibility === 'function') _refreshTabVisibility();
  if (typeof _refreshInstrTabVisibility === 'function') _refreshInstrTabVisibility();
}

function _placeTraineeSectionInManager(){
  const ts=document.getElementById('traineeSection');
  const tph=document.getElementById('traineeSectionMgrPlaceholder');
  if(ts&&tph){window._traineeInitialized=false;ts.style.display='';tph.parentElement.insertBefore(ts,tph.nextSibling);}
}
function moveManualSectionToManager(){
  const ms=document.getElementById('manualSection');
  if(!ms||!_manualSectionOriginalParent)return;
  // Restore to original location
  if(_manualSectionOriginalNext&&_manualSectionOriginalNext.parentElement===_manualSectionOriginalParent){
    _manualSectionOriginalParent.insertBefore(ms,_manualSectionOriginalNext);
  } else {
    _manualSectionOriginalParent.appendChild(ms);
  }
  const ts2=document.getElementById('traineeSection');
  const tph2=document.getElementById('traineeSectionMgrPlaceholder');
  if(ts2&&tph2){ts2.style.display='';tph2.parentElement.insertBefore(ts2,tph2.nextSibling);}

  // Sync visibility AFTER restore
  if (typeof _refreshTabVisibility === 'function') _refreshTabVisibility();
}



// ═══════════════════════════════════════════════════════════
// FIREBASE WRITE DIAGNOSTIC — runs on Firebase ready
// Verifies that writes actually persist (catches rules issues)
// ═══════════════════════════════════════════════════════════

window.addEventListener('firebaseReady',async ()=>{
  if(!window._fbDb)return;
  // Wait a moment for Firebase to fully initialize
  await new Promise(r=>setTimeout(r,500));

  console.log('🔬 Testing Firebase write permission...');
  try{
    const testRef=_fbRef(_db,'_writeTest');
    await _fbSet(testRef,{ts:Date.now(),test:'ok'});
    console.log('✅ Firebase WRITE permission: OK');
    // Clean up test entry
    setTimeout(()=>{try{testRef.remove();}catch(e){}},2000);
  }catch(e){
    console.error('❌ Firebase WRITE permission FAILED:',e);
    showToast('⚠️ אזהרה: Firebase לא מאפשר כתיבה — הנתונים נשמרים מקומית בלבד. בדוק את כללי הגישה ב-Firebase Console.','warning');
  }
});


async function _iwmCheckCustomTask(i){
  const sel=document.getElementById(`_iwm_task_${i}`);
  if(!sel||sel.value!=='_custom_')return;
  const name=prompt('הכנס שם משימה:','');
  if(!name||!name.trim()){sel.value='training';return;}
  const trimmed=name.trim();
  if(confirm(`לשמור "${trimmed}" בהגדרות לשימוש עתידי?`)){
    if(typeof taskDefs!=='undefined'){
      const id='task_'+trimmed.replace(/\s+/g,'_');
      if(!taskDefs.find(t=>t.id===id)){
        taskDefs.push({id,name:trimmed});
        if(typeof saveTaskDefs==='function')await saveTaskDefs();
      }
    }
  }
  const opt=document.createElement('option');
  opt.value='_cust_'+trimmed;opt.textContent=trimmed;
  sel.insertBefore(opt,sel.querySelector('[value="_custom_"]'));
  sel.value=opt.value;
}

// ═══════════════════════════════════════════════════════════
// Feature 1a: Custom shift hours popup in weekly modal
// ═══════════════════════════════════════════════════════════

function _openCustomHoursPopup(sel, defaultStart, defaultEnd){
  // Remove any existing popup
  document.getElementById('_customHoursPopup')?.remove();

  const rect=sel.getBoundingClientRect();
  const popup=document.createElement('div');
  popup.id='_customHoursPopup';
  popup.style.cssText=`position:fixed;top:${rect.bottom+4}px;right:${window.innerWidth-rect.right}px;
    background:white;border:2px solid var(--secondary);border-radius:12px;padding:14px 16px;
    z-index:9999;box-shadow:0 4px 24px rgba(0,0,0,.18);direction:rtl;min-width:220px;`;
  popup.innerHTML=`
    <div style="font-size:13px;font-weight:bold;color:var(--primary);margin-bottom:10px;">⏰ הגדרת שעות משמרת</div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px;">
      <label style="font-size:12px;color:#555;white-space:nowrap;">שעת התחלה:</label>
      <input type="time" id="_chs_start" value="${defaultStart||'07:00'}" style="padding:5px;border:1.5px solid #ddd;border-radius:7px;font-size:16px;width:auto;">
    </div>
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;">
      <label style="font-size:12px;color:#555;white-space:nowrap;">שעת סיום:</label>
      <input type="time" id="_chs_end" value="${defaultEnd||'15:30'}" style="padding:5px;border:1.5px solid #ddd;border-radius:7px;font-size:16px;width:auto;">
    </div>
    <div style="display:flex;gap:8px;">
      <button onclick="_applyCustomHours()" style="width:auto;flex:1;padding:8px;background:var(--secondary);color:white;border:none;border-radius:8px;font-size:13px;font-weight:bold;cursor:pointer;">✅ אשר</button>
      <button onclick="document.getElementById('_customHoursPopup')?.remove();
        document.getElementById('_chsSel')&&(document.getElementById('_chsSel').value='none');
        window._chsSel&&_colorShiftSelect(window._chsSel);" 
        style="width:auto;padding:8px 12px;background:#f5f5f5;border:none;border-radius:8px;font-size:13px;cursor:pointer;">ביטול</button>
    </div>`;
  document.body.appendChild(popup);
  // Store reference to the select element
  window._chsSel=sel;
  // Close on outside click
  setTimeout(()=>document.addEventListener('click',_closeCustomHoursOnOutside,{once:false}),50);
}

function _closeCustomHoursOnOutside(e){
  const popup=document.getElementById('_customHoursPopup');
  if(popup&&!popup.contains(e.target)&&e.target!==window._chsSel){
    popup.remove();
    document.removeEventListener('click',_closeCustomHoursOnOutside);
  }
}

function _applyCustomHours(){
  const start=document.getElementById('_chs_start')?.value;
  const end=document.getElementById('_chs_end')?.value;
  if(!start||!end){return;}
  const sel=window._chsSel;
  if(sel){
    sel.dataset.customStart=start;
    sel.dataset.customEnd=end;
    // Update the option label to show the chosen hours
    const opt=sel.querySelector('option[value="custom"]');
    if(opt)opt.textContent=`⏰ ${start}–${end}`;
    sel.closest('td')?.classList.add('wsched-cell-has-entry');
    _colorShiftSelect(sel);
  }
  document.getElementById('_customHoursPopup')?.remove();
  document.removeEventListener('click',_closeCustomHoursOnOutside);
}

// ═══════════════════════════════════════════════════════════
// Feature 1b: Custom task in weekly modal
// ═══════════════════════════════════════════════════════════

function onWeeklyTaskChange(sel){
  if(sel.value!=='_custom_task_')return;
  const taskName=prompt('שם המשימה החדשה:');
  if(!taskName||!taskName.trim()){sel.value='';return;}
  const name=taskName.trim();
  // Add as a temp option in this select
  const opt=document.createElement('option');
  opt.value='_ct_'+name;
  opt.textContent='✏️ '+name;
  opt.dataset.customName=name;
  sel.add(opt,sel.options.length-1);
  sel.value='_ct_'+name;
  // Ask to save to taskDefs
  if(confirm(`האם לשמור את המשימה "${name}" בהגדרות לשימוש עתידי?`)){
    _saveCustomTaskToDefs(name);
  }
}

async function _saveCustomTaskToDefs(name){
  if(!name)return;
  const id='task_'+name.replace(/\s+/g,'_').replace(/[^a-zA-Z0-9_\u05D0-\u05EA]/g,'');
  if(taskDefs.find(t=>t.id===id))return;
  const newTask={id,label:name,icon:'📌'};
  taskDefs.push(newTask);
  // Save to Firebase + localStorage
  try{
    if(window._fbDb)await _fbSet(_fbRef(_db,'taskDefs'),taskDefs);
    localStorage.setItem('v100_taskDefs',JSON.stringify(taskDefs));
    showToast(`✅ המשימה "${name}" נשמרה בהגדרות`,'success');
  }catch(e){
    console.warn('taskDef save failed:',e);
  }
}


// ══════════════════════════════════════════════════════════════
// FEATURE 1: Trip History Access
// ══════════════════════════════════════════════════════════════

async function loadTripHistory(dateISO){
  // Demo mode: ALWAYS read from localStorage (demo data is only there)
  if(localStorage.getItem('demo_active')==='1'){
    try{const raw=localStorage.getItem('trips_'+dateISO);if(raw)return Object.values(JSON.parse(raw));}catch(e){}
    return[];
  }
  if(!window._fbDb){
    try{const raw=localStorage.getItem('trips_'+dateISO);if(raw)return Object.values(JSON.parse(raw));}catch(e){}
    return [];
  }
  // Firebase: try history/ first (includes schedule+status), then trips/ as fallback
  try{
    const snap=await _fbGet(_fbRef(_db,'history/'+dateISO));
    if(snap.exists()){
      const h=snap.val();
      const tripsData=h.trips?Object.values(h.trips):[];
      if(tripsData.length)return tripsData;
    }
  }catch(e){}
  try{
    const snap2=await _fbGet(_fbRef(_db,'trips/'+dateISO));
    if(snap2.exists())return Object.values(snap2.val()).map(parseTrip);
  }catch(e){}
  return[];
}

async function loadMonthHistory(year,month){
  // Load all history for a given month (for monthly dashboard)
  const result={};
  const daysInMonth=new Date(year,month+1,0).getDate();
  const tasks=[];
  for(let d=1;d<=daysInMonth;d++){
    const dateStr=`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    tasks.push(loadTripHistory(dateStr).then(trips=>{if(trips.length)result[dateStr]=trips;}));
  }
  await Promise.all(tasks);
  return result;
}

// 2026-08-19: גרסה כללית — טווח תאריכים חופשי, לא מוגבל לחודש קלנדרי אחד.
// אותו מנגנון בדיוק (loadTripHistory לכל יום, מקבילי), רק שהטווח הוא [startStr,endStr]
// ולא "כל הימים בחודש X".
