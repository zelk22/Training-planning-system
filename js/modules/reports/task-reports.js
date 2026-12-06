// ══════════════════════════════════════════════════════════════════════
// TASK REPORT MODAL
// ══════════════════════════════════════════════════════════════════════

let _taskReportContext={entryId:'',date:'',taskId:''};
window._taskReportsCache={};window._taskReportsCacheDate=null;

function openTaskReportModal(entryId,date,taskId){
  const taskDef=taskDefs.find(t=>t.id===taskId)||{label:'משימה',summaryFields:[]};
  _taskReportContext={entryId,date,taskId};

  const titleEl=document.getElementById('inlineReportTitle');
  if(titleEl)titleEl.textContent='📝 סיכום — '+taskDef.label;

  const reportKey=date+'__'+currentUserName+'__'+entryId;
  const existing=(window._taskReportsCache&&window._taskReportsCache[reportKey])||{};
  const fields=(taskDef.summaryFields||[]);

  const measureFields=fields.map(f=>'<div><label style="display:block;font-size:13px;font-weight:bold;margin-bottom:5px;color:var(--primary);">'+(f.type==='quantity'?'🔢':'⏱')+' '+f.label+'</label><input id="trField_'+f.type+'" type="number" min="0" value="'+(existing[f.type]||'')+'" placeholder="'+(f.type==='quantity'?'הזן מספר':'הזן דקות')+'" style="width:100%;padding:9px 12px;border:1.5px solid #ddd;border-radius:8px;font-size:15px;box-sizing:border-box;text-align:center;"></div>').join('');

  // Add drivers field for tasks that have driverFields flag
  const showDrivers=!!(taskDef.driverFields);
  const driversField=showDrivers
    ?'<div><label style="display:block;font-size:13px;font-weight:bold;margin-bottom:5px;color:#8e44ad;">👤 נהגים שנבקרו (מופרדים בפסיקים)</label><input id="trField_drivers" type="text" value="'+(existing.inspectedDrivers||'')+'" placeholder="למשל: דוד כהן, דני לוי, רונית גל" style="width:100%;padding:9px 12px;border:1.5px solid #c39bd3;border-radius:8px;font-size:16px;box-sizing:border-box;"></div>'
    :'';
  const extraFields=driversField+'<div><label style="display:block;font-size:13px;font-weight:bold;margin-bottom:5px;color:#7f8c8d;">⚠️ אתגרים / בעיות</label><textarea id="trField_challenges" rows="2" placeholder="תאר אתגרים..." style="width:100%;padding:9px;border:1.5px solid #ddd;border-radius:8px;font-size:16px;box-sizing:border-box;resize:vertical;">'+(existing.challenges||'')+'</textarea></div>'
    +'<div><label style="display:block;font-size:13px;font-weight:bold;margin-bottom:5px;color:#7f8c8d;">💬 הערות חופשיות</label><textarea id="trField_notes" rows="2" placeholder="הערות נוספות..." style="width:100%;padding:9px;border:1.5px solid #ddd;border-radius:8px;font-size:16px;box-sizing:border-box;resize:vertical;">'+(existing.notes||'')+'</textarea></div>';

  const fieldsEl=document.getElementById('inlineReportFields');
  if(fieldsEl)fieldsEl.innerHTML=(measureFields||'<div style="color:#aaa;font-size:12px;text-align:center;padding:4px 0;">מלא הערות בלבד</div>')+extraFields;

  const panel=document.getElementById('inlineTaskReport');
  if(panel){
    panel.style.display='block';
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }
}

function closeInlineTaskReport(){
  const panel=document.getElementById('inlineTaskReport');
  if(panel)panel.style.display='none';
}function closeTaskReportModal(){
  document.getElementById('taskReportModal').style.display='none';
}

async function submitTaskReport(){
  const {entryId,date,taskId}=_taskReportContext;
  const taskDef=taskDefs.find(t=>t.id===taskId)||{summaryFields:[]};
  const fields=(taskDef.summaryFields||[]);

  const report={
    date,instructorName:currentUserName,taskId,taskLabel:taskDef.label||taskId,
    entryId,submittedAt:Date.now(),submittedBy:currentUserName
  };

  fields.forEach(f=>{
    const el=document.getElementById('trField_'+f.type);
    if(el&&el.value!==''){
      report[f.type]=Number(el.value);
      report[f.type+'Label']=f.label;
    }
  });
  // Always save challenges and notes
  const chEl=document.getElementById('trField_challenges');
  const ntEl=document.getElementById('trField_notes');
  if(chEl)report.challenges=chEl.value.trim();
  if(ntEl)report.notes=ntEl.value.trim();

  // Save to cache
  const reportKey=`${date}__${currentUserName}__${entryId}`;
  window._taskReportsCache[reportKey]=report;

  // Fix #105 (Part A): this function had NO localStorage fallback at all -- in demo
  // mode it would only have written to the in-memory cache (lost on reload) unless it
  // fell through to the real Firebase write below. Persist to the same demo-readable
  // localStorage key loadTaskReportsForDate()/submitUnifiedReport() use.
  if(_isDemoMode()){
    try{
      const lsKey='taskReports_'+date;
      const existing=JSON.parse(localStorage.getItem(lsKey)||'{}');
      existing[reportKey]=report;
      localStorage.setItem(lsKey,JSON.stringify(existing));
    }catch(e){}
  }

  // Save to Firebase
  if(window._fbDb&&!_isDemoMode()){
    try{
      const safeInstr=currentUserName.replace(/[.#$[\]/]/g,'_');
      const safeKey=`${safeInstr}__${entryId}`;
      await _fbSet(_fbRef(_db,`taskReports/${date}/${safeKey}`),report);
    }catch(e){console.warn('taskReport save:',e);}
  }
  // Save to localStorage as backup
  try{
    const lsKey='taskReports_'+date;
    const existing=JSON.parse(localStorage.getItem(lsKey)||'{}');
    existing[reportKey]=report;
    localStorage.setItem(lsKey,JSON.stringify(existing));
  }catch(e){}

  closeInlineTaskReport();
  showToast('✅ הדיווח נשמר בהצלחה!','success');
  renderTodayTasks();
}

// Load task reports for a date
async function loadTaskReportsForDate(date){
  // From localStorage — build full date__key format
  try{
    const raw=localStorage.getItem('taskReports_'+date);
    if(raw){
      const obj=JSON.parse(raw);
      Object.entries(obj).forEach(([k,v])=>{
        // 2026-08-19: תיקון באג — טפסי "סיכום יום" (unified_daily) נשמרים עם מפתח
        // שכבר כולל את התאריך במלואו (reportKey=`${date}__${instructor}__unified`),
        // אז הוספת עוד ${date}__ לפניו יצרה מפתח כפול-קידומת שלא תואם למה ש-
        // openViewUnifiedReport מחפש (ולכן "לא נמצא" בכל טעינה מחדש של הדף).
        const key=(v&&v.type==='unified_daily')?`${date}__${v.instructorName}__unified`:`${date}__${k}`;
        window._taskReportsCache[key]=v;
      });
    }
  }catch(e){}
  // From Firebase
  // Fix #105 (Part A): must not merge real taskReports into the demo cache -- same
  // isolation rule as everywhere else in this pass.
  if(_isDemoMode()||!window._fbDb)return;
  try{
    const snap=await _fbGet(_fbRef(_db,'taskReports/'+date));
    const val=snap.exists()?snap.val():{};
    // 2026-08-30, לפי בקשת לביא: Firebase הוא מקור האמת לתאריך הזה ברגע
    // שיש חיבור — קודם המפתחות מ-Firebase נכתבים (כמו קודם), ואז כל מפתח
    // ששייך לתאריך הזה ב-cache/localStorage ש-Firebase כבר לא מכיר בו
    // (למשל דוח שמנהל מחק ממכשיר אחר) נמחק גם מכאן. בלי זה, דוח שנמחק
    // נשאר "תקוע" לנצח ב-localStorage של מכשיר אחר, וחסם הגשה חוזרת
    // באמת אמורה להיות מותרת (בדיוק המקרה שגרם ל"הדוח עדיין קיים" אצל מדריך
    // אחרי שהמנהל כבר מחק אותו).
    const validKeys=new Set();
    const cleanLocal={};
    Object.entries(val).forEach(([k,v])=>{
      const rk=(v&&v.type==='unified_daily')?`${v.date}__${v.instructorName}__unified`:`${v.date}__${v.instructorName}__${v.entryId}`;
      window._taskReportsCache[rk]=v;
      validKeys.add(rk);
      cleanLocal[rk]=v; // localStorage key format must match reportKey (${date}__{name}__unified), not Firebase's safeKey
    });
    Object.keys(window._taskReportsCache).forEach(k=>{
      if(k.startsWith(date+'__')&&!validKeys.has(k))delete window._taskReportsCache[k];
    });
    try{ localStorage.setItem('taskReports_'+date, JSON.stringify(cleanLocal)); }catch(e){}
  }catch(e){console.warn('loadTaskReports:',e);}
}

// Load monthly task reports for dashboard
async function loadMonthTaskReports(year,month){
  const result={};
  const daysInMonth=new Date(year,month+1,0).getDate();
  const tasks=[];
  for(let d=1;d<=daysInMonth;d++){
    const dateStr=`${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    tasks.push((async()=>{
      // Always read localStorage (includes demo data)
      try{
        const raw=localStorage.getItem('taskReports_'+dateStr);
        if(raw){
          const obj=JSON.parse(raw);
          Object.entries(obj).forEach(([k,v])=>{
            const rk=(v&&v.type==='unified_daily')?`${v.date||dateStr}__${v.instructorName||''}__unified`:`${v.date||dateStr}__${v.instructorName||''}__${v.entryId||k}`;
            result[rk]=v;
          });
        }
      }catch(e){}
      // Also Firebase if not in demo mode
      if(_isDemoMode()||!window._fbDb)return;
      try{
        const snap=await _fbGet(_fbRef(_db,'taskReports/'+dateStr));
        if(snap.exists()){
          Object.entries(snap.val()).forEach(([k,v])=>{
            const rk=(v&&v.type==='unified_daily')?`${v.date}__${v.instructorName}__unified`:`${v.date}__${v.instructorName}__${v.entryId}`;
            result[rk]=v;
          });
        }
      }catch(e){}
    })());
  }
  await Promise.all(tasks);
  return result;
}

// 2026-08-19: גרסה כללית — טווח תאריכים חופשי, אותו מנגנון בדיוק
async function loadDateRangeTaskReports(startStr,endStr){
  const result={};
  const tasks=[];
  const d=new Date(startStr+'T12:00:00');
  const end=new Date(endStr+'T12:00:00');
  while(d<=end){
    const dateStr=_localDateStr(d);
    tasks.push((async()=>{
      try{
        const raw=localStorage.getItem('taskReports_'+dateStr);
        if(raw){
          const obj=JSON.parse(raw);
          Object.entries(obj).forEach(([k,v])=>{
            const rk=(v&&v.type==='unified_daily')?`${v.date||dateStr}__${v.instructorName||''}__unified`:`${v.date||dateStr}__${v.instructorName||''}__${v.entryId||k}`;
            result[rk]=v;
          });
        }
      }catch(e){}
      if(_isDemoMode()||!window._fbDb)return;
      try{
        const snap=await _fbGet(_fbRef(_db,'taskReports/'+dateStr));
        if(snap.exists()){
          Object.entries(snap.val()).forEach(([k,v])=>{
            const rk=(v&&v.type==='unified_daily')?`${v.date}__${v.instructorName}__unified`:`${v.date}__${v.instructorName}__${v.entryId}`;
            result[rk]=v;
          });
        }
      }catch(e){}
    })());
    d.setDate(d.getDate()+1);
  }
  await Promise.all(tasks);
  return result;
}

// Hook renderTodayTasks into renderInstrView
/* renderInstrView merged */
// Hook into date changes
/* changeDate merged */


// ══════════════════════════════════════════════════════════════════════
// MONTHLY DASHBOARD — task reports integration
// ══════════════════════════════════════════════════════════════════════

// Hook into loadMonthlyDash to also load task reports and add columns
/* loadMonthlyDash merged */
let _monthTaskStatsCache={};
async function enhanceMonthlyDashWithTasks(){
  // 2026-09-15, דיון #227: תמיכה בטווח מותאם — loadDateRangeTaskReports במקום
  // loadMonthTaskReports (אותה תוצאה בדיוק לחודש רגיל, פשוט טווח כללי).
  const _period=_dashPeriodStrs();
  const taskReports=await loadDateRangeTaskReports(_period.start,_period.end);

  // Aggregate per instructor per task type
  const instrTaskStats={}; // name → taskId → {quantity:0, duration:0, count:0, activeDays:Set}
  Object.values(taskReports).forEach(r=>{
    // 2026-09-15, לפי דיווח לביא (עמודת "משימות"/"undefined" בטאב "משימות"):
    // דוחות "סיכום יום" עצמם (unified_daily) אין להם taskId אמיתי — כלל לא
    // דוחות-משימה, אלא רשומת היום הכללית (שעות הדרכה קלה/עיכובים/משוב, כבר
    // מטופלת בטבלה הראשית). בלי הסינון הזה הם נכנסו כ-"משימה" עם המחרוזת
    // "undefined" (מפתח אובייקט של taskId חסר) וכמות/משך ריקים לגמרי.
    if(!r||!r.taskId||r.type==='unified_daily')return;
    if(!instrTaskStats[r.instructorName])instrTaskStats[r.instructorName]={};
    const ts=instrTaskStats[r.instructorName];
    if(!ts[r.taskId])ts[r.taskId]={count:0,quantity:0,duration:0,taskLabel:r.taskLabel||r.taskId,activeDays:new Set()};
    ts[r.taskId].count++;
    if(r.quantity)ts[r.taskId].quantity+=r.quantity;
    if(r.duration)ts[r.taskId].duration+=r.duration;
    // 2026-09-15, דיון #227: יום נספר למכנה הממוצע רק אם דווחה בו כמות בפועל.
    if(r.quantity>0&&r.date)ts[r.taskId].activeDays.add(r.date);
  });

  // Update instructor table - add task columns
  const tbody=document.getElementById('monthlyInstrBody');
  if(!tbody)return;
  const rows=tbody.querySelectorAll('tr');
  rows.forEach(row=>{
    const nameCell=row.cells[0];
    if(!nameCell)return;
    const name=nameCell.textContent.trim();
    const ts=instrTaskStats[name]; // may be undefined — instructor has no other-task reports this period
    // Remove old task cells if any (8 עמודות בסיס — כולל "ממוצע/יום" מ-דיון #227)
    while(row.cells.length>8)row.deleteCell(8);
    // 2026-09-15: תמיד מוסיפים תא תשיעי (גם ריק) — כדי שכל השורות יישארו
    // מיושרות עם הכותרת; בעבר שורה בלי ts דילגה על התא לגמרי (חוסר-יישור).
    const summary=ts?Object.values(ts).map(t=>{
      const parts=[];
      if(t.quantity)parts.push(`${t.quantity} ${t.taskLabel}`);
      if(t.duration)parts.push(`${Math.round(t.duration/60*10)/10}ש'`);
      return parts.join('/');
    }).join(' | '):'';
    const td=document.createElement('td');
    td.style.cssText='font-size:11px;color:#555;';
    td.textContent=summary||'—';
    row.appendChild(td);
  });

  // Add header if not exists
  const thead=document.querySelector('#monthlyInstrTable thead tr');
  if(thead&&thead.cells.length===8){
    const th=document.createElement('th');
    th.textContent='משימות';
    thead.appendChild(th);
  }

  // Cache and render tasks tab
  _monthTaskStatsCache=instrTaskStats;

  // 2026-09-15, דיון #234 (תוקן לפי לביא — הטאב הפך ריק לגמרי כשאין דוחות
  // מוגשים, למרות ששיבוצים בלוח הזמנים בהחלט קיימים): הטאב חייב לשקף גם
  // שיבוץ, לא רק דיווח בפועל — בדיוק כמו שהפונקציה הישנה renderTasksTab()
  // עשתה (הושבתה ב-#228 בטעות — חשבנו שהיא מיושנת/מיותרת, אבל היא דווקא
  // הכילה את שילוב שיבוץ+דיווח החסר כאן). כאן — אותה לוגיקה, טווח-מותאם.
  const schedByTask={};
  try{
    const allSched=JSON.parse(localStorage.getItem('v100_sched_all')||'{}');
    Object.entries(allSched).forEach(([date,entries])=>{
      if(date<_period.start||date>_period.end)return;
      (entries||[]).forEach(e=>{
        if(!e.task||!e.name)return;
        const tDef=taskDefs.find(t=>t.id===e.task);
        if(tDef&&tDef.isTrip)return;
        if(!schedByTask[e.task])schedByTask[e.task]={};
        if(!schedByTask[e.task][e.name])schedByTask[e.task][e.name]={days:0,minutes:0};
        schedByTask[e.task][e.name].days++;
        try{
          const sh=e.startTime||'',en=e.endTime||'';
          if(sh&&en)schedByTask[e.task][e.name].minutes+=Math.max(0,timeToMin(en)-timeToMin(sh));
        }catch(ex){}
      });
    });
  }catch(e){}

  _renderTasksTabFromStats(instrTaskStats,schedByTask); // renders inline in main view
}

function _renderTasksTabFromStats(instrTaskStats,schedByTask){
  let taskTab=document.getElementById('dashTabTasks');
  if(!taskTab)return;
  schedByTask=schedByTask||{};

  // 2026-09-15, דיון #234: איחוד שמות מדריכים משני המקורות — שיבוץ בלוח
  // הזמנים (schedByTask) ודיווח בפועל (instrTaskStats). משימה מוצגת אם יש לה
  // שיבוץ ו/או דיווח בתקופה — לא רק דיווח, כמו קודם.
  const allTaskIds=taskDefs.filter(t=>!t.isTrip&&t.requiresSummary).map(t=>t.id);
  const allTaskIdsWithData=[...new Set([
    ...allTaskIds,
    ...Object.keys(schedByTask),
    ...Object.values(instrTaskStats).flatMap(ts=>Object.keys(ts))
  ])];

  const hasAnyData=Object.keys(schedByTask).length>0||Object.keys(instrTaskStats).length>0;
  if(!hasAnyData){
    taskTab.innerHTML='<div style="color:#aaa;text-align:center;padding:20px;font-size:13px;">אין שיבוצים או דוחות למשימות (מלבד קורס מעשי) בתקופה זו</div>';
    return;
  }

  // Build a section per task type
  const sections=allTaskIdsWithData.map(taskId=>{
    const tDef=taskDefs.find(t=>t.id===taskId)||{id:taskId,label:taskId,icon:'📋',driverFields:false};
    const sd=schedByTask[taskId]||{};

    // מדריך נכלל אם הוא משובץ למשימה הזו ו/או דיווח עליה בתקופה
    const instrNames=[...new Set([
      ...Object.keys(sd),
      ...Object.entries(instrTaskStats).filter(([,ts])=>ts[taskId]).map(([name])=>name)
    ])].sort();
    if(!instrNames.length)return'';

    let totalQty=0,totalDur=0,totDays=0,totMins=0;
    const allNotes=[];

    const instrRows=instrNames.map(name=>{
      const t=(instrTaskStats[name]||{})[taskId]||null;
      const sv=sd[name]||{days:0,minutes:0};
      totDays+=sv.days;totMins+=sv.minutes;
      if(t){
        totalQty+=t.quantity||0;totalDur+=t.duration||0;
        if(t.notes&&t.notes.length)t.notes.forEach(n=>{if(n.trim())allNotes.push({instr:name,note:n});});
      }

      const driversList=t&&t.drivers&&t.drivers.length
        ?'<div style="font-size:10px;color:#8e44ad;margin-top:2px;">👤 '+t.drivers.map(_esc).join(', ')+'</div>':'';
      const noteBadge=t&&t.notes&&t.notes.length
        ?'<span title="'+_esc(t.notes.join(' | '))+'" style="font-size:10px;color:#e67e22;cursor:help;margin-right:4px;">💬'+t.notes.length+'</span>':'';
      // 2026-09-15, דיון #227: ממוצע = כמות ÷ ימים עם כמות>0 בדיווח (t.activeDays).
      const _tActiveN=t&&t.activeDays?t.activeDays.size:0;
      const tAvg=_tActiveN?(t.quantity/_tActiveN):null;
      const reportCell=t
        ?`<b style="color:var(--primary);">${t.quantity||'—'}</b>${t.duration?' / '+(Math.round(t.duration/60*10)/10)+"ש'":''}`
        :'<span style="color:#ccc;">טרם דווח</span>';
      return`<tr style="border-bottom:1px solid #f5f5f5;">
        <td style="padding:7px 10px;font-weight:bold;font-size:13px;">${_esc(name)}</td>
        <td style="padding:7px 10px;text-align:center;color:#555;">${sv.days||'—'}</td>
        <td style="padding:7px 10px;text-align:center;color:#888;">${sv.minutes?(sv.minutes/60).toFixed(1)+" שע'":'—'}</td>
        <td style="padding:7px 10px;text-align:center;font-size:12px;">${reportCell}</td>
        <td style="padding:7px 10px;text-align:center;color:${tAvg===null?'#aaa':'#3B6D11'};font-weight:bold;" title="${_tActiveN} ימי דיווח בפועל">${tAvg===null?'—':tAvg.toFixed(1)}</td>
        <td style="padding:7px 10px;font-size:11px;">${noteBadge}${driversList}</td>
      </tr>`;
    });

    if(!instrRows.length)return'';

    const hrs=(totalDur/60).toFixed(1);
    const notesHtml=allNotes.length
      ?`<div style="margin-top:10px;border-top:1px solid #eee;padding-top:10px;">
          <div style="font-size:11px;font-weight:bold;color:#888;margin-bottom:6px;">💬 הערות בתקופה</div>
          ${allNotes.map(n=>`<div style="background:#fff8f0;border-radius:6px;padding:6px 10px;margin-bottom:4px;font-size:12px;border-right:3px solid #f39c12;">
            <b>${_esc(n.instr)}:</b> ${_esc(n.note)}
          </div>`).join('')}
        </div>`:'';

    const driversHeader=tDef.driverFields?`<th style="padding:7px 10px;font-size:11px;text-align:right;color:#555;border-bottom:2px solid #dde;">נהגים / הערות</th>`:'<th></th>';
    const qtyLabel=tDef.summaryFields&&tDef.summaryFields[0]?tDef.summaryFields[0].label:'כמות';
    const durLabel=tDef.summaryFields&&tDef.summaryFields[1]?tDef.summaryFields[1].label:'משך';

    return`<div style="margin-bottom:20px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;flex-wrap:wrap;gap:6px;">
        <div style="font-size:15px;font-weight:bold;color:var(--primary);">${_esc(tDef.icon||'📋')} ${_esc(tDef.label)}</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <span style="background:#f0f0f0;color:#555;border-radius:20px;padding:3px 12px;font-size:12px;">${totDays} ימים משובצים</span>
          <span style="background:#eaf4fb;color:var(--primary);border-radius:20px;padding:3px 12px;font-size:12px;font-weight:bold;">${totalQty} ${qtyLabel} דווחו</span>
          ${allNotes.length?`<span style="background:#fff3e0;color:#e67e22;border-radius:20px;padding:3px 12px;font-size:12px;">💬 ${allNotes.length} הערות</span>`:''}
        </div>
      </div>
      <table style="width:100%;border-collapse:collapse;background:white;border-radius:10px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.06);">
        <thead><tr style="background:#f0f4f8;">
          <th style="padding:7px 10px;font-size:11px;text-align:right;color:#555;border-bottom:2px solid #dde;">מדריך</th>
          <th style="padding:7px 10px;font-size:11px;text-align:center;color:#555;border-bottom:2px solid #dde;">ימים משובצים</th>
          <th style="padding:7px 10px;font-size:11px;text-align:center;color:#555;border-bottom:2px solid #dde;">שעות משובצות</th>
          <th style="padding:7px 10px;font-size:11px;text-align:center;color:#555;border-bottom:2px solid #dde;">דיווח (${qtyLabel}${durLabel?'/'+durLabel:''})</th>
          <th style="padding:7px 10px;font-size:11px;text-align:center;color:#555;border-bottom:2px solid #dde;" title="${qtyLabel} ÷ ימים עם דיווח בפועל">ממוצע/יום</th>
          ${driversHeader}
        </tr></thead>
        <tbody>${instrRows.join('')}</tbody>
      </table>
      ${notesHtml}
    </div>`;
  }).filter(Boolean).join('');

  taskTab.innerHTML=sections||'<div style="color:#aaa;text-align:center;padding:20px;">אין נתונים להצגה</div>';
}

// Register tasks tab in switchDashTab
/* switchDashTab merged */


// ══ Manager date navigation for trip journal ══
function changeManagerDate(delta){
  const d=new Date(currentDate+'T12:00:00');
  d.setDate(d.getDate()+delta);
  currentDate=_localDateStr(d);
  // Update logDateLabel
  const lbl=document.getElementById('logDateLabel');
  if(lbl){
    const dd=new Date(currentDate+'T12:00:00');
    lbl.textContent=dd.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'long'});
  }
  loadFromStorage().then(()=>{renderLog();renderCalendar();}).catch(()=>{renderLog();renderCalendar();});
}



// Safety: normalize taskDefs to always have explicit isTrip boolean
// Runs after loadSettings to fix any Firebase entries missing isTrip
function normalizeTaskDefs(){
  taskDefs=taskDefs.map(t=>({
    ...t,
    isTrip: t.isTrip===true, // coerce to strict boolean (undefined/null → false)
    requiresSummary: t.requiresSummary===true,
    summaryFields: Array.isArray(t.summaryFields)?t.summaryFields:[],
    durationHours: t.durationHours||null, // null = use shift times; number = override hours
    mentorHidden: t.mentorHidden===true,  // true = hide from mentor view
  }));
}


// Helper: build trip status button HTML
function _mkTripBtn(type,idx){
  if(type==='yatzati') return '<button onclick="_trySetOnTrip('+idx+')" style="margin-left:6px;padding:3px 9px;background:#27ae60;color:white;border:none;border-radius:5px;cursor:pointer;font-size:11px;font-weight:bold;">✅ יצאתי</button>';
  if(type==='chazarti') return '<button onclick="_doChazarti('+idx+')" style="margin-left:3px;padding:3px 9px;background:#e74c3c;color:white;border:none;border-radius:5px;cursor:pointer;font-size:11px;font-weight:bold;">🏁 חזרתי</button>';
  return '';
}
function _doChazarti(idx){
  setMyStatus('returned',idx);
  const key=currentUserName.replace(/[.#$[\]/]/g,'_');
  if(!instrStatuses)window.instrStatuses={};
  instrStatuses[key]={name:currentUserName,status:'returned',tripIdx:idx,time:toHHMM(new Date().getHours()*60+new Date().getMinutes())};
  showToast('🏁 חזרה מהנסיעה סומנה','success');
  setTimeout(renderInstrTripJournal,200);
}



// Retroactive trip confirmation — marks as both departed and returned
function _confirmTripRetro(tripIdx){
  // 2026-09-06, לפי בקשת לביא: "מקפץ בין 'אשר נסיעה' לבוצע ובחזרה". שורש הבאג —
  // setMyStatus() כתב ל-Firebase סטטוס בלי שדה confirmedTrips בכלל; ההוספה של
  // confirmedTrips הייתה אחרי זה, מקומית-בלבד (לא נשלחה ל-Firebase). ה-listener
  // החי על statusPath (startInstrSync) מחליף לגמרי את instrStatuses בכל עדכון —
  // כולל ה"הד" מהכתיבה העצמית של setMyStatus — ומוחק את confirmedTrips המקומי
  // עוד לפני שהתצוגה הספיקה להתייצב. תוקן: כתיבה אחת מאוחדת (כולל confirmedTrips
  // מההתחלה) במקום שתי כתיבות נפרדות, כדי שלא יהיה חלון-זמן עם מצב חלקי.
  const myTrips=trips.filter(t=>t.name===currentUserName);
  const trip=myTrips[tripIdx];
  if(!trip){showToast('נסיעה לא נמצאה','warning');return;}
  const key=currentUserName.replace(/[.#$[\]/]/g,'_');
  const prevConfirmed=(instrStatuses[key]&&instrStatuses[key].confirmedTrips)||{};
  const statusObj={name:currentUserName,status:'returned',time:toHHMM(new Date().getHours()*60+new Date().getMinutes()),tripIdx,confirmedTrips:{...prevConfirmed,[tripIdx]:true}};
  if(!instrStatuses)instrStatuses={};
  instrStatuses[key]=statusObj;
  if(_isDemoMode()||!window._fbDb){
    try{
      const dateKey='instrStatus_'+currentDate;
      const existing=JSON.parse(localStorage.getItem(dateKey)||'{}');
      existing[key]=statusObj;
      localStorage.setItem(dateKey,JSON.stringify(existing));
    }catch(e){}
  } else {
    try{_fbSet(_fbRef(_db,statusPath()+'/'+key),statusObj);}catch(e){console.warn('_confirmTripRetro:',e);}
  }
  showToast('✅ נסיעה אושרה רטרואקטיבית','success');
  setTimeout(renderInstrTripJournal,200);
}

// Manager confirms trip retroactively on behalf of instructor
async function _mgrConfirmTrip(tripId,instrName){
  if(!confirm('לאשר נסיעה זו עבור '+instrName+'?'))return;
  const myTrips=trips.filter(t=>t.name===instrName);
  const tripIdx=myTrips.findIndex(t=>t.id===tripId);
  if(tripIdx<0){showToast('נסיעה לא נמצאה','warning');return;}
  const key=instrName.replace(/[.#$[\]/]/g,'_');
  const prevConfirmed=(instrStatuses&&instrStatuses[key]&&instrStatuses[key].confirmedTrips)||{};
  const statusObj={name:instrName,status:'returned',tripIdx,time:toHHMM(new Date().getHours()*60+new Date().getMinutes()),confirmedTrips:{...prevConfirmed,[tripIdx]:true}};
  if(!instrStatuses)instrStatuses={};
  instrStatuses[key]=statusObj;
  if(_isDemoMode()||!window._fbDb){
    try{
      const dateKey='instrStatus_'+currentDate;
      const existing=JSON.parse(localStorage.getItem(dateKey)||'{}');
      existing[key]=statusObj;
      localStorage.setItem(dateKey,JSON.stringify(existing));
    }catch(e){}
    showToast('✅ נסיעה אושרה','success');
    renderLog();
    return;
  }
  try{
    const statusPath_mgr=dbPath().replace('trips/','status/');
    _fbSet(_fbRef(_db,statusPath_mgr+'/'+key),statusObj);
    showToast('✅ נסיעה אושרה','success');
  }catch(e){showToast('שגיאה','warning');}
}


// ══════════════════════════════════════════════════════
// DAY SUMMARY — ביצוע מול תכנון
// ══════════════════════════════════════════════════════

let _daySummaryDate=null; // null = use currentDate
let _daySummaryOpen=false;

function toggleDaySummary(){
  _daySummaryOpen=!_daySummaryOpen;
  const panel=document.getElementById('daySummaryPanel');
  const btn=document.getElementById('daySummaryToggleBtn');
  if(panel)panel.style.display=_daySummaryOpen?'block':'none';
  if(btn)btn.textContent=_daySummaryOpen?'📊 סיכום יום ▲':'📊 סיכום יום ▼';
  if(_daySummaryOpen)renderDaySummary();
}

function _getDaySummaryDate(){
  if (_daySummaryDate) return _daySummaryDate;
  // Fix (2026-08-23, per Lavi): מטרת הפאנל הזה היא להראות למנהל את סטטוס
  // הביצוע של היום הקודם שכבר הסתיים — לא של היום הנוכחי שעדיין באמצע.
  // ברירת המחדל היא אתמול; לחיצה על ‹/› או בורר התאריך משנה את זה כרגיל
  // (ברגע ש-_daySummaryDate נקבע במפורש, ה-fallback הזה לא חוזר לפעול).
  const base = currentDate || _localDateStr(new Date());
  const d = new Date(base + 'T12:00:00');
  d.setDate(d.getDate() - 1);
  return _localDateStr(d);
}

function changeDaySummaryDate(delta){
  const d=new Date(_getDaySummaryDate()+'T12:00:00');
  d.setDate(d.getDate()+delta);
  _daySummaryDate=_localDateStr(d);
  const picker=document.getElementById('daySummaryDatePicker');
  if(picker)picker.value=_daySummaryDate;
  renderDaySummary();
}

function setDaySummaryDate(val){
  _daySummaryDate=val;
  renderDaySummary();
}

// 2026-08-19: חולצה מ-renderDaySummary כדי שגם הדוח היומי המאוחד החדש (openDailyReportPreview)
// ישתמש באותה טעינה בדיוק — מקור אמת יחיד, לא שני מימושים שעלולים לסטות זה מזה.
async function _loadDaySummaryDataForDate(dateStr){
  let dayTrips=[];
  if(dateStr===currentDate){
    dayTrips=[...trips];
  } else if(_isDemoMode()){
    try{const raw=localStorage.getItem('trips_'+dateStr);if(raw)dayTrips=Object.values(JSON.parse(raw)).map(t=>{try{return parseTrip(t);}catch(e){return t;}});}catch(e){}
  } else if(window._fbDb){
    try{
      const snap=await _fbGet(_fbRef(_db,'trips/'+dateStr));
      dayTrips=snap.exists()?Object.values(snap.val()).map(parseTrip):[];
    }catch(e){
      console.warn('[V100] _loadDaySummaryDataForDate trips load failed:',e);
      return {dayTrips:[],dayStatuses:{},dayEntries:[],error:'trips'};
    }
  }

  await loadTaskReportsForDate(dateStr);

  let dayStatuses={};
  if(dateStr===currentDate){
    dayStatuses={...instrStatuses};
  } else if(_isDemoMode()){
    try{const raw=localStorage.getItem('instrStatus_'+dateStr);if(raw)dayStatuses=JSON.parse(raw);}catch(e){}
  } else if(window._fbDb){
    try{
      const snap=await _fbGet(_fbRef(_db,'instrStatus/'+dateStr));
      dayStatuses=snap.exists()?snap.val():{};
    }catch(e){
      console.warn('[V100] _loadDaySummaryDataForDate instrStatus load failed:',e);
      dayStatuses={};
    }
  }

  // #200, לפי בקשת לביא: כאן זו הייתה קריאה גולמית ל-schedData[dateStr] בלי שום
  // סינון — בניגוד ללוח השיבוצים (renderCalendar) שמסנן status==='rejected' כבר
  // ולהתרעת "טפסי סיכום יום חסרים" (_wasAssignedToAnyTaskOnDate) שמחמירה עוד
  // יותר (רק approved/pending). התוצאה: מדריך שהוסר משיבוץ (סטטוס הפך rejected,
  // למשל בעקבות שינוי/שיבוץ מחדש) נעלם כראוי מהלוח ומההתרעה — אבל המשיך
  // להופיע כאן בטבלת "סיכום יום" כאילו עדיין משובץ, ולכן גם כ"חסר" בטופס.
  // תוקן: אותו קריטריון בדיוק כמו _wasAssignedToAnyTaskOnDate, לעקביות מלאה.
  const dayEntries=(schedData[dateStr]||[]).filter(e=>e.status==='approved'||e.status==='pending');
  return {dayTrips,dayStatuses,dayEntries,error:null};
}

// בונה את שורות ה-<tr> של טבלת סיכום היום. interactive=true מוסיף onclick לצפייה
// בדוח המלא (מתאים לווידג'ט החי בלבד — לא לחלון תצוגה מקדים/הדפסה נפרד).
function _buildDaySummaryRowsHtml(dateStr,dayTrips,dayStatuses,dayEntries,interactive){
  const buildRow=(e)=>{
    const tDef=taskDefs.find(t=>t.id===e.task)||{label:e.task||'?',icon:'📋',isTrip:false,requiresSummary:false,summaryFields:[]};
    const sh=SHIFT_HOURS[e.shift]||{s:e.startTime||'',e:e.endTime||''};
    const timeStr=e.shift==='custom'?`${e.startTime||''}–${e.endTime||''}`:`${sh.s}–${sh.e}`;

    let plannedCell='';
    let executedCell='';
    let statusCell='';

    if(tDef.isTrip){
      // Trip task — include ALL trips (confirmed + planned)
      const myTrips=dayTrips.filter(t=>t.name===e.name);
      const totalTrips=myTrips.length;
      const confirmedByTimeline=myTrips.filter(t=>t.timeline&&t.timeline.length>0).length;
      const plannedOnly=totalTrips-confirmedByTimeline;
      const instrKey=(e.name||'').replace(/[.#$[\]/]/g,'_');
      const instrSt=dayStatuses[instrKey]||{};
      const confirmedCount=confirmedByTimeline>0?confirmedByTimeline:(instrSt.status==='returned'?totalTrips:0);

      // Planned cell: show total with breakdown + shift hours (fix: hours were computed
      // above (timeStr) but never shown here — only for non-trip tasks below).
      plannedCell=`<span style="font-size:12px;">${totalTrips} נסיעות</span><br><span style="font-size:11px;color:#888;">משמרת ${timeStr}</span>`;

      // Trip sub-line (secondary info)
      let _tripLine='';
      if(confirmedCount>0){
        _tripLine=`<small style="color:#27ae60;display:block;font-size:11px;">✅ ${confirmedCount} נסיעות אושרו${plannedOnly>0?` | 📋 ${plannedOnly} מתוכנן`:''}</small>`;
      } else if(plannedOnly>0){
        _tripLine=`<small style="color:#e67e22;display:block;font-size:11px;">📋 ${plannedOnly} נסיעות מתוכננות</small>`;
      } else if(totalTrips>0){
        _tripLine=`<small style="color:#e74c3c;display:block;font-size:11px;">❌ לא אושרו</small>`;
      }
      // Primary: unified report summary
      const _uKeyTrip=`${dateStr}__${e.name}__unified`;
      const _uRptTrip=(window._taskReportsCache&&window._taskReportsCache[_uKeyTrip])||null;
      if(_uRptTrip){
        const _parts=[];
        // Fix #102: lightHours is the "how many hours were instruction" figure (per
        // #100/#101) -- summing it with sinerioHours (the total shift) double-counts,
        // and produced impossible-looking totals like "17 שעות הדרכה" for an 8h shift.
        if(_uRptTrip.lightHours>0) _parts.push(`<span>${_uRptTrip.lightHours} שעות הדרכה קלה</span>`);
        if(_uRptTrip.notes) _parts.push(`<span>קיים הערות</span>`);
        if(_uRptTrip.feedbackCount>0) _parts.push(`<span>${_uRptTrip.feedbackCount} משובים מולאו</span>`);
        const _summary=_parts.length
          ? `<span style="font-size:12px;color:#2c3e50;display:flex;flex-direction:column;gap:1px;">${_parts.join('')}${_tripLine}</span>`
          : `<span style="font-size:12px;color:#27ae60;">✅ בוצע${_tripLine?'<br>':''}</span>${_tripLine}`;
        executedCell=_summary;
      } else {
        executedCell=`<span style="font-size:12px;color:#aaa;">טרם דווח</span>${_tripLine?`<br>${_tripLine}`:''}`;
      }
    } else {
      // Regular task — summary from unified report if available
      plannedCell=`<span style="font-size:12px;">משמרת ${timeStr}</span>`;
      const _uKey=`${dateStr}__${e.name}__unified`;
      const _uRpt=(window._taskReportsCache&&window._taskReportsCache[_uKey])||null;
      if(_uRpt){
        const _parts=[];
        // Fix #102: same correction as the trip branch above -- lightHours alone, not
        // summed with sinerioHours (the shift total).
        if(_uRpt.lightHours>0) _parts.push(`<span>${_uRpt.lightHours} שעות הדרכה קלה</span>`);
        if(_uRpt.notes) _parts.push(`<span>קיים הערות</span>`);
        if(_uRpt.feedbackCount>0) _parts.push(`<span>${_uRpt.feedbackCount} משובים מולאו</span>`);
        executedCell=_parts.length
          ? `<span style="font-size:12px;color:#2c3e50;display:flex;flex-direction:column;gap:2px;">${_parts.join('')}</span>`
          : `<span style="font-size:12px;color:#27ae60;">✅ בוצע</span>`;
      } else {
        executedCell='<span style="font-size:12px;color:#aaa;">טרם דווח</span>';
      }
      statusCell='<span style="background:#eaf5e8;color:#27ae60;font-size:11px;padding:2px 8px;border-radius:10px;font-weight:bold;">הושלם</span>';
    }

    // סטטוס סיכום יום — בודק טופס unified לכל מדריך, מחליף statusCell
    // 2026-08-31→31 תיקון: הניסיון הקודם הסתמך על tDef.requiresSummary, אבל השדה
    // הזה לא באמת מוגדר true על אף סוג משימה אמיתי (קורס מעשי/קו/וכו') — כתוצאה
    // מזה הכל הפך "לא נדרש", כולל דיווחים אמיתיים שכן קיימים. הקריטריון הנכון,
    // כמו בהתרעה "🚨 לא מילא סיכום יום" שכבר עבדה נכון (_wasAssignedToAnyTaskOnDate/
    // _isVacationShiftKey) — לא נדרש רק כשהמשמרת עצמה מסוג "חופש".
    const _unifiedKey=`${dateStr}__${e.name}__unified`;
    const _unifiedReport=(window._taskReportsCache&&window._taskReportsCache[_unifiedKey])||null;
    if(typeof _isVacationShiftKey==='function' && _isVacationShiftKey(e.shift)){
      statusCell='<span style="background:#f0f0f0;color:#888;font-size:11px;padding:3px 10px;border-radius:10px;font-weight:bold;">— לא נדרש</span>';
    } else if(_unifiedReport){
      statusCell='<span style="background:#eaf5e8;color:#27ae60;font-size:11px;padding:3px 10px;border-radius:10px;font-weight:bold;">✅ קיים</span>';
    } else {
      statusCell='<span style="background:#fdecea;color:#e74c3c;font-size:11px;padding:3px 10px;border-radius:10px;font-weight:bold;">❌ חסר</span>';
    }

    const noteTag=e.note?`<span title="${e.note}" style="font-size:11px;color:#e67e22;margin-right:4px;">💬</span>`:'';

    // Fix #98: rows with an existing unified report open a read-only view of its full content
    const safeInstrName=(e.name||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const rowAttrs=(interactive&&_unifiedReport)
      ?`onclick="openViewUnifiedReport('${dateStr}','${safeInstrName}')" style="border-bottom:1px solid #f0f0f0;cursor:pointer;" title="לחץ לצפייה בתוכן הדוח המלא"`
      :`style="border-bottom:1px solid #f0f0f0;"`;

    return`<tr ${rowAttrs}>
      <td style="padding:8px 10px;font-weight:bold;font-size:13px;white-space:nowrap;">${_esc(e.name)}</td>
      <td style="padding:8px 10px;font-size:12px;">${tDef.icon} ${_esc(tDef.label)} ${noteTag}</td>
      <td style="padding:8px 10px;">${plannedCell}</td>
      <td style="padding:8px 10px;">${executedCell}</td>
      <td style="padding:8px 10px;text-align:center;">${statusCell}</td>
    </tr>`;
  };

  // 2026-08-19: הפרדה עם כותרת בין מדריכים לחונכים — לא המשך ישיר של אותה רשימה.
  // חל גם על נתוני אמת: בכל פעם שיש שיבוץ חונך (role==='mentor'), הוא מקובץ תחת
  // כותרת "חונכים" נפרדת, לא רק בדמו.
  const sectionHeader=(label)=>`<tr><td colspan="5" style="padding:10px 10px 5px;font-size:11px;font-weight:700;color:#8e44ad;background:#faf7ff;border-top:2px solid #e8d9f5;">${label}</td></tr>`;
  const instructorEntries=dayEntries.filter(e=>e.role!=='mentor');
  const mentorEntries=dayEntries.filter(e=>e.role==='mentor');

  let html='';
  if(instructorEntries.length){
    html+=sectionHeader('👨‍🏫 מדריכים');
    html+=instructorEntries.map(buildRow).join('');
  }
  if(mentorEntries.length){
    html+=sectionHeader('🎓 חונכים');
    html+=mentorEntries.map(buildRow).join('');
  }
  return html;
}

async function renderDaySummary(){
  const dateStr=_getDaySummaryDate();
  const d=new Date(dateStr+'T12:00:00');

  // Update date label
  const lbl=document.getElementById('daySummaryDateLbl');
  if(lbl)lbl.textContent=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'long'});
  const picker=document.getElementById('daySummaryDatePicker');
  if(picker&&!picker.value)picker.value=dateStr;

  const wrap=document.getElementById('daySummaryContent');
  if(!wrap)return;
  wrap.innerHTML='<div style="color:#aaa;font-size:13px;text-align:center;padding:10px;">טוען...</div>';

  const {dayTrips,dayStatuses,dayEntries,error}=await _loadDaySummaryDataForDate(dateStr);
  if(error){
    wrap.innerHTML='<div style="color:#e74c3c;font-size:13px;text-align:center;padding:14px;">⚠️ שגיאה בטעינת נסיעות — נסה לרענן</div>';
    return;
  }
  if(!dayEntries.length){
    wrap.innerHTML='<div style="color:#aaa;font-size:13px;text-align:center;padding:14px;">אין שיבוצים לתאריך זה</div>';
    return;
  }

  const rows=_buildDaySummaryRowsHtml(dateStr,dayTrips,dayStatuses,dayEntries,true);

  wrap.innerHTML=`
    <table style="width:100%;border-collapse:collapse;background:white;border-radius:10px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.06);">
      <thead><tr style="background:#f5f0ff;">
        <th style="padding:9px 10px;font-size:12px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">מדריך</th>
        <th style="padding:9px 10px;font-size:12px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">משימה</th>
        <th style="padding:9px 10px;font-size:12px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">מתוכנן</th>
        <th style="padding:9px 10px;font-size:12px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">בוצע</th>
        <th style="padding:9px 10px;font-size:12px;text-align:center;color:#555;border-bottom:2px solid #d9c8f5;">טופס סיכום יום</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

// 2026-08-19: מחליף את 3 הכפתורים השבורים/מבלבלים בטאב דוחות ("הדפס PDF יומי" שהיה
// window.print() גולמי, "Excel תכנון יומי" שכלל רק נסיעות, "סיכום יום" שפתח בטעות
// את טופס ההגשה האישי) — דוח יומי אחד, אותה טבלת "סיכום יום" בדיוק, בחלון תצוגה
// מקדימה עם כפתורי הדפסה/CSV *בתוך* החלון (לא הורדה מיידית).
async function openDailyReportPreview(dateOverride){
  const dateStr=dateOverride||currentDate||_localDateStr(new Date());
  const d=new Date(dateStr+'T12:00:00');
  const dateLabel=d.toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'long',year:'numeric'});

  showToast('⏳ מכין דוח יומי...','info');
  const {dayTrips,dayStatuses,dayEntries,error}=await _loadDaySummaryDataForDate(dateStr);
  if(error){showToast('שגיאה בטעינת נתוני היום','warning');return;}
  if(!dayEntries.length){showToast('אין שיבוצים לתאריך זה','warning');return;}

  const rows=_buildDaySummaryRowsHtml(dateStr,dayTrips,dayStatuses,dayEntries,false);

  const totalTrips=dayTrips.length;
  const totalDelays=dayTrips.filter(t=>t.delayMin>0).length
    // 2026-08-24, לפי בקשת לביא: עיכובים שדווחו בטופס "סיכום יום" — שכבה
    // נוספת שנספרת יחד עם עיכובי הנסיעות, לא במקומם.
    + Object.entries(window._taskReportsCache||{})
        .filter(([k,v])=>k.startsWith(dateStr+'__')&&v&&v.type==='unified_daily'&&Array.isArray(v.delays))
        .reduce((s,[,v])=>s+v.delays.length,0);
  // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים).
  const totalLessonHours=dayTrips.reduce((s,t)=>s+_tripLessonStats(t).minutes, 0)/60;
  const activeCount=dayEntries.length;
  // 2026-08-31 תיקון: tDef.requiresSummary לא באמת true על משימות אמיתיות — גרם
  // לכולם להיספר "לא נדרש". הקריטריון הנכון: רק משמרת "חופש" לא נדרשת (כמו בהתרעה).
  const missingReports=dayEntries.filter(e=>{
    if(typeof _isVacationShiftKey==='function' && _isVacationShiftKey(e.shift))return false;
    const k=`${dateStr}__${e.name}__unified`;
    return !(window._taskReportsCache&&window._taskReportsCache[k]);
  }).length;

  // נתוני CSV נבנים כאן (בחלון האב) ומוטמעים כ-JSON בחלון הנפתח — לא זקוקים לספריה חיצונית
  const csvRows=dayEntries.map(e=>{
    const tDef=taskDefs.find(t=>t.id===e.task)||{label:e.task||'?'};
    const sh=SHIFT_HOURS[e.shift]||{s:e.startTime||'',e:e.endTime||''};
    const timeStr=e.shift==='custom'?`${e.startTime||''}-${e.endTime||''}`:`${sh.s}-${sh.e}`;
    const myTrips=dayTrips.filter(t=>t.name===e.name);
    const k=`${dateStr}__${e.name}__unified`;
    const rpt=(window._taskReportsCache&&window._taskReportsCache[k])||null;
    return[e.name,tDef.label,timeStr,myTrips.length,rpt?'בוצע':'טרם דווח'];
  });

  const printWin=window.open('','_blank','width=1000,height=750');
  printWin.document.write(`<!DOCTYPE html>
<html dir="rtl" lang="he">
<head><meta charset="UTF-8">
<title>דוח יומי — ${dateLabel}</title>
<style>
  body{font-family:Arial,sans-serif;direction:rtl;padding:24px;color:#333;max-width:920px;margin:0 auto;}
  h1{font-size:20px;color:#1a5276;margin-bottom:4px;}
  .sub{font-size:12px;color:#888;margin-bottom:18px;}
  .toolbar{display:flex;gap:10px;margin-bottom:20px;}
  .toolbar button{padding:8px 16px;border:none;border-radius:7px;font-size:13px;font-weight:bold;cursor:pointer;}
  .btn-print{background:#3498db;color:white;}
  .btn-csv{background:#27ae60;color:white;}
  .kpi-row{display:grid;grid-template-columns:repeat(5,1fr);gap:10px;margin-bottom:22px;}
  .kpi{background:#eaf4fd;border-radius:8px;padding:12px;text-align:center;border:1px solid #b5d4f4;}
  .kpi-n{font-size:22px;font-weight:bold;color:#1a5276;}
  .kpi-l{font-size:11px;color:#666;margin-top:2px;}
  table{width:100%;border-collapse:collapse;font-size:12px;}
  thead{background:#2c3e50;color:white;}
  th,td{padding:8px 10px;border:1px solid #dde;text-align:right;}
  tr:nth-child(even){background:#f8faff;}
  .footer{margin-top:20px;font-size:11px;color:#aaa;border-top:1px solid #eee;padding-top:8px;}
  @media print{.toolbar{display:none;}body{padding:10px;}}
</style>
</head>
<body>
  <h1>📅 דוח יומי מאוחד — ${dateLabel}</h1>
  <div class="sub">הופק ב-${new Date().toLocaleString('he-IL')} | מערכת ניהול הדרכה V100</div>
  <div class="toolbar">
    <button class="btn-print" onclick="window.print()">🖨️ הדפס / שמור כ-PDF</button>
    <button class="btn-csv" id="csvBtn">⬇️ הורד CSV</button>
  </div>
  <div class="kpi-row">
    <div class="kpi"><div class="kpi-n">${activeCount}</div><div class="kpi-l">מדריכים/חונכים משובצים</div></div>
    <div class="kpi"><div class="kpi-n">${totalTrips}</div><div class="kpi-l">נסיעות</div></div>
    <div class="kpi"><div class="kpi-n">${totalLessonHours.toFixed(1)}</div><div class="kpi-l">שעות שיעור</div></div>
    <div class="kpi"><div class="kpi-n" style="color:${totalDelays>0?'#c0392b':'#27ae60'};">${totalDelays}</div><div class="kpi-l">עיכובים</div></div>
    <div class="kpi"><div class="kpi-n" style="color:${missingReports>0?'#c0392b':'#27ae60'};">${missingReports}</div><div class="kpi-l">דוחות חסרים</div></div>
  </div>
  <table>
    <thead><tr><th>מדריך</th><th>משימה</th><th>מתוכנן</th><th>בוצע</th><th>טופס סיכום יום</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="footer">מסמך זה הופק אוטומטית ממערכת ניהול ההדרכה. לא מהווה מסמך רשמי אלא עזר לניהול פנימי.</div>
  ${'<scr'+'ipt>'}
    var csvData = ${JSON.stringify(csvRows)};
    document.getElementById('csvBtn').addEventListener('click', function(){
      var headers = ['מדריך','משימה','שעות','נסיעות','סטטוס דיווח'];
      var allRows = [headers].concat(csvData);
      var csv = allRows.map(function(r){ return r.map(function(c){ return '"'+String(c==null?'':c).replace(/"/g,'""')+'"'; }).join(','); }).join('\\n');
      var blob = new Blob(['\\uFEFF'+csv], {type:'text/csv;charset=utf-8;'});
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'דוח_יומי_${dateStr}.csv';
      a.click();
    });
  ${'<\/scr'+'ipt>'}
</body></html>`);
  printWin.document.close();
  showToast('📄 דוח יומי נפתח לתצוגה מקדימה','success');
}



// Exit edit mode completely — clears all edit state
function exitEditMode(){
  _editState.tripId=null;
  editingTripId=null;
  _editState.forInstructor=null;
  curRoute=[];
  try{
    const ms=document.getElementById('manualSection');
    if(ms){ms.removeAttribute('data-editing-for');ms.removeAttribute('open');}
    const eb=document.getElementById('editBanner');
    if(eb)eb.style.display='none';
    const saveB=document.getElementById('saveB');
    if(saveB){saveB.textContent='✅ אשר ושמור נסיעה';saveB.style.background='';saveB.onclick=null;saveB.disabled=false;}
    // Clear form fields
    const tID=document.getElementById('tID');if(tID){tID.value='';tID.disabled=false;}
    const tS=document.getElementById('tS');if(tS)tS.value='07:00';
    try{updateUI();val();}catch(e){}
  }catch(e){}
  showToast('יצאת ממצב עריכה','info');
}

// Auto-clear edit when wrong user opens the manual section
document.addEventListener('DOMContentLoaded',()=>{
  const ms=document.getElementById('manualSection');
  if(!ms)return;
  ms.addEventListener('toggle',()=>{
    if(!ms.open)return; // closing — fine
    // 2026-08-30, לפי בקשת לביא: תיקון הגנתי — בורר "בחר מדריך" (tID) הופיע
    // ריק לגמרי (בלי אפילו את הכיתוב ברירת המחדל) כשנפתחה הסקציה, כנראה
    // בגלל תזמון: populateAllInstrSelects() עוד לא רץ עד הרגע הזה (למשל אם
    // רשימת המדריכים מגיעה מ-Firebase אחרי שהעמוד כבר נטען). קריאה חוזרת
    // כאן, בכל פתיחה של הסקציה, מבטיחה שהבורר תמיד מלא כשמסתכלים עליו —
    // אין נזק לקרוא לזה שוב גם אם הוא כבר מלא.
    try{if(typeof populateAllInstrSelects==='function')populateAllInstrSelects();}catch(e){}
    // 2026-08-27, לפי בקשת לביא: מנהל שעורך נסיעה של מדריך כלשהו נכנס תמיד
    // עם currentUserName של עצמו (לא של המדריך) — הבדיקה הזו הייתה סוגרת את
    // הסקציה מיד אחרי הפתיחה (הבהוב) כי חשבה בטעות ש"משתמש לא נכון" פתח אותה.
    // הבדיקה רלוונטית רק למניעת דליפת עריכה בין שני מדריכים שונים (currentRole
    // === 'instructor'), לא כשמנהל פותח אותה במכוון.
    if(typeof currentRole!=='undefined'&&currentRole==='admin')return;
    const editFor=ms.getAttribute('data-editing-for')||'';
    if(editFor&&editFor!==currentUserName){
      // Wrong user opened it — clear edit state
      exitEditMode();
      showToast('אין עריכה פעילה עבורך','info');
    }
  });
});



