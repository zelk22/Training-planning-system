// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: settings  (rules, task defs, shift hours)       ║
// ╚══════════════════════════════════════════════════════════╝

async function loadSettings(){

  // Try Firebase first
  let loaded=false;
  if(window._fbDb){
    try{
      const snap=await _fbGet(_fbRef(_db,settingsPath()));
      if(snap.exists()){
        _settings={...DEFAULTS,...snap.val()};
        loaded=true;
      }
    }catch(e){}
  }

  // Fallback to localStorage
  if(!loaded){
    try{
      const raw=localStorage.getItem('v100_settings');
      if(raw){_settings={...DEFAULTS,...JSON.parse(raw)};loaded=true;}
    }catch(e){}
  }

  if(!loaded)_settings={...DEFAULTS};

  applySettings();
  await loadTaskDefs();
  try{await _loadRecurringTaskTracking();}catch(e){}
  // Load custom shift definitions too
  try{await _loadShiftsFromStorage();}catch(e){console.warn('shift load failed:',e);}

  // Load admin password from Firebase (if exists, overrides hardcoded default)
  if(window._fbDb){
    try{
      const apSnap=await _fbGet(_fbRef(_db,'auth/admin/password'));
      if(apSnap.exists())window._adminPasswordHash=apSnap.val();
    }catch(e){}
  }

}

function applySettings(){

  RULES.N1=_settings.N1;RULES.N2=_settings.N2;

  RULES.L1=_settings.L1;RULES.L2=_settings.L2;

  RULES.O1=_settings.O1;RULES.O2=_settings.O2;

  RULES.D3=_settings.D3;RULES.D4=_settings.D4;

  RULES.TURN=_settings.TURN;

  RULES.TURN_ORA=_settings.TURN_ORA;

  window._d4Start=timeToMin(_settings.d4Start||'06:00');

  window._d4End=timeToMin(_settings.d4End||'19:00');

  const gv=document.getElementById('gapV');

  if(gv&&gv.value==='40')gv.value=_settings.defaultGap;

}

function isD4RestrictedDyn(startMin){

  const s=window._d4Start??360;

  const e=window._d4End??1140;

  return startMin>=s&&startMin<e;

}

// Renders the instructor list inside Settings modal (uses _instrNames local array)
// ═══════════════════════════════════════════════════════════

// FAVORITE ROUTES — save, display, apply

// ═══════════════════════════════════════════════════════════

let _favoriteRoutes=[]; // [{id, name, route:[{id,t,label},...], created}]

const LS_ROUTES_KEY='v100_saved_routes';

function loadFavoriteRoutes(){

  try{

    const raw=localStorage.getItem(LS_ROUTES_KEY);

    _favoriteRoutes=raw?JSON.parse(raw):[];

  }catch(e){_favoriteRoutes=[];}

}

function saveFavoriteRoutesToStorage(){

  try{localStorage.setItem(LS_ROUTES_KEY,JSON.stringify(_favoriteRoutes));}catch(e){}

  // Also save to Firebase if available

  if(window._fbDb){

    try{_fbSet(_fbRef(_db,'savedRoutes'),_favoriteRoutes.length?_favoriteRoutes:null);}catch(e){}

  }

}

async function loadFavoriteRoutesFromFirebase(){

  if(!window._fbDb)return;

  try{

    const snap=await _fbGet(_fbRef(_db,'savedRoutes'));

    if(snap.exists()&&Array.isArray(snap.val())){

      _favoriteRoutes=snap.val();

      try{localStorage.setItem(LS_ROUTES_KEY,JSON.stringify(_favoriteRoutes));}catch(e){}

    }

  }catch(e){}

}

// Called from the "⭐ שמור מסלול" button in the manual section

function saveRouteAsFavorite(){

  if(!curRoute||!curRoute.length){

    showToast('בנה מסלול תחילה על ידי לחיצה על המקטעים','warning');

    return;

  }

  // Build preview string of the real segments (skip TURN entries)

  const segsOnly=curRoute.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').map(s=>s.id);

  if(!segsOnly.length){showToast('המסלול ריק','warning');return;}

  const preview=segsOnly.join(' → ');

  const previewEl=document.getElementById('saveRoutePreview');

  if(previewEl)previewEl.textContent=preview;

  const nameInput=document.getElementById('saveRouteNameInput');

  if(nameInput){nameInput.value='';nameInput.placeholder=`לדוגמה: מסלול ${segsOnly[0]}→${segsOnly[segsOnly.length-1]}`;}

  document.getElementById('saveRouteNameModal').classList.add('open');

  setTimeout(()=>{if(nameInput)nameInput.focus();},120);

}

function confirmSaveRoute(){

  const nameInput=document.getElementById('saveRouteNameInput');

  const name=(nameInput?.value||'').trim();

  if(!name){showToast('יש להזין שם למסלול','warning');nameInput?.focus();return;}

  // Check duplicate name

  if(_favoriteRoutes.some(r=>r.name===name)){

    showToast(`קיים כבר מסלול בשם "${name}" — בחר שם אחר`,'warning');

    nameInput?.focus();return;

  }

  const newRoute={

    id:'r_'+Date.now(),

    name,

    route:JSON.parse(JSON.stringify(curRoute)), // deep copy

    created:new Date().toLocaleDateString('he-IL')

  };

  _favoriteRoutes.push(newRoute);

  saveFavoriteRoutesToStorage();

  document.getElementById('saveRouteNameModal').classList.remove('open');

  renderSavedRoutesList();

  showToast(`⭐ המסלול "${name}" נשמר בהצלחה!`,'success');

}

// Renders the routes list inside the Settings → Routes panel

function renderSavedRoutesList(){

  const container=document.getElementById('savedRoutesList');

  if(!container)return;

  if(!_favoriteRoutes.length){

    container.innerHTML='<div style="padding:14px;font-size:13px;color:#aaa;text-align:center;">אין מסלולים שמורים עדיין.</div>';

    return;

  }

  container.innerHTML=_favoriteRoutes.map((r,i)=>{

    const segs=r.route.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').map(s=>s.id).join(' → ');

    const totalMin=r.route.reduce((a,s)=>a+(s.t||0),0);

    return`<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid #f0f4f8;flex-wrap:wrap;">

      <div style="flex:1;min-width:120px;">

        <div style="font-weight:bold;font-size:14px;color:var(--primary);">${_esc(r.name)}</div>

        <div style="font-size:12px;color:#888;margin-top:2px;">${segs} · ${totalMin} דק' · נשמר: ${r.created||''}</div>

      </div>

      <button onclick="applyFavoriteRoute(${i})" title="טען מסלול זה לעורך"

        style="padding:6px 12px;background:#eaf2fb;color:var(--secondary);border:1.5px solid var(--secondary);border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold;white-space:nowrap;">📥 טען</button>

      <button onclick="deleteFavoriteRoute(${i})"

        style="background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:7px;width:30px;height:30px;cursor:pointer;font-size:16px;color:#e74c3c;display:flex;align-items:center;justify-content:center;padding:0;flex-shrink:0;">×</button>

    </div>`;

  }).join('');

  const si=document.getElementById('si_savedRoutesList');
  if(si) si.innerHTML=container.innerHTML;

}

function deleteFavoriteRoute(i){

  const name=_favoriteRoutes[i]?.name||'מסלול';

  if(!safeConfirm(`למחוק את המסלול "${name}"?`))return;

  _favoriteRoutes.splice(i,1);

  saveFavoriteRoutesToStorage();

  renderSavedRoutesList();

  showToast(`🗑️ המסלול "${name}" נמחק`,'success');

}

// Opens the "pick from favorites" modal from toolbar (applies to current route editor)

function openFavoriteRoutePicker(){

  _pickRouteForRowId=null; // null = applies to manual route editor

  loadFavoriteRoutes();

  const list=document.getElementById('favoriteRoutePickerList');

  if(!list)return;

  if(!_favoriteRoutes.length){

    list.innerHTML='<div style="padding:20px;text-align:center;color:#aaa;font-size:13px;">אין מסלולים שמורים.<br>צור מסלול בעורך ולחץ "⭐ שמור מסלול".</div>';

  }else{

    list.innerHTML=_favoriteRoutes.map((r,i)=>{

      const segs=r.route.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').map(s=>s.id).join(' → ');

      const totalMin=r.route.reduce((a,s)=>a+(s.t||0),0);

      return`<div style="display:flex;align-items:center;gap:10px;padding:12px;border-bottom:1px solid #f0f4f8;cursor:pointer;" onclick="applyFavoriteRouteToPlanner(${i})">

        <div style="flex:1;">

          <div style="font-weight:bold;font-size:14px;color:var(--primary);">${_esc(r.name)}</div>

          <div style="font-size:12px;color:#888;margin-top:3px;">${segs} · ${totalMin} דק'</div>

        </div>

        <button style="padding:7px 14px;background:var(--secondary);color:white;border:none;border-radius:7px;cursor:pointer;font-size:13px;font-weight:bold;flex-shrink:0;white-space:nowrap;" onclick="event.stopPropagation();applyFavoriteRouteToPlanner(${i})">בחר ←</button>

      </div>`;

    }).join('');

  }

  document.getElementById('favoriteRouteModal').classList.add('open');

}

function closeFavoriteRoutePicker(){

  document.getElementById('favoriteRouteModal').classList.remove('open');

}

// Applies a saved route to the manual route editor (opens it and loads the route)

function applyFavoriteRoute(i){

  const r=_favoriteRoutes[i];

  if(!r)return;

  curRoute=JSON.parse(JSON.stringify(r.route));

  // Open manual section

  const ms=document.getElementById('manualSection');

  v100RevealManual();if(ms)ms.open=true;

  resetS(); // clear visual segment selections

  // Re-highlight selected segments

  curRoute.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').forEach(s=>{

    const el=document.getElementById(s.id);

    if(el)el.classList.add('selected');

  });

  val(); // recalculate forecast

  // Close settings if open

  const sm=document.getElementById('settingsModal');

  if(sm)sm.classList.remove('open');

  showToast(`📥 המסלול "${r.name}" נטען לעורך`,'success');

}

// Applies a saved route to the first available planner row (for the planner toolbar button)

function applyFavoriteRouteToPlanner(i){

  const r=_favoriteRoutes[i];

  if(!r)return;

  closeFavoriteRoutePicker();

  // Load into manual editor

  curRoute=JSON.parse(JSON.stringify(r.route));

  const ms=document.getElementById('manualSection');

  v100RevealManual();if(ms)ms.open=true;

  resetS();

  curRoute.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').forEach(s=>{

    const el=document.getElementById(s.id);

    if(el)el.classList.add('selected');

  });

  val();

  showToast(`📥 המסלול "${r.name}" נטען — כעת בחר מדריך ושמור`,'success');

}

// ── ADD INSTRUCTOR FROM SETTINGS MODAL ──────────────────

async function addInstructorFromSettings(){

  const input=_visibleNameInput('newInstrName','si_newInstrName');

  if(!input){showToast('שגיאה: שדה שם חסר','warning');return;}

  const name=input.value.trim();

  if(!name){showToast('יש להזין שם מדריך','warning');input.focus();return;}

  if(_instrNames.includes(name)){showToast(`"${name}" כבר קיים ברשימה`,'warning');return;}

  showToast('🔄 שומר מדריך...','info');

  await saveInstructor(name);

  renderSettingsInstrList();

  // Immediately update the sched modal table if open
  if(document.getElementById('schedModal')?.classList.contains('open')&&schedEditDate){

    renderSchedAssignTable(schedEditDate);

  }

  ['newInstrName','si_newInstrName'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});

  input.focus();

  showToast(`✅ המדריך "${name}" נוסף בהצלחה`,'success');

}


// safeConfirm: uses window.confirm but falls back to true in sandboxed iframes

function safeConfirm(msg){

  try{

    const result=window.confirm(msg);

    // In some sandboxed iframes confirm() returns undefined (not false)

    // We treat undefined as true (allow the action) to avoid silent failures

    if(result===undefined||result===null)return true;

    return result;

  }catch(e){

    // confirm() threw (blocked by sandbox) — allow the action

    return true;

  }

}

function removeInstrByIndex(i){
  const name=_instrNames[i];
  if(name) removeInstructorFromSettings(name);
}

function setInstrPassword(i){
  const name=_instrNames[i];
  if(!name)return;
  // Build a small inline modal for setting the password
  const existing=document.getElementById('_instrPassModal');
  if(existing)existing.remove();
  const modal=document.createElement('div');
  modal.id='_instrPassModal';
  modal.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:10000;display:flex;align-items:center;justify-content:center;';
  const box=document.createElement('div');
  box.style.cssText='background:white;border-radius:14px;padding:24px;width:min(340px,92vw);direction:rtl;box-shadow:0 8px 32px rgba(0,0,0,.2);';
  box.innerHTML=`
    <h3 style="margin:0 0 6px;font-size:16px;color:var(--primary);">🔑 הגדר סיסמה</h3>
    <p style="margin:0 0 16px;font-size:13px;color:#666;">מדריך: <strong>${_esc(name)}</strong></p>
    <input type="password" id="_instrPassInput1" placeholder="סיסמה חדשה" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1.5px solid #dde;border-radius:8px;font-size:15px;margin-bottom:8px;">
    <input type="password" id="_instrPassInput2" placeholder="אימות סיסמה" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1.5px solid #dde;border-radius:8px;font-size:15px;margin-bottom:12px;">
    <div id="_instrPassErr" style="color:#e74c3c;font-size:13px;min-height:18px;margin-bottom:8px;"></div>
    <div style="display:flex;gap:8px;">
      <button id="_instrPassSaveBtn" style="flex:1;padding:10px;background:#2980b9;color:white;border:none;border-radius:8px;font-size:14px;font-weight:bold;cursor:pointer;">💾 שמור</button>
      <button onclick="document.getElementById('_instrPassModal').remove()" style="flex:1;padding:10px;background:#f0f4f8;color:#555;border:1.5px solid #dde;border-radius:8px;font-size:14px;cursor:pointer;">ביטול</button>
    </div>`;
  modal.appendChild(box);
  document.body.appendChild(modal);
  document.getElementById('_instrPassInput1').focus();
  document.getElementById('_instrPassSaveBtn').addEventListener('click',async()=>{
    const p1=document.getElementById('_instrPassInput1').value;
    const p2=document.getElementById('_instrPassInput2').value;
    const errEl=document.getElementById('_instrPassErr');
    if(!p1){errEl.textContent='יש להכניס סיסמה';return;}
    if(p1.length<4){errEl.textContent='סיסמה קצרה מדי (מינימום 4 תווים)';return;}
    if(p1!==p2){errEl.textContent='הסיסמאות אינן תואמות';return;}
    errEl.textContent='שומר...';
    try{
      const key=btoa(unescape(encodeURIComponent(name)));
      await _fbSet(_fbRef(_db,'auth/instructors/'+key+'/password'),btoa(p1));
      modal.remove();
      showToast(`🔑 סיסמה הוגדרה עבור ${name}`,'success');
    }catch(e){
      document.getElementById('_instrPassErr').textContent='שגיאת שמירה. נסה שוב';
      console.warn('setInstrPassword error:',e);
    }
  });
}

async function removeInstructorFromSettings(name){

  if(!safeConfirm(`למחוק את "${name}" מרשימת המדריכים?`))return;

  _instrNames=_instrNames.filter(n=>n!==name);

  try{localStorage.setItem('v100_instructors',JSON.stringify(_instrNames));}catch(e){}

  populateAllInstrSelects();

  renderSettingsInstrList();

  showToast(`🗑️ המדריך "${name}" נמחק`,'success');

  _logAction('remove_instructor', 'הוסר מדריך: '+name);

  if(!window._fbDb)return;

  try{

    const snap=await _fbGet(_fbRef(_db,instrPath()));

    if(!snap.exists())return;

    const names=snap.val();

    const keysToRemove=Object.keys(names).filter(k=>names[k]===name);

    for(const k of keysToRemove) await _fbRef(_db,instrPath()+'/'+k).remove();

  }catch(e){console.warn('removeInstructor Firebase:',e);}

}

function renderSettingsInstrList(){

  const container=document.getElementById('settingsInstrList');

  if(!container)return;

  // Update title with count
  const titleEl=document.getElementById('instrListTitle');
  if(titleEl) titleEl.textContent=`רשימת צוות הדרכה (${_instrNames.length})`;

  if(!_instrNames.length){

    container.innerHTML='<div style="padding:14px;font-size:13px;color:#aaa;text-align:center;">אין מדריכים שמורים. הוסף מדריך למטה.</div>';

    return;

  }

  // Use data-index to avoid name-escaping issues in onclick
  container.innerHTML=_instrNames.map((name,i)=>{
    const isHidden=_hiddenInstrs&&_hiddenInstrs.has(name);
    // Fix (2026-08-24, per Lavi): מיקום נכון יותר לצ'קבוקס "מעקב טפסים" —
    // ליד כל מדריך ברשימה הזו, לא בסקציה נפרדת שקל לפספס.
    const isFormTracker=(typeof _settings!=='undefined'&&Array.isArray(_settings.formTrackingInstructors)&&_settings.formTrackingInstructors.includes(name));
    const isExaminer=_isExaminer(name);
    const isMsgSender=_isMsgSender(name);
    const nameDisplay=isHidden?`<span style="text-decoration:line-through;color:#aaa;">${_esc(name)}</span>`:_esc(name);
    return`<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #f0f4f8;${isHidden?'opacity:0.6':''}">

      <span style="font-size:14px;font-weight:500;flex:1;"><span style="color:#aaa;font-size:12px;margin-left:8px;">${i+1}.</span>${nameDisplay}</span>

      <label title="הצג/הסתר בשיבוצים" style="display:flex;align-items:center;gap:4px;cursor:pointer;flex-shrink:0;">
        <input type="checkbox" data-instr-name="${_esc(name)}" ${isHidden?'checked':''} onchange="_setHiddenInstr(this.dataset.instrName,this.checked)"
          style="accent-color:#e74c3c;width:15px;height:15px;cursor:pointer;">
        <span style="font-size:11px;color:${isHidden?'#e74c3c':'#888'};white-space:nowrap;">${isHidden?'מוסתר משיבוצים':'הסתר משיבוצים'}</span>
      </label>

      <label title="הרשאת צפייה בהתרעת &quot;טפסי סיכום יום חסרים&quot; עבור כל הצוות" style="display:flex;align-items:center;gap:4px;cursor:pointer;flex-shrink:0;">
        <input type="checkbox" data-instr-name="${_esc(name)}" ${isFormTracker?'checked':''} onchange="_setFormTrackingInstr(this.dataset.instrName,this.checked)"
          style="accent-color:#2980b9;width:15px;height:15px;cursor:pointer;">
        <span style="font-size:11px;color:${isFormTracker?'#2980b9':'#888'};white-space:nowrap;">מעקב טפסים</span>
      </label>

      <label title="הרשאת &quot;בוחן&quot; — יכול לתעד שיעורי טסט (10/30/50/אורבוס)" style="display:flex;align-items:center;gap:4px;cursor:pointer;flex-shrink:0;">
        <input type="checkbox" data-instr-name="${_esc(name)}" ${isExaminer?'checked':''} onchange="_setExaminerInstr(this.dataset.instrName,this.checked)"
          style="accent-color:#e67e22;width:15px;height:15px;cursor:pointer;">
        <span style="font-size:11px;color:${isExaminer?'#e67e22':'#888'};white-space:nowrap;">בוחן</span>
      </label>

      <label title="הרשאת שליחת הודעות למדריכים אחרים (כמו המנהל)" style="display:flex;align-items:center;gap:4px;cursor:pointer;flex-shrink:0;">
        <input type="checkbox" data-instr-name="${_esc(name)}" ${isMsgSender?'checked':''} onchange="_setMsgSenderInstr(this.dataset.instrName,this.checked)"
          style="accent-color:#8e44ad;width:15px;height:15px;cursor:pointer;">
        <span style="font-size:11px;color:${isMsgSender?'#8e44ad':'#888'};white-space:nowrap;">שליחת הודעות</span>
      </label>

      <div style="display:flex;gap:6px;align-items:center;">

        <button onclick="setInstrPassword(${i})"
          title="הגדר סיסמה"
          style="background:#eaf4fd;border:1.5px solid var(--secondary);border-radius:6px;width:32px;height:32px;padding:0;cursor:pointer;font-size:16px;color:var(--secondary);display:flex;align-items:center;justify-content:center;margin:0;flex-shrink:0;">🔑</button>

        <button onclick="removeInstrByIndex(${i})"
          style="background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:6px;width:32px;height:32px;padding:0;cursor:pointer;font-size:18px;color:#e74c3c;display:flex;align-items:center;justify-content:center;margin:0;flex-shrink:0;">×</button>

      </div>

    </div>`;}).join('');

  const siContainer=document.getElementById('si_settingsInstrList');
  if(siContainer) siContainer.innerHTML=container.innerHTML;
  const siTitle=document.getElementById('si_instrListTitle');
  if(siTitle&&titleEl) siTitle.textContent=titleEl.textContent;
}



function closeSettings(){
  document.getElementById('settingsModal').classList.remove('open');

  // Restore highlight of the actual active tab
  document.querySelectorAll('.v100-nav-tab').forEach(b=>b.classList.remove('v100-nav-active'));
  // שלב 3 (4 מימדים): המפתחות החדשים ממופים לכפתורי הסרגל הישן (מוסתר); הישנים נשארו כגיבוי
  const tabIdMap={planner:'navTabPlanner',trips:'navTabTrips',staffDay:'navTabPlanner',infra:'navTabTrips',sched:'navTabSched',dash:'navTabDash',audit:'navTabDash',trainees:'navTabTrainees',reports:'navTabReports',settings:'navTabSettings'};
  const activeTab = typeof _v100ActiveTab !== 'undefined' ? _v100ActiveTab : 'staffDay';
  const activeBtn=document.getElementById(tabIdMap[activeTab]);
  if(activeBtn)activeBtn.classList.add('v100-nav-active');
  // סימון סרגל המימדים החדש
  try{ if(typeof _v100SyncNavHighlight==='function') _v100SyncNavHighlight(); }catch(e){}
}

// renderSettingsMentorCourses — moved to TraineeSystem._renderMentorCoursesPanel

async function toggleMentorCourseVisibility(courseId,visible){
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/mentorVisibleCourses/'+courseId),visible);}
    catch(e){console.warn('toggleMentorCourseVisibility:',e);}
  }
  showToast(visible?'👁 קורס גלוי לחונכים':'🚫 קורס מוסתר מחונכים','info');
}

async function switchSettingsTab(tab,btn){

  document.querySelectorAll('.settings-panel').forEach(p=>p.classList.remove('show'));

  document.querySelectorAll('.stab').forEach(b=>b.classList.remove('active'));

  const modalPanel=document.getElementById('stab-'+tab);
  if(modalPanel)modalPanel.classList.add('show');

  if(btn)btn.classList.add('active');
  // Sync all stab buttons with matching tab
  document.querySelectorAll('.stab').forEach(b=>{
    if(b.getAttribute('onclick')&&b.getAttribute('onclick').includes("'"+tab+"'"))b.classList.add('active');
  });

  // Also show inline si-panel
  document.querySelectorAll('.si-panel').forEach(p=>p.style.display='none');
  const siPanel=document.getElementById('si-'+tab);
  if(siPanel)siPanel.style.display='block';

  // Populate dynamic content for inline section
  if(tab==='shifts'){try{_populateSiShifts();}catch(e){}}
  if(tab==='instrs'){try{_populateSiInstrs();}catch(e){} try{_populateManagerNameFields();}catch(e){}}
  if(tab==='mentors'){try{_populateSiMentors();}catch(e){}}
  if(tab==='routes'){try{_populateSiRoutes();}catch(e){}}

  if(tab==='mentors'){
    renderSettingsMentorList();
    // Ensure courses are loaded before rendering
    try{
      if(!TraineeSystem.courses||!TraineeSystem.courses.filter(c=>!c._temp).length){
        await TraineeSystem.loadCourses();
      }
    }catch(e){}
  }

}

function getInt(id,def){return parseInt(document.getElementById(id)?.value)||def;}

function getStr(id,def){return document.getElementById(id)?.value||def;}

// ═══════════════════════════════════════════════════════════
// AUTO-BACKUP
// ═══════════════════════════════════════════════════════════
async function _autoBackupToFirebase(){
  if(!window._fbDb)return;
  try{
    const today=_localDateStr(new Date());
    // Check if backup already exists for today (avoid overwriting)
    const existing=await _fbGet(_fbRef(_db,'backups/'+today));
    if(existing.exists())return; // already backed up today
    const snapshot={
      date:today,
      savedAt:Date.now(),
      savedBy:currentUserName||'system',
      settings:{..._settings},
      taskDefs:[...taskDefs],
      instructors:[..._instrNames],
      tripsToday:trips.length>0?trips.map(t=>({...t})):undefined,
    };
    await _fbSet(_fbRef(_db,'backups/'+today),snapshot);
    console.log('[V100] Auto-backup saved for',today);
  }catch(e){console.warn('[V100] Auto-backup failed:',e);}
}

async function saveSettings(){
  _logAction('save_settings','שמירת הגדרות מערכת');
  showToast('🔄 שומר הגדרות...','info');

  const p1=(document.getElementById('s_pass1')?.value||'')
           ||(document.getElementById('si_pass1')?.value||'');
  const p2=(document.getElementById('s_pass2')?.value||'')
           ||(document.getElementById('si_pass2')?.value||'');

  if(p1||p2){
    const perrEl=document.getElementById('passErr')||document.getElementById('si_passErr');
    if(p1!==p2){if(perrEl)perrEl.textContent='הסיסמאות אינן תואמות';return;}

    if(p1.length<4){if(perrEl)perrEl.textContent='סיסמה קצרה מדי (מינימום 4 תווים)';return;}

    window._adminPasswordHash=btoa(p1); // store hashed, not plain
    // Persist to Firebase so all sessions share the same password
    try{if(window._fbDb)await _fbSet(_fbRef(_db,'auth/admin/password'),btoa(p1));}catch(e){console.warn('admin pw firebase:',e);}

    document.getElementById('passErr').textContent='';

  }

  // Save mentor shared password if provided
  const mp1=(document.getElementById('s_mentorPass1')?.value||'')
           ||(document.getElementById('si_mentorPass1')?.value||'');
  const mp2=(document.getElementById('s_mentorPass2')?.value||'')
           ||(document.getElementById('si_mentorPass2')?.value||'');
  if(mp1||mp2){
    const mpe=document.getElementById('mentorPassErr')||document.getElementById('si_mentorPassErr');
    if(mp1!==mp2){if(mpe)mpe.textContent='הסיסמאות אינן תואמות';return;}
    if(mp1.length<4){if(mpe)mpe.textContent='סיסמה קצרה מדי (מינימום 4 תווים)';return;}
    try{if(window._fbDb)await _fbSet(_fbRef(_db,'auth/mentor/password'),btoa(mp1));}catch(e){console.warn('mentor pw firebase:',e);}
    if(mpe)mpe.textContent='';
    const mp1el=document.getElementById('s_mentorPass1');if(mp1el)mp1el.value='';
    const mp2el=document.getElementById('s_mentorPass2');if(mp2el)mp2el.value='';
  }

  const newSettings={

    // getInt2 tries modal field first, falls back to inline field
    N1:getInt('s_N1',DEFAULTS.N1)||getInt('si_N1',DEFAULTS.N1),N2:getInt('s_N2',DEFAULTS.N2)||getInt('si_N2',DEFAULTS.N2),

    L1:getInt('s_L1',DEFAULTS.L1)||getInt('si_L1',DEFAULTS.L1),L2:getInt('s_L2',DEFAULTS.L2)||getInt('si_L2',DEFAULTS.L2),

    O1:getInt('s_O1',DEFAULTS.O1)||getInt('si_O1',DEFAULTS.O1),O2:getInt('s_O2',DEFAULTS.O2)||getInt('si_O2',DEFAULTS.O2),

    D3:getInt('s_D3',DEFAULTS.D3)||getInt('si_D3',DEFAULTS.D3),D4:getInt('s_D4',DEFAULTS.D4)||getInt('si_D4',DEFAULTS.D4),

    TURN:getInt('s_TURN',DEFAULTS.TURN)||getInt('si_TURN',DEFAULTS.TURN),

    TURN_ORA:getInt('s_TURN_ORA',DEFAULTS.TURN_ORA)||getInt('si_TURN_ORA',DEFAULTS.TURN_ORA),

    TURN_HADAS:getInt('s_TURN_HADAS',DEFAULTS.TURN_HADAS)||getInt('si_TURN_HADAS',DEFAULTS.TURN_HADAS),

    defaultGap:getInt('s_defaultGap',DEFAULTS.defaultGap)||getInt('si_defaultGap',DEFAULTS.defaultGap),

    shiftLen:getInt('s_shiftLen',DEFAULTS.shiftLen)||getInt('si_shiftLen',DEFAULTS.shiftLen),

    minBreak:getInt('s_minBreak',DEFAULTS.minBreak)||getInt('si_minBreak',DEFAULTS.minBreak),

    maxPerSeg:getInt('s_maxPerSeg',DEFAULTS.maxPerSeg)||getInt('si_maxPerSeg',DEFAULTS.maxPerSeg),

    checkInBuffer:getInt('s_checkInBuffer',DEFAULTS.checkInBuffer)||getInt('si_checkInBuffer',DEFAULTS.checkInBuffer),

    // Fix (2026-08-24, per Lavi): מנוהל כעת ישירות דרך _setFormTrackingInstr()
    // (צ'קבוקס לכל מדריך ברשימת "צוות הדרכה", נשמר מיידית) — לא דרך שדה בטופס
    // הזה. משמרים את הערך הקיים כדי שלא יימחק בטעות בכל שמירת הגדרות כלליות.
    formTrackingInstructors:(_settings&&Array.isArray(_settings.formTrackingInstructors))?_settings.formTrackingInstructors:DEFAULTS.formTrackingInstructors,
    missingReportExclusions:(_settings&&_settings.missingReportExclusions&&typeof _settings.missingReportExclusions==='object')?_settings.missingReportExclusions:DEFAULTS.missingReportExclusions,

    d4Start:getStr('s_d4Start',DEFAULTS.d4Start)||getStr('si_d4Start',DEFAULTS.d4Start),

    d4End:getStr('s_d4End',DEFAULTS.d4End)||getStr('si_d4End',DEFAULTS.d4End),

  };

  _settings=newSettings;

  applySettings();

  // Use the current SHIFT_HOURS (already updated by updateShiftTime/deleteShiftDef/addCustomShiftDef)
  // Don't reset to hardcoded values
  _saveShiftsToStorage();
  const newShiftHours=SHIFT_HOURS;

  collectTaskDefsFromDOM();

  // Save to localStorage as fallback
  try{
    localStorage.setItem('v100_settings',JSON.stringify(newSettings));
    localStorage.setItem('v100_taskDefs',JSON.stringify(taskDefs));
  }catch(e){}

  // Save to Firebase if available
  if(window._fbDb){
    try{
      // 2026-08-30, לפי בקשת לביא: .update() במקום .set() — ר' הערה ליד
      // window._fbUpdate. מונע מחיקה שקטה של settings/hiddenInstrs,
      // settings/hiddenMentors, settings/milestones וכל תת-מפתח אחר שלא
      // נכלל כאן במפורש.
      await _fbUpdate(_fbRef(_db,settingsPath()),newSettings);
      await _fbSet(_fbRef(_db,'taskDefs'),taskDefs);
      await _fbSet(_fbRef(_db,'shiftHours'),SHIFT_HOURS);
    }catch(e){console.warn('saveSettings Firebase:',e);}
    // Auto-backup on every settings save (once per day)
    _autoBackupToFirebase();
  }

  ['settingsSaved','si_settingsSaved'].forEach(id=>{
    const sv=document.getElementById(id);
    if(sv){sv.style.display='block';setTimeout(()=>sv.style.display='none',2500);}
  });

}

function resetSettingsToDefault(){

  if(!safeConfirm('לאפס את כל ההגדרות לברירת מחדל?'))return;

  _settings={...DEFAULTS};

  applySettings();

  if(window._fbDb){

    // 2026-08-30: אותו תיקון — .update() כדי לא למחוק hiddenInstrs/
    // hiddenMentors/milestones/formTrackingInstructors בעת איפוס הגדרות.
    try{_fbUpdate(_fbRef(_db,settingsPath()),DEFAULTS);}catch(e){}

  }

  openSettings();

}

// ═══════════════════════════════════════════════════════════

// TASK DEFS MODULE

// ═══════════════════════════════════════════════════════════

function syncTaskLabels(){

  TASK_LABELS={};

  taskDefs.forEach(t=>{TASK_LABELS[t.id]=(t.icon?' ':'')+t.icon+' '+t.label;});

}

async function loadTaskDefs(){

  if(!window._fbDb)return;

  try{

    const [tdSnap,shSnap]=await Promise.all([

      _fbGet(_fbRef(_db,'taskDefs')),

      _fbGet(_fbRef(_db,'shiftHours')),

    ]);

    if(tdSnap.exists()){

      const raw=tdSnap.val();

      taskDefs=Array.isArray(raw)?raw:Object.values(raw);

      try{normalizeTaskDefs();}catch(e){}

      syncTaskLabels();

    }

    if(shSnap.exists()){

      const sh=shSnap.val();

      SHIFT_HOURS={...SHIFT_HOURS,...sh};

    } else {
      // Firebase has no shiftHours — try localStorage fallback
      try{
        const lsSh=localStorage.getItem('v100_shifts_def');
        if(lsSh){const sh=JSON.parse(lsSh);SHIFT_HOURS={...SHIFT_HOURS,...sh};}
      }catch(e){}
    }

  }catch(e){}

}

function renderTaskDefsList(){

  const container=document.getElementById('taskDefsList');

  if(!container)return;

  container.innerHTML=taskDefs.map((t,i)=>{

    const tripBadge=t.isTrip?`<span class="trip-link-badge">🚇 מקושר לנסיעות</span>`:'';
    const mentorHiddenBadge=t.mentorHidden?`<span style="background:#f0f4f8;border:1px solid #c5d0de;border-radius:4px;padding:1px 6px;font-size:10px;color:#7f8c8d;">👁 מוסתר לחונכים</span>`:'';
    const hiddenBadge=t.hidden?`<span style="background:#fdf2f2;border:1px solid #e74c3c;border-radius:4px;padding:1px 6px;font-size:10px;color:#e74c3c;">🙈 מוסתר מהבחירה</span>`:'';
    const recurringBadge=t.recurring?`<span style="background:#eaf2fb;border:1px solid #b8d4f0;border-radius:4px;padding:1px 6px;font-size:10px;color:#2980b9;">🔁 כל ${t.recurrenceDays||30} ימים</span>`:'';

    return`<div class="task-def-card ${t.isTrip?'is-trip':''}" id="tdef_${i}" style="${t.hidden?'opacity:0.55;':''}">

      <div class="task-def-header">

        <input class="task-def-icon-input" type="text" value="${t.icon||'📋'}" maxlength="8" title="סמל (אימוג'י)" oninput="updateTaskDefField(${i},'icon',this.value)">

        <input class="task-def-name-input" type="text" value="${_esc(t.label)}" placeholder="שם המשימה" oninput="updateTaskDefField(${i},'label',this.value)">

        <input class="task-def-color-input" type="color" value="${t.color||'#2980b9'}" title="צבע" oninput="updateTaskDefField(${i},'color',this.value)">

        <label class="task-def-trip-toggle" title="האם משימה זו מקושרת לתכנון נסיעות?">

          <input type="checkbox" ${t.isTrip?'checked':''} onchange="updateTaskDefField(${i},'isTrip',this.checked)">

          נסיעות

        </label>

        <label class="task-def-trip-toggle" title="מוסתר מממשק חונכים" style="font-size:11px;color:#7f8c8d;">

          <input type="checkbox" ${t.mentorHidden?'checked':''} onchange="updateTaskDefField(${i},'mentorHidden',this.checked)">

          חסום לחונכים

        </label>

        <label class="task-def-trip-toggle" title="הסתר משימה זו מרשימות הבחירה (משמש לעיתים רחוקות)" style="font-size:11px;color:#e74c3c;">

          <input type="checkbox" ${t.hidden?'checked':''} onchange="updateTaskDefField(${i},'hidden',this.checked);renderTaskDefsList();">

          הסתר מהבחירה

        </label>

        <label class="task-def-trip-toggle" title="להתריע כשעובר יותר מדי זמן בלי שיבוץ חוזר של משימה זו" style="font-size:11px;color:#2980b9;">

          <input type="checkbox" ${t.recurring?'checked':''} onchange="updateTaskDefField(${i},'recurring',this.checked);renderTaskDefsList();">

          משימה חוזרת

        </label>

        ${t.recurring?`<span style="display:flex;align-items:center;gap:4px;font-size:11px;color:#555;">
          כל
          <input type="number" min="1" max="365" value="${t.recurrenceDays||30}" onchange="updateTaskDefField(${i},'recurrenceDays',parseInt(this.value)||30)" style="width:52px;padding:3px 5px;border:1.5px solid #ddd;border-radius:5px;font-size:12px;text-align:center;">
          ימים
        </span>`:''}

        ${tripBadge}${mentorHiddenBadge}${hiddenBadge}${recurringBadge}


        <button class="task-def-del-btn" onclick="removeTaskDef(${i})" title="מחק משימה">×</button>

      </div>

      <div class="task-def-extra">

        <div>

          <label>רשימת חניכים (שמות מופרדים בפסיקים)</label>

          <textarea class="task-def-trainees" rows="2" placeholder="ישראל ישראלי, יוסי כהן, ..." oninput="updateTaskDefField(${i},'trainees',this.value)">${t.trainees||''}</textarea>

        </div>

        <div>

          <label>הודעה מצורפת למשימה</label>

          <textarea rows="2" placeholder="הערה / הוראה שתוצג למדריך..." oninput="updateTaskDefField(${i},'message',this.value)">${t.message||''}</textarea>

        </div>

        ${t.isTrip?`<div style="grid-column:1/-1;">
          <label>משך נסיעה קבוע (שעות) — השאר ריק לשימוש בזמני המשמרת</label>
          <input type="number" min="1" max="24" step="0.5" placeholder="לדוג׳ 7" value="${t.durationHours||''}" oninput="updateTaskDefField(${i},'durationHours',this.value?parseFloat(this.value):null)" style="width:80px;padding:5px 8px;border:1.5px solid #ddd;border-radius:6px;font-size:13px;">
          <span style="font-size:11px;color:#888;margin-right:6px;">שעות (ישנה את זמן הסיום בתכנון אוטומטי)</span>
        </div>`:''}

      </div>

    </div>`;

  }).join('');

  const si=document.getElementById('si_taskDefsList');
  if(si) si.innerHTML=container.innerHTML;

}

/* updateTaskDefField replaced by enhanced version */

/* addTaskDef replaced by enhanced version */

function removeTaskDef(i){

  if(taskDefs.length<=1){alert('יש להשאיר לפחות משימה אחת');return;}

  if(!safeConfirm(`למחוק את המשימה "${taskDefs[i].label}"?`))return;

  taskDefs.splice(i,1);

  renderTaskDefsList();

}

function collectTaskDefsFromDOM(){

  syncTaskLabels();

}

// (loadSettings is defined above — taskDefs loaded inside it already)

// ═══════════════════════════════════════════════════════════

// DARK MODE

// ═══════════════════════════════════════════════════════════

function toggleDarkMode(){

  document.body.classList.toggle('dark-mode');

  const isDark=document.body.classList.contains('dark-mode');

  const _dbtn=document.getElementById('darkBtn');
  if(_dbtn){_dbtn.textContent=isDark?'☀':'☽';_dbtn.title=isDark?'מצב יום':'מצב לילה';}

  localStorage.setItem('darkMode',isDark?'1':'0');

  // Re-render color-sensitive views immediately so shift-category colors match the new mode
  try{renderCalendar();}catch(e){}
  try{renderDailyScheduleSummary();}catch(e){}

}

function initDarkMode(){

  if(localStorage.getItem('darkMode')==='1'){

    document.body.classList.add('dark-mode');

    const btn=document.getElementById('darkBtn');

    if(btn){btn.textContent='☀';btn.title='מצב יום';}

  }

}

// ═══════════════════════════════════════════════════════════

// DASHBOARD

// ═══════════════════════════════════════════════════════════

function renderDashboard(){
  const lbl=document.getElementById('dashDateLbl');
  if(lbl){const d=new Date(currentDate+'T12:00:00');lbl.textContent=d.toLocaleDateString('he-IL',{weekday:'long'});}

  const isReallyToday=(currentDate===_localDateStr(new Date()));
  const navLbl=document.getElementById('dashNavDateLbl');
  const backBtn=document.getElementById('dashBackToTodayBtn');
  if(navLbl){
    const d2=new Date(currentDate+'T12:00:00');
    navLbl.textContent=d2.toLocaleDateString('he-IL',{day:'numeric',month:'numeric',year:'numeric'});
    navLbl.style.color=isReallyToday?'var(--primary)':'#b8860b';
  }
  if(backBtn)backBtn.style.display=isReallyToday?'none':'inline-block';

  const kpiGrid=document.getElementById('kpiGrid');
  const barsWrap=document.getElementById('dashBarsWrap');
  if(!kpiGrid)return;

  if(!trips.length){
    kpiGrid.innerHTML='<div style="color:#aaa;font-size:13px;grid-column:1/-1;">אין נסיעות להיום</div>';
    if(barsWrap)barsWrap.innerHTML='';
    renderDailyScheduleSummary();
    return;
  }

  const totalTrips=trips.length;
  // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים).
  const totalMin=trips.reduce((s,t)=>s+_tripLessonStats(t).minutes,0);
  const totalLessons=trips.reduce((s,t)=>s+_tripLessonStats(t).lessons, 0);
  const names=[...new Set(trips.map(t=>t.name))];
  const gap=parseInt(document.getElementById('gapV')?.value)||40;
  let conflicts=0;
  const segMap={};
  trips.forEach(t=>t.timeline.forEach(seg=>{
    if(!segMap[seg.id])segMap[seg.id]=[];
    segMap[seg.id].push({startMin:seg.startMin,tripId:t.id});
  }));
  Object.values(segMap).forEach(arr=>{
    for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++)
      if(Math.abs(arr[i].startMin-arr[j].startMin)<gap)conflicts++;
  });
  const byName={};
  trips.forEach(t=>{
    if(!byName[t.name])byName[t.name]={trips:0,min:0};
    byName[t.name].trips++;
    byName[t.name].min+=_tripLessonStats(t).minutes;
  });
  const maxMin=Math.max(...Object.values(byName).map(v=>v.min),1);

  kpiGrid.innerHTML=`
    <div class="kpi-card ok"><div class="kpi-val">${totalTrips}</div><div class="kpi-lbl">נסיעות סה"כ</div></div>
    <div class="kpi-card ok"><div class="kpi-val">${totalLessons.toFixed(1)}</div><div class="kpi-lbl">שיעורים סה"כ</div></div>
    <div class="kpi-card"><div class="kpi-val">${names.length}</div><div class="kpi-lbl">מדריכים פעילים</div></div>
    <div class="kpi-card ${conflicts>0?'warn':'ok'}"><div class="kpi-val">${conflicts}</div><div class="kpi-lbl">התנגשויות</div></div>
    <div class="kpi-card"><div class="kpi-val">${Math.round(totalMin/names.length||0)}</div><div class="kpi-lbl">דק' ממוצע למדריך</div></div>
    <div class="kpi-card ok"><div class="kpi-val">${(totalLessons/names.length||0).toFixed(1)}</div><div class="kpi-lbl">שיעורים ממוצע</div></div>
  `;

  const colors=['#2980b9','#27ae60','#8e44ad','#e67e22','#c0392b','#16a085','#d35400','#1abc9c'];
  barsWrap.innerHTML=`<div style="font-size:12px;font-weight:bold;color:#888;margin:12px 0 6px;letter-spacing:.3px;">ניצול לפי מדריך</div>
  <div class="dash-bars">${Object.entries(byName).map(([name,v],i)=>{
    const pct=Math.round((v.min/maxMin)*100);
    const lessons=(v.min/45).toFixed(1);
    return`<div class="dash-bar-row">
      <div class="dash-bar-name" title="${_esc(name)}">${_esc(name)}</div>
      <div class="dash-bar-track"><div class="dash-bar-fill" style="width:${pct}%;background:${colors[i%colors.length]};"></div></div>
      <div class="dash-bar-pct">${lessons} שיעורים</div>
    </div>`;
  }).join('')}</div>`;

  renderDailyScheduleSummary();
}

// #306: מדריך מוסתר משיבוץ (לא בשירות) — לא מוצג ולא מתוכנן מהיום והלאה; ימים שעברו נשארים
function _instrNotInService(name,date){
  return date>=_localDateStr(new Date())&&!!_hiddenInstrs&&(_hiddenInstrs.has(name)||_hiddenInstrs.has(_msgKey(name||'')));
}

function renderDailyScheduleSummary(){
  const wrap=document.getElementById('dailyScheduleSummary');
  if(!wrap)return;

  // #306: מדריך מוסתר משיבוץ (לא בשירות) לא מוצג בלוז מהיום והלאה; ימים שעברו נשארים כפי שהיו
  const todayEntries=(schedData[currentDate]||[]).filter(e=>!_instrNotInService(e.name,currentDate));
  if(!todayEntries.length){wrap.innerHTML='';try{tsdDecorate();}catch(e){}return;}

  const byInstr={};
  todayEntries.forEach(e=>{
    if(!byInstr[e.name])byInstr[e.name]=[];
    byInstr[e.name].push(e);
  });

  // Group instructors into broad buckets by shift category: morning / evening / night / other (flex/vacation).
  // Within each bucket, instructors are still sorted by their exact shift start time — but everyone with a
  // morning-ish shift (regardless of which specific shift type: "בוקר", "בוקר 2", etc.) sits together under one header.
  const _primaryEntry=(entries)=>entries.find(e=>!e._extraTask)||entries[0];
  const _shiftStart=(p)=>{
    if(!p)return null;
    return p.shift==='custom'?(p.startTime||null):(SHIFT_HOURS[p.shift]?.s||null);
  };
  const _CS=_catStyleMap();
  const _isDark=document.body.classList.contains('dark-mode');
  const _cardBg=_isDark?'#242938':'white';
  const _headBg=_isDark?'#2d3348':'#f0f4f8';
  const _headTxt=_isDark?'#8ab4d8':'#555';
  const _rowBorder=_isDark?'#3a4060':'#eee';
  const _headBorder=_isDark?'#3a4060':'#dde';
  const _chipBg1=_isDark?'#2d3348':'#f7f7f7';
  const _chipBg2=_isDark?'#2a3f52':'#f0f4f8';
  const _muted=_isDark?'#9aa8bc':'#888';
  const BUCKETS=[
    {key:'morning',label:'בוקר',..._CS.morning},
    {key:'evening',label:'ערב',..._CS.evening},
    {key:'night',label:'לילה',..._CS.night},
    {key:'other',label:'אחר',..._CS.other}
  ];
  const grouped={morning:[],evening:[],night:[],other:[]};
  Object.keys(byInstr).forEach(name=>grouped[_entryShiftCategory(_primaryEntry(byInstr[name]))].push(name));
  Object.keys(grouped).forEach(b=>{
    grouped[b].sort((a,c)=>{
      const sa=_shiftStart(_primaryEntry(byInstr[a]))||'99:99', sc=_shiftStart(_primaryEntry(byInstr[c]))||'99:99';
      if(sa!==sc)return sa<sc?-1:1;
      return a.localeCompare(c,'he');
    });
  });

  // Fix #91: one row per schedule ENTRY (not one chip-cloud row per instructor) --
  // columns מדריך/שעות/משימה/הערות, no per-row shift icons (kept only on the group
  // header). Notes are a real editable <input>, not a tooltip-only icon.
  const date=currentDate;
  // #307: עמודות "חניכים" ו"נסיעות" — למי שרשאי לשבץ בלבד (daily-ui ממלא אותן)
  const withTs=typeof _tsdCanEdit==='function'&&_tsdCanEdit();
  const tsCls=withTs?' with-ts':'';
  const entryRowHtml=(name,e,cat)=>{
    const sh=SHIFT_HOURS[e.shift]||{s:e.startTime||'',e:e.endTime||''};
    const timeStr=e.shift==='custom'?`${e.startTime||''}–${e.endTime||''}`:`${sh.s}–${sh.e}`;
    const hoursHtml=_isFlexShift(e.shift)?'—':_esc(timeStr);
    let taskHtml;
    // #330: למנהל — בחירת משימה ישירות מהלוז (לא לחונכים, ולא לחופש בלי משימה)
    if(currentRole==='admin'&&e.role!=='mentor'&&!(_isFlexShift(e.shift)&&!e.task)){
      const opts=taskDefs.filter(t=>!t.hidden||t.id===e.task);
      if(e.task&&!opts.some(t=>t.id===e.task))opts.push({id:e.task,label:e.task});
      taskHtml=`<select class="dp-task-select" aria-label="משימה" onclick="event.stopPropagation();" onchange="_saveDailyPlanTask('${date}','${e.id}',this.value)"><option value="">ללא משימה</option>${opts.map(t=>`<option value="${_esc(t.id)}"${t.id===e.task?' selected':''}>${_esc(t.label)}</option>`).join('')}</select>`;
    }else if(e.task){
      const tDef=taskDefs.find(t=>t.id===e.task)||{label:e.task,icon:'📋'};
      taskHtml=`<b>${_esc(tDef.label)}</b>`;
    }else if(_isFlexShift(e.shift)){
      taskHtml=`<span style="color:${_muted};">${_esc(_shiftName(e.shift))}</span>`;
    }else{
      taskHtml='';
    }
    const safeName=name.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const noteVal=_esc(e.note||'');
    return`<div class="daily-plan-entry${tsCls}" data-entry="${_esc(e.id)}" style="--dp-cat:${cat};" onclick="openSchedModalForName('${date}','${safeName}')" title="לחץ לעריכת השיבוץ">
      <div class="dp-name">${_esc(name)}</div>
      <div class="dp-hours">${hoursHtml}</div>
      <div class="dp-task">${taskHtml}</div>
      ${withTs?'<div class="dp-trainees"></div><div class="dp-trips"></div>':''}
      <div class="dp-note" onclick="event.stopPropagation();" title="${noteVal?'ערוך הערה':'הוסף הערה'}">
        <textarea class="dp-note-input" rows="1" placeholder="➕ הערה..."
          onblur="_saveDailyPlanNote('${date}','${e.id}',this.value)"
          onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur();}"
          oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';">${noteVal}</textarea>
      </div>
    </div>`;
  };

  let _isFirstGroup=true;
  const groupsHtml=BUCKETS.filter(b=>grouped[b.key].length).map(b=>{
    const spacer=_isFirstGroup?'':'<div style="height:10px;"></div>';
    _isFirstGroup=false;
    const header=`<div style="background:${b.bg};color:${b.text};border-right:6px solid ${b.border};font-size:14px;font-weight:bold;padding:8px 12px;">${b.label} <span style="opacity:.8;font-weight:normal;font-size:11.5px;">· ${grouped[b.key].length} מדריכים</span></div>`;
    const rows=grouped[b.key].map(name=>byInstr[name].map(e=>entryRowHtml(name,e,b.border)).join('')).join('');
    return spacer+header+rows;
  }).join('');

  wrap.innerHTML=`
    <div style="font-size:12px;font-weight:bold;color:${_muted};margin:12px 0 8px;letter-spacing:.3px;">📋 לוז יומי — כל המדריכים</div>
    <div style="background:${_cardBg};border-radius:10px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.06);">
      <div class="daily-plan-header${tsCls}"><div>מדריך</div><div>שעות</div><div>משימה</div>${withTs?'<div>חניכים</div><div>נסיעות</div>':''}<div>הערות</div></div>
      ${groupsHtml}
    </div>`;

  try{tsdDecorate();}catch(e){console.warn('tsdDecorate:',e);} // #304

  // Fix #94: auto-size every note textarea to its pre-filled content on first paint
  // (the oninput handler only grows it while actively typing, not on initial render).
  wrap.querySelectorAll('.dp-note-input').forEach(ta=>{
    ta.style.height='auto';
    ta.style.height=ta.scrollHeight+'px';
  });
}

// #330: שינוי משימה מהלוז היומי — אותה כתיבה ממוקדת של שיבוץ בודד
function _saveDailyPlanTask(date,entryId,val){
  const entry=(schedData[date]||[]).find(e=>e.id===entryId);
  if(!entry||(entry.task||'')===val)return;
  const wasTrip=!!taskDefs.find(t=>t.id===entry.task)?.isTrip;
  const isTrip=!!taskDefs.find(t=>t.id===val)?.isTrip;
  saveSchedEntry(date,{...entry,task:val}).then(()=>{
    try{renderDailyScheduleSummary();}catch(e){}
    showToast(wasTrip&&!isTrip?'המשימה עודכנה. נסיעות וחניכים ששויכו לא שונו — כדאי לבדוק':'המשימה עודכנה',wasTrip&&!isTrip?'warning':'success');
  });
}

// Fix #91: inline note edit from the daily-plan table -- reuses saveSchedEntry()'s
// existing per-entry Firebase write (never a full-tree set), same as every other
// schedule-entry field edit in this app.
function _saveDailyPlanNote(date,entryId,val){
  const entry=(schedData[date]||[]).find(e=>e.id===entryId);
  if(!entry)return;
  const newNote=(val||'').trim();
  if((entry.note||'')===newNote)return;
  saveSchedEntry(date,{...entry,note:newNote}).then(()=>{
    try{renderDailyScheduleSummary();}catch(e){}
  });
}// ═══════════════════════════════════════════════════════════

// EXPORT

// ═══════════════════════════════════════════════════════════

function exportPDF(){
  // 2026-08-19: היה window.print() גולמי של המסך כולו (לא ברור מה זה אמור להיות).
  // מפנה עכשיו לדוח היומי המאוחד — אותו תוכן בדיוק שהחליף את 3 הכפתורים בטאב דוחות.
  openDailyReportPreview();
}

function exportCSV(){
  // 2026-08-19: היה כולל רק נסיעות (בלי משימות אחרות כמו קו/נהיגה). מפנה לדוח
  // היומי המאוחד שכולל את כל סוגי המשימות.
  openDailyReportPreview();
}

// ═══════════════════════════════════════════════════════════

// COPY DAY

// ═══════════════════════════════════════════════════════════

function openCopyDayModal(){

  if(!trips.length){alert('אין נסיעות ביום זה להעתקה');return;}

  document.getElementById('copyFromLabel').textContent=currentDate;

  const d=new Date(currentDate+'T12:00:00');d.setDate(d.getDate()+1);

  document.getElementById('copyToDate').value=d.toISOString().slice(0,10);

  document.getElementById('copyDayModal').classList.add('open');

}

function closeCopyDayModal(){document.getElementById('copyDayModal').classList.remove('open');}

async function executeCopyDay(){

  const targetDate=document.getElementById('copyToDate').value;

  if(!targetDate||targetDate===currentDate){alert('יש לבחור תאריך שונה מהיום הנוכחי');return;}

  // Fix #105 (Part A): demo mode must copy into its own localStorage trips for the
  // target date, never the real Firebase trips/{targetDate} node.
  if(_isDemoMode()){
    try{
      const raw=localStorage.getItem('trips_'+targetDate);
      const existing=raw?JSON.parse(raw):{};
      const copied={...existing};
      trips.forEach(t=>{
        const newId=Date.now()+Math.floor(Math.random()*10000);
        copied[newId]={...t,id:newId};
      });
      localStorage.setItem('trips_'+targetDate,JSON.stringify(copied));
      closeCopyDayModal();
      const d=new Date(targetDate+'T12:00:00');
      alert(`✅ ${trips.length} נסיעות הועתקו ל-${d.toLocaleDateString('he-IL')}`);
    }catch(e){alert('שגיאה בהעתקה: '+e.message);}
    return;
  }

  if(!window._fbDb){alert('Firebase לא זמין');return;}

  try{

    const snap=await _fbGet(_fbRef(_db,'trips/'+targetDate));

    const existing=snap.exists()?snap.val():{};

    const copied={...existing};

    trips.forEach(t=>{

      const newId=Date.now()+Math.floor(Math.random()*10000);

      copied[newId]={...t,id:newId};

    });

    await _fbSet(_fbRef(_db,'trips/'+targetDate),copied);

    closeCopyDayModal();

    const d=new Date(targetDate+'T12:00:00');

    alert(`✅ ${trips.length} נסיעות הועתקו ל-${d.toLocaleDateString('he-IL')}`);

  }catch(e){alert('שגיאה בהעתקה: '+e.message);}

}

// ═══════════════════════════════════════════════════════════

// SCHEDULE MODULE (points 1,2,4,5,6,7)

// ═══════════════════════════════════════════════════════════

let TASK_LABELS={training:'🚇 הדרכה',orbus:'🚌 קורס מעשי אורבוס',maintenance:'🔧 אחזקה',drivers:'🚌 הדרכת נהגים',passengers:'👥 הדרכת נוסעים',rest:'💤 מנוחה',other:'📋 אחר'};

const SHIFT_LABELS={morning:'🌅 בוקר',afternoon:'☀️ צהריים',evening:'🌙 ערב',custom:'⏰ משמרת מותאמת'};

let SHIFT_HOURS={morning:{s:'06:00',e:'14:00'},afternoon:{s:'14:00',e:'22:00'},evening:{s:'22:00',e:'06:00'},custom:{s:'07:00',e:'15:30'}};

// A shift's icon can be customized per-shift (stored on SHIFT_HOURS[key].icon); falls back to the
// built-in icon for morning/afternoon/evening, or the generic ⏰ for any custom shift without one set.
function _shiftBaseIcon(key){return {morning:'🌅',afternoon:'☀️',evening:'🌙'}[key]||'⏰';}
function _shiftIcon(key){return (SHIFT_HOURS[key]&&SHIFT_HOURS[key].icon)||_shiftBaseIcon(key);}
function _shiftName(key){return (SHIFT_LABELS[key]||key||'').replace(/^[^\wא-ת]*/,'').trim()||key;}
function _shiftFullLabel(key){return `${_shiftIcon(key)} ${_shiftName(key)}`;}

