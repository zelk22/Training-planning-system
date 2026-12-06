// ══ STICKY NOTES ═══════════════════════════════════════════
// Synced via Firebase (path: notes/{YYYY-MM}/{noteId}) so a note created on one device/browser
// is visible on every other device — same pattern as schedule sync. In demo mode we keep the old
// localStorage-only behavior (demo data is intentionally device-local, never touches Firebase).
let notesData={}; // { 'YYYY-MM': { noteId: noteObj, ... } } — live cache, kept in sync by startNotesSync()

function _notesMonthKey(yr,mo){return yr+'-'+String(mo+1).padStart(2,'0');}

let _notesMigrated=false;
function startNotesSync(){
  if(_isDemoMode()||!window._fbDb)return; // demo mode stays on localStorage, like schedule sync
  if(!_notesMigrated){
    _notesMigrated=true;
    _migrateLocalNotesToFirebase();
  }
  try{
    _fbRef(_db,'notes').on('value',snap=>{
      try{
        notesData=snap.exists()?(snap.val()||{}):{};
        renderCalendar();
        try{_renderNotesList();}catch(e){}
      }catch(e){console.warn('notesSync handler:',e);}
    });
  }catch(e){console.warn('startNotesSync:',e);}
}
// One-time: any notes this device already saved locally (from before the Firebase migration)
// get pushed up so they don't silently disappear now that notes read from Firebase.
async function _migrateLocalNotesToFirebase(){
  try{
    const localKeys=Object.keys(localStorage).filter(k=>k.startsWith('cal_notes_'));
    for(const k of localKeys){
      let localNotes=[];
      try{localNotes=JSON.parse(localStorage.getItem(k)||'[]');}catch(e){continue;}
      if(!localNotes.length){localStorage.removeItem(k);continue;}
      const ym=k.replace('cal_notes_','').replace('_','-'); // cal_notes_2026_07 → 2026-07
      try{
        const snap=await _fbGet(_fbRef(_db,'notes/'+ym));
        const existing=snap.exists()?(snap.val()||{}):{};
        let changed=false;
        localNotes.forEach(n=>{if(n&&n.id!=null&&!existing[n.id]){existing[n.id]=n;changed=true;}});
        if(changed)await _fbSet(_fbRef(_db,'notes/'+ym),existing);
        localStorage.removeItem(k); // migrated — don't re-migrate on next load
      }catch(e){console.warn('note migration failed for',k,e);}
    }
  }catch(e){console.warn('_migrateLocalNotesToFirebase:',e);}
}

function _getNotesKey(yr,mo){
  const d=_monthlyDashDate||new Date();
  const _yr=yr!=null?yr:d.getFullYear();
  const _mo=mo!=null?mo:d.getMonth();
  return 'cal_notes_'+_yr+'_'+String(_mo+1).padStart(2,'0');
}
function _loadNotes(yr,mo){
  const d=_monthlyDashDate||new Date();
  const _yr=yr!=null?yr:d.getFullYear();
  const _mo=mo!=null?mo:d.getMonth();
  if(_isDemoMode()||!window._fbDb){
    try{return JSON.parse(localStorage.getItem(_getNotesKey(_yr,_mo))||'[]');}catch(e){return[];}
  }
  try{return Object.values(notesData[_notesMonthKey(_yr,_mo)]||{});}catch(e){return[];}
}
// #198 — אותו דפוס-שורש כמו #197 (נסיעות) ו-#188/189 (שיעורי חניכים): מחיקת
// פתק בודד סומנה כאן במפורש (לא "נעדרת סתם" ממערך מקומי) — נצרך/מתאפס ב-_saveNotes.
window._pendingNoteDeletes = window._pendingNoteDeletes || new Set(); // 'yr-mo/id'
function _saveNotes(notes,yr,mo){
  // הקריאה הישנה כתבה .set() על *כל* עץ notes/{yr-mo} מהמערך המקומי notes —
  // אם משתמש אחר הוסיף/עדכן פתק לאותו חודש בו-זמנית, הכתיבה הזו הייתה דורסת
  // אותו בשקט (בלי שום סימן שגיאה). תוקן: כתיבה עם .update() — ממזג רק את
  // הפתקים שבאמת נמצאים ב-notes המקומי, בלי לגעת בפתקים-אחים שלא נכללים בו;
  // מחיקה אמיתית של פתק (מסומנת מראש ב-window._pendingNoteDeletes בזמן
  // הפעולה עצמה — ראה deleteMyNote/deleteNote/saveNote) מתבצעת בנפרד, ממוקדת
  // ל-id הספציפי.
  const d=_monthlyDashDate||new Date();
  const _yr=yr!=null?yr:d.getFullYear();
  const _mo=mo!=null?mo:d.getMonth();
  if(_isDemoMode()||!window._fbDb){
    localStorage.setItem(_getNotesKey(_yr,_mo),JSON.stringify(notes));
    return;
  }
  const key=_notesMonthKey(_yr,_mo);
  const obj={};
  notes.forEach(n=>{obj[n.id]=n;});
  notesData[key]=obj; // optimistic local update — the Firebase listener will confirm it right after
  try{
    const prefix=key+'/';
    const toRemove=[];
    window._pendingNoteDeletes.forEach(tag=>{if(tag.indexOf(prefix)===0)toRemove.push(tag.slice(prefix.length));});
    toRemove.forEach(tag=>window._pendingNoteDeletes.delete(prefix+tag));
    if(Object.keys(obj).length)_fbUpdate(_fbRef(_db,'notes/'+key),obj);
    toRemove.forEach(id=>{try{_fbRef(_db,'notes/'+key+'/'+id).remove();}catch(e){}});
  }catch(e){console.warn('saveNotes:',e);}
}
function _getNotesForCell(date,isInstructor){
  if(!date)return[];
  try{
    const d=new Date(date+'T12:00:00');
    const allNotes=_loadNotes(d.getFullYear(),d.getMonth());
    const isMentor=(currentRole==='mentor');
    const myName=currentUserName||'';
    // Admin previewing an instructor/mentor is still the admin underneath — personal notes must stay
    // invisible even though the preview temporarily borrows that person's name/role for everything else.
    const _isAdminPreview=(typeof _adminPreviewMode!=='undefined'&&_adminPreviewMode)||(typeof window!=='undefined'&&!!window._isMentorPreview);
    return allNotes.filter(n=>{
      if(n.date!==date)return false;
      const visList=Array.isArray(n.visibility)?n.visibility:[n.visibility||'all'];
      if(visList.includes('self')){
        if(_isAdminPreview)return false; // admin-in-preview never sees personal notes, even "their own" during preview
        if(n.authorName!==myName)return false; // private note — only its real author sees it, admin included
      }
      if(!isInstructor) return true;            // admin רואה הכל (חוץ מפתקים פרטיים, כבר סוננו למעלה)
      if(visList.includes('admin'))return false; // מנהל בלבד — but if combined with another mode, that mode still grants access below
      // Visible if ANY selected mode matches this person
      return visList.some(vis=>{
        if(vis==='all') return true;
        if(vis==='instr_only') return !isMentor;
        if(vis==='mentors_all') return isMentor;
        if(vis==='mentors_specific') return isMentor&&(n.specificMentors||[]).includes(myName);
        if(vis==='instr_specific') return !isMentor&&(n.specificInstrs||[]).includes(myName);
        if(vis==='self') return n.authorName===myName;
        return false; // 'admin' handled above, doesn't grant instructor/mentor visibility
      });
    });
  }catch(e){return[];}
}
function _noteVisibilityChanged(){
  const boxes=[...document.querySelectorAll('input.noteVisibility')];
  const changed=event&&event.target;
  // "כולם" and "מנהל בלבד" are exclusive — checking either clears everything else, and vice versa
  if(changed&&(changed.value==='all'||changed.value==='admin')&&changed.checked){
    boxes.forEach(b=>{if(b!==changed)b.checked=false;});
  } else if(changed&&changed.value!=='all'&&changed.value!=='admin'&&changed.checked){
    boxes.forEach(b=>{if(b.value==='all'||b.value==='admin')b.checked=false;});
  }
  const selected=boxes.filter(b=>b.checked).map(b=>b.value);
  const picker=document.getElementById('noteSpecificPicker');
  if(!picker)return;
  let html='';
  if(selected.includes('mentors_specific')){
    const names=(typeof _mentorNames!=='undefined'&&_mentorNames)||[];
    html+='<div style="font-size:11px;color:#888;margin-bottom:5px;">בחר חונכים שיראו את הפתק:</div>'+
      (names.length?names.map(n=>`<label style="display:flex;align-items:center;gap:6px;margin-bottom:3px;cursor:pointer;">
        <input type="checkbox" class="noteSpecificChk-mentor" data-person="${_esc(n)}" style="accent-color:#8e44ad;"> ${_esc(n)}
      </label>`).join(''):'<div style="color:#aaa;font-size:12px;">אין חונכים מוגדרים</div>');
  }
  if(selected.includes('instr_specific')){
    const names=(typeof _instrNames!=='undefined'&&_instrNames)||[];
    if(html)html+='<div style="border-top:1px solid #eee;margin:8px 0;"></div>';
    html+='<div style="font-size:11px;color:#888;margin-bottom:5px;">בחר מדריכים שיראו את הפתק:</div>'+
      (names.length?names.map(n=>`<label style="display:flex;align-items:center;gap:6px;margin-bottom:3px;cursor:pointer;">
        <input type="checkbox" class="noteSpecificChk-instr" data-person="${_esc(n)}" style="accent-color:var(--secondary);"> ${_esc(n)}
      </label>`).join(''):'<div style="color:#aaa;font-size:12px;">אין מדריכים מוגדרים</div>');
  }
  picker.innerHTML=html;
  picker.style.display=html?'block':'none';
}

// Fix #71: state for editing an existing note in place (instead of only create+delete).
let _editingNoteId=null, _editingNoteOrigYr=null, _editingNoteOrigMo=null;
function _resetNoteEditState(){
  _editingNoteId=null; _editingNoteOrigYr=null; _editingNoteOrigMo=null;
  const saveBtn=document.getElementById('noteSaveBtn');
  if(saveBtn)saveBtn.textContent='💾 שמור פתק';
}

function openNotesModal(date){
  const el=document.getElementById('notesModal');
  if(!el)return;
  _resetNoteEditState();
  const dateInput=document.getElementById('noteDate');
  if(date)dateInput.value=date;
  else if(currentDate)dateInput.value=currentDate;
  document.getElementById('noteText').value='';
  document.querySelectorAll('input.noteVisibility').forEach(b=>{b.checked=(b.value==='all');});
  const picker=document.getElementById('noteSpecificPicker');
  if(picker){picker.style.display='none';picker.innerHTML='';}

  const isAdminView=(currentRole==='admin');
  const adminFields=document.getElementById('noteAdminOnlyFields');
  const selfHint=document.getElementById('noteSelfOnlyHint');
  const titleEl=document.getElementById('notesModalTitle');
  if(adminFields)adminFields.style.display=isAdminView?'':'none';
  if(selfHint)selfHint.style.display=isAdminView?'none':'block';
  if(titleEl)titleEl.textContent=isAdminView?'📌 פתק על הלוח':'📌 הפתקים שלי ליום זה';
  // 2026-12-05, לפי בקשת לביא: גם מדריך/חונך בוחר תאריך לפתק (קודם השדה היה נעול על היום הנוכחי)
  dateInput.disabled=false;

  if(isAdminView){
    _renderNotesList();
  } else {
    document.getElementById('notesList').style.display='none';
    _renderMyDayNotes(dateInput.value);
  }
  el.style.display='flex';
  setTimeout(()=>{const t=document.getElementById('noteText');if(t)t.focus();},100);
}
// Instructor/mentor: read-only list of notes visible to them for this specific day (not the whole month,
// and no editing controls for anyone else's notes — they can only delete their own private ones).
function _renderMyDayNotes(date){
  const wrap=document.getElementById('myDayNotesList');
  if(!wrap)return;
  const notes=_getNotesForCell(date,true).filter(n=>{
    const visList=Array.isArray(n.visibility)?n.visibility:[n.visibility||'all'];
    return !visList.includes('self')||n.authorName===currentUserName;
  });
  if(!notes.length){wrap.innerHTML='<div style="color:#aaa;font-size:13px;padding:6px 0;">אין פתקים ליום זה</div>';return;}
  wrap.innerHTML=notes.map(n=>{
    const mine=n.authorName===currentUserName;
    const _idArg=_esc(JSON.stringify(n.id)), _dArg=_esc(JSON.stringify(n.date));
    const delBtn=mine?`<button onclick='editMyNote(${_idArg},${_dArg})' title="עריכה" style="background:none;border:none;cursor:pointer;font-size:13px;padding:2px;">✏️</button><button onclick='deleteMyNote(${_idArg},${_dArg})' title="מחיקה" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:13px;padding:2px;">🗑️</button>`:'';
    const editingMark=(_editingNoteId!==null&&String(_editingNoteId)===String(n.id))?'outline:2px solid var(--primary);':'';
    return`<div style="display:flex;align-items:start;gap:8px;background:${n.color||'#fef08a'};border-radius:8px;padding:8px 10px;margin-bottom:6px;${editingMark}">
      <div style="flex:1;font-size:13px;color:#333;">${_esc(n.text)}${mine?'<span style="font-size:10px;color:#888;margin-right:6px;">🔒 פרטי</span>':''}</div>
      ${delBtn}
    </div>`;
  }).join('');
}
function deleteMyNote(id,noteDate){
  const d=new Date((noteDate||document.getElementById('noteDate').value||currentDate)+'T12:00:00');
  const yr=d.getFullYear(), mo=d.getMonth();
  const all=_loadNotes(yr,mo);
  const target=all.find(n=>String(n.id)===String(id)&&n.authorName===currentUserName);
  if(!target)return;
  if(!confirm('למחוק את הפתק?'))return;
  window._pendingNoteDeletes.add(_notesMonthKey(yr,mo)+'/'+target.id); // #198
  _saveNotes(all.filter(n=>n!==target),yr,mo);
  // deleting the note that is currently open for editing — drop back to "new note" mode
  if(_editingNoteId!==null&&String(_editingNoteId)===String(id)){
    _resetNoteEditState();
    document.getElementById('noteText').value='';
    const t=document.getElementById('notesModalTitle'); if(t)t.textContent='📌 הפתקים שלי ליום זה';
  }
  _renderMyDayNotes(document.getElementById('noteDate').value);
  renderCalendar();
}
// 2026-12-05, לפי בקשת לביא: מדריך/חונך יכול לבחור תאריך לפתק — הרשימה מתעדכנת לפי התאריך שנבחר.
function _onNoteDateChange(){
  if(currentRole==='admin')return; // admin list is per-month and doesn't depend on the field
  const v=document.getElementById('noteDate').value;
  if(v)_renderMyDayNotes(v);
}
// 2026-12-05, לפי בקשת לביא: עריכת פתק פרטי קיים ע"י המדריך (טקסט + תאריך, כולל מעבר חודש).
// Uses the same in-place update path in saveNote() as the admin's editNote().
function editMyNote(id,noteDate){
  const d=new Date(noteDate+'T12:00:00');
  const yr=d.getFullYear(), mo=d.getMonth();
  const note=_loadNotes(yr,mo).find(n=>String(n.id)===String(id));
  if(!note||note.authorName!==currentUserName){showToast('אפשר לערוך רק פתקים פרטיים שלך','warning');return;}
  _editingNoteId=note.id; _editingNoteOrigYr=yr; _editingNoteOrigMo=mo;
  document.getElementById('noteDate').value=note.date;
  document.getElementById('noteText').value=note.text||'';
  const titleEl=document.getElementById('notesModalTitle');
  if(titleEl)titleEl.textContent='✏️ עריכת פתק';
  const saveBtn=document.getElementById('noteSaveBtn');
  if(saveBtn)saveBtn.textContent='💾 עדכן פתק';
  _renderMyDayNotes(note.date);
  setTimeout(()=>{const t=document.getElementById('noteText');if(t)t.focus();},50);
}
function closeNotesModal(){
  const el=document.getElementById('notesModal');
  if(el)el.style.display='none';
  _resetNoteEditState();
}
// Fix #71: load an existing note's fields back into the form and switch saveNote() into
// "update in place" mode, so admins can change visibility later (e.g. start "מנהל בלבד",
// broaden to more people afterward) without deleting and recreating the note.
function editNote(id){
  const d=_monthlyDashDate||new Date();
  const yr=d.getFullYear(), mo=d.getMonth();
  const notes=_loadNotes(yr,mo);
  const note=notes.find(n=>n.id===id);
  if(!note)return;
  _editingNoteId=id; _editingNoteOrigYr=yr; _editingNoteOrigMo=mo;
  document.getElementById('noteDate').value=note.date;
  document.getElementById('noteText').value=note.text||'';
  const visList=Array.isArray(note.visibility)?note.visibility:[note.visibility||'all'];
  document.querySelectorAll('input.noteVisibility').forEach(b=>{b.checked=visList.includes(b.value);});
  document.querySelectorAll('input[name="noteColor"]').forEach(r=>{r.checked=(r.value===(note.color||'#fef08a'));});
  _noteVisibilityChanged();
  if(visList.includes('mentors_specific')&&note.specificMentors){
    document.querySelectorAll('.noteSpecificChk-mentor').forEach(c=>{c.checked=note.specificMentors.includes(c.dataset.person);});
  }
  if(visList.includes('instr_specific')&&note.specificInstrs){
    document.querySelectorAll('.noteSpecificChk-instr').forEach(c=>{c.checked=note.specificInstrs.includes(c.dataset.person);});
  }
  const titleEl=document.getElementById('notesModalTitle');
  if(titleEl)titleEl.textContent='✏️ עריכת פתק';
  const saveBtn=document.getElementById('noteSaveBtn');
  if(saveBtn)saveBtn.textContent='💾 עדכן פתק';
  const el=document.getElementById('notesModal');
  if(el)el.style.display='flex';
  setTimeout(()=>{const t=document.getElementById('noteText');if(t)t.focus();},100);
}
function saveNote(){
  const date=document.getElementById('noteDate').value;
  const text=(document.getElementById('noteText').value||'').trim();
  const isAdminView=(currentRole==='admin');
  const visibility=isAdminView
    ?(()=>{const v=[...document.querySelectorAll('input.noteVisibility:checked')].map(b=>b.value);return v.length?v:['all'];})()
    :['self'];
  const color=(document.querySelector('input[name="noteColor"]:checked')||{}).value||'#fef08a';
  if(!date||!text){showToast('יש להזין תאריך ותוכן לפתק','warning');return;}
  // Collect specific people for specific visibility modes (both lists can be active at once now)
  let specificMentors,specificInstrs;
  if(visibility.includes('mentors_specific')){
    specificMentors=[...document.querySelectorAll('.noteSpecificChk-mentor:checked')].map(c=>c.dataset.person);
    if(!specificMentors.length){showToast('יש לבחור לפחות חונך אחד','warning');return;}
  }
  if(visibility.includes('instr_specific')){
    specificInstrs=[...document.querySelectorAll('.noteSpecificChk-instr:checked')].map(c=>c.dataset.person);
    if(!specificInstrs.length){showToast('יש לבחור לפחות מדריך אחד','warning');return;}
  }

  // Fix #71: editing an existing note updates it in place instead of creating a new one —
  // lets an admin start a note visible to themselves only and broaden visibility later.
  if(_editingNoteId){
    const origYr=_editingNoteOrigYr, origMo=_editingNoteOrigMo;
    const origNotes=_loadNotes(origYr,origMo);
    const idx=origNotes.findIndex(n=>String(n.id)===String(_editingNoteId));
    if(idx<0){showToast('הפתק לא נמצא לעדכון — אולי נמחק','error');_resetNoteEditState();return;}
    if(!isAdminView&&origNotes[idx].authorName!==currentUserName){showToast('אפשר לערוך רק פתקים פרטיים שלך','warning');_resetNoteEditState();return;}
    // instructor/mentor edits change only text+date — colour and the private 'self' visibility stay as they were
    const updated=isAdminView?{...origNotes[idx],date,text,visibility,color}:{...origNotes[idx],date,text};
    if(specificMentors)updated.specificMentors=specificMentors; else delete updated.specificMentors;
    if(specificInstrs)updated.specificInstrs=specificInstrs; else delete updated.specificInstrs;
    const nd=new Date(date+'T12:00:00');
    const targetYr=nd.getFullYear(), targetMo=nd.getMonth();
    if(targetYr===origYr&&targetMo===origMo){
      origNotes[idx]=updated;
      _saveNotes(origNotes,origYr,origMo);
    } else {
      // Date was moved to a different month — remove from the old month bucket, add to the new one
      window._pendingNoteDeletes.add(_notesMonthKey(origYr,origMo)+'/'+_editingNoteId); // #198
      origNotes.splice(idx,1);
      _saveNotes(origNotes,origYr,origMo);
      const targetNotes=_loadNotes(targetYr,targetMo);
      targetNotes.push(updated);
      _saveNotes(targetNotes,targetYr,targetMo);
    }
    _resetNoteEditState();
    const titleEl=document.getElementById('notesModalTitle');
    if(titleEl)titleEl.textContent=isAdminView?'📌 פתק על הלוח':'📌 הפתקים שלי ליום זה';
    showToast('✅ פתק עודכן','success');
    document.getElementById('noteText').value='';
    const picker2=document.getElementById('noteSpecificPicker');
    if(picker2){picker2.style.display='none';picker2.innerHTML='';}
    if(isAdminView)_renderNotesList();
    else _renderMyDayNotes(date);
    renderCalendar();
    return;
  }

  const d=new Date(date+'T12:00:00');
  const notes=_loadNotes(d.getFullYear(),d.getMonth());
  const noteObj={id:Date.now(),date,text,visibility,color};
  if(!isAdminView)noteObj.authorName=currentUserName;
  if(specificMentors) noteObj.specificMentors=specificMentors;
  if(specificInstrs) noteObj.specificInstrs=specificInstrs;
  notes.push(noteObj);
  _saveNotes(notes,d.getFullYear(),d.getMonth());
  showToast('✅ פתק נשמר','success');
  document.getElementById('noteText').value='';
  const picker=document.getElementById('noteSpecificPicker');
  if(picker){picker.style.display='none';picker.innerHTML='';}
  if(isAdminView)_renderNotesList();
  else _renderMyDayNotes(date);
  renderCalendar();
}
function deleteNote(id){
  const d=_monthlyDashDate||new Date();
  const all=_loadNotes(d.getFullYear(),d.getMonth());
  const target=all.find(n=>n.id===id);
  if(target){
    const vl=Array.isArray(target.visibility)?target.visibility:[target.visibility||'all'];
    if(vl.includes('self'))return; // personal notes are off-limits to the admin panel entirely
  }
  window._pendingNoteDeletes.add(_notesMonthKey(d.getFullYear(),d.getMonth())+'/'+id); // #198
  const notes=all.filter(n=>n.id!==id);
  _saveNotes(notes,d.getFullYear(),d.getMonth());
  _renderNotesList();
  renderCalendar();
}
function _renderNotesList(){
  const d=_monthlyDashDate||new Date();
  // Personal ('self') notes are truly private — only their creator may ever see them, admin included.
  // This list is the admin's management view, so private notes are excluded entirely (not just hidden text).
  const notes=_loadNotes(d.getFullYear(),d.getMonth()).filter(n=>{
    const vl=Array.isArray(n.visibility)?n.visibility:[n.visibility||'all'];
    return !vl.includes('self');
  });
  const listEl=document.getElementById('notesList');
  const body=document.getElementById('notesListBody');
  if(!notes.length){if(listEl)listEl.style.display='none';return;}
  if(listEl)listEl.style.display='block';
  if(!body)return;
  const _visTag={
    'all':'<span style="font-size:10px;background:#f0fdf4;color:#166534;border-radius:10px;padding:1px 6px;">🌐 כולם</span>',
    'instr_only':'<span style="font-size:10px;background:#eaf4fd;color:#1a5276;border-radius:10px;padding:1px 6px;">👨‍🏫 מדריכים</span>',
    'mentors_all':'<span style="font-size:10px;background:#f3e8ff;color:#6c3483;border-radius:10px;padding:1px 6px;">🎓 חונכים</span>',
    'mentors_specific':'<span style="font-size:10px;background:#f3e8ff;color:#6c3483;border-radius:10px;padding:1px 6px;">🎓 חונכים נבחרים</span>',
    'instr_specific':'<span style="font-size:10px;background:#eaf4fd;color:#1a5276;border-radius:10px;padding:1px 6px;">👨‍🏫 מדריכים נבחרים</span>',
    'admin':'<span style="font-size:10px;background:#e0f2fe;color:#0c4a6e;border-radius:10px;padding:1px 6px;">🔒 מנהל</span>'
  };
  body.innerHTML=notes.map(n=>{
    const bg=n.color||'#fef08a';
    const dot='<span style="display:inline-block;width:12px;height:12px;background:'+bg+';border-radius:2px;margin-left:4px;vertical-align:middle;border:1px solid rgba(0,0,0,.15);"></span>';
    const visList=Array.isArray(n.visibility)?n.visibility:[n.visibility||'all'];
    const vtag=visList.map(v=>_visTag[v]||'').join(' ')||_visTag['all'];
    return '<div style="display:flex;align-items:start;gap:8px;padding:6px 0;border-bottom:1px solid #f5f5f5;">'
      +'<div style="flex:1;">'+dot+'<span style="font-size:11px;color:#888;">'+n.date+'</span> '+vtag
      +'<div style="font-size:12px;color:#333;margin-top:2px;">'+_esc(n.text)+'</div></div>'
      +'<button onclick="editNote('+n.id+')" title="עריכה" style="background:none;border:none;color:#888;cursor:pointer;font-size:14px;padding:2px;">✏️</button>'
      +'<button onclick="deleteNote('+n.id+')" title="מחיקה" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;padding:2px;">🗑️</button>'
      +'</div>';
  }).join('');
}

