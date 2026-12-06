// ══════════════════════════════════════════════════════════════════════
// FEATURE 3: Monthly Cumulative Dashboard + Instructor Performance
// ══════════════════════════════════════════════════════════════════════

function changeMonthlyDash(delta){
  _monthlyDashDate=new Date(_monthlyDashDate.getFullYear(),_monthlyDashDate.getMonth()+delta,1);
  // Clear history cache so the new month loads fresh data
  _monthHistoryCache={};
  // Update label immediately
  const lbl=document.getElementById('monthlyDashLabel');
  if(lbl)lbl.textContent=_monthlyDashDate.toLocaleDateString('he-IL',{month:'long',year:'numeric'});
  loadMonthlyDash();
}

// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: dashboard  (monthly KPIs, tabs, history)        ║
// ╚══════════════════════════════════════════════════════════╝

async function loadMonthlyDash(){
  const yr=_monthlyDashDate.getFullYear();
  const mo=_monthlyDashDate.getMonth();
  const _period=_dashPeriodStrs();
  const _isRangeMode=!!_monthlyDashRange;
  const stats={}; // per-instructor stats accumulator
  // 2026-09-15, דיון #232 (לפי בקשת לביא): רשימת אירועי-עיכוב שטוחה, מאוחדת
  // משני המקורות (נסיעה פורמלית / דיווח בטופס "סיכום יום"), עם עמודת מקור —
  // מוצגת בטאב "⏱️ עיכובים" החדש ובייצוא ה-CSV התואם.
  const delayEvents=[];
  // Load schedule for this month from localStorage (for timesheet + coverage)
  try{
    const lsRaw=localStorage.getItem('v100_sched_all');
    if(lsRaw){const lsSched=JSON.parse(lsRaw);Object.assign(schedData,lsSched);}
  }catch(e){}
  const label=_period.label;
  const lbl=document.getElementById('monthlyDashLabel');
  if(lbl&&!_isRangeMode)lbl.textContent=label;
  // Add קורס מעשי סיטאדיס title above instructor table
  const tableTitle=document.getElementById('monthlyTableTitle');
  if(tableTitle)tableTitle.innerHTML='<span style="font-size:15px;font-weight:bold;color:var(--primary);">🚇 קורס מעשי סיטאדיס</span>';
  const tbody=document.getElementById('monthlyInstrBody');
  const kpiEl=document.getElementById('monthlyKPIs');
  if(tbody)tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#aaa;padding:16px;">⏳ טוען נתוני ' + (_isRangeMode?'טווח':'חודש') + '...</td></tr>';

  // Load all trips for the period from history (חודש או טווח מותאם — אותה פונקציה,
  // 2026-09-15 לפי דיון #227: loadMonthHistory הוחלפה ב-loadDateRangeHistory כדי
  // לתמוך בשני המצבים בלי שכפול קוד; לחודש רגיל, _period.start/end מחושבים זהים).
  showToast('⏳ טוען היסטוריית נסיעות...','info');
  const monthData=await loadDateRangeHistory(_period.start,_period.end);
  for(const [date,dayTrips] of Object.entries(monthData)){
    for(const t of dayTrips){
      if(!t.name)continue;
      if(!stats[t.name])stats[t.name]={trips:0,lessons:0,lessonsFromTrips:0,lessonsFromReports:0,minutes:0,delays:0,delayMinTotal:0,delayNotes:[],reportOnly:0,activeDays:new Set(),gapDays:new Set()};
      const s=stats[t.name];
      s.trips++;
      // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים).
      const _ls=_tripLessonStats(t);
      s.minutes+=_ls.minutes;
      s.lessons+=_ls.lessons;
      s.lessonsFromTrips+=_ls.lessons; // 2026-09-15, #238: לפירוט ב-tooltip
      s.activeDays.add(date); // נסיעה בפועל = יום פעיל למכנה הממוצע
      if(t.delayMin>0){
        s.delays++;s.delayMinTotal=(s.delayMinTotal||0)+t.delayMin;
        delayEvents.push({date,name:t.name,minutes:t.delayMin,reason:t.delayNote||'',source:'נסיעה'});
      }
    }
  }

  // Fix (2026-08-23, per Lavi): a day where the instructor never used "תכנון נסיעה"
  // (so no formal trip got logged into history) but DID fill a "סיכום יום" — with
  // real shift hours and trainee feedback/lesson numbers — was completely invisible
  // here, even though real training happened and was documented. Fold in any unified
  // daily report that has NO matching trip-log entry for that instructor+date, using
  // the shift hours they reported as a stand-in for trip duration (same /45 lessons
  // conversion already used above for real trips, so the two stay comparable).
  const activeDaySet = new Set(Object.keys(monthData));
  try {
    const _tripCoverage = new Set();
    for (const [date, dayTrips] of Object.entries(monthData)) {
      for (const t of dayTrips) { if (t.name) _tripCoverage.add(date + '|' + t.name); }
    }
    const _allReports = await loadDateRangeTaskReports(_period.start, _period.end);
    const _unifiedNoTrip = Object.values(_allReports || {}).filter(v =>
      v && v.type === 'unified_daily' && v.instructorName &&
      !_tripCoverage.has(v.date + '|' + v.instructorName)
    );
    _unifiedNoTrip.forEach(v => {
      const name = v.instructorName;
      if (!stats[name]) stats[name] = {trips:0,lessons:0,lessonsFromTrips:0,lessonsFromReports:0,minutes:0,delays:0,delayMinTotal:0,delayNotes:[],reportOnly:0,activeDays:new Set(),gapDays:new Set()};
      const s = stats[name];
      // Fix (2026-08-24, per Lavi — אופציה 2): להשתמש ב"שעות הדרכה קלה" שדווחו
      // בפועל (lightHours), לא במשך המשמרת המלאה.
      // 2026-09-15, לפי הבהרת לביא (#238): "שעות הדרכה קלה" שמדריך מזין הן כבר
      // *ספירת שיעורים* (45 דק' לשיעור אחד, התקן בכל המערכת — ר' _tripLessonStats)
      // — לא שעות-שעון של 60 דקות. ההמרה הקודמת (ערך×60 דקות, ואז ÷45 לשיעורים)
      // הניחה בטעות שהערך הוא שעות אמיתיות — כל "2" שהוזן הפך ל-2.67 "שיעורים",
      // ניפוח שיטתי של פי 60/45=1.333 על כל דוח "סיכום יום בלבד" (ללא נסיעה
      // פורמלית) בכל המקומות שמשתמשים בחישוב הזה (טבלת דשבורד, גיליון נוכחות
      // וכו' — כולם ניזונים מ-s.lessons/s.minutes כאן, אין צורך לתקן בכל אחד).
      const _lessonsReported = v.lightHours || 0; // הערך עצמו = מספר השיעורים
      const dur = _lessonsReported * 45; // דקות בפועל (45 דק' לשיעור, לא 60)
      s.trips += 1;
      s.reportOnly = (s.reportOnly||0) + 1;
      s.minutes += dur;
      // 2026-09-15, תיקון בעקבות דיווח לביא (#229): המכנה חייב להיות תואם בדיוק
      // למונה. בגרסה הקודמת המונה (lessons) נספר לכל יום עם dur>0, אבל המכנה
      // (activeDays) נספר רק אם _wasAssignedToTripTaskOnDate החזיר אמת — תלוי
      // ב-schedData שעלול להיות חלקי/לא טעון לתאריכים היסטוריים, וגרם לממוצע
      // מנופח (מכנה קטן מדי). עכשיו: יום עם דיווח בפועל (dur>0) = תמיד יום פעיל,
      // ללא תלות בבדיקת השיבוץ. בדיקת השיבוץ נשארת ורק ל"ימי פער" (⚠️ למטה).
      if (dur > 0) { s.lessons += _lessonsReported; s.lessonsFromReports += _lessonsReported; s.activeDays.add(v.date); }
      activeDaySet.add(v.date);
      // "יום פער": משובץ בפועל לקורס מעשי, 0 שעות דווחו, ולא מוחרג — לא נכנס
      // למכנה (ממילא dur=0 לא היה נכנס), רק מוצג כתגית ⚠️ נפרדת.
      if (!s.gapDays) s.gapDays = new Set();
      if (dur === 0 && !v.lightHoursExempt && !v.fullShiftDelay) {
        const _wasTripDay = (typeof _wasAssignedToTripTaskOnDate === 'function') && _wasAssignedToTripTaskOnDate(name, v.date);
        if (_wasTripDay) s.gapDays.add(v.date);
      }
    });

    // 2026-08-24, לפי בקשת לביא: עיכובים שדווחו בטופס "סיכום יום" הם שכבה
    // נוספת — נספרים על גבי עיכובי הנסיעות הקיימים (לא רק לימים בלי נסיעה
    // פורמלית), כי אלה שני מקורות דיווח שונים שיכולים להתקיים זה לצד זה.
    Object.values(_allReports || {}).forEach(v => {
      if (!v || v.type !== 'unified_daily' || !v.instructorName || !Array.isArray(v.delays) || !v.delays.length) return;
      const name = v.instructorName;
      if (!stats[name]) stats[name] = {trips:0,lessons:0,lessonsFromTrips:0,lessonsFromReports:0,minutes:0,delays:0,delayMinTotal:0,delayNotes:[],reportOnly:0,activeDays:new Set(),gapDays:new Set()};
      const s = stats[name];
      s.delays += v.delays.length;
      v.delays.forEach(d => {
        s.delayMinTotal = (s.delayMinTotal||0) + (d.minutes||0);
        if (d.reason) (s.delayNotes = s.delayNotes||[]).push(d.reason);
        if ((d.minutes||0)>0 || d.reason) delayEvents.push({date:v.date,name,minutes:d.minutes||0,reason:d.reason||'',source:'סיכום יום'});
      });
    });
  } catch(e) { console.warn('loadMonthlyDash unified fallback:', e); }

  // 2026-09-15, דיון #232: שמירת רשימת האירועים לגישה מהטאב/ייצוא CSV, ממוינת
  // לפי תאריך יורד (ואז דקות עיכוב יורד באותו תאריך).
  delayEvents.sort((a,b)=> a.date<b.date?1:a.date>b.date?-1:(b.minutes||0)-(a.minutes||0));
  window._monthDelayEvents=delayEvents;

  // KPIs
  const allNames=Object.keys(stats);
  const totalTrips=Object.values(stats).reduce((a,v)=>a+v.trips,0);
  const totalLessons=Object.values(stats).reduce((a,v)=>a+v.lessons,0);
  const totalDelays=Object.values(stats).reduce((a,v)=>a+v.delays,0);
  // 2026-08-24, לפי בקשת לביא: סך כל דקות העיכוב בחודש (משני המקורות — נסיעות
  // וגם דיווח בטופס סיכום יום), לצד ספירת מספר האירועים שכבר קיימת.
  const totalDelayMin=Object.values(stats).reduce((a,v)=>a+(v.delayMinTotal||0),0);
  const activeDays=activeDaySet.size;

  if(kpiEl){
    kpiEl.innerHTML=`
      <div style="background:#eaf4fd;border-radius:9px;padding:14px;text-align:center;border:1px solid #b5d4f4;">
        <div style="font-size:24px;font-weight:bold;color:var(--secondary);">${totalTrips}</div>
        <div style="font-size:12px;color:#666;">נסיעות סה"כ</div>
      </div>
      <div style="background:#eaf4fd;border-radius:9px;padding:14px;text-align:center;border:1px solid #b5d4f4;">
        <div style="font-size:24px;font-weight:bold;color:var(--secondary);">${totalLessons.toFixed(0)}</div>
        <div style="font-size:12px;color:#666;">שיעורים סה"כ</div>
      </div>
      <div style="background:#eaf3de;border-radius:9px;padding:14px;text-align:center;border:1px solid #c0dd97;">
        <div style="font-size:24px;font-weight:bold;color:#3B6D11;">${allNames.length}</div>
        <div style="font-size:12px;color:#666;">מדריכים פעילים</div>
      </div>
      <div style="background:#eaf3de;border-radius:9px;padding:14px;text-align:center;border:1px solid #c0dd97;">
        <div style="font-size:24px;font-weight:bold;color:#3B6D11;">${activeDays}</div>
        <div style="font-size:12px;color:#666;">ימי פעילות</div>
      </div>
      <div style="background:${totalDelays>0?'#faeeda':'#eaf3de'};border-radius:9px;padding:14px;text-align:center;border:1px solid ${totalDelays>0?'#fac775':'#c0dd97'};">
        <div style="font-size:24px;font-weight:bold;color:${totalDelays>0?'#854F0B':'#3B6D11'};">${totalDelays}</div>
        <div style="font-size:12px;color:#666;">עיכובים</div>
      </div>
      <div style="background:${totalDelayMin>0?'#faeeda':'#eaf3de'};border-radius:9px;padding:14px;text-align:center;border:1px solid ${totalDelayMin>0?'#fac775':'#c0dd97'};">
        <div style="font-size:24px;font-weight:bold;color:${totalDelayMin>0?'#854F0B':'#3B6D11'};">${_fmtDelayMinutes(totalDelayMin)}</div>
        <div style="font-size:12px;color:#666;">עיכוב סה"כ</div>
      </div>`;
  }

  if(!allNames.length){
    if(tbody)tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#aaa;padding:20px;">אין נתוני נסיעות לחודש זה בהיסטוריה</td></tr>';
    showToast('אין נתונים לחודש זה — נסיעות ישנות לא נשמרו בהיסטוריה','warning');
    return;
  }

  // Sort by lessons desc
  const sorted=allNames.sort((a,b)=>stats[b].lessons-stats[a].lessons);
  const maxLessons=Math.max(...sorted.map(n=>stats[n].lessons),1);

  if(tbody){
    tbody.innerHTML=sorted.map(name=>{
      const s=stats[name];
      const avgDelay=s.delays?Math.round(s.delayMinTotal/s.delays):0;
      const perfPct=Math.round((s.lessons/maxLessons)*100);
      const perfColor=perfPct>=80?'#27ae60':perfPct>=50?'#f39c12':'#e74c3c';
      // 2026-09-15, דיון #227: ממוצע שיעורים ליום = שיעורים ÷ ימים עם תפוקה
      // בפועל (activeDays) — לא כל ימי הדיווח. gapDays מוצג כתגית נפרדת.
      const _activeN=s.activeDays?s.activeDays.size:0;
      const avgPerDay=_activeN?(s.lessons/_activeN):null;
      const gapN=s.gapDays?s.gapDays.size:0;
      const gapBadge=gapN?` <span title="${[...s.gapDays].join(', ')} — משובץ לקורס מעשי, 0 שעות הדרכה קלה, ללא החרגה" style="font-size:11px;color:#e74c3c;cursor:help;">⚠️×${gapN}</span>`:'';
      // 2026-09-15, לפי בקשת לביא (#238): tooltip על "שיעורים" עם פירוט המקורות
      // (נסיעות בפועל מול דיווח "סיכום יום" — 45 דק' לשיעור, ר' הבהרת לביא),
      // כדי שאפשר יהיה לבדוק בעין בלי לסכם ידנית מהארכיון.
      const _lft=Math.round(s.lessonsFromTrips||0), _lfr=Math.round(s.lessonsFromReports||0);
      const _lessonsTitle=[
        _lft?`${_lft} מנסיעות בפועל`:'',
        _lfr?`${_lfr} מדיווח "סיכום יום" (${_lfr}×45 דק')`:''
      ].filter(Boolean).join(' + ')||'אין נתונים';
      return`<tr>
        <td><b>${_esc(name)}</b>${s.reportOnly ? ` <span title="${s.reportOnly} מתוך ${s.trips} מבוססים על סיכום יום בלבד (ללא תכנון נסיעה)" style="font-size:11px;color:#e67e22;">📝×${s.reportOnly}</span>` : ''}${gapBadge}</td>
        <td style="text-align:center;">${s.trips}</td>
        <td style="text-align:center;font-weight:bold;color:var(--secondary);cursor:help;" title="${_lessonsTitle}">${Math.round(s.lessons)}</td>
        <td style="text-align:center;">${Math.round(s.minutes/60*10)/10} שע'</td>
        <td style="text-align:center;color:${s.delays>0?'#e74c3c':'#27ae60'};">${s.delays}</td>
        <td style="text-align:center;">${avgDelay?_fmtDelayMinutes(avgDelay):'—'}</td>
        <td>
          <div style="display:flex;align-items:center;gap:6px;">
            <div style="flex:1;background:#eee;border-radius:4px;height:8px;overflow:hidden;">
              <div style="width:${perfPct}%;height:100%;background:${perfColor};border-radius:4px;"></div>
            </div>
            <span style="font-size:12px;font-weight:bold;color:${perfColor};min-width:28px;">${perfPct}%</span>
          </div>
        </td>
        <td style="text-align:center;font-weight:bold;color:${avgPerDay===null?'#aaa':'var(--primary)'};" title="${_activeN} ימי תפוקה בפועל">${avgPerDay===null?'—':avgPerDay.toFixed(1)}</td>
      </tr>`;
    }).join('');
  }
  // Store in cache for sub-tabs
  _monthHistoryCache=monthData;
  showToast(`✅ נטענו נתוני ${label}`,'success');

  // Enhance with task reports data
  try{await enhanceMonthlyDashWithTasks();}catch(e){console.warn('task dash:',e);}

  // Build schedule-based task breakdown for the period — 2026-09-15, דיון #227
  // שלב 2: רופרקט לתמוך גם בטווח מותאם (ראו _renderMonthSchedBreakdown).
  try{_renderMonthSchedBreakdown();}catch(e){}

  // Refresh current active tab
  try{
    const activePanels=['dashTabSegments','dashTabTimesheet','dashTabCompare','dashTabCoverage','dashTabEfficiency','dashTabDelays'];
    const activeTab=activePanels.find(id=>{const el=document.getElementById(id);return el&&el.style.display!=='none';});
    if(activeTab){
      const tabKey=activeTab.replace('dashTab','').toLowerCase();
      await switchDashTab(tabKey);
    }
  }catch(e){}
}


// ══════════════════════════════════════════════════════════════════════
// FEATURE 5: Export Monthly Report (CSV)
// ══════════════════════════════════════════════════════════════════════

async function toggleReportsDropdown(){
  const dd=document.getElementById('reportsDropdown');
  if(dd)dd.style.display=dd.style.display==='none'?'block':'none';
}
document.addEventListener('click',function(e){
  const w=document.getElementById('reportsDropdownWrapper');
  if(w&&!w.contains(e.target)){const dd=document.getElementById('reportsDropdown');if(dd)dd.style.display='none';}
});

// 2026-08-19: helper משותף — פותח דוח CSV בחלון תצוגה מקדימה עם כפתורי הדפסה/הורדה
// *בתוך* החלון, במקום הורדה אוטומטית מיידית. rows[0] הן הכותרות.
function _openCsvPreviewWindow(title, rows, filename, kpis){
  const headers=rows[0]||[];
  const body=rows.slice(1);
  const headHtml=headers.map(h=>`<th>${_esc(String(h))}</th>`).join('');
  const bodyHtml=body.map(r=>'<tr>'+r.map(c=>`<td>${_esc(String(c==null?'':c))}</td>`).join('')+'</tr>').join('');
  const kpiHtml=(kpis&&kpis.length)?`<div class="kpi-row">${kpis.map(k=>`<div class="kpi"><div class="kpi-n" style="color:${k.color||'#1a5276'};">${_esc(String(k.n))}</div><div class="kpi-l">${_esc(k.l)}</div></div>`).join('')}</div>`:'';
  const win=window.open('','_blank','width=1000,height=750');
  if(!win){showToast('הדפדפן חסם את חלון התצוגה המקדימה — אשר חלונות קופצים','warning');return;}
  win.document.write(`<!DOCTYPE html>
<html dir="rtl" lang="he">
<head><meta charset="UTF-8">
<title>${_esc(title)}</title>
<style>
  body{font-family:Arial,sans-serif;direction:rtl;padding:24px;color:#333;max-width:1100px;margin:0 auto;}
  h1{font-size:20px;color:#1a5276;margin-bottom:4px;}
  .sub{font-size:12px;color:#888;margin-bottom:18px;}
  .toolbar{display:flex;gap:10px;margin-bottom:20px;}
  .toolbar button{padding:8px 16px;border:none;border-radius:7px;font-size:13px;font-weight:bold;cursor:pointer;}
  .btn-print{background:#3498db;color:white;}
  .btn-csv{background:#27ae60;color:white;}
  .kpi-row{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:22px;}
  .kpi{background:#eaf4fd;border-radius:8px;padding:12px 18px;text-align:center;border:1px solid #b5d4f4;min-width:110px;}
  .kpi-n{font-size:20px;font-weight:bold;}
  .kpi-l{font-size:11px;color:#666;margin-top:2px;}
  table{width:100%;border-collapse:collapse;font-size:12px;}
  thead{background:#2c3e50;color:white;}
  th,td{padding:7px 10px;border:1px solid #dde;text-align:right;white-space:nowrap;}
  tr:nth-child(even){background:#f8faff;}
  .footer{margin-top:20px;font-size:11px;color:#aaa;border-top:1px solid #eee;padding-top:8px;}
  .empty{padding:30px;text-align:center;color:#aaa;}
  @media print{.toolbar{display:none;}body{padding:10px;}}
</style>
</head>
<body>
  <h1>📊 ${_esc(title)}</h1>
  <div class="sub">הופק ב-${new Date().toLocaleString('he-IL')} | מערכת ניהול הדרכה V100 | ${body.length} רשומות</div>
  <div class="toolbar">
    <button class="btn-print" onclick="window.print()">🖨️ הדפס / שמור כ-PDF</button>
    <button class="btn-csv" id="csvBtn">⬇️ הורד CSV</button>
  </div>
  ${kpiHtml}
  ${body.length?`<table><thead><tr>${headHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`:'<div class="empty">אין נתונים להצגה</div>'}
  <div class="footer">מסמך זה הופק אוטומטית ממערכת ניהול ההדרכה. לא מהווה מסמך רשמי אלא עזר לניהול פנימי.</div>
  ${'<scr'+'ipt>'}
    var csvData = ${JSON.stringify(rows)};
    document.getElementById('csvBtn').addEventListener('click', function(){
      var csv = csvData.map(function(r){ return r.map(function(c){ return '"'+String(c==null?'':c).replace(/"/g,'""')+'"'; }).join(','); }).join('\\n');
      var blob = new Blob(['\\uFEFF'+csv], {type:'text/csv;charset=utf-8;'});
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = ${JSON.stringify(filename)};
      a.click();
    });
  ${'<\/scr'+'ipt>'}
</body></html>`);
  win.document.close();
}

// 2026-08-19: פותר את טווח התאריכים לדוח — מהבורר המשותף אם המשתמש בחר טווח,
// אחרת נופל בחזרה לתקופה המוצגת בדשבורד (חודש או טווח מותאם — _dashPeriodStrs,
// 2026-09-15 דיון #227). ההתנהגות המקורית למי שלא נוגע בבוררים לא השתנתה.
function _resolveReportDates(){
  if(_reportsDateRange) return _reportsDateRange;
  return _dashPeriodStrs();
}

async function exportMonthlyReport(){
  const {start,end,label}=_resolveReportDates();
  showToast('⏳ מכין דו"ח...','info');

  const rangeData=await loadDateRangeHistory(start,end);
  const rows=[['מדריך','תאריך','מסלול','שעת יציאה','שעת סיום','שיעורים','עיכוב (דק)','סיבת עיכוב']];

  for(const [date,dayTrips] of Object.entries(rangeData).sort()){
    for(const t of dayTrips){
      const routeStr=_routeLabel(t);
      // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים).
      const lessons=Math.round(_tripLessonStats(t).lessons);
      const endMin=t.timeline?.length?t.timeline[t.timeline.length-1].endMin:0;
      rows.push([
        t.name||'',date,routeStr,t.startStr||'',
        toHHMM(endMin),lessons,t.delayMin||0,t.delayNote||''
      ]);
    }
  }

  _openCsvPreviewWindow(`דוח נסיעות — ${label}`, rows, `דוח_נסיעות_${label}.csv`,
    [{n:rows.length-1,l:'נסיעות'}]);
  showToast(`📄 דוח ${label} נפתח לתצוגה מקדימה`,'success');
}

async function exportScheduleReport(){
  // 2026-08-19: טווח תאריכים חופשי במקום חודש קלנדרי קבוע — schedData כבר בזיכרון
  // במלואו, לא צריך fetch, רק לעבור על תאריכי הטווח.
  const {start,end,label}=_resolveReportDates();
  const rows=[['מדריך','תאריך','משמרת','שעת כניסה','שעת יציאה','סטטוס','הערה']];

  const d=new Date(start+'T12:00:00');
  const endD=new Date(end+'T12:00:00');
  while(d<=endD){
    const dateStr=_localDateStr(d);
    const entries=schedData[dateStr]||[];
    for(const e of entries){
      const sh=SHIFT_HOURS[e.shift]||{};
      const s=e.shift==='custom'?(e.startTime||''):(sh.s||'');
      const en=e.shift==='custom'?(e.endTime||''):(sh.e||'');
      const statusLabel={pending:'ממתין',approved:'מאושר',rejected:'נדחה'}[e.status||'pending'];
      rows.push([e.name||'',dateStr,SHIFT_LABELS[e.shift]||e.shift,s,en,statusLabel,e.note||'']);
    }
    d.setDate(d.getDate()+1);
  }

  _openCsvPreviewWindow(`דוח שיבוצים — ${label}`, rows, `שיבוצים_${label}.csv`,
    [{n:rows.length-1,l:'שיבוצים'}]);
  showToast(`📄 שיבוצי ${label} נפתחו לתצוגה מקדימה`,'success');
}

// 2026-08-19: דוח ביצועי משימות — כמה שיבוצים הוקצו לכל סוג משימה (לא רק נסיעות),
// לפי טווח התאריכים שנבחר. schedData כבר בזיכרון במלואו, לא צריך fetch.
// 2026-08-24, לפי בקשת לביא: פילוח שיעורים — מי לימד איזה שיעור ולאיזה חניך.
// סורק את כל הקורסים (כמו התיקון ב-#107 ל-addLessonFromExternal), לא רק את
// הקורס הפעיל. ברירת מחדל בפילטר הקורס = הקורס הנוכחי/פעיל.
let _lbAllLessonRows = []; // cache: {date, ins, traineeName, mission, lessonNums, avgScore, note}

// 2026-09-09, לפי בקשת לביא: 4 סוגי הטסט מקובצים תחת ערך "טסט" יחיד בבורר
// המשימה הראשי — כשנבחר, נחשף תת-בורר לסוג הטסט הספציפי (או "הכל").
function _lbOnMissionChange() {
  const mission = document.getElementById('lb-mission')?.value || '';
  const wrap = document.getElementById('lb-test-subtype-wrap');
  if (wrap) wrap.style.display = (mission === '__test__') ? '' : 'none';
  if (mission !== '__test__') {
    const subSel = document.getElementById('lb-test-subtype');
    if (subSel) subSel.value = '';
  }
  _renderLessonBreakdownTable();
}

function _lbCollectAllLessons() {
  const rows = [];
  if (typeof TraineeSystem === 'undefined') return rows;
  const seenCourses = new Set();
  const allCourses = (TraineeSystem.courses && TraineeSystem.courses.length)
    ? TraineeSystem.courses
    : [{ id: '_default', name: 'ברירת מחדל', trainees: TraineeSystem.trainees || [] }];
  allCourses.forEach(course => {
    if (seenCourses.has(course.id)) return;
    seenCourses.add(course.id);
    (course.trainees || []).forEach(t => {
      (t.lessons || []).forEach(l => {
        const avg = (typeof _lessonScoreAvg === 'function') ? _lessonScoreAvg(l) : null;
        rows.push({
          courseId: course.id,
          courseName: course.name || course.id,
          date: l.date || '',
          ins: l.ins || l.instructor || '',
          traineeName: t.name || '',
          mission: l.mission || '',
          lessonNums: (l.lessonNums || []).join(', '),
          avgScore: avg,
          note: l.note || '',
          extraHours: l.extraHours || 0,
          testResult: l.testResult || null
        });
      });
    });
  });
  return rows;
}

function openLessonBreakdownReport() {
  // Fix: TraineeSystem may not be initialized yet if the admin never opened
  // the "חניכים ומשובים" tab this session — same guard used elsewhere (_initTraineeIfNeeded).
  try { if (typeof _initTraineeIfNeeded === 'function') _initTraineeIfNeeded(); } catch(e) {}
  _lbAllLessonRows = _lbCollectAllLessons();

  // Populate course filter — default selection = current/active course
  const courseSel = document.getElementById('lb-course');
  if (courseSel) {
    const courses = (typeof TraineeSystem !== 'undefined' && TraineeSystem.courses && TraineeSystem.courses.length)
      ? TraineeSystem.courses : [{ id: '_default', name: 'ברירת מחדל' }];
    const currentId = (typeof TraineeSystem !== 'undefined') ? TraineeSystem.currentCourseId : null;
    courseSel.innerHTML = '<option value="">כל הקורסים</option>' +
      courses.map(c => `<option value="${_esc(c.id)}" ${c.id === currentId ? 'selected' : ''}>${_esc(c.name || c.id)}</option>`).join('');
  }

  // Populate instructor filter
  const insSel = document.getElementById('lb-instructor');
  if (insSel) {
    const names = [...new Set(_lbAllLessonRows.map(r => r.ins).filter(Boolean))].sort();
    insSel.innerHTML = '<option value="">הכל</option>' + names.map(n => `<option value="${_esc(n)}">${_esc(n)}</option>`).join('');
  }

  // Populate trainee filter
  const traineeSel = document.getElementById('lb-trainee');
  if (traineeSel) {
    const names = [...new Set(_lbAllLessonRows.map(r => r.traineeName).filter(Boolean))].sort();
    traineeSel.innerHTML = '<option value="">הכל</option>' + names.map(n => `<option value="${_esc(n)}">${_esc(n)}</option>`).join('');
  }

  // Populate mission filter — e.g. to isolate "כשירות מעשית/ שעות נוספות" specifically.
  // 2026-09-09, לפי בקשת לביא: תוקן באג — הרשימה נבנתה עד כה רק ממה שכבר דווח
  // בפועל (_lbAllLessonRows), כך שמשימה מוגדרת שעוד לא נרשם לה שיעור לא הופיעה
  // כלל. כעת נבנית מרשימת המשימות הקנונית (הגדרות), לא מהיסטוריית הדיווחים.
  // 4 סוגי הטסט מקובצים לערך יחיד "טסט" (עם תת-בורר לסוג, ר' _lbOnMissionChange).
  const missionSel = document.getElementById('lb-mission');
  if (missionSel) {
    const _baseMissions = ['קורס מעשי סיטאדיס', 'קורס מעשי אורבוס', 'חניכה', 'כשירות מעשית/ שעות נוספות'];
    const _customMissions = (typeof TraineeSystem !== 'undefined' ? (TraineeSystem.settings?.missionTypes || []) : [])
      .filter(m => !['course', 'mt1', 'mt2'].includes(m.id) && m.name)
      .map(m => m.name)
      .sort();
    const _allMissions = [...new Set([..._baseMissions, ..._customMissions])];
    // 2026-09-10, לפי בקשת לביא: שם קצר ("טסטים" בלי פירוט — הפירוט מיד בתת-
    // הבורר), וממוקם אחרון ברשימה (לא סוג משימה נפוץ לבדוק, לא צריך להיות ראשון).
    missionSel.innerHTML = '<option value="">הכל</option>'
      + _allMissions.map(m => `<option value="${_esc(m)}">${_esc(m)}</option>`).join('')
      + '<option value="__test__">טסטים</option>';
  }
  // תת-בורר סוג טסט
  const subSel = document.getElementById('lb-test-subtype');
  if (subSel) {
    const _testMissions = (typeof TEST_DEFS !== 'undefined' ? TEST_DEFS.map(d => d.mission) : ['טסט 10', 'טסט 30', 'טסט 50', 'טסט אורבוס']);
    subSel.innerHTML = '<option value="">הכל</option>' + _testMissions.map(m => `<option value="${_esc(m)}">${_esc(m)}</option>`).join('');
  }

  // Populate lesson-number filter (1-50, generic across mission types)
  const lnSel = document.getElementById('lb-lessonnum');
  if (lnSel) {
    let opts = '<option value="">הכל</option>';
    for (let n = 1; n <= 50; n++) opts += `<option value="${n}">${n}</option>`;
    lnSel.innerHTML = opts;
  }

  document.getElementById('lb-from').value = '';
  document.getElementById('lb-to').value = '';
  const _subWrap = document.getElementById('lb-test-subtype-wrap');
  if (_subWrap) _subWrap.style.display = 'none';
  if (subSel) subSel.value = '';

  document.getElementById('lessonBreakdownOverlay').classList.add('open');
  _renderLessonBreakdownTable();

  // Fix: if TraineeSystem was cold (first time opening this session), the initial
  // collection above may have run before Firebase finished loading. Re-collect
  // once after a short delay so the report doesn't silently look empty.
  if (!_lbAllLessonRows.length) {
    setTimeout(() => {
      _lbAllLessonRows = _lbCollectAllLessons();
      if (_lbAllLessonRows.length) _renderLessonBreakdownTable();
    }, 1000);
  }
}

function closeLessonBreakdownReport() {
  document.getElementById('lessonBreakdownOverlay').classList.remove('open');
}

function _lbFilteredRows() {
  const courseId = document.getElementById('lb-course')?.value || '';
  const ins = document.getElementById('lb-instructor')?.value || '';
  const trainee = document.getElementById('lb-trainee')?.value || '';
  const mission = document.getElementById('lb-mission')?.value || '';
  const testSubtype = document.getElementById('lb-test-subtype')?.value || '';
  const lessonNum = document.getElementById('lb-lessonnum')?.value || '';
  const from = document.getElementById('lb-from')?.value || '';
  const to = document.getElementById('lb-to')?.value || '';
  // 2026-09-09, לפי בקשת לביא: "טסט" בבורר המשימה הוא ערך מקובץ ל-4 סוגי
  // הטסט (10/30/50/אורבוס) — לא שם משימה אמיתי. תת-הבורר מצמצם לסוג ספציפי.
  const _testMissions = _testAllMissionNames(); // 2026-11-16: כולל שמות ישנים

  return _lbAllLessonRows.filter(r => {
    if (courseId && r.courseId !== courseId) return false;
    if (ins && r.ins !== ins) return false;
    if (trainee && r.traineeName !== trainee) return false;
    if (mission === '__test__') {
      if (!_testMissions.includes(r.mission)) return false;
      if (testSubtype && ((_testDefByMission(r.mission) || {}).mission) !== testSubtype) return false;
    } else if (mission && r.mission !== mission) return false;
    if (lessonNum && !r.lessonNums.split(',').map(s => s.trim()).includes(lessonNum)) return false;
    if (from && r.date && r.date < from) return false;
    if (to && r.date && r.date > to) return false;
    if (!r.date) return false; // skip rows with no date (can't filter/sort meaningfully)
    return true;
  }).sort((a, b) => b.date.localeCompare(a.date));
}

function _renderLessonBreakdownTable() {
  const rows = _lbFilteredRows();
  const tbody = document.getElementById('lb-tbody');
  const thead = document.getElementById('lb-thead');
  const summaryEl = document.getElementById('lb-summary');
  if (!tbody) return;

  // 2026-09-09, לפי בקשת לביא: עמודת "תוצאה" (עבר/לא עבר) מוצגת רק במצב
  // סינון "טסט" — לא רלוונטית לשיעורים רגילים.
  const isTestMode = (document.getElementById('lb-mission')?.value === '__test__');
  if (thead) {
    thead.innerHTML = '<tr>'
      + '<th>תאריך</th><th>מדריך</th><th>חניך</th><th>משימה</th><th>מספרי שיעור</th>'
      + (isTestMode ? '<th>תוצאה</th>' : '')
      + '<th>ציון ממוצע</th><th>הערה</th></tr>';
  }
  const colCount = isTestMode ? 8 : 7;

  if (!rows.length) {
    tbody.innerHTML = `<tr><td colspan="${colCount}" style="text-align:center;color:#aaa;padding:20px;">אין רשומות תואמות לסינון</td></tr>`;
    if (summaryEl) summaryEl.textContent = '0 שיעורים';
    return;
  }

  const _resultCell = r => {
    if (r.testResult === 'pass') return '<td style="text-align:center;">✅ עבר</td>';
    if (r.testResult === 'fail') return '<td style="text-align:center;">❌ לא עבר</td>';
    return '<td style="text-align:center;color:#aaa;">—</td>';
  };
  tbody.innerHTML = rows.map(r => `<tr>
      <td>${_esc(r.date)}</td>
      <td><b>${_esc(r.ins)}</b></td>
      <td>${_esc(r.traineeName)}</td>
      <td>${_esc(r.mission)}</td>
      <td>${r.extraHours ? `⏱️ ${r.extraHours} ש'` : _esc(r.lessonNums)}</td>
      ${isTestMode ? _resultCell(r) : ''}
      <td style="text-align:center;">${r.avgScore != null ? r.avgScore.toFixed(1) : '—'}</td>
      <td style="font-size:11px;color:#555;">${_esc(r.note)}</td>
    </tr>`).join('');

  // Summary insight bar — updates live with the current filter selection.
  const uniqueInstructors = new Set(rows.map(r => r.ins).filter(Boolean)).size;
  const uniqueTrainees = new Set(rows.map(r => r.traineeName).filter(Boolean)).size;
  const scored = rows.filter(r => r.avgScore != null);
  const avgAll = scored.length ? (scored.reduce((s, r) => s + r.avgScore, 0) / scored.length).toFixed(1) : '—';
  if (summaryEl) {
    summaryEl.innerHTML = `${rows.length} שיעורים · ${uniqueInstructors} מדריכים · ${uniqueTrainees} חניכים · ציון ממוצע ${avgAll}`;
    if (isTestMode) {
      const passed = rows.filter(r => r.testResult === 'pass').length;
      const failed = rows.filter(r => r.testResult === 'fail').length;
      summaryEl.innerHTML += ` · ✅ ${passed} עברו · ❌ ${failed} לא עברו`;
    }
    // 2026-08-24, לפי בקשת לביא: כשמסננים לפי "משימה" ספציפית (למשל "כשירות
    // מעשית/ שעות נוספות"), מוסיפים פירוט "כמה לכל מדריך" — ללא זה יש רק
    // ספירה כוללת, לא ברור מי לקח כמה. הערה: זו ספירת מפגשים, לא שעות בפועל —
    // אין שדה משך-זמן מספרי נפרד לרשומות "שעות נוספות" (רק תיאור חופשי).
    const missionFilter = document.getElementById('lb-mission')?.value || '';
    if (missionFilter) {
      const perInstr = {};
      rows.forEach(r => {
        if (!perInstr[r.ins]) perInstr[r.ins] = { count: 0, hours: 0 };
        perInstr[r.ins].count++;
        perInstr[r.ins].hours += (r.extraHours || 0);
      });
      const hasHours = Object.values(perInstr).some(v => v.hours > 0);
      const breakdown = Object.entries(perInstr)
        .sort((a, b) => b[1].count - a[1].count)
        .map(([name, v]) => hasHours ? `${_esc(name)}: ${v.hours} ש'` : `${_esc(name)}: ${v.count}`)
        .join(' · ');
      const label = hasHours ? 'שעות בפועל' : 'מספר מפגשים (אין נתוני שעות ישנים לרשומות אלה)';
      // 2026-09-09: תיקון — הצגת תווית קריאה ("טסט" / סוג ספציפי) במקום הערך
      // הפנימי "__test__" כשמסננים לפי טסט.
      const _missionLabel = missionFilter === '__test__'
        ? (document.getElementById('lb-test-subtype')?.value || 'טסטים (כל הסוגים)')
        : missionFilter;
      summaryEl.innerHTML += `<div style="font-weight:normal;font-size:12px;color:#555;margin-top:6px;">פירוט "${_esc(_missionLabel)}" לפי מדריך (${label}): ${breakdown}</div>`;
    }
  }
}

function exportLessonBreakdownCSV() {
  const rows = _lbFilteredRows();
  const csvRows = [['תאריך', 'מדריך', 'חניך', 'משימה', 'מספרי שיעור', 'שעות נוספות', 'תוצאה', 'ציון ממוצע', 'הערה']];
  const _resultTxt = r => r.testResult === 'pass' ? 'עבר' : r.testResult === 'fail' ? 'לא עבר' : '';
  rows.forEach(r => csvRows.push([r.date, r.ins, r.traineeName, r.mission, r.lessonNums, r.extraHours || '', _resultTxt(r), r.avgScore != null ? r.avgScore.toFixed(1) : '', r.note]));
  const csv = csvRows.map(row => row.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'lesson_breakdown_' + _localDateStr(new Date()) + '.csv';
  a.click();
  URL.revokeObjectURL(url);
}

async function exportTaskTypeReport(){
  const {start,end,label}=_resolveReportDates();
  const byTask={}; // taskId -> {label, count, hours, instrs:Set}

  const d=new Date(start+'T12:00:00');
  const endD=new Date(end+'T12:00:00');
  while(d<=endD){
    const dateStr=_localDateStr(d);
    (schedData[dateStr]||[]).forEach(e=>{
      if(!e.task)return; // ללא משימה — לא נספר
      const tDef=taskDefs.find(t=>t.id===e.task)||{label:e.task};
      const key=e.task;
      if(!byTask[key])byTask[key]={label:tDef.label,count:0,hours:0,instrs:new Set()};
      const b=byTask[key];
      b.count++;
      b.instrs.add(e.name);
      const sh=SHIFT_HOURS[e.shift]||{};
      const s=e.shift==='custom'?e.startTime:sh.s;
      const en=e.shift==='custom'?e.endTime:sh.e;
      if(s&&en){
        let mins=timeToMin(en)-timeToMin(s);
        if(mins<0)mins+=24*60; // משמרת חוצה חצות
        b.hours+=mins/60;
      }
    });
    d.setDate(d.getDate()+1);
  }

  const sorted=Object.values(byTask).sort((a,b)=>b.count-a.count);
  const rows=[['סוג משימה','כמות שיבוצים','סה"כ שעות','מדריכים/חונכים מעורבים'],
    ...sorted.map(b=>[b.label,b.count,+b.hours.toFixed(1),b.instrs.size])];

  const kpis=sorted.slice(0,4).map(b=>({n:b.count,l:b.label,color:'#1a5276'}));
  _openCsvPreviewWindow(`דוח ביצועי משימות — ${label}`, rows, `ביצועי_משימות_${label}.csv`, kpis);
  showToast(`📄 דוח ביצועי משימות (${label}) נפתח לתצוגה מקדימה`,'success');
}

// Badge update is called after schedule sync (hooked via renderCalendar)



// ══════════════════════════════════════════════════════════════════════
// DASHBOARD TABS
// ════════════════════════════════════

// ══════════════════════════════════════════════════════════════════════
// FEATURE A: Segment Load Analysis
// ══════════════════════════════════════════════════════════════════════

// _monthHistoryCache is populated by loadMonthlyDash
let _monthHistoryCache={};
window._clearMonthCache=()=>{_monthHistoryCache={};_monthHistoryCacheLoading=false;};
let _monthHistoryCacheLoading=false;
window._resetMonthlyDash=()=>{if(typeof _monthlyDashDate!=='undefined')_monthlyDashDate=new Date();_monthHistoryCache={};_monthlyDashRange=null;};

// cache loaded inline in loadMonthlyDash

function renderSegmentAnalysis(){
  const wrap=document.getElementById('segmentChartWrap');
  if(!wrap)return;

  const segData={};
  const hourBuckets={}; // seg → [0..23] counts
  SEG_OPTIONS.forEach(id=>{segData[id]=0;hourBuckets[id]=new Array(24).fill(0);});

  for(const dayTrips of Object.values(_monthHistoryCache)){
    for(const t of dayTrips){
      // For confirmed trips use actual timeline; for planned use route segments
      const segsToCount = (t.timeline&&t.timeline.length)
        ? t.timeline
        : (t.route||[]).filter(r=>r.id&&r.id!=='TURN'&&r.id!=='TURN_ORA').map(r=>({id:r.id,startMin:0}));
      segsToCount.forEach(seg=>{
        if(segData[seg.id]===undefined)return;
        segData[seg.id]++;
        const hour=Math.floor((seg.startMin||0)/60);
        if(hourBuckets[seg.id]&&hour>=0&&hour<24)hourBuckets[seg.id][hour]++;
      }); // end segsToCount.forEach
    }
  }

  const totalAll=Object.values(segData).reduce((a,b)=>a+b,0)||1;

  // Bar chart of segment counts
  const maxCount=Math.max(...Object.values(segData),1);
  const segColors={'D3':'#2980b9','D4':'#1a5276','N1':'#8e44ad','N2':'#6c3483',
                   'L1':'#27ae60','L2':'#1e8449','O1':'#e67e22','O2':'#ca6f1e'};

  const barsHtml=SEG_OPTIONS.map(id=>{
    const count=segData[id]||0;
    const pct=Math.round((count/totalAll)*100);
    const barW=Math.round((count/maxCount)*100);
    const col=segColors[id]||'#888';
    // Peak hours for this segment
    const hrs=hourBuckets[id];
    const peakHour=hrs.indexOf(Math.max(...hrs));
    const peakLabel=count>0?`שיא: ${peakHour}:00`:'—';
    return`<div style="background:#f8faff;border-radius:9px;padding:12px 14px;border:1px solid #dde6f0;">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:6px;">
        <span style="font-size:15px;font-weight:bold;color:${col};">${id}</span>
        <span style="font-size:18px;font-weight:bold;color:${col};">${count}</span>
      </div>
      <div style="background:#e8eef6;border-radius:4px;height:10px;overflow:hidden;margin-bottom:5px;">
        <div style="width:${barW}%;height:100%;background:${col};border-radius:4px;transition:width .4s;"></div>
      </div>
      <div style="display:flex;justify-content:space-between;font-size:11px;color:#888;">
        <span>${pct}% מסה"כ</span><span>${peakLabel}</span>
      </div>
    </div>`;
  }).join('');

  // Hourly heatmap (6:00–20:00) across all segments
  const hourTotals=new Array(24).fill(0);
  SEG_OPTIONS.forEach(id=>{
    hourBuckets[id].forEach((v,h)=>hourTotals[h]+=v);
  });
  const maxHour=Math.max(...hourTotals,1);
  const heatHtml=Array.from({length:15},(_, i)=>i+5).map(h=>{
    const v=hourTotals[h]||0;
    const intensity=Math.round((v/maxHour)*100);
    const bg=`rgba(41,128,185,${(intensity/100)*0.85+0.07})`;
    const textCol=intensity>50?'white':'#333';
    return`<div style="flex:1;text-align:center;padding:10px 2px;background:${bg};border-radius:4px;">
      <div style="font-size:10px;color:${textCol};font-weight:bold;">${h}:00</div>
      <div style="font-size:13px;font-weight:bold;color:${textCol};">${v}</div>
    </div>`;
  }).join('');

  wrap.innerHTML=`
    ${barsHtml}
    <div style="grid-column:1/-1;background:#f8faff;border-radius:9px;padding:14px;border:1px solid #dde6f0;">
      <div style="font-size:12px;font-weight:bold;color:#444;margin-bottom:10px;">⏰ עומס לפי שעה (כל המקטעים)</div>
      <div style="display:flex;gap:3px;align-items:flex-end;">${heatHtml}</div>
    </div>`;
}

// ══════════════════════════════════════════════════════════════════════
// FEATURE B: Timesheet / Attendance Sheet
// ══════════════════════════════════════════════════════════════════════

async function renderTimesheet(){
  const tbody=document.getElementById('timesheetBody');
  if(!tbody)return;

  // 2026-09-15, דיון #227 שלב 2: יום-אחר-יום על טווח כללי (_dashPeriodStrs)
  // במקום לולאת daysInMonth קשיחה — עובד זהה לחודש רגיל וגם לטווח מותאם.
  const _period=_dashPeriodStrs();
  const rows=[];

  const SHIFT_H={morning:{s:'06:00',e:'14:30'},afternoon:{s:'14:00',e:'22:00'},evening:{s:'13:30',e:'22:00'}};
  const lsSchedRaw=localStorage.getItem('v100_sched_all');
  const lsSched=lsSchedRaw?JSON.parse(lsSchedRaw):{};

  const _d=new Date(_period.start+'T12:00:00');
  const _pEnd=new Date(_period.end+'T12:00:00');
  while(_d<=_pEnd){
    const dateStr=_localDateStr(_d);
    const dayEntries=schedData[dateStr]||[];
    const allEntries=[...(lsSched[dateStr]||[]),...dayEntries.filter(e=>!(lsSched[dateStr]||[]).some(x=>x.id===e.id))];

    const dayDate=new Date(dateStr+'T12:00:00');
    const dayLabel=dayDate.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});

    allEntries.forEach(entry=>{
      if(!entry.name)return;
      const sh=SHIFT_H[entry.shift]||{s:entry.startTime||'07:00',e:entry.endTime||'15:30'};
      const startStr=entry.shift==='custom'?(entry.startTime||sh.s):sh.s;
      const endStr=entry.shift==='custom'?(entry.endTime||sh.e):sh.e;
      const entryMin=timeToMin(startStr);
      const exitMin=timeToMin(endStr);
      const shiftHours=((exitMin-entryMin)/60).toFixed(1);

      // Get trip data for this instructor on this day from cache
      const dayTrips=(_monthHistoryCache[dateStr]||[]).filter(t=>t.name===entry.name);
      const tripCount=dayTrips.length;
      // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים,
      // וגם דיפו — כאן בעבר לא טופל דיפו כלל).
      const _tripStats=dayTrips.reduce((a,t)=>{const ls=_tripLessonStats(t);return{min:a.min+ls.minutes,lessons:a.lessons+ls.lessons};},{min:0,lessons:0});
      const tripMin=_tripStats.min;
      const lessons=Math.round(_tripStats.lessons);
      const delays=dayTrips.filter(t=>t.delayMin>0).length;
      const taskDef=taskDefs.find(t=>t.id===entry.task)||{label:entry.task||'?',icon:'📋'};

      rows.push({date:dateStr,dayLabel,name:entry.name,
        entry:startStr,exit:endStr,
        hoursStr:shiftHours,
        lessons:tripCount?lessons:'—',
        delays,tripCount,
        task:taskDef.icon+' '+taskDef.label,
        status:entry.status||'approved',
        note:entry.note||''});
    });
    _d.setDate(_d.getDate()+1);
  }

  if(!rows.length){
    tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#aaa;padding:20px;">אין שיבוצים לתקופה זו</td></tr>';
    return;
  }

  const STATUS_CLR={approved:'#27ae60',pending:'#e67e22',rejected:'#e74c3c'};
  const STATUS_LBL={approved:'✅ מאושר',pending:'⏳ ממתין',rejected:'❌ נדחה'};

  tbody.innerHTML=rows.map(r=>`<tr>
    <td><b>${_esc(r.name)}</b></td>
    <td style="font-size:12px;color:#888;">${r.dayLabel}</td>
    <td style="font-size:11px;color:#555;">${r.task}</td>
    <td style="font-weight:bold;color:#27ae60;">${r.entry}</td>
    <td style="font-weight:bold;color:#e74c3c;">${r.exit}</td>
    <td style="text-align:center;font-weight:bold;">${r.hoursStr} שע'</td>
    <td style="text-align:center;font-weight:bold;color:#2980b9;">${r.lessons}</td>
    <td style="text-align:center;color:${STATUS_CLR[r.status]||'#888'};font-size:11px;font-weight:bold;">${STATUS_LBL[r.status]||r.status}</td>
    <td style="font-size:11px;color:#e67e22;">${_esc(r.note||'')}</td>
  </tr>`).join('');

  // Update header to reflect new columns
  const thead=document.getElementById('timesheetBody')?.closest('table')?.querySelector('thead tr');
  if(thead){
    thead.innerHTML=`<th>מדריך</th><th>תאריך</th><th>משימה</th><th>כניסה</th><th>יציאה</th><th>שעות</th><th>שיעורים</th><th>סטטוס</th><th>הערה</th>`;
  }

  window._timesheetRows=rows;
}


async function exportTimesheetCSV(){
  if(!window._timesheetRows)await renderTimesheet();
  const rows=window._timesheetRows||[];
  if(!rows.length){showToast('אין נתונים לייצוא','warning');return;}
  const label=_dashPeriodStrs().label;
  const csvRows=[['מדריך','תאריך','שעת כניסה','שעת יציאה','שעות נסיעה','שיעורים','עיכובים'],
    ...rows.map(r=>[r.name,r.date,r.entry,r.exit,r.hoursStr,r.lessons,r.delays])
  ];
  _openCsvPreviewWindow(`גיליון נוכחות — ${label}`, csvRows, `נוכחות_${label}.csv`,
    [{n:rows.length,l:'רשומות'}]);
  showToast(`📄 גיליון נוכחות ${label} נפתח לתצוגה מקדימה`,'success');
}

// Hook renderTimesheet into tab switch
// render hooks merged into switchDashTab directly

// ══════════════════════════════════════════════════════════════════════
// FEATURE C: Period Comparison
// ══════════════════════════════════════════════════════════════════════

// 2026-09-15, דיון #227 שלב 2: הוחלף מ-<select> חודשים ל-4 שדות טווח חופשי.
// ברירת מחדל (אם ריקים) — בדיוק כמו קודם: חודש נוכחי מול החודש הקודם.
function initCompareSelects(){
  const sA=document.getElementById('compareStartA'), eA=document.getElementById('compareEndA');
  const sB=document.getElementById('compareStartB'), eB=document.getElementById('compareEndB');
  if(!sA||!eA||!sB||!eB||sA.value)return; // כבר מולא — לא לדרוס בחירת משתמש
  const now=new Date();
  const mA0=new Date(now.getFullYear(),now.getMonth(),1);
  const mA1=new Date(now.getFullYear(),now.getMonth()+1,0);
  const mB0=new Date(now.getFullYear(),now.getMonth()-1,1);
  const mB1=new Date(now.getFullYear(),now.getMonth(),0);
  sA.value=_localDateStr(mA0); eA.value=_localDateStr(mA1);
  sB.value=_localDateStr(mB0); eB.value=_localDateStr(mB1);
}

async function renderComparison(){
  const body=document.getElementById('compareBody');
  if(!body)return;
  initCompareSelects(); // ממלא ברירת מחדל אם ריק
  const sA=document.getElementById('compareStartA'), eA=document.getElementById('compareEndA');
  const sB=document.getElementById('compareStartB'), eB=document.getElementById('compareEndB');
  if(!sA||!eA||!sB||!eB)return;
  const startA=sA.value,endA=eA.value,startB=sB.value,endB=eB.value;
  if(!startA||!endA||!startB||!endB){showToast('יש למלא את שתי התקופות במלואן','warning');return;}
  if(startA>endA||startB>endB){showToast('תאריך התחלה אחרי תאריך סיום באחת התקופות','warning');return;}
  if(startA===startB&&endA===endB){
    showToast('בחר שתי תקופות שונות','warning');return;
  }
  body.innerHTML='<div style="color:#aaa;font-size:13px;padding:20px;text-align:center;">⏳ טוען השוואה...</div>';
  showToast('⏳ טוען נתוני השוואה...','info');

  const [dataA,dataB]=await Promise.all([
    loadDateRangeHistory(startA,endA),
    loadDateRangeHistory(startB,endB)
  ]);

  const _fmt=(s,e)=>{
    const sd=new Date(s+'T12:00:00'), ed=new Date(e+'T12:00:00');
    if(s===_localDateStr(new Date(sd.getFullYear(),sd.getMonth(),1))&&e===_localDateStr(new Date(sd.getFullYear(),sd.getMonth()+1,0)))
      return sd.toLocaleDateString('he-IL',{month:'long',year:'numeric'}); // חודש שלם — תווית קצרה כמו קודם
    return sd.toLocaleDateString('he-IL',{day:'numeric',month:'short'})+'–'+ed.toLocaleDateString('he-IL',{day:'numeric',month:'short',year:'numeric'});
  };
  const labelA=_fmt(startA,endA);
  const labelB=_fmt(startB,endB);

  // Aggregate per instructor for each month
  function aggregateMonth(data){
    const stats={};
    for(const dayTrips of Object.values(data)){
      for(const t of dayTrips){
        if(!t.name)continue;
        if(!stats[t.name])stats[t.name]={trips:0,lessons:0,minutes:0,delays:0};
        const s=stats[t.name];
        s.trips++;
        // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים).
        const _ls=_tripLessonStats(t);
        s.minutes+=_ls.minutes;
        s.lessons+=_ls.lessons;
        if(t.delayMin>0)s.delays++;
      }
    }
    return stats;
  }

  const statsA=aggregateMonth(dataA);
  const statsB=aggregateMonth(dataB);

  // All instructors across both months
  const allNames=[...new Set([...Object.keys(statsA),...Object.keys(statsB)])].sort();

  if(!allNames.length){
    body.innerHTML='<div style="color:#aaa;font-size:13px;padding:20px;text-align:center;">אין נתונים לאחד מהחודשים. נסיעות נשמרות בהיסטוריה רק מאז עדכון המערכת.</div>';
    return;
  }

  // KPI summary row
  const totalA={trips:0,lessons:0,delays:0};
  const totalB={trips:0,lessons:0,delays:0};
  Object.values(statsA).forEach(s=>{totalA.trips+=s.trips;totalA.lessons+=s.lessons;totalA.delays+=s.delays;});
  Object.values(statsB).forEach(s=>{totalB.trips+=s.trips;totalB.lessons+=s.lessons;totalB.delays+=s.delays;});

  function diffBadge(a,b,higherIsBetter=true){
    if(b===0)return'';
    const diff=a-b;
    const pct=Math.round((diff/b)*100);
    if(pct===0)return`<span style="font-size:11px;color:#888;">= זהה</span>`;
    const good=higherIsBetter?diff>0:diff<0;
    const col=good?'#27ae60':'#e74c3c';
    const arrow=diff>0?'▲':'▼';
    return`<span style="font-size:11px;color:${col};font-weight:bold;">${arrow}${Math.abs(pct)}%</span>`;
  }

  const kpiHtml=`
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px;">
      ${[
        {label:'נסיעות',a:totalA.trips,b:totalB.trips,hi:true},
        {label:'שיעורים',a:Math.round(totalA.lessons),b:Math.round(totalB.lessons),hi:true},
        {label:'עיכובים',a:totalA.delays,b:totalB.delays,hi:false},
      ].map(k=>`<div style="background:#f8faff;border-radius:9px;padding:12px;border:1px solid #dde6f0;text-align:center;">
        <div style="font-size:11px;color:#888;margin-bottom:6px;">${_esc(k.label)}</div>
        <div style="display:flex;justify-content:center;align-items:baseline;gap:10px;">
          <div><div style="font-size:11px;color:#666;">${labelA}</div><div style="font-size:20px;font-weight:bold;color:#2980b9;">${k.a}</div></div>
          <div style="font-size:18px;color:#ccc;">→</div>
          <div><div style="font-size:11px;color:#666;">${labelB}</div><div style="font-size:20px;font-weight:bold;color:#8e44ad;">${k.b}</div></div>
        </div>
        <div style="margin-top:4px;">${diffBadge(k.b,k.a,k.hi)}</div>
      </div>`).join('')}
    </div>`;

  // Per-instructor comparison table
  const tableRows=allNames.map(name=>{
    const a=statsA[name]||{trips:0,lessons:0,delays:0};
    const b=statsB[name]||{trips:0,lessons:0,delays:0};
    // 2026-09-15, לפי בקשת לביא (#237): "שיעורים שבוצעו" הם תמיד מספר שלם —
    // מעוגל כאן לפני החישוב וההצגה, כדי שגם ההפרש (diffStr) יהיה עקבי (שלם
    // פחות שלם = שלם), לא רק התאים הבודדים.
    const aLessons=Math.round(a.lessons), bLessons=Math.round(b.lessons);
    const lessDiff=bLessons-aLessons;
    const diffCol=lessDiff>0?'#27ae60':lessDiff<0?'#e74c3c':'#888';
    const diffStr=lessDiff===0?'—':(lessDiff>0?'+':'')+lessDiff;
    return`<tr>
      <td><b>${name}</b></td>
      <td style="text-align:center;">${a.trips}</td>
      <td style="text-align:center;font-weight:bold;color:#2980b9;">${aLessons}</td>
      <td style="text-align:center;">${b.trips}</td>
      <td style="text-align:center;font-weight:bold;color:#8e44ad;">${bLessons}</td>
      <td style="text-align:center;font-weight:bold;color:${diffCol};">${diffStr}</td>
    </tr>`;
  }).join('');

  body.innerHTML=kpiHtml+`
    <div style="overflow-x:auto;">
      <table class="mgmt-table" style="width:100%;min-width:480px;">
        <thead>
          <tr style="background:#eaf4fd;">
            <th rowspan="2">מדריך</th>
            <th colspan="2" style="text-align:center;color:#2980b9;">${labelA}</th>
            <th colspan="2" style="text-align:center;color:#8e44ad;">${labelB}</th>
            <th rowspan="2">שינוי שיעורים</th>
          </tr>
          <tr style="background:#f0f8ff;">
            <th style="font-size:11px;">נסיעות</th><th style="font-size:11px;">שיעורים</th>
            <th style="font-size:11px;">נסיעות</th><th style="font-size:11px;">שיעורים</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>`;

  // Add non-trip tasks comparison
  try{
    const [rptA,rptB]=await Promise.all([
      loadDateRangeTaskReports(startA,endA),
      loadDateRangeTaskReports(startB,endB)
    ]);
    const _aggTasks=(rpts)=>{
      const byTask={};
      Object.values(rpts).forEach(r=>{
        if(!byTask[r.taskId])byTask[r.taskId]={label:r.taskLabel||r.taskId,qty:0,dur:0,count:0};
        byTask[r.taskId].qty+=(r.quantity||0);
        byTask[r.taskId].dur+=(r.duration||0);
        byTask[r.taskId].count++;
      });
      return byTask;
    };
    const taskA=_aggTasks(rptA), taskB=_aggTasks(rptB);
    const allTids=[...new Set([...Object.keys(taskA),...Object.keys(taskB)])];
    if(allTids.length){
      const taskRows=allTids.map(tid=>{
        const tDef=taskDefs.find(t=>t.id===tid)||{label:tid,icon:'📋'};
        const a=taskA[tid]||{qty:0,dur:0,count:0};
        const b=taskB[tid]||{qty:0,dur:0,count:0};
        const diff=b.qty-a.qty;
        const diffTag=diff===0?'—':diff>0?`<span style="color:#27ae60;">▲${diff}</span>`:`<span style="color:#e74c3c;">▼${Math.abs(diff)}</span>`;
        return`<tr style="border-bottom:1px solid #f5f5f5;">
          <td style="padding:6px 10px;">${_esc(tDef.icon||'📋')} ${_esc(tDef.label)}</td>
          <td style="text-align:center;font-weight:bold;">${a.qty}</td><td style="text-align:center;color:#888;">${(a.dur/60).toFixed(1)} שע'</td>
          <td style="text-align:center;font-weight:bold;">${b.qty}</td><td style="text-align:center;color:#888;">${(b.dur/60).toFixed(1)} שע'</td>
          <td style="text-align:center;">${diffTag}</td>
        </tr>`;
      }).join('');
      const taskSection=`<div style="margin-top:16px;">
        <div style="font-size:12px;font-weight:bold;color:#888;margin-bottom:8px;">📋 השוואת משימות</div>
        <table style="width:100%;border-collapse:collapse;background:white;border-radius:10px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.06);">
          <thead><tr style="background:#f5f0ff;">
            <th style="padding:7px 10px;font-size:11px;text-align:right;color:#555;border-bottom:2px solid #d9c8f5;">משימה</th>
            <th colspan="2" style="text-align:center;font-size:11px;color:#555;border-bottom:2px solid #d9c8f5;">${labelA}</th>
            <th colspan="2" style="text-align:center;font-size:11px;color:#555;border-bottom:2px solid #d9c8f5;">${labelB}</th>
            <th style="text-align:center;font-size:11px;color:#555;border-bottom:2px solid #d9c8f5;">שינוי</th>
          </tr></thead>
          <tbody>${taskRows}</tbody>
        </table>
      </div>`;
      const body=document.getElementById('compareBody');
      if(body)body.innerHTML+=taskSection;
    }
  }catch(e){console.warn('Task comparison:',e);}

  showToast('✅ השוואה הושלמה','success');
}



// ══════════════════════════════════════════════════════════════════════
// FEATURE 1: Coverage Gap Alerts
// ══════════════════════════════════════════════════════════════════════

function checkCoverageAlerts(){
  const banner=document.getElementById('coverageAlertsBanner');
  const list=document.getElementById('coverageAlertsList');
  if(!banner||!list)return;

  // Relevant only above the schedule table — never force it visible from another tab
  const activeTab=(typeof _v100ActiveTab!=='undefined')?_v100ActiveTab:'planner';
  if(activeTab!=='sched'){ banner.style.display='none'; return; }

  const today=new Date();
  const uncovered=[];

  for(let d=0;d<7;d++){
    const dt=new Date(today);
    dt.setDate(today.getDate()+d);
    const dateStr=dt.toISOString().slice(0,10);
    const dayLabel=dt.toLocaleDateString('he-IL',{weekday:'long',day:'numeric',month:'short'});

    // Count approved entries for this day
    const entries=schedData[dateStr]||[];
    const approved=entries.filter(e=>e.status==='approved'||e.status==='pending');

    if(!approved.length){
      uncovered.push(dayLabel);
    }
  }

  if(uncovered.length>0){
    banner.style.display='block';
    list.innerHTML=uncovered.map(d=>`<span style="display:inline-block;background:#faeeda;border-radius:5px;padding:2px 8px;margin:2px 3px 2px 0;border:1px solid #f0c050;">📅 ${d}</span>`).join('');
  } else {
    banner.style.display='none';
  }
}



// ══════════════════════════════════════════════════════════════════════
// FEATURE 2: Coverage % per Week
// ══════════════════════════════════════════════════════════════════════

function initCoverageWeekSelect(){
  const sel=document.getElementById('coverageWeekSel');
  if(!sel||sel.options.length>0)return;
  const today=new Date();
  for(let w=-2;w<=4;w++){
    const monday=new Date(today); // actually Sunday
    monday.setDate(today.getDate()-(today.getDay()%7)+w*7);
    const sunday=new Date(monday);sunday.setDate(monday.getDate()+6);
    const val=monday.toISOString().slice(0,10);
    const label=monday.toLocaleDateString('he-IL',{day:'numeric',month:'short'})+' – '+sunday.toLocaleDateString('he-IL',{day:'numeric',month:'short'});
    const opt=document.createElement('option');
    opt.value=val;opt.textContent=label;
    if(w===0)opt.selected=true;
    sel.appendChild(opt);
  }
}

async function renderCoverageTab(){
  const sel=document.getElementById('coverageWeekSel');
  const body=document.getElementById('coverageBody');
  if(!sel||!body)return;

  body.innerHTML='<div style="color:#aaa;font-size:13px;text-align:center;padding:14px;">⏳ טוען...</div>';

  // Load schedule data for the selected week from Firebase if needed
  const monday=new Date(sel.value+'T12:00:00');
  const days=[];
  for(let i=0;i<7;i++){
    const d=new Date(monday);d.setDate(monday.getDate()+i);
    days.push(_localDateStr(d));
  }

  // Load schedule for each day in week (from Firebase or in-memory)
  const weekSched={...schedData}; // start with current in-memory
  if(window._fbDb){
    await Promise.all(days.map(async date=>{
      if(!weekSched[date]){
        try{
          const snap=await _fbGet(_fbRef(_db,schedPathForDate(date)+'/'+date));
          if(snap.exists()) weekSched[date]=Object.values(snap.val());
        }catch(e){}
      }
    }));
  }

  // Per instructor coverage
  const instrCoverage={};
  _instrNames.forEach(name=>instrCoverage[name]={approved:0,pending:0,total:0});

  days.forEach(date=>{
    (schedData[date]||[]).forEach(e=>{
      if(!instrCoverage[e.name])instrCoverage[e.name]={approved:0,pending:0,total:0};
      instrCoverage[e.name].total++;
      if(e.status==='approved')instrCoverage[e.name].approved++;
      else if(e.status==='pending')instrCoverage[e.name].pending++;
    });
  });

  // Per-day coverage (how many instructors have something)
  const dayCoverage=days.map(date=>{
    const entries=weekSched[date]||[];
    const approvedCount=entries.filter(e=>e.status==='approved'||e.status==='pending').length;
    const d=new Date(date+'T12:00:00');
    return {date,label:d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric'}),count:approvedCount};
  });

  const allNames=Object.keys(instrCoverage).filter(n=>instrCoverage[n].total>0||_instrNames.includes(n));
  if(!allNames.length){body.innerHTML='<div style="color:#aaa;text-align:center;padding:20px;font-size:13px;">אין מדריכים מוגדרים</div>';return;}

  // Day coverage heat row
  const dayHeat=dayCoverage.map(d=>{
    const bg=d.count===0?'#faeeda':d.count<=2?'#fff3cd':'#d4edda';
    const txtCol=d.count===0?'#856404':d.count<=2?'#856404':'#155724';
    return`<td style="text-align:center;background:${bg};border-radius:6px;padding:8px 4px;font-size:12px;color:${txtCol};font-weight:bold;">${d.count}<br><span style="font-size:10px;font-weight:normal;">${d.label}</span></td>`;
  }).join('');

  // Per-instructor rows
  const instrRows=allNames.sort().map(name=>{
    const s=instrCoverage[name];
    const covPct=Math.round((s.total/7)*100);
    const appPct=s.total>0?Math.round((s.approved/s.total)*100):0;
    const bgCov=covPct>=80?'#d4edda':covPct>=50?'#fff3cd':'#faeeda';
    const colCov=covPct>=80?'#155724':covPct>=50?'#856404':'#721c24';

    // Which days does this instructor have?
    const instrDays=days.map(date=>{
      const entry=(schedData[date]||[]).find(e=>e.name===name);
      if(!entry)return`<td style="text-align:center;color:#ddd;">—</td>`;
      const statusIcon={approved:'✅',pending:'⏳',rejected:'❌'}[entry.status]||'❓';
      const shiftLabel=SHIFT_LABELS[entry.shift]||(entry.shift==='custom'?`${entry.startTime||''}–${entry.endTime||''}`:'?');
      return`<td style="text-align:center;font-size:11px;">${statusIcon}<br><span style="color:#888;">${shiftLabel}</span></td>`;
    }).join('');

    return`<tr>
      <td><b>${name}</b></td>
      ${instrDays}
      <td style="text-align:center;background:${bgCov};border-radius:5px;font-weight:bold;color:${colCov};">${covPct}%</td>
      <td style="text-align:center;font-size:12px;color:#666;">${s.approved}✅ ${s.pending}⏳</td>
    </tr>`;
  }).join('');

  body.innerHTML=`
    <div style="overflow-x:auto;">
      <table class="mgmt-table" style="width:100%;min-width:600px;">
        <thead>
          <tr style="background:#f0f4f8;">
            <th>מדריך</th>
            ${dayCoverage.map(d=>`<th style="font-size:11px;white-space:nowrap;">${_esc(d.label)}</th>`).join('')}
            <th>כיסוי</th>
            <th>סטטוס</th>
          </tr>
          <tr style="background:#fffbf0;">
            <td style="font-size:11px;color:#888;font-weight:500;">כיסוי יומי</td>
            ${dayHeat}
            <td colspan="2"></td>
          </tr>
        </thead>
        <tbody>${instrRows}</tbody>
      </table>
    </div>`;
}

// ══════════════════════════════════════════════════════════════════════
// FEATURE 3: Route Efficiency Analysis
// ══════════════════════════════════════════════════════════════════════

function renderEfficiencyTab(){
  const body=document.getElementById('efficiencyBody');
  if(!body)return;

  if(!Object.keys(_monthHistoryCache).length){
    body.innerHTML='<div style="color:#aaa;font-size:13px;padding:20px;text-align:center;">טען נתונים תחילה מלשונית הדשבורד</div>';
    return;
  }

  // Analyze route patterns from history
  // routeKey → {count, totalLessons, totalMin, delays, routeChanges, instructors Set, changeReasons[]}
  const routeStats={};

  for(const dayTrips of Object.values(_monthHistoryCache)){
    for(const t of dayTrips){
      // Include ALL trips — use route theoretical duration as fallback when no timeline
      const routeKey=_routeLabel(t);
      if(!routeKey)continue;
      const isConfirmed=!!(t.timeline&&t.timeline.length);
      // Duration: actual from timeline or theoretical from route segments
      const dur=isConfirmed
        ? (t.timeline[t.timeline.length-1].endMin||0)-(t.timeline[0].startMin||0)
        : (t.route||[]).reduce((a,r)=>a+(r.t||0),0);
      if(!dur)continue; // skip if no duration data at all

      if(!routeStats[routeKey])routeStats[routeKey]={
        count:0,confirmed:0,totalLessons:0,totalMin:0,
        delays:0,routeChanges:0,changeReasons:[],instructors:new Set()
      };
      const s=routeStats[routeKey];
      s.count++;
      if(isConfirmed)s.confirmed++;
      s.totalMin+=dur;
      s.totalLessons+=dur/45;
      if(isConfirmed&&t.delayMin>0)s.delays++;
      // ── Route-change tracking ──
      if(t.routeVariant>0){
        s.routeChanges++;
        if(t.routeReason||t.delayNote)
          s.changeReasons.push((t.routeReason||t.delayNote||'').trim());
      }
      if(t.name)s.instructors.add(t.name);
    }
  }

  const routes=Object.entries(routeStats)
    .map(([key,s])=>({
      key,count:s.count,confirmed:s.confirmed,
      plannedOnly:s.count-s.confirmed,
      confirmedPct:Math.round((s.confirmed/s.count)*100),
      avgLessons:s.totalLessons/s.count,
      avgMin:s.totalMin/s.count,
      lessonsPerHour:(s.totalLessons/s.count)/(s.totalMin/s.count/60),
      delays:s.delays,
      delayPct:s.confirmed>0?Math.round(s.delays/s.confirmed*100):0,
      routeChanges:s.routeChanges,
      changePct:Math.round(s.routeChanges/s.count*100),
      changeReasons:[...new Set(s.changeReasons)].slice(0,3),
      instrCount:s.instructors.size,
      instructors:[...s.instructors].join(', ')
    }))
    .sort((a,b)=>b.count-a.count)
    .slice(0,12);

  if(!routes.length){
    body.innerHTML='<div style="color:#aaa;font-size:13px;padding:20px;text-align:center;">אין מסלולים בהיסטוריה</div>';
    return;
  }

  const maxLPH=Math.max(...routes.map(r=>r.lessonsPerHour),1);
  const maxCount=Math.max(...routes.map(r=>r.count),1);

  const rows=routes.map((r,i)=>{
    const eff=Math.round((r.lessonsPerHour/maxLPH)*100);
    const effCol=eff>=75?'#27ae60':eff>=50?'#f39c12':'#e74c3c';
    const rankBg=['#ffd700','#c0c0c0','#cd7f32'][i]||'transparent';
    const rankCol=['#856404','#555','#7d3c00'][i]||'transparent';
    // Delays cell
    const delayCol=r.delayPct>30?'#e74c3c':r.delayPct>10?'#e67e22':'#27ae60';
    const delayTip=r.delays+' עיכובים מתוך '+r.count+' ביצועים ('+r.delayPct+'%)';
    // Route-changes cell
    const rcCol=r.changePct>20?'#c0392b':r.changePct>5?'#e67e22':'#888';
    const rcTip=r.changeReasons.length?'סיבות: '+r.changeReasons.join(' | '):'';
    return`<tr>
      <td style="text-align:center;">
        ${i<3?`<span style="display:inline-block;width:22px;height:22px;line-height:22px;border-radius:50%;background:${rankBg};color:${rankCol};font-size:11px;font-weight:bold;">${i+1}</span>`:i+1}
      </td>
      <td style="font-family:monospace;font-size:12px;color:#2980b9;font-weight:bold;">${_esc(r.key)}</td>
      <td style="text-align:center;">
        <div style="background:#eee;border-radius:4px;height:8px;width:60px;overflow:hidden;display:inline-block;vertical-align:middle;margin-left:4px;">
          <div style="width:${Math.round(r.confirmed/maxCount*100)}%;height:100%;background:#27ae60;border-radius:4px;"></div>
        </div>
        <span style="font-size:12px;font-weight:bold;">${r.confirmed}</span>
        ${r.plannedOnly>0?`<small style="color:#e67e22;font-size:10px;display:block;">+${r.plannedOnly} מתוכנן</small>`:''}
      </td>
      <td style="text-align:center;font-weight:bold;">${r.avgLessons.toFixed(1)}</td>
      <td style="text-align:center;">${Math.round(r.avgMin)} דק'</td>
      <td style="text-align:center;font-weight:bold;color:${effCol};">
        ${r.lessonsPerHour.toFixed(2)}
        <div style="background:#eee;border-radius:4px;height:6px;overflow:hidden;margin-top:3px;">
          <div style="width:${eff}%;height:100%;background:${effCol};border-radius:4px;"></div>
        </div>
      </td>
      <td style="text-align:center;" title="${delayTip}">
        <span style="font-weight:bold;color:${delayCol};">${r.delays}</span>
        <small style="color:#aaa;display:block;font-size:10px;">${r.delayPct}%</small>
      </td>
      <td style="text-align:center;" title="${rcTip}">
        ${r.routeChanges>0
          ? `<span style="font-weight:bold;color:${rcCol};">${r.routeChanges}</span><small style="color:#aaa;display:block;font-size:10px;">${r.changePct}%</small>`
          : '<span style="color:#bbb;">—</span>'}
      </td>
      <td style="text-align:center;font-size:11px;color:#555;" title="${_esc(r.instructors)}">${r.instrCount} <small style="color:#aaa;">(${r.instructors.length>30?r.instructors.slice(0,30)+'...':r.instructors})</small></td>
    </tr>`;
  }).join('');

  body.innerHTML=`
    <div style="overflow-x:auto;">
      <table class="mgmt-table" style="width:100%;min-width:640px;">
        <thead><tr>
          <th style="width:36px;">#</th>
          <th>מסלול</th>
          <th style="text-align:center;">בוצע / מתוכנן</th>
          <th style="text-align:center;">שיעורים ממוצע</th>
          <th style="text-align:center;">משך ממוצע</th>
          <th style="text-align:center;">שיעורים/שעה</th>
          <th style="text-align:center;">עיכובים</th>
          <th style="text-align:center;">שינויי מסלול</th>
          <th style="text-align:center;">מדריכים</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
    <div style="font-size:11px;color:#aaa;margin-top:8px;text-align:center;">מוצגים 12 המסלולים הנפוצים ביותר. עיכובים = נסיעות עם השהיה. שינויי מסלול = נסיעות שמסלולן שונה בזמן ביצוע.</div>`;
}

// ══════════════════════════════════════════════════════════════════════
// FEATURE 3B: Delays — unified view (trip-based + unified-daily-based)
// 2026-09-15, לפי בקשת לביא (#232): עד כה נתוני העיכוב נספרו לתוך סה"כ/ממוצע
// בלבד — הסיבות (delayNotes) נאספו אבל מעולם לא הוצגו. window._monthDelayEvents
// נבנה ב-loadMonthlyDash() משני המקורות ("נסיעה"/"סיכום יום"), עם עמודת מקור.
// ══════════════════════════════════════════════════════════════════════

function renderDelaysTab(){
  const body=document.getElementById('delaysBody');
  if(!body)return;
  const events=window._monthDelayEvents||[];
  if(!events.length){
    body.innerHTML='<div style="color:#aaa;font-size:13px;padding:20px;text-align:center;">אין עיכובים רשומים לתקופה זו</div>';
    return;
  }

  const totalMin=events.reduce((a,e)=>a+(e.minutes||0),0);
  const bySource={'נסיעה':0,'סיכום יום':0};
  events.forEach(e=>{bySource[e.source]=(bySource[e.source]||0)+1;});

  const rows=events.map(e=>{
    const srcCol=e.source==='נסיעה'?'#2980b9':'#8e44ad';
    const srcBg=e.source==='נסיעה'?'#eaf4fd':'#f5f0ff';
    const d=new Date(e.date+'T12:00:00');
    const dLabel=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'short'});
    return`<tr style="border-bottom:1px solid #f5f5f5;">
      <td style="padding:7px 10px;font-size:12px;color:#666;white-space:nowrap;">${_esc(dLabel)}</td>
      <td style="padding:7px 10px;font-weight:bold;">${_esc(e.name)}</td>
      <td style="padding:7px 10px;text-align:center;"><span style="background:${srcBg};color:${srcCol};border-radius:12px;padding:2px 10px;font-size:11px;font-weight:bold;">${_esc(e.source)}</span></td>
      <td style="padding:7px 10px;text-align:center;font-weight:bold;color:${e.minutes>=60?'#e74c3c':'#e67e22'};">${_fmtDelayMinutes(e.minutes)}</td>
      <td style="padding:7px 10px;font-size:12px;color:#555;">${e.reason?_esc(e.reason):'<span style="color:#ccc;">—</span>'}</td>
    </tr>`;
  }).join('');

  body.innerHTML=`
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
      <span style="background:#faeeda;color:#854F0B;border-radius:20px;padding:4px 14px;font-size:12px;font-weight:bold;">${events.length} אירועים</span>
      <span style="background:#faeeda;color:#854F0B;border-radius:20px;padding:4px 14px;font-size:12px;font-weight:bold;">${_fmtDelayMinutes(totalMin)} סה"כ</span>
      <span style="background:#eaf4fd;color:#2980b9;border-radius:20px;padding:4px 14px;font-size:12px;">🚌 ${bySource['נסיעה']||0} מנסיעות</span>
      <span style="background:#f5f0ff;color:#8e44ad;border-radius:20px;padding:4px 14px;font-size:12px;">📝 ${bySource['סיכום יום']||0} מסיכום יום</span>
    </div>
    <div style="overflow-x:auto;">
      <table class="mgmt-table" style="width:100%;min-width:560px;">
        <thead><tr>
          <th>תאריך</th><th>מדריך</th><th style="text-align:center;">מקור</th><th style="text-align:center;">עיכוב</th><th>סיבה</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

async function exportDelaysCSV(){
  if(!window._monthDelayEvents)await loadMonthlyDash();
  const events=window._monthDelayEvents||[];
  if(!events.length){showToast('אין עיכובים לייצוא בתקופה זו','warning');return;}
  const label=_dashPeriodStrs().label;
  const csvRows=[['תאריך','מדריך','מקור','דקות עיכוב','סיבה'],
    ...events.map(e=>[e.date,e.name,e.source,e.minutes,e.reason||''])
  ];
  _openCsvPreviewWindow(`עיכובים — ${label}`, csvRows, `עיכובים_${label}.csv`,
    [{n:events.length,l:'אירועים'}]);
  showToast(`📄 דוח עיכובים ${label} נפתח לתצוגה מקדימה`,'success');
}

// ══════════════════════════════════════════════════════════════════════
// FEATURE 4: Audit Log
// ══════════════════════════════════════════════════════════════════════
// 2026-08-19: זו הייתה מערכת לוג שנייה, נפרדת לגמרי מ-_logAction (v100_action_log),
// עם אותה בעיה (localStorage מקומי בלבד) וכיסוי חלקי שונה. אוחדה לתשתית אחת משותפת.

function logAudit(action, details) {
  _logAction(action, details); // כתיבה ל-Firebase (auditLog/{date}) + מירור מקומי
  const panel = document.getElementById('auditLogPanel');
  if (panel && panel.style.display !== 'none') renderAuditLog();
}

async function renderAuditLog(){
  const tbody=document.getElementById('auditBody');
  if(!tbody)return;
  tbody.innerHTML='<tr><td colspan="4" style="text-align:center;color:#aaa;padding:16px;">⏳ טוען מ-Firebase...</td></tr>';
  const log = await _fetchAuditLogRange(30);
  if(!tbody.isConnected)return; // הפאנל נסגר בזמן הטעינה
  if(!log.length){
    tbody.innerHTML='<tr><td colspan="4" style="text-align:center;color:#aaa;padding:16px;">אין רישומים ב-30 הימים האחרונים</td></tr>';
    return;
  }
  const actionColors={
    'שמירת נסיעה':'#2980b9','מחיקת נסיעה':'#e74c3c','עריכת נסיעה':'#8e44ad',
    'אישור שיבוץ':'#27ae60','דחיית שיבוץ':'#e67e22','בקשת שיבוץ':'#3498db',
    'איפוס':'#c0392b','איפוס נסיעות':'#c0392b','הוספת מדריך':'#1abc9c','מחיקת מדריך':'#e74c3c',
    'שינוי הגדרות':'#95a5a6',save_settings:'#95a5a6',login:'#2980b9',demo_on:'#8e44ad',demo_off:'#8e44ad'
  };
  tbody.innerHTML=log.map(e=>{
    const label=_V100_LOG_LABELS[e.type]||e.type;
    const col=actionColors[e.type]||'#888';
    const time=new Date(e.ts).toLocaleString('he-IL');
    return`<tr>
      <td style="font-size:11px;color:#888;white-space:nowrap;">${time}</td>
      <td><span style="display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:bold;background:${col}22;color:${col};border:1px solid ${col}55;">${_esc(label)}</span></td>
      <td style="font-size:12px;font-weight:bold;">${_esc(e.user)}</td>
      <td style="font-size:12px;color:#555;">${_esc(e.details||'')}</td>
    </tr>`;
  }).join('');
}

function toggleAuditLog(){
  const panel=document.getElementById('auditLogPanel');
  if(!panel){showToast('⚠️ auditLogPanel לא נמצא בDOM','warning');return;}
  const open=panel.style.display==='block';
  ['approvalPanel','monthlyDashPanel'].forEach(id=>{
    const el=document.getElementById(id);if(el)el.style.display='none';
  });
  _approvalPanelOpen=false;_monthlyDashOpen=false;
  panel.style.display=open?'none':'block';
  if(!open){
    panel.scrollIntoView({behavior:'smooth',block:'start'});
    renderAuditLog();
  }
}

// 2026-08-19: לביא ביקש בחזרה יכולת מחיקת תיעוד היסטורי (בניגוד להחלטתי הקודמת
// להסיר אותה) — זה הלוג/מדיניות שלו להחליט. מוחק גם מ-Firebase (לא רק מקומי),
// לכן אישור מוגבר בהקלדת מילה, לא רק confirm() רגיל.
async function clearAuditLogAll(){
  const word = prompt('פעולה זו תמחק את כל תיעוד לוג הפעולות, מכל המכשירים, לצמיתות — בלתי הפיך.\nלאישור, הקלד: מחק');
  if(word !== 'מחק'){ if(word!==null) showToast('המחיקה בוטלה — יש להקליד בדיוק "מחק"','warning'); return; }
  try{ localStorage.removeItem(_V100_LOG_KEY); }catch(e){}
  if(window._fbDb){
    try{ await _fbRef(_db,'auditLog').remove(); }
    catch(e){ showToast('שגיאה במחיקה מ-Firebase','warning'); return; }
  }
  showToast('🗑 כל תיעוד הלוג נמחק','info');
  const panel=document.getElementById('auditLogPanel');
  if(panel && panel.style.display!=='none') renderAuditLog();
}

async function exportAuditCSV(){
  showToast('⏳ טוען לוג ליצוא...','info');
  const log = await _fetchAuditLogRange(30);
  if(!log.length){showToast('אין רישומים לייצוא','warning');return;}
  const rows=[['תאריך ושעה','פעולה','מבצע','תפקיד','פרטים'],
    ...log.map(e=>[new Date(e.ts).toLocaleString('he-IL'),_V100_LOG_LABELS[e.type]||e.type,e.user,({admin:'מנהל',instructor:'מדריך',mentor:'חונך'})[e.role]||e.role||'',e.details])];
  _openCsvPreviewWindow('לוג פעולות — 30 יום אחרונים', rows, 'לוג_פעולות.csv',
    [{n:log.length,l:'רשומות'}]);
  showToast('📄 הלוג נפתח לתצוגה מקדימה','success');
}

// Audit hooks integrated directly into functions
// ══════════════════════════════════════════════════════════════════════
// FEATURE 5: PDF Report Export (via browser print)
// ══════════════════════════════════════════════════════════════════════

async function exportPDFReport(){
  const {start,end,label}=_resolveReportDates();

  // 2026-08-19: תומך בטווח תאריכים מותאם. כשלא נבחר טווח — מתנהג כמו קודם (חודש
  // הדשבורד, כולל שימוש במטמון _monthHistoryCache אם כבר נטען). בטווח מותאם לא
  // נוגעים במטמון החודשי, כדי לא לבלבל את תצוגת הדשבורד עם נתוני טווח אחר.
  let rangeData;
  if(_reportsDateRange){
    showToast('⏳ טוען נתוני טווח...','info');
    rangeData=await loadDateRangeHistory(start,end);
  } else {
    if(!Object.keys(_monthHistoryCache).length){
      showToast('⏳ טוען נתוני תקופה...','info');
      _monthHistoryCache=await loadDateRangeHistory(start,end);
    }
    rangeData=_monthHistoryCache;
  }
  if(!Object.keys(rangeData).length){
    showToast('אין נתוני נסיעות לטווח זה','warning');return;
  }

  // Build a printable HTML document
  const statsPerInstr={};
  // 2026-09-15, לפי בקשת לביא (#239): לתעד גם ימי-כיסוי (לצורך המניעת כפל-ספירה
  // עם "סיכום יום" למטה) — רוב המדריכים עדיין לא משתמשים בכלי תכנון הנסיעות,
  // אז רוב/כל הביצוע שלהם מתועד רק דרך "סיכום יום", לא כאן.
  const _tripCoverage=new Set();
  for(const [date,dayTrips] of Object.entries(rangeData)){
    for(const t of dayTrips){
      if(!t.name)continue;
      _tripCoverage.add(date+'|'+t.name);
      if(!statsPerInstr[t.name])statsPerInstr[t.name]={trips:0,lessons:0,minutes:0,delays:0};
      const s=statsPerInstr[t.name];
      s.trips++;
      // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים).
      const _ls=_tripLessonStats(t);
      s.minutes+=_ls.minutes;
      s.lessons+=_ls.lessons;
      if(t.delayMin>0)s.delays++;
    }
  }

  // 2026-08-24, לפי בקשת לביא: עיכובים שדווחו בטופס "סיכום יום" — שכבה נוספת
  // שנספרת יחד עם עיכובי הנסיעות, לא במקומם.
  // 2026-09-15, לפי בקשת לביא (#239): באותה הזדמנות — גם שיעורי "סיכום יום" (ללא
  // נסיעה פורמלית תואמת) נספרים כאן, לא רק עיכובים. עד עכשיו הדו"ח הזה כלל לא
  // כלל אותם בכלל, בעוד שהדשבורד הראשי כן — פער משמעותי דווקא למדריכים שרוב
  // הדיווח שלהם דרך "סיכום יום" בלבד. אותה נוסחה מתוקנת בדיוק כמו ב-loadMonthlyDash
  // (#238): lightHours עצמו = מספר השיעורים, ×45 דק' לשיעור — לא ×60/45.
  try {
    const _rangeReports = await loadDateRangeTaskReports(start,end);
    const _unifiedNoTripPdf = Object.values(_rangeReports || {}).filter(v =>
      v && v.type === 'unified_daily' && v.instructorName &&
      !_tripCoverage.has(v.date + '|' + v.instructorName)
    );
    _unifiedNoTripPdf.forEach(v => {
      const name = v.instructorName;
      if (!statsPerInstr[name]) statsPerInstr[name] = {trips:0,lessons:0,minutes:0,delays:0};
      const s = statsPerInstr[name];
      const _lessonsReported = v.lightHours || 0;
      const dur = _lessonsReported * 45;
      s.minutes += dur;
      if (dur > 0) s.lessons += _lessonsReported;
    });
    Object.values(_rangeReports || {}).forEach(v => {
      if (!v || v.type !== 'unified_daily' || !v.instructorName || !Array.isArray(v.delays) || !v.delays.length) return;
      const name = v.instructorName;
      if (!statsPerInstr[name]) statsPerInstr[name] = {trips:0,lessons:0,minutes:0,delays:0};
      statsPerInstr[name].delays += v.delays.length;
    });
  } catch(e) { console.warn('exportPDFReport unified fallback:', e); }

  const instrRows=Object.entries(statsPerInstr).sort((a,b)=>b[1].lessons-a[1].lessons)
    .map(([name,s])=>`<tr>
      <td>${_esc(name)}</td>
      <td style="text-align:center;">${s.trips}</td>
      <td style="text-align:center;font-weight:bold;">${Math.round(s.lessons)}</td>
      <td style="text-align:center;">${(s.minutes/60).toFixed(1)}</td>
      <td style="text-align:center;color:${s.delays>0?'#c0392b':'#27ae60'};">${s.delays}</td>
    </tr>`).join('');

  const totalTrips=Object.values(statsPerInstr).reduce((a,v)=>a+v.trips,0);
  const totalLessons=Object.values(statsPerInstr).reduce((a,v)=>a+v.lessons,0);
  const totalDelays=Object.values(statsPerInstr).reduce((a,v)=>a+v.delays,0);

  const printWin=window.open('','_blank','width=900,height=700');
  printWin.document.write(`<!DOCTYPE html>
<html dir="rtl" lang="he">
<head><meta charset="UTF-8">
<title>דו"ח חודשי — ${label}</title>
<style>
  body{font-family:Arial,sans-serif;direction:rtl;padding:30px;color:#333;max-width:860px;margin:0 auto;}
  h1{font-size:22px;color:#1a5276;margin-bottom:4px;}
  .sub{font-size:13px;color:#888;margin-bottom:24px;}
  .kpi-row{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:28px;}
  .kpi{background:#eaf4fd;border-radius:8px;padding:14px;text-align:center;border:1px solid #b5d4f4;}
  .kpi-n{font-size:28px;font-weight:bold;color:#1a5276;}
  .kpi-l{font-size:12px;color:#666;margin-top:3px;}
  table{width:100%;border-collapse:collapse;font-size:13px;}
  thead{background:#2c3e50;color:white;}
  th,td{padding:9px 12px;border:1px solid #dde;}
  tr:nth-child(even){background:#f8faff;}
  .footer{margin-top:28px;font-size:11px;color:#aaa;border-top:1px solid #eee;padding-top:10px;}
  @media print{body{padding:15px;}}
</style>
</head>
<body>
  <h1>📊 דו"ח חודשי מצטבר — ${label}</h1>
  <div class="sub">הופק ב-${new Date().toLocaleString('he-IL')} | מערכת ניהול הדרכה V100</div>

  <div class="kpi-row">
    <div class="kpi"><div class="kpi-n">${totalTrips}</div><div class="kpi-l">נסיעות סה"כ</div></div>
    <div class="kpi"><div class="kpi-n">${Math.round(totalLessons)}</div><div class="kpi-l">שיעורים סה"כ</div></div>
    <div class="kpi"><div class="kpi-n">${totalDelays}</div><div class="kpi-l">עיכובים סה"כ</div></div>
  </div>

  <h2 style="font-size:15px;color:#1a5276;margin-bottom:10px;">ביצועי מדריכים</h2>
  <table>
    <thead><tr><th>מדריך</th><th>נסיעות</th><th>שיעורים</th><th>שעות נסיעה</th><th>עיכובים</th></tr></thead>
    <tbody>${instrRows}</tbody>
    <tfoot><tr style="background:#eaf4fd;font-weight:bold;">
      <td>סה"כ</td>
      <td style="text-align:center;">${totalTrips}</td>
      <td style="text-align:center;">${Math.round(totalLessons)}</td>
      <td style="text-align:center;">${(Object.values(statsPerInstr).reduce((a,v)=>a+v.minutes,0)/60).toFixed(1)}</td>
      <td style="text-align:center;">${totalDelays}</td>
    </tfoot>
  </table>

  <div class="footer">מסמך זה הופק אוטומטית ממערכת ניהול ההדרכה. לא מהווה מסמך רשמי אלא עזר לניהול פנימי.</div>

  ${'<scr'+'ipt>'}setTimeout(()=>window.print(),400);${'<\/scr'+'ipt>'}





</body></html>`);
  printWin.document.close();
  showToast('📄 פותח דו"ח להדפסה / שמירה כ-PDF','success');
}

// ══════════════════════════════════════════════════════════════════════
// Wire new tabs into switchDashTab
// ══════════════════════════════════════════════════════════════════════
// Wire export PDF into exportMonthlyReport button area
// Add PDF button to monthly dash header when loaded
document.addEventListener('DOMContentLoaded',()=>{
  const dashBtns=document.querySelector('#monthlyDashPanel .schedule-section > div');
  // Already handled in HTML — just check alerts
  setTimeout(checkCoverageAlerts,1000);
});

// Auto-check alerts when schedData loads


// ══ FIX: Instructor preview nav bar ══
function _updateInstrNavBar(name){
  const bar=document.getElementById('instrNavBar');
  const lbl=document.getElementById('instrNavName');
  if(bar)bar.style.display=_adminPreviewMode?'flex':'none';
  if(lbl&&name)lbl.textContent=name;
}

// ══ FIX: Block יצאתי for future/early trips ══
function _trySetOnTrip(tripIdx){
  const myTrips=trips.filter(t=>t.name===currentUserName);
  const trip=myTrips[tripIdx];
  if(!trip){showToast('נסיעה לא נמצאה','warning');return;}
  setMyStatus('on-trip',tripIdx);
  // Update local state immediately for UI refresh
  const key=currentUserName.replace(/[.#$[\]/]/g,'_');
  if(!instrStatuses)window.instrStatuses={};
  instrStatuses[key]={name:currentUserName,status:'on-trip',tripIdx,time:toHHMM(new Date().getHours()*60+new Date().getMinutes())};
  showToast('✅ יציאה לנסיעה סומנה','success');
  setTimeout(renderInstrTripJournal,200);
}

// ══ FIX: Update nav bar when switching instructor ══
function switchToInstructorView(previewName){
  // Allow if admin OR if in admin preview mode (currentRole temporarily set to 'instructor')
  if(currentRole!=='admin'&&!_adminPreviewMode)return;
  // Restore to admin context temporarily for the switch
  const wasPreview=_adminPreviewMode;
  if(wasPreview){currentRole='admin';} // temporarily restore so logic works

  // If no name, show picker
  if(!previewName){
    if(!_instrNames.length){showToast('אין מדריכים מוגדרים','warning');return;}
    _showInstrPicker();
    return;
  }

  _adminPreviewMode=true;
  window._savedRole=currentRole;
  window._savedName=currentUserName;
  window._adminPreviewIndex=_instrNames.indexOf(previewName);

  // Switch views
  const mv=document.getElementById('managerView');
  const iv=document.getElementById('instrView');
  if(mv)mv.style.display='none';
  if(iv)iv.classList.add('show');

  // Hide admin nav tabs — instructor has no tabs
  const adminNav=document.getElementById('v100AdminNav');
  if(adminNav)adminNav.style.display='none';

  // Update header buttons
  const swBtn=document.getElementById('switchViewBtn');
  const sbBtn=document.getElementById('switchBackBtn');
  if(swBtn)swBtn.style.display='none';
  const _smBtnInstr=document.getElementById('switchMentorBtn');if(_smBtnInstr)_smBtnInstr.style.display='none';
  if(sbBtn)sbBtn.style.display='inline-block';

  // Set role + name
  currentRole='instructor';
  currentUserName=previewName;
  _updateDemoBtnVisibility();
  // Refresh inline message banner immediately (same behavior as mentor preview)
  _renderInstrMsgBanner();
  _refreshMsgBadge();
  _hideUserGreeting();
  // Show name/role in header — consistent with mentor preview behavior
  document.getElementById('userRoleTag').textContent='מדריך';
  document.getElementById('userNameLbl').textContent=previewName;
  // Also hide switchBackBtn from header — instrNavBar has its own back button
  const _sbHeader=document.getElementById('switchBackBtn');
  if(_sbHeader)_sbHeader.style.display='none';

  // Show nav bar inside instrView
  _updateInstrNavBar(previewName);

  // Reset open sections — prevent admin's open panels from leaking into instructor view
  try{const _tsR=document.getElementById('traineeSection');if(_tsR)_tsR.removeAttribute('open');}catch(e){}
  try{const _msR=document.getElementById('manualSection');if(_msR)_msR.removeAttribute('open');}catch(e){}
  try{v100InstrNavTo('home');}catch(e){}

  // Move manualSection to instructor view
  try{moveManualSectionToInstr();}catch(e){}

  // Sync visibility AFTER move (so it applies to the moved element)
  // Tag the element with which instructor owns the edit
  try{
    const _ms=document.getElementById('manualSection');
    if(_ms){
      _ms.setAttribute('data-editing-for', _editState.forInstructor||'');
      if(_editState.forInstructor&&_editState.forInstructor!==previewName){
        _ms.removeAttribute('open');
      } else if(_editState.forInstructor===previewName&&_editState.tripId){
        _ms.open=true;
      }
    }
  }catch(e){}

  try{if(typeof startInstrSync==='function')startInstrSync();}catch(e){}
  setTimeout(_updateTraineeBtnVisibility, 200);
  setTimeout(_updateTraineeAlertBadge, 250);
  // Fix (2026-08-23, per Lavi): same stale-render issue as the mentor entry point —
  // if TraineeSystem/the summary panel already rendered earlier under a different
  // role in this session, nothing here forced it to re-render for 'instructor', so
  // the dashboard (KPIs/התפלגות רמות/שלבים/אבני דרך) could silently stay hidden.
  setTimeout(()=>{ try{ if(typeof _renderTraineeSummaryPanel==='function') _renderTraineeSummaryPanel(); }catch(e){} }, 250);
  setTimeout(()=>{
    try{renderLog();}catch(e){}
    try{if(typeof renderInstrView==='function')renderInstrView();}catch(e){}
    try{renderCalendar();}catch(e){}
    try{renderInstrTripJournal();}catch(e){}
    // Sync manual section visibility last (after all renders)
    try{
      const _ms2=document.getElementById('manualSection');
      const _editFor=_ms2?.getAttribute('data-editing-for')||'';
      if(_ms2&&_editFor&&_editFor!==currentUserName){
        _ms2.removeAttribute('open');
      }
    }catch(e){}
    try{
      const _td2=_localDateStr(new Date());
      loadTaskReportsForDate(_td2).then(()=>renderTodayTasks()).catch(()=>renderTodayTasks());
    }catch(e){try{renderTodayTasks();}catch(e2){}}
  },200);
}



// ══════════════════════════════════════════════════════════════════════
// DASHBOARD TAB SWITCHER (restored)
// ══════════════════════════════════════════════════════════════════════
let _activeDashTab=null;
async function switchDashTab(tab){
  const tabs={segments:'dashTabSegments',timesheet:'dashTabTimesheet',compare:'dashTabCompare',coverage:'dashTabCoverage',efficiency:'dashTabEfficiency',delays:'dashTabDelays',tasks:'dashTabTasks'};
  const btns={segments:'tabSegs',timesheet:'tabTime',compare:'tabComp',coverage:'tabCov',efficiency:'tabEff',delays:'tabDelays',tasks:'tabTasks'};
  // 2026-09-15, דיון #227 שלב 2: כל הטאבים רופקטרו לתמוך בטווח מותאם —
  // timesheet/compare עודכנו לקרוא ל-_dashPeriodStrs()/טווחים עצמאיים;
  // segments/coverage/efficiency התבררו כבר-אז בלתי-תלויים ב-yr/mo (קוראים
  // מ-_monthHistoryCache הכללי או מבורר שבוע עצמאי) — החסימה משלב 1 הוסרה.
  const newTab=(_activeDashTab===tab)?null:tab;
  _activeDashTab=newTab;
  Object.entries(tabs).forEach(([k,id])=>{
    const el=document.getElementById(id);const btn=document.getElementById(btns[k]);
    const active=(k===newTab);
    if(el)el.style.display=active?'block':'none';
    if(btn){btn.style.background=active?'#2980b9':'#f0f4f8';btn.style.color=active?'white':'#555';btn.style.border=active?'none':'1px solid #dde';}
  });
  if(!newTab)return;
  if(newTab==='timesheet')renderTimesheet();
  if(newTab==='segments'&&Object.keys(_monthHistoryCache||{}).length)renderSegmentAnalysis();
  if(newTab==='compare')initCompareSelects();
  if(newTab==='coverage'){initCoverageWeekSelect();await renderCoverageTab();}
  if(newTab==='efficiency')renderEfficiencyTab();
  if(newTab==='delays')renderDelaysTab();
  // 2026-09-15, דיון #227 שלב 2: הוסרה קריאת renderTasksTab() הישנה — תגלית
  // אגבית: dashTabTasks כבר מתמלא ב-loadMonthlyDash→enhanceMonthlyDashWithTasks
  // (לפי ההערה הקיימת "dashTabTasks moved to main view"), אבל הקריאה הישנה כאן
  // עדיין דרסה אותו עם רינדור ישן מבוסס yr/mo בלבד בכל פתיחת הטאב — כלומר גם
  // במצב חודש רגיל זה כבר היה לא-עקבי, ובמצב טווח זה היה שובר את הנתונים לגמרי.
  // renderTasksTab() נשארה בקובץ (לא נמחקה) למקרה שנדרשת בעתיד.
}
// ══════════════════════════════════════════════════════════════════════
// AUDIT LOG — wire to key actions
// ══════════════════════════════════════════════════════════════════════

/* audit hooks integrated inline */

// Log trip deletes — already wired via delTrip logAudit call in delTrip fn
/* audit hooks integrated inline */



// ══════════════════════════════════════════════════════════════════════
// TASK DEFINITIONS — summaryFields support
// ══════════════════════════════════════════════════════════════════════

function updateTaskDefField(i,field,val){
  if(!taskDefs[i])return;
  taskDefs[i][field]=val;
  if(field==='isTrip'){
    const card=document.getElementById('tdef_'+i);
    if(card)card.classList.toggle('is-trip',val);
  }
  if(field==='requiresSummary'){
    const sf=document.getElementById('summaryFields_'+i);
    if(sf)sf.style.display=val?'flex':'none';
    if(taskDefs[i])taskDefs[i].requiresSummary=val;
    const lbl=sf?.previousElementSibling;
    if(lbl){lbl.style.background=val?'#fef9e7':'#f8f8f8';lbl.style.border=`1px solid ${val?'#f0c050':'#ddd'}`;}
  }
}

function toggleSummaryField(i,type,checked){
  if(!taskDefs[i])return;
  if(!taskDefs[i].summaryFields)taskDefs[i].summaryFields=[];
  if(checked){
    if(!taskDefs[i].summaryFields.some(f=>f.type===type)){
      taskDefs[i].summaryFields.push({type,label:type==='quantity'?'כמות':'משך (דק\')'});
    }
  } else {
    taskDefs[i].summaryFields=taskDefs[i].summaryFields.filter(f=>f.type!==type);
  }
  // Show/hide the label input next to the checkbox
  const card=document.getElementById('tdef_'+i);
  if(!card)return;
  const inputs=card.querySelectorAll('input[type="text"]');
  inputs.forEach(inp=>{
    if(type==='quantity'&&inp.placeholder.includes('כמות'))inp.style.display=checked?'block':'none';
    if(type==='duration'&&inp.placeholder.includes('משך'))inp.style.display=checked?'block':'none';
  });
}

function updateSummaryFieldLabel(i,type,label){
  if(!taskDefs[i]||!taskDefs[i].summaryFields)return;
  const field=taskDefs[i].summaryFields.find(f=>f.type===type);
  if(field)field.label=label;
}

// Make sure new taskDefs include summaryFields
const _origAddTaskDef=addTaskDef;
function addTaskDef(){
  taskDefs.push({id:'task_'+Date.now(),icon:'📋',label:'משימה חדשה',color:'#e67e22',
    isTrip:false,requiresSummary:false,summaryFields:[],trainees:'',message:''});
  renderTaskDefsList();
  const list=document.getElementById('taskDefsList');
  if(list)list.scrollTop=list.scrollHeight;
}

// ══════════════════════════════════════════════════════════════════════
// TODAY TASKS AREA
// ══════════════════════════════════════════════════════════════════════

function renderTodayTasks(){
  const container=document.getElementById('todayTasksList');
  const dateLbl=document.getElementById('todayTasksDate');
  if(!container)return;

  // Use currentDate (tracks admin date-navigation; for instructors currentDate == real today)
  const today=currentDate||_localDateStr(new Date());
  const isReallyToday=(today===_localDateStr(new Date()));
  if(dateLbl){
    const d=new Date(today+'T12:00:00');
    const dStr=d.toLocaleDateString('he-IL',{weekday:'short',day:'numeric',month:'long'});
    dateLbl.innerHTML=isReallyToday?dStr:`${dStr} <span style="background:#fff3cd;color:#8a6d1a;border-radius:5px;padding:1px 6px;font-size:10px;font-weight:bold;">לא היום</span>`;
  }
  const titleEl=document.getElementById('todayTasksTitle');
  if(titleEl){
    titleEl.style.color=isReallyToday?'var(--primary)':'#b8860b';
    // 2026-11-17, לפי בקשת לביא: הכותרת מציגה את היום שעליו עומדים (מחר/אתמול/שם היום)
    // במקום "היום" קבוע כשעוברים לתאריך אחר.
    let _ttl='היום';
    if(!isReallyToday){
      const _d0=new Date(_localDateStr(new Date())+'T12:00:00'), _d1=new Date(today+'T12:00:00');
      const _diff=Math.round((_d1-_d0)/86400000);
      _ttl=_diff===1?'מחר':_diff===-1?'אתמול':_d1.toLocaleDateString('he-IL',{weekday:'long'});
    }
    titleEl.textContent='📅 '+_ttl;
  }
  // Fix #73: surface a quick "back to today" button once the instructor has browsed away
  const backBtn=document.getElementById('todayBackToTodayBtn');
  if(backBtn)backBtn.style.display=isReallyToday?'none':'inline-block';

  // Fix #92: team-today refreshes regardless of whether the instructor themselves
  // has tasks today (early-return below only covers the "todayTasksList" container).
  try{renderInstrTeamToday(today);}catch(e){}

  const entries=(schedData[today]||[]).filter(e=>e.name===currentUserName);
  if(!entries.length){
    container.innerHTML='<div class="today-empty-msg" style="color:#aaa;font-size:13px;text-align:center;padding:10px;">אין משימות מתוכננות להיום</div>';
    return;
  }

  const nowM=new Date().getHours()*60+new Date().getMinutes();
  const myTrips=trips.filter(t=>t.name===currentUserName)
    .sort((a,b)=>(a.timeline[0]?.startMin||0)-(b.timeline[0]?.startMin||0));
  const myKey=currentUserName.replace(/[.#$[\]/]/g,'_');
  const mySt=instrStatuses[myKey]||{status:'pending',tripIdx:-1};

  container.innerHTML=entries.map((entry)=>{
    const taskDef=taskDefs.find(t=>t.id===entry.task)||
      {label:entry.task||'משימה',icon:'📋',isTrip:false,requiresSummary:false,summaryFields:[],message:''};

    const sh=entry.shift==='custom'
      ?{s:entry.startTime||'07:00',e:entry.endTime||'15:30'}
      :(SHIFT_HOURS[entry.shift]||{s:'?',e:'?'});
    const timeStr=`${sh.s}–${sh.e}`;
    const shiftName=(typeof _shiftName==='function'?_shiftName(entry.shift):null)||entry.shift||'';

    // ── Trip task: show יצאתי/חזרתי ──
    if(taskDef.isTrip){
      const upcomingCount=myTrips.filter(t=>(t.timeline[t.timeline.length-1]?.endMin||0)>nowM).length;
      return`<div style="background:#eaf4fd;border-radius:10px;padding:12px 14px;border:1px solid #b5d4f4;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:${(taskDef.message||entry.note)?'10px':'0'};">
          <div>
            <span class="today-task-meta" style="font-size:12px;color:#888;">${shiftName} ${timeStr}</span>
            <span class="today-task-title" style="font-size:15px;font-weight:bold;color:var(--primary);margin-right:8px;">${_esc(taskDef.label)}</span>
          </div>
          <span class="today-task-badge" style="font-size:11px;color:#2980b9;background:#ddeeff;padding:3px 8px;border-radius:5px;">${myTrips.length} נסיעות — ראה יומן למטה</span>
        </div>
        ${_buildTaskDetails(taskDef,entry)}
      </div>`;
    }

    // ── All non-trip tasks render as regular cards (summary via unified form) ──
    return`<div style="background:#f8f8f8;border-radius:10px;padding:12px 14px;border:1px solid #e0e0e0;">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:${(taskDef.message||entry.note)?'10px':'0'};">
        <span class="today-task-meta" style="font-size:12px;color:#888;">${shiftName} ${timeStr}</span>
        <span class="today-task-title" style="font-size:15px;font-weight:bold;color:var(--primary);">${_esc(taskDef.label)}</span>
      </div>
      ${_buildTaskDetails(taskDef,entry)}
    </div>`;
  }).join('');
}

// Fix #92: "team today" — read-only shift+task overview of every instructor
// scheduled today, including the viewer themselves (2026-09-15, לפי בקשת לביא:
// בעבר הוחרג e.name===currentUserName — הוסר, כדי שהתמונה תהיה מלאה). No notes
// shown, no click-to-edit — intentionally lighter than the admin daily-plan
// table (fix #91). Hidden from mentors via .mentor-mode CSS (matches fix #74's precedent).
function renderInstrTeamToday(today){
  const container=document.getElementById('teamTodayList');
  if(!container)return;
  const day=today||currentDate||_localDateStr(new Date());
  // 2026-09-15, לפי בקשת לביא: "צוות היום" הציג בעבר את כל המדריכים חוץ מהמדריך
  // הצופה עצמו (e.name!==currentUserName) — עכשיו מציג את כולם, כולל אותו, כדי
  // שהתמונה תהיה מלאה ולא תיראה כאילו הוא לא משובץ היום.
  const todayEntries=(schedData[day]||[]);
  if(!todayEntries.length){
    container.innerHTML='<div style="color:#aaa;font-size:13px;text-align:center;padding:10px;">אין מדריכים מתוכננים היום</div>';
    return;
  }

  const byInstr={};
  todayEntries.forEach(e=>{
    if(!byInstr[e.name])byInstr[e.name]=[];
    byInstr[e.name].push(e);
  });

  const _primaryEntry=(entries)=>entries.find(e=>!e._extraTask)||entries[0];
  const _shiftStart=(p)=>{
    if(!p)return null;
    return p.shift==='custom'?(p.startTime||null):(SHIFT_HOURS[p.shift]?.s||null);
  };
  const _CS=_catStyleMap();
  const _isDark=document.body.classList.contains('dark-mode');
  const _muted=_isDark?'#9aa8bc':'#888';
  const _rowBorder=_isDark?'#3a4060':'#eee';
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

  const lineHtml=(name,e)=>{
    const sh=SHIFT_HOURS[e.shift]||{s:e.startTime||'',e:e.endTime||''};
    const timeStr=e.shift==='custom'?`${e.startTime||''}–${e.endTime||''}`:`${sh.s}–${sh.e}`;
    const hoursHtml=_isFlexShift(e.shift)?'':timeStr;
    let taskHtml;
    if(e.task){
      const tDef=taskDefs.find(t=>t.id===e.task)||{label:e.task,icon:'📋'};
      taskHtml=`${_esc(tDef.label)}`;
    }else if(_isFlexShift(e.shift)){
      taskHtml=`<span style="color:${_muted};">${_esc(_shiftName(e.shift))}</span>`;
    }else{
      taskHtml='';
    }
    return`<div style="display:flex;align-items:center;gap:8px;padding:5px 8px;border-bottom:1px solid ${_rowBorder};font-size:13px;flex-wrap:wrap;">
      <span style="font-weight:bold;min-width:70px;">${_esc(name)}</span>
      <span style="color:${_muted};font-size:12px;white-space:nowrap;">${hoursHtml}</span>
      <span>${taskHtml}</span>
    </div>`;
  };

  let _isFirstGroup=true;
  container.innerHTML=BUCKETS.filter(b=>grouped[b.key].length).map(b=>{
    const spacer=_isFirstGroup?'':'<div style="height:8px;"></div>';
    _isFirstGroup=false;
    const header=`<div style="background:${b.bg};color:${b.text};border-right:5px solid ${b.border};font-size:12px;font-weight:bold;padding:5px 10px;">${b.label}</div>`;
    const rows=grouped[b.key].map(name=>byInstr[name].map(e=>lineHtml(name,e)).join('')).join('');
    return spacer+header+rows;
  }).join('');
}

// ── Instructor self-add task ──
