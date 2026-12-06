// ══ DELAY FILTER ══════════════════════════════════════════════
let _delayFilterActive=false;

function toggleDelayFilter(){
  _delayFilterActive=!_delayFilterActive;
  const btn=document.getElementById('delayFilterBtn');
  if(btn){
    btn.style.background=_delayFilterActive?'#f39c12':'#fff3e0';
    btn.style.color=_delayFilterActive?'white':'#e67e22';
    btn.textContent=_delayFilterActive?'⏱️ כל הנסיעות':'⏱️ עיכובים בלבד';
  }
  // Show/hide delay column header
  const dch=document.getElementById('delayColHeader');
  if(dch)dch.style.display=_delayFilterActive?'':'none';
  // Show/hide delay cells and filter rows
  const rows=document.querySelectorAll('#logBody tr');
  rows.forEach(row=>{
    const dc=row.querySelector('[id^="delayCell_"]');
    if(dc)dc.style.display=_delayFilterActive?'':'none';
    if(_delayFilterActive){
      // Hide rows with no delay
      if(dc){
        const reason=dc.getAttribute('data-reason')||'';
        if(reason)dc.innerHTML=dc.innerHTML+'<br><small style="color:#888;">'+_esc(reason)+'</small>';
      }
      const hasDelay=dc&&dc.textContent.trim().length>0;
      if(!hasDelay)row.style.display=_delayFilterActive?'none':'';
    }
  });
}

// ══ SCHEDULE BREAKDOWN BY TASK TYPE ══════════════════════════
let _showZeroTaskRows=(localStorage.getItem('v100_showZeroTaskRows')==='1');
function _toggleZeroTaskRows(checked){
  _showZeroTaskRows=checked;
  try{localStorage.setItem('v100_showZeroTaskRows',checked?'1':'0');}catch(e){}
  try{_renderMonthSchedBreakdown();}catch(e){}
}
// 2026-09-15, דיון #227 שלב 2: הוסרו הפרמטרים yr/mo — קורא ישירות ל-_dashPeriodStrs()
// (תומך גם בטווח מותאם). סינון לפי טווח מחרוזות תאריך ('YYYY-MM-DD' משווה לקסיקוגרפית
// נכון) במקום startsWith(prefix) שהיה תקף לחודש קלנדרי בלבד.
function _renderMonthSchedBreakdown(){
  const wrap=document.getElementById('monthSchedBreakdown');
  if(!wrap)return;
  const _period=_dashPeriodStrs();

  // Count schedule entries per task for this period
  const countByTask={};
  const instrByTask={};

  // Load from schedData (covers all dates in memory)
  const allSched=JSON.parse(localStorage.getItem('v100_sched_all')||'{}');
  Object.entries(allSched).forEach(([date,entries])=>{
    if(date<_period.start||date>_period.end)return;
    (entries||[]).forEach(e=>{
      const tid=e.task||'other';
      if(!countByTask[tid])countByTask[tid]=0;
      if(!instrByTask[tid])instrByTask[tid]=new Set();
      countByTask[tid]++;
      instrByTask[tid].add(e.name);
    });
  });

  if(!Object.keys(countByTask).length){wrap.innerHTML='';return;}

  // By default only show task types that had at least one assignment this
  // month; "הצג גם משימות ללא נתונים" reveals the full list (all taskDefs).
  const visibleDefs=_showZeroTaskRows?taskDefs:taskDefs.filter(tDef=>(countByTask[tDef.id]||0)>0);

  const rows=visibleDefs.map(tDef=>{
    const cnt=countByTask[tDef.id]||0;
    const instrs=instrByTask[tDef.id]?[...instrByTask[tDef.id]].join(', '):'—';
    const instrCnt=instrByTask[tDef.id]?instrByTask[tDef.id].size:0;
    return`<tr style="border-bottom:1px solid #f0f0f0;">
      <td style="padding:7px 10px;font-size:13px;">${_esc(tDef.icon||'📋')} ${_esc(tDef.label)}</td>
      <td style="padding:7px 10px;text-align:center;font-weight:bold;color:${cnt?'var(--primary)':'#ccc'};">${instrCnt}</td>
      <td style="padding:7px 10px;text-align:center;color:#888;">${cnt}</td>
      <td style="padding:7px 10px;font-size:11px;color:#555;">${cnt?instrs:'—'}</td>
    </tr>`;
  }).join('')||`<tr><td colspan="4" style="padding:14px;text-align:center;color:#aaa;font-size:12px;">אין משימות עם שיבוצים בחודש זה</td></tr>`;

  wrap.innerHTML=`
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
      <div style="font-size:12px;font-weight:bold;color:#888;letter-spacing:.3px;">📊 שיבוצים לפי משימה — ${_esc(_period.label)}</div>
      <label style="display:flex;align-items:center;gap:5px;font-size:11px;color:#888;cursor:pointer;">
        <input type="checkbox" ${_showZeroTaskRows?'checked':''} onchange="_toggleZeroTaskRows(this.checked)" style="width:13px;height:13px;cursor:pointer;">
        הצג גם משימות ללא נתונים
      </label>
    </div>
    <table style="width:100%;border-collapse:collapse;background:white;border-radius:10px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.06);">
      <thead><tr style="background:#f5f0ff;">
        <th style="padding:8px 10px;font-size:11px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">משימה</th>
        <th style="padding:8px 10px;font-size:11px;text-align:center;color:#555;border-bottom:2px solid #d9c8f5;">מדריכים</th>
        <th style="padding:8px 10px;font-size:11px;text-align:center;color:#555;border-bottom:2px solid #d9c8f5;">הקצאות</th>
        <th style="padding:8px 10px;font-size:11px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">מדריכים שהוקצו</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

// ══ XLSX EXPORT ══════════════════════════════════════════════

async function renderTasksTab(){
  const taskTab=document.getElementById('dashTabTasks');
  if(!taskTab)return;
  taskTab.innerHTML='<div style="text-align:center;padding:20px;color:#aaa;font-size:13px;">⏳ טוען...</div>';
  const yr=_monthlyDashDate.getFullYear();
  const mo=_monthlyDashDate.getMonth();
  const prefix=`${yr}-${String(mo+1).padStart(2,'0')}`;
  const daysInMonth=new Date(yr,mo+1,0).getDate();
  const monthTrips=[];
  for(let d=1;d<=daysInMonth;d++){
    const ds=`${prefix}-${String(d).padStart(2,'0')}`;
    try{const raw=localStorage.getItem('trips_'+ds);if(raw){const p=JSON.parse(raw);const arr=Array.isArray(p)?p:Object.values(p);monthTrips.push(...arr);}}catch(e){}
  }
  // Fix (2026-08-24, per Lavi): localStorage רק שומר נסיעות שהמכשיר הזה טען
  // בפועל (בד"כ יום נוכחי/ימים שנצפו) — לא את כל החודש. הקוד הישן נפל חזרה
  // ל-_monthHistoryCache (המלא, מ-Firebase) רק אם ל-localStorage לא היה שום
  // דבר בכלל; אם היה בו אפילו נסיעה אחת (מדריך אחד, יום אחד) — כל שאר החודש
  // נעלם בשקט. ה-cache המלא כבר נטען קודם ב-loadMonthlyDash — ממזגים אותו
  // תמיד (לא כ-fallback), עם דה-דופ לפי מזהה נסיעה כדי לא לספור נסיעה פעמיים
  // אם היא מופיעה בשני המקורות.
  const _cacheTripSet = new Set(monthTrips.map(t=>t&&t.id).filter(Boolean));
  Object.values(_monthHistoryCache||{}).flat().forEach(t=>{
    if(!t)return;
    if(t.id && _cacheTripSet.has(t.id))return;
    monthTrips.push(t);
  });
  const taskReports={};
  for(let d=1;d<=daysInMonth;d++){
    const ds=`${prefix}-${String(d).padStart(2,'0')}`;
    try{const raw=localStorage.getItem('taskReports_'+ds);if(raw){const obj=JSON.parse(raw);Object.entries(obj).forEach(([k,v])=>{taskReports[`${ds}__${k}`]=v;});}}catch(e){}
  }
  const allSched=JSON.parse(localStorage.getItem('v100_sched_all')||'{}');
  const schedByTask={};
  Object.entries(allSched).forEach(([date,entries])=>{
    if(!date.startsWith(prefix))return;
    (entries||[]).forEach(e=>{
      if(!e.task||!e.name)return;
      const tDef=taskDefs.find(t=>t.id===e.task);
      if(tDef&&tDef.isTrip)return;
      if(!schedByTask[e.task])schedByTask[e.task]={};
      if(!schedByTask[e.task][e.name])schedByTask[e.task][e.name]={days:0,minutes:0};
      schedByTask[e.task][e.name].days++;
      try{const sh=e.startTime||'';const en=e.endTime||'';if(sh&&en){schedByTask[e.task][e.name].minutes+=Math.max(0,_toMin(en)-_toMin(sh));}}catch(ex){}
    });
  });
  const rptByTaskInstr={};
  Object.values(taskReports).forEach(r=>{
    if(!r.taskId||!r.instructorName)return;
    const key=r.taskId+'__'+r.instructorName;
    if(!rptByTaskInstr[key])rptByTaskInstr[key]={qty:0,dur:0,notes:[],drivers:[]};
    const e=rptByTaskInstr[key];
    e.qty+=(r.quantity||0);e.dur+=(r.duration||0);
    if(r.notes&&r.notes.trim())e.notes.push(r.notes.trim());
    if(r.inspectedDrivers)r.inspectedDrivers.split(',').map(d=>d.trim()).filter(Boolean).forEach(d=>{if(!e.drivers.includes(d))e.drivers.push(d);});
  });
  let html='';
  const tripTaskDefs=taskDefs.filter(t=>t.isTrip);
  if(monthTrips.length){
    (tripTaskDefs.length?tripTaskDefs:[{id:'trip',label:'קורס מעשי סיטאדיס',icon:'🚇'}]).forEach(tDef=>{
      const byInstr={};
      monthTrips.forEach(t=>{if(!t||!t.name)return;if(!byInstr[t.name])byInstr[t.name]={trips:0,lessons:0,min:0};byInstr[t.name].trips++;const _ls=_tripLessonStats(t);byInstr[t.name].lessons+=_ls.lessons;byInstr[t.name].min+=_ls.minutes;});
      const names=Object.keys(byInstr).sort();if(!names.length)return;
      const tot={trips:names.reduce((s,n)=>s+byInstr[n].trips,0),lessons:names.reduce((s,n)=>s+byInstr[n].lessons,0),hrs:names.reduce((s,n)=>s+byInstr[n].min,0)/60};
      const rows=names.map(n=>`<tr style="border-bottom:1px solid #f5f5f5;"><td style="padding:7px 10px;font-weight:bold;">${n}</td><td style="text-align:center;font-weight:bold;color:var(--primary);">${byInstr[n].trips}</td><td style="text-align:center;color:var(--secondary);">${byInstr[n].lessons.toFixed(1)}</td><td style="text-align:center;color:#888;">${(byInstr[n].min/60).toFixed(1)} שע'</td></tr>`).join('');
      html+=`<div style="margin-bottom:20px;"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;"><div style="font-size:15px;font-weight:bold;color:var(--primary);">${tDef.icon||'🚇'} ${_esc(tDef.label)}</div><div style="display:flex;gap:8px;"><span style="background:#eaf4fb;color:var(--primary);border-radius:20px;padding:2px 10px;font-size:12px;font-weight:bold;">${tot.trips} נסיעות</span><span style="background:#eaffea;color:#27ae60;border-radius:20px;padding:2px 10px;font-size:12px;">${tot.lessons.toFixed(1)} שיעורים</span></div></div><table style="width:100%;border-collapse:collapse;background:white;border-radius:10px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);"><thead><tr style="background:#eaf4fb;"><th style="padding:7px 10px;font-size:11px;text-align:right;border-bottom:2px solid #c8e0f5;">מדריך</th><th style="padding:7px 10px;font-size:11px;text-align:center;border-bottom:2px solid #c8e0f5;">נסיעות</th><th style="padding:7px 10px;font-size:11px;text-align:center;border-bottom:2px solid #c8e0f5;">שיעורים</th><th style="padding:7px 10px;font-size:11px;text-align:center;border-bottom:2px solid #c8e0f5;">שעות</th></tr></thead><tbody>${rows}</tbody></table></div>`;
    });
  }
  const nonTripTaskIds=[...new Set([...Object.keys(schedByTask),...Object.values(taskReports).map(r=>r.taskId).filter(Boolean)])]
    // Fix (2026-08-24, per Lavi): דוחות "סיכום יום" (unified_daily) אין להם
    // taskId בכלל — אם taskId הפך לשקוף כ-string "undefined" (ולא ה-undefined
    // האמיתי, שכבר מסונן ע"י filter(Boolean) למעלה) מ-key-building במקום אחר
    // בקוד, זה יצר סקציה עם כותרת "undefined". חוסם את שני הערכים המזיקים.
    .filter(id=>id!=='undefined'&&id!=='null');
  nonTripTaskIds.forEach(taskId=>{
    const tDef=taskDefs.find(t=>t.id===taskId)||{id:taskId,label:taskId,icon:'📋',driverFields:false,requiresSummary:false,isTrip:false};
    if(tDef.isTrip)return;
    const sd=schedByTask[taskId]||{};
    const instrNames=[...new Set([...Object.keys(sd),...Object.values(taskReports).filter(r=>r.taskId===taskId).map(r=>r.instructorName)])].sort();
    if(!instrNames.length)return;
    const totDays=Object.values(sd).reduce((s,v)=>s+v.days,0);
    const totMins=Object.values(sd).reduce((s,v)=>s+v.minutes,0);
    const rows=instrNames.map(name=>{
      const sv=sd[name]||{days:0,minutes:0};
      const rpt=rptByTaskInstr[taskId+'__'+name]||null;
      const _q=rpt&&rpt.qty?String(rpt.qty)+" יח'":"";
      const _d=rpt&&rpt.dur?" / "+(rpt.dur/60).toFixed(1)+" שע'":"";
      const _n=rpt&&rpt.notes.length?"<br><small style='color:#e67e22'>💬 "+rpt.notes.map(_esc).join(" | ")+"</small>":"";
      const rptCell=rpt?'<td style="font-size:11px;padding:7px 10px;"><b style="color:var(--primary)">'+_q+'</b><span style="color:#888">'+_d+'</span>'+_n+'</td>':'<td style="color:#ccc;padding:7px 10px;text-align:center;">—</td>';
      const drCell=tDef.driverFields?`<td style="font-size:11px;padding:7px 10px;color:#8e44ad;">${rpt&&rpt.drivers.length?'👤 '+rpt.drivers.map(_esc).join(', '):'—'}</td>`:'';
      return`<tr style="border-bottom:1px solid #f5f5f5;"><td style="padding:7px 10px;font-weight:bold;">${name}</td><td style="text-align:center;padding:7px 10px;color:#555;">${sv.days}</td><td style="text-align:center;padding:7px 10px;color:#888;">${(sv.minutes/60).toFixed(1)} שע'</td>${rptCell}${drCell}</tr>`;
    }).join('');
    const drHead=tDef.driverFields?'<th style="padding:7px 10px;font-size:11px;border-bottom:2px solid #dde;">נהגים</th>':'';
    html+=`<div style="margin-bottom:20px;"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;"><div style="font-size:15px;font-weight:bold;color:var(--primary);">${_esc(tDef.icon||'📋')} ${_esc(tDef.label)}</div><div style="display:flex;gap:8px;"><span style="background:#eaf4fb;color:var(--primary);border-radius:20px;padding:2px 10px;font-size:12px;">${totDays} ימים</span><span style="background:#f0f0f0;color:#555;border-radius:20px;padding:2px 10px;font-size:12px;">${(totMins/60).toFixed(1)} שע'</span></div></div><table style="width:100%;border-collapse:collapse;background:white;border-radius:10px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);"><thead><tr style="background:#f0f4f8;"><th style="padding:7px 10px;font-size:11px;text-align:right;border-bottom:2px solid #dde;">מדריך</th><th style="padding:7px 10px;font-size:11px;text-align:center;border-bottom:2px solid #dde;">ימים</th><th style="padding:7px 10px;font-size:11px;text-align:center;border-bottom:2px solid #dde;">שעות</th><th style="padding:7px 10px;font-size:11px;border-bottom:2px solid #dde;">דיווח</th>${drHead}</tr></thead><tbody>${rows}</tbody></table></div>`;
  });
  taskTab.innerHTML=html||'<div style="color:#aaa;text-align:center;padding:20px;">אין נתוני משימות לחודש זה</div>';
}

async function exportDashboardXLSX(){
  showToast('⏳ טוען נתונים...','info');
  try{
    const {start,end,label}=_resolveReportDates();
    // 2026-08-19: תומך בטווח תאריכים מותאם. כשלא נבחר טווח — מתנהג כמו קודם
    // (חודש הדשבורד, כולל שימוש במטמון אם כבר נטען). בטווח מותאם לא נוגעים
    // במטמון החודשי, כדי לא לבלבל את תצוגת הדשבורד עם נתוני טווח אחר.
    // 2026-09-15, תיקון (#240, לפי בקשת לביא): ה-branch הזה התעלם מ-{start,end}
    // שכבר נפתרו למעלה, וקרא ישירות ל-_monthlyDashDate — כך שמצב "טווח מותאם"
    // של הדשבורד הראשי (#227) לא כובד אם לא הוגדר גם _reportsDateRange בנפרד.
    // עכשיו שני ה-branches משתמשים ב-start/end אחידים.
    let monthData,taskRpts;
    if(_reportsDateRange){
      monthData=await loadDateRangeHistory(start,end);
      taskRpts=await loadDateRangeTaskReports(start,end);
    } else {
      if(!Object.keys(_monthHistoryCache).length){
        _monthHistoryCache=await loadDateRangeHistory(start,end);
      }
      monthData=_monthHistoryCache||{};
      taskRpts=await loadDateRangeTaskReports(start,end);
    }
    if(!Object.keys(monthData).length){
      showToast('אין נתוני נסיעות לטווח זה','warning');return;
    }

    // Sheet 1: instructors summary
    const byInstr={};
    Object.values(monthData).forEach(day=>(day||[]).forEach(t=>{
      if(!byInstr[t.name])byInstr[t.name]={trips:0,lessons:0,minutes:0,delays:0,routeChanges:0};
      const v=byInstr[t.name];v.trips++;
      const _ls=_tripLessonStats(t);
      v.lessons+=_ls.lessons;v.minutes+=_ls.minutes;
      if(t.delayMin>0)v.delays++;
      if(t.routeVariant>0)v.routeChanges++;
    }));
    // 2026-09-15, לפי בקשת לביא (#239): אותה תוספת כמו ב-exportPDFReport — גיליון
    // "סיכום מדריכים" היה כולל רק נסיעות פורמליות, בעוד שרוב המדריכים מדווחים
    // רק דרך "סיכום יום" (עדיין לא משתמשים בכלי תכנון הנסיעות). נוסחה מתוקנת
    // בדיוק כמו ב-loadMonthlyDash/#238: lightHours עצמו = מספר השיעורים, ×45
    // דק' לשיעור — לא ×60/45.
    try {
      const _tripCoverageXl=new Set();
      Object.entries(monthData).forEach(([date,day])=>(day||[]).forEach(t=>{if(t.name)_tripCoverageXl.add(date+'|'+t.name);}));
      Object.values(taskRpts||{}).forEach(v=>{
        if(!v||v.type!=='unified_daily'||!v.instructorName)return;
        if(_tripCoverageXl.has(v.date+'|'+v.instructorName))return;
        if(!byInstr[v.instructorName])byInstr[v.instructorName]={trips:0,lessons:0,minutes:0,delays:0,routeChanges:0};
        const vv=byInstr[v.instructorName];
        const _lessonsReported=v.lightHours||0;
        vv.minutes+=_lessonsReported*45;
        if(_lessonsReported>0)vv.lessons+=_lessonsReported;
        if(Array.isArray(v.delays))vv.delays+=v.delays.length;
      });
    } catch(e) { console.warn('exportDashboardXLSX unified fallback:', e); }
    const instrRows=[['מדריך','נסיעות','שיעורים','שעות','עיכובים','שינויי מסלול']];
    Object.entries(byInstr).sort().forEach(([name,v])=>instrRows.push([name,v.trips,Math.round(v.lessons),+(v.minutes/60).toFixed(1),v.delays,v.routeChanges]));

    // Sheet 2: route efficiency
    const routeStats={};
    Object.values(monthData).forEach(day=>(day||[]).forEach(t=>{
      const rk=_routeLabel(t);
      if(!routeStats[rk])routeStats[rk]={count:0,lessons:0,min:0,delays:0};
      const v=routeStats[rk];v.count++;
      const dur=(t.route||[]).reduce((s,r)=>s+(r.t||0),0);
      v.lessons+=dur/45;v.min+=dur;
      if(t.delayMin>0)v.delays++;
    }));
    const routeRows=[['מסלול','נסיעות','שיעורים ממוצע','משך ממוצע (דק)','עיכובים']];
    Object.entries(routeStats).sort((a,b)=>b[1].count-a[1].count).forEach(([r,v])=>
      routeRows.push([r,v.count,+(v.lessons/v.count).toFixed(1),Math.round(v.min/v.count),v.delays]));

    // Sheet 3: task reports
    // 2026-09-15, לפי בקשת לביא (#239, אותו תיקון כמו #231): לסנן דוחות "סיכום
    // יום" (unified_daily, אין להם taskId אמיתי) — בלעדיו מופיעה שורת "undefined".
    const taskRows=[['מדריך','משימה','כמות','משך (דק)','הערות','נהגים שנבקרו']];
    Object.values(taskRpts).forEach(r=>{
      if(!r||!r.taskId||r.type==='unified_daily')return;
      taskRows.push([r.instructorName,r.taskLabel||r.taskId,r.quantity||0,r.duration||0,r.notes||'',r.inspectedDrivers||'']);
    });

    // Sheet 4: delays
    // 2026-09-15, לפי בקשת לביא (#240): נוספה גם שכבת עיכובי "סיכום יום" (כמו
    // בטאב "⏱️ עיכובים", #232) — עד עכשיו הגיליון כלל רק עיכובי נסיעות פורמליות.
    // עמודת "מקור" חדשה מבחינה בין השניים; "מסלול" ריק לעיכובי סיכום-יום (אין
    // מסלול לרשומה כזו).
    const delayRows=[['מדריך','תאריך','מקור','מסלול','עיכוב (דק)','סיבה']];
    Object.entries(monthData).forEach(([date,day])=>(day||[]).forEach(t=>{
      if(t.delayMin>0)delayRows.push([t.name,date,'נסיעה',_routeLabel(t),t.delayMin,t.delayNote||'']);
    }));
    Object.values(taskRpts||{}).forEach(v=>{
      if(!v||v.type!=='unified_daily'||!v.instructorName||!Array.isArray(v.delays))return;
      v.delays.forEach(d=>{
        if((d.minutes||0)>0||d.reason)delayRows.push([v.instructorName,v.date,'סיכום יום','',d.minutes||0,d.reason||'']);
      });
    });

    // Sheet 5: route changes
    const rcRows=[['מדריך','תאריך','מסלול שבוצע','סיבה']];
    Object.entries(monthData).forEach(([date,day])=>(day||[]).forEach(t=>{
      if(t.routeVariant>0)rcRows.push([t.name,date,_routeLabel(t),t.delayNote||'שינוי מסלול']);
    }));

    const sheets=[
      {name:'סיכום מדריכים',rows:instrRows},
      {name:'יעילות מסלול',rows:routeRows},
      {name:'משימות',rows:taskRows},
      {name:'עיכובים',rows:delayRows},
      {name:'שינויי מסלול',rows:rcRows},
    ];
    _showExcelPreviewModal(`דשבורד — ${label}`,sheets,'דשבורד_'+label.replace(/ /g,'_')+'.xlsx');
  }catch(e){console.error(e);showToast('שגיאה בהכנת הדוח: '+e.message,'warning');}
}

// 2026-08-19: תצוגה מקדימה למודל בעמוד (לא חלון חדש — צריך גישה ל-SheetJS/window.XLSX
// שנטען בהקשר הזה) — מציג אילו גליונות ייכללו + תצוגה של הגליון הראשי, והורדה בפועל
// רק בלחיצה על כפתור בתוך המודל.
function _showExcelPreviewModal(title,sheets,filename){
  const overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9800;display:flex;align-items:center;justify-content:center;';
  overlay.className='log-overlay';
  const mainSheet=sheets[0];
  const headHtml=(mainSheet.rows[0]||[]).map(h=>`<th style="padding:6px 8px;border:1px solid #dde;background:#2c3e50;color:white;font-size:11px;">${_esc(String(h))}</th>`).join('');
  const bodyHtml=mainSheet.rows.slice(1).map(r=>'<tr>'+r.map(c=>`<td style="padding:6px 8px;border:1px solid #eee;font-size:12px;">${_esc(String(c==null?'':c))}</td>`).join('')+'</tr>').join('');
  overlay.innerHTML=`
    <div style="background:white;border-radius:16px;width:min(820px,96vw);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">📊 ${_esc(title)}</h3>
        <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
      </div>
      <div style="padding:14px 20px;border-bottom:1px solid #eef2f8;">
        <div style="font-size:12px;color:#888;margin-bottom:8px;">הקובץ יכלול ${sheets.length} גליונות:</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${sheets.map(s=>`<span style="background:#eaf4fd;border:1px solid #b5d4f4;border-radius:14px;padding:3px 10px;font-size:11px;">${_esc(s.name)} (${Math.max(s.rows.length-1,0)})</span>`).join('')}
        </div>
      </div>
      <div style="padding:10px 20px 0;font-size:12px;color:#555;">תצוגה מקדימה — גליון "${_esc(mainSheet.name)}":</div>
      <div style="overflow:auto;flex:1;padding:10px 20px 16px;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr>${headHtml}</tr></thead>
          <tbody>${bodyHtml||'<tr><td style="padding:16px;color:#aaa;text-align:center;">אין נתונים</td></tr>'}</tbody>
        </table>
      </div>
      <div style="padding:14px 20px;border-top:1px solid #eef2f8;display:flex;justify-content:flex-end;">
        <button id="xlsxDownloadBtn" style="width:auto;padding:9px 20px;background:#217346;color:white;border:none;border-radius:8px;font-size:13px;font-weight:bold;cursor:pointer;">⬇️ הורד קובץ Excel</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById('xlsxDownloadBtn').onclick=async()=>{
    try{
      const XLSX=await import('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js').catch(()=>window.XLSX);
      if(!XLSX){showToast('שגיאה: ספריית Excel לא נטענה','warning');return;}
      const wb=XLSX.utils.book_new();
      sheets.forEach(s=>{
        const ws=XLSX.utils.aoa_to_sheet(s.rows);
        XLSX.utils.book_append_sheet(wb,ws,s.name);
      });
      XLSX.writeFile(wb,filename);
      showToast('✅ קובץ Excel הורד','success');
    }catch(e){console.error(e);showToast('שגיאה ביצוא: '+e.message,'warning');}
  };
}
