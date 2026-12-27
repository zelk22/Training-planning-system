// ══════════════════════════════════════════════════════════════════════
// FEATURE 2: Schedule Approval Panel
// ══════════════════════════════════════════════════════════════════════

let _approvalPanelOpen=false;
let _monthlyDashOpen=false;
let _monthlyDashDate=new Date();
// 2026-09-15, לפי דיון #227: מצב טווח מותאם לדשבורד החודשי. null=ברירת מחדל
// (החודש המוצג, לפי _monthlyDashDate — ללא שינוי התנהגות). כשמוגדר — {start,end,label}
// גובר על _monthlyDashDate בכל מקום שקורא ל-_dashPeriodStrs().
let _monthlyDashRange=null;
function _dashPeriodStrs(){
  if(_monthlyDashRange) return _monthlyDashRange;
  const yr=_monthlyDashDate.getFullYear(), mo=_monthlyDashDate.getMonth();
  const start=`${yr}-${String(mo+1).padStart(2,'0')}-01`;
  const end=_localDateStr(new Date(yr,mo+1,0));
  const label=_monthlyDashDate.toLocaleDateString('he-IL',{month:'long',year:'numeric'});
  return {start,end,label};
}
function _setDashPeriodMode(mode){
  const monthBtn=document.getElementById('dashModeMonthBtn'), rangeBtn=document.getElementById('dashModeRangeBtn');
  const monthNav=document.getElementById('dashMonthNav'), rangeNav=document.getElementById('dashRangeNav');
  const onCss='background:#2980b9;color:#fff;', offCss='background:#f0f4f8;color:#555;';
  if(mode==='month'){
    _monthlyDashRange=null;
    if(monthNav)monthNav.style.display='flex';
    if(rangeNav)rangeNav.style.display='none';
    if(monthBtn)monthBtn.style.cssText+=onCss;
    if(rangeBtn)rangeBtn.style.cssText+=offCss;
  } else {
    if(monthNav)monthNav.style.display='none';
    if(rangeNav)rangeNav.style.display='flex';
    if(monthBtn)monthBtn.style.cssText+=offCss;
    if(rangeBtn)rangeBtn.style.cssText+=onCss;
    const sInp=document.getElementById('dashRangeStart'), eInp=document.getElementById('dashRangeEnd');
    if(sInp&&!sInp.value){const p=_dashPeriodStrs();sInp.value=p.start;if(eInp)eInp.value=p.end;}
  }
}
function _applyDashRange(){
  const sInp=document.getElementById('dashRangeStart'), eInp=document.getElementById('dashRangeEnd');
  const s=sInp&&sInp.value, e=eInp&&eInp.value;
  if(!s||!e){showToast('יש לבחור טווח תאריכים מלא','warning');return;}
  if(s>e){showToast('תאריך ההתחלה אחרי תאריך הסיום','warning');return;}
  const sd=new Date(s+'T12:00:00'), ed=new Date(e+'T12:00:00');
  const label=sd.toLocaleDateString('he-IL',{day:'numeric',month:'short'})+' – '+ed.toLocaleDateString('he-IL',{day:'numeric',month:'short',year:'numeric'});
  _monthlyDashRange={start:s,end:e,label};
  loadMonthlyDash();
}

function toggleApprovalPanel(){
  _approvalPanelOpen=!_approvalPanelOpen;
  _monthlyDashOpen=false;
  ['monthlyDashPanel','auditLogPanel'].forEach(id=>{const el=document.getElementById(id);if(el)el.style.display='none';});
  const panel=document.getElementById('approvalPanel');
  if(!panel){showToast('⚠️ approvalPanel לא נמצא בDOM','warning');return;}
  panel.style.display=_approvalPanelOpen?'block':'none';
  if(_approvalPanelOpen){
    panel.scrollIntoView({behavior:'smooth',block:'start'});
    loadApprovalPanel();
  }
}

function closeApprovalPanel(){
  _approvalPanelOpen=false;
  const panel=document.getElementById('approvalPanel');
  if(panel)panel.style.display='none';
}

function toggleMonthlyDash(){
  _monthlyDashOpen=!_monthlyDashOpen;
  _approvalPanelOpen=false;
  ['approvalPanel','auditLogPanel'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.style.display='none';
  });
  const panel=document.getElementById('monthlyDashPanel');
  if(!panel){showToast('⚠️ monthlyDashPanel לא נמצא בDOM','warning');return;}
  panel.style.display=_monthlyDashOpen?'block':'none';
  if(_monthlyDashOpen){
    panel.scrollIntoView({behavior:'smooth',block:'start'});
    // Show current period in label before loading (2026-09-15: תומך גם טווח)
    const _lbl=document.getElementById('monthlyDashLabel');
    if(_lbl&&!_monthlyDashRange)_lbl.textContent=_dashPeriodStrs().label;
    loadMonthlyDash();
  }
}

async function loadApprovalPanel(){
  const body=document.getElementById('approvalPanelBody');
  if(!body)return;
  body.innerHTML='<div style="color:#aaa;font-size:13px;padding:16px;text-align:center;">⏳ טוען בקשות שיבוץ...</div>';

  // Collect ALL pending entries across ALL months (up to 3 months back)
  const allPending=[];
  // 2026-08-24, לפי בקשת לביא: גם בקשות שכבר טופלו (מאושרות/נדחות) — לניקוי.
  const allHandled=[];
  const today=new Date();
  for(let m=-2;m<=1;m++){
    const d=new Date(today.getFullYear(),today.getMonth()+m,1);
    const yr=d.getFullYear();
    const mo=String(d.getMonth()+1).padStart(2,'0');
    const prefix=`${yr}-${mo}`;
    // Scan all schedData keys for this month
    for(const [date,entries] of Object.entries(schedData)){
      if(!date.startsWith(prefix))continue;
      for(const e of entries){
        if(e.status==='pending')allPending.push({...e,date});
        else if(e.status==='approved'||e.status==='rejected')allHandled.push({...e,date});
      }
    }
  }

  // Update badge
  const badge=document.getElementById('approvalBadge');
  if(badge){
    if(allPending.length>0){badge.style.display='inline';badge.textContent=allPending.length;}
    else{badge.style.display='none';}
  }

  if(!allPending.length){
    body.innerHTML='<div style="color:#27ae60;font-size:14px;padding:20px;text-align:center;">✅ אין בקשות ממתינות לאישור</div>'
      + _renderHandledSchedHistory(allHandled);
    return;
  }

  // Group by instructor then date
  const byInstr={};
  allPending.forEach(e=>{
    if(!byInstr[e.name])byInstr[e.name]=[];
    byInstr[e.name].push(e);
  });

  body.innerHTML=Object.entries(byInstr).map(([name,entries])=>{
    const rows=entries.sort((a,b)=>a.date.localeCompare(b.date)).map(e=>{
      const d=new Date(e.date+'T12:00:00');
      const dayLabel=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});
      const shiftLabel=SHIFT_LABELS[e.shift]||(e.shift==='custom'?`⏰ ${e.startTime||''}–${e.endTime||''}`:'—');
      return`<tr>
        <td style="font-size:13px;white-space:nowrap;">${dayLabel}</td>
        <td style="font-size:13px;">${shiftLabel}</td>
        <td style="font-size:12px;color:#888;">${_esc(e.note||'—')}</td>
        <td style="white-space:nowrap;">
          <button onclick="quickApprove('${e.date}','${e.id}')" style="width:auto;padding:4px 10px;background:#27ae60;color:white;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;margin:0 2px;">✓ אשר</button>
          <button onclick="quickReject('${e.date}','${e.id}')" style="width:auto;padding:4px 10px;background:#fdf2f2;color:#e74c3c;border:1px solid #e74c3c;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;margin:0 2px;">✕ דחה</button>
          <button onclick="quickDeleteSchedRequest('${e.date}','${e.id}')" title="מחק בקשה" style="width:auto;padding:4px 8px;background:none;color:#888;border:1px solid #ccc;border-radius:6px;cursor:pointer;font-size:12px;margin:0 2px;">🗑️</button>
        </td>
      </tr>`;
    }).join('');
    return`<div style="margin-bottom:16px;background:#f8faff;border-radius:10px;padding:12px;border:1px solid #dde6f0;">
      <div style="font-weight:bold;font-size:14px;color:var(--primary);margin-bottom:8px;">${entries.every(e=>e.role==='mentor')?'🎓':'👤'} ${_esc(name)}${entries.every(e=>e.role==='mentor')?' · משמרות פנויות של חונך':''} <span style="font-size:12px;font-weight:normal;color:#888;">(${entries.length} בקשות)</span></div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead><tr style="background:#eef2f8;">
          <th style="padding:6px;text-align:right;">תאריך</th>
          <th style="padding:6px;text-align:right;">משמרת</th>
          <th style="padding:6px;text-align:right;">הערה</th>
          <th style="padding:6px;"></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }).join('') + _renderHandledSchedHistory(allHandled);
}

// 2026-08-24, לפי בקשת לביא: סקציה מתקפלת (מכווצת כברירת מחדל) לניקוי בקשות
// שכבר טופלו (מאושרות/נדחות) — לא רק ממתינות. עד 50 האחרונות, מהחדש לישן.
function _renderHandledSchedHistory(allHandled){
  if(!allHandled || !allHandled.length) return '';
  // Cache for clearAllHandledSchedRequests() to use without re-scanning.
  window._lastHandledSchedList = allHandled;
  const sorted=[...allHandled].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,50);
  const rows=sorted.map(e=>{
    const d=new Date(e.date+'T12:00:00');
    const dayLabel=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});
    const shiftLabel=SHIFT_LABELS[e.shift]||(e.shift==='custom'?`⏰ ${e.startTime||''}–${e.endTime||''}`:'—');
    const statusBadge=e.status==='approved'
      ?'<span style="color:#27ae60;font-weight:bold;">✅ מאושר</span>'
      :'<span style="color:#e74c3c;font-weight:bold;">❌ נדחה</span>';
    return`<tr>
      <td style="font-size:13px;white-space:nowrap;">${dayLabel}</td>
      <td style="font-size:13px;">${_esc(e.name)}</td>
      <td style="font-size:13px;">${shiftLabel}</td>
      <td style="font-size:12px;">${statusBadge}</td>
      <td style="white-space:nowrap;">
        <button onclick="quickDeleteSchedRequest('${e.date}','${e.id}')" title="מחק" style="width:auto;padding:4px 8px;background:none;color:#888;border:1px solid #ccc;border-radius:6px;cursor:pointer;font-size:12px;">🗑️</button>
      </td>
    </tr>`;
  }).join('');
  return `<div style="margin-top:14px;">
    <button onclick="_toggleSchedHistorySection()" style="width:100%;text-align:right;padding:8px 12px;background:#f8f9fa;border:1px solid #dee2e6;border-radius:8px;cursor:pointer;font-size:12px;color:#555;display:flex;justify-content:space-between;align-items:center;">
      <span>🗂️ היסטוריית בקשות שטופלו (${allHandled.length}) — לניקוי</span>
      <span id="schedHistoryArrow" style="font-size:10px;">▼</span>
    </button>
    <div id="schedHistoryBody" style="display:none;margin-top:8px;">
      <div style="text-align:left;margin-bottom:8px;">
        <button onclick="clearAllHandledSchedRequests()" style="width:auto;padding:6px 14px;background:#fdf2f2;color:#e74c3c;border:1.5px solid #e74c3c;border-radius:7px;cursor:pointer;font-size:12px;font-weight:bold;">🗑️ נקה הכל</button>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead><tr style="background:#eef2f8;">
          <th style="padding:6px;text-align:right;">תאריך</th>
          <th style="padding:6px;text-align:right;">מדריך</th>
          <th style="padding:6px;text-align:right;">משמרת</th>
          <th style="padding:6px;text-align:right;">סטטוס</th>
          <th style="padding:6px;"></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  </div>`;
}

function _toggleSchedHistorySection(){
  const body=document.getElementById('schedHistoryBody');
  const arrow=document.getElementById('schedHistoryArrow');
  if(!body)return;
  const open=body.style.display!=='none';
  body.style.display=open?'none':'block';
  if(arrow)arrow.textContent=open?'▼':'▲';
}

async function quickApprove(date,id){
  await updateSchedStatus(date,id,'approved');
  if(schedData[date]){const e=schedData[date].find(x=>x.id===id);if(e)e.status='approved';}
  try{const e=(schedData[date]||[]).find(x=>x.id===id);logAudit('אישור שיבוץ',`${e?.name||'?'} | ${date} | ${(typeof SHIFT_LABELS!=='undefined'&&SHIFT_LABELS[e?.shift])||e?.shift||'?'}`);}catch(er){}
  showToast('✅ בקשת השיבוץ אושרה','success');
  await loadApprovalPanel();
  renderCalendar();
}

async function quickReject(date,id){
  if(!confirm('לדחות בקשת שיבוץ זו?'))return;
  await updateSchedStatus(date,id,'rejected');
  if(schedData[date]){const e=schedData[date].find(x=>x.id===id);if(e)e.status='rejected';}
  try{const e=(schedData[date]||[]).find(x=>x.id===id);logAudit('דחיית שיבוץ',`${e?.name||'?'} | ${date}`);}catch(er){}
  showToast('❌ בקשת השיבוץ נדחתה','info');
  await loadApprovalPanel();
  renderCalendar();
}

// 2026-08-24, לפי בקשת לביא: מחיקה ישירה של בקשת שיבוץ (לא רק אישור/דחייה) —
// גם ניקוי בקשות שכבר טופלו (מאושרות/נדחות), לא רק ממתינות.
async function quickDeleteSchedRequest(date,id){
  if(!confirm('למחוק בקשת שיבוץ זו לצמיתות? לא ניתן לשחזר.'))return;
  try{const e=(schedData[date]||[]).find(x=>x.id===id);logAudit('מחיקת בקשת שיבוץ',`${e?.name||'?'} | ${date}`);}catch(er){}
  await deleteSchedEntry(date,id);
  showToast('🗑️ בקשת השיבוץ נמחקה','info');
  await loadApprovalPanel();
  renderCalendar();
}

// 2026-08-24, לפי בקשת לביא: "נקה הכל" עבור היסטוריית בקשות שטופלו (מאושרות/
// נדחות) — לא נוגע בבקשות ממתינות.
async function clearAllHandledSchedRequests(){
  const list=window._lastHandledSchedList||[];
  if(!list.length){showToast('אין מה לנקות','info');return;}
  if(!confirm(`למחוק לצמיתות את כל ${list.length} הבקשות שטופלו (מאושרות/נדחות)? לא ניתן לשחזר.`))return;
  showToast(`🔄 מוחק ${list.length} בקשות...`,'info');
  for(const e of list){
    try{await deleteSchedEntry(e.date,e.id);}catch(err){console.warn('clearAllHandledSchedRequests:',err);}
  }
  try{logAudit('ניקוי היסטוריית בקשות שיבוץ',`${list.length} בקשות`);}catch(er){}
  showToast('🗑️ ההיסטוריה נוקתה','success');
  await loadApprovalPanel();
  renderCalendar();
}

async function approveAllPending(){
  if(!confirm('לאשר את כל הבקשות הממתינות?'))return;
  const tasks=[];
  for(const [date,entries] of Object.entries(schedData)){
    for(const e of entries){
      if(e.status==='pending'){
        e.status='approved';
        tasks.push(updateSchedStatus(date,e.id,'approved'));
      }
    }
  }
  await Promise.all(tasks);
  showToast(`✅ ${tasks.length} בקשות אושרו`,'success');
  await loadApprovalPanel();
  renderCalendar();
}

// Badge update on sync
function updateApprovalBadge(){
  let count=0;
  for(const entries of Object.values(schedData)){
    count+=entries.filter(e=>e.status==='pending').length;
  }
  const badge=document.getElementById('approvalBadge');
  if(badge){
    if(count>0){badge.style.display='inline';badge.textContent=count;}
    else{badge.style.display='none';}
  }
}

