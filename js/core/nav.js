// ── ACTION LOG ══════════════════════════════════════════════
// 2026-08-19: היה localStorage בלבד — מנהל שפתח את הלוג ראה רק מה שקרה בדפדפן
// שלו, לא שום דבר שמדריכים/חונכים עשו במכשירים שלהם. עבר ל-Firebase, מאוחד
// עם logAudit() שהייתה מערכת שנייה נפרדת לגמרי (v100_audit_log) עם אותה בעיה.
const _V100_LOG_KEY = 'v100_action_log';
const _V100_LOG_MAX = 50; // מירור מקומי בלבד — לתצוגה מיידית/offline; המקור האמיתי ב-Firebase

function _logAction(type, details) {
  const entry = {
    ts: new Date().toISOString(),
    type,
    details: details || '',
    user: (typeof currentUserName !== 'undefined' && currentUserName) || '—',
    role: (typeof currentRole !== 'undefined' && currentRole) || '—'
  };
  // מירור מקומי — תמיד, מיידי, לא תלוי רשת
  try {
    const log = JSON.parse(localStorage.getItem(_V100_LOG_KEY) || '[]');
    log.unshift(entry);
    if (log.length > _V100_LOG_MAX) log.length = _V100_LOG_MAX;
    localStorage.setItem(_V100_LOG_KEY, JSON.stringify(log));
  } catch(e) {}
  // Firebase — מקור האמת המשותף לכל המכשירים/משתמשים
  try {
    if (window._fbDb) {
      const dateKey = (typeof _localDateStr === 'function' ? _localDateStr(new Date()) : entry.ts.slice(0,10));
      _fbPush(_fbRef(_db, 'auditLog/' + dateKey), entry).catch(()=>{});
    }
  } catch(e) {}
}

// תוויות תצוגה — כוללות גם סוגי פעולה שמגיעים כטקסט עברי ישירות (מ-logAudit לשעבר)
const _V100_LOG_LABELS = {
  login:       '🔑 כניסה',
  logout:      '🚪 יציאה',
  reset_trips: '🗑️ איפוס נסיעות',
  reset_all:   '⚠️ איפוס כללי',
  save_trip:   '💾 שמירת נסיעה',
  del_trip:    '🗑️ מחיקת נסיעה',
  edit_trip:   '✏️ עריכת נסיעה',
  save_settings:'⚙️ שמירת הגדרות',
  demo_on:     '🎭 הפעלת דמו',
  demo_off:    '🎭 כיבוי דמו',
  save_unified_report: '📝 סיכום יום',
  mentor_feedback: '🎓 משוב חונך',
  add_instructor: '➕ הוספת מדריך',
  remove_instructor: '🗑️ הסרת מדריך',
  add_mentor: '➕ הוספת חונך',
  remove_mentor: '🗑️ הסרת חונך',
  save_weekly_sched: '📆 שמירת שיבוץ שבועי',
  edit_unified_report: '✏️ עריכת סיכום יום',
  fix_stuck_lesson: '🔧 שיוך מספר שיעור',
  send_message: '✉️ שליחת הודעה',
  send_message_to_admin: '✉️ הודעה למנהל',
  'שמירת נסיעה': '💾 שמירת נסיעה',
  'איפוס': '🗑️ איפוס',
  'אישור שיבוץ': '✅ אישור שיבוץ',
  'דחיית שיבוץ': '❌ דחיית שיבוץ',
};

// שולף היסטוריה מ-Firebase לטווח ימים אחורה (מקביל ל-loadMonthHistory), עם נפילה
// חוזרת למירור המקומי אם אין Firebase/אין רשת.
async function _fetchAuditLogRange(days) {
  days = days || 30;
  if (!window._fbDb) {
    try { return JSON.parse(localStorage.getItem(_V100_LOG_KEY) || '[]'); } catch(e) { return []; }
  }
  const dates = [];
  const d = new Date();
  for (let i = 0; i < days; i++) {
    dates.push(_localDateStr(d));
    d.setDate(d.getDate() - 1);
  }
  const perDay = await Promise.all(dates.map(async dt => {
    try {
      const snap = await _fbGet(_fbRef(_db, 'auditLog/' + dt));
      return snap.exists() ? Object.values(snap.val()) : [];
    } catch(e) { return []; }
  }));
  const merged = perDay.flat();
  merged.sort((a,b) => new Date(b.ts) - new Date(a.ts));
  return merged;
}

async function showActionLog() {
  // מציג טעינה מיידית, ואז מחליף לנתונים אמיתיים מכל המכשירים
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9800;display:flex;align-items:center;justify-content:center;';
  overlay.className = 'log-overlay';
  overlay.innerHTML = `
    <div style="background:white;border-radius:16px;width:min(760px,96vw);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">🔍 לוג פעולות מערכת <span style="font-size:11px;font-weight:400;color:#888;">(כל המכשירים, 30 ימים אחרונים)</span></h3>
        <div style="display:flex;gap:8px;align-items:center;">
          <button onclick="clearAuditLogAll()" style="width:auto !important;padding:5px 12px;background:#fdf2f2;border:1px solid #e74c3c;color:#e74c3c;border-radius:7px;cursor:pointer;font-size:12px;">🗑 מחק תיעוד</button>
          <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
        </div>
      </div>
      <div id="v100LogBody" style="overflow-y:auto;flex:1;padding:30px;text-align:center;color:#aaa;font-size:13px;">⏳ טוען מ-Firebase...</div>
    </div>`;
  overlay.addEventListener('click', e => { if(e.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);

  const log = await _fetchAuditLogRange(30);
  const body = document.getElementById('v100LogBody');
  if (!body) return; // המשתמש כבר סגר את החלון

  const rows = log.length ? log.map(e => {
    const d = new Date(e.ts);
    const dateStr = d.toLocaleDateString('he-IL', {day:'2-digit',month:'2-digit',year:'2-digit'});
    const timeStr = d.toLocaleTimeString('he-IL', {hour:'2-digit',minute:'2-digit'});
    const label = _V100_LOG_LABELS[e.type] || ('📋 ' + e.type);
    const roleLabel = {admin:'מנהל',instructor:'מדריך',mentor:'חונך'}[e.role] || e.role || '';
    return `<tr style="border-bottom:1px solid #f0f4f8;">
      <td style="padding:7px 10px;font-size:12px;color:#888;white-space:nowrap;">${dateStr} ${timeStr}</td>
      <td style="padding:7px 10px;font-size:12px;">${label}</td>
      <td style="padding:7px 10px;font-size:12px;font-weight:600;">${_esc(e.user)}${roleLabel?' <span style="font-weight:400;color:#aaa;">('+roleLabel+')</span>':''}</td>
      <td style="padding:7px 10px;font-size:12px;color:#555;">${_esc(e.details||'')}</td>
    </tr>`;
  }).join('') : `<tr><td colspan="4" style="text-align:center;padding:20px;color:#aaa;">אין רשומות ב-30 הימים האחרונים</td></tr>`;

  body.style.cssText = 'overflow-y:auto;flex:1;';
  body.innerHTML = `
    <table style="width:100%;border-collapse:collapse;">
      <thead><tr style="background:#f8faff;position:sticky;top:0;">
        <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;font-weight:600;">זמן</th>
        <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;font-weight:600;">פעולה</th>
        <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;font-weight:600;">מבצע</th>
        <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;font-weight:600;">פרטים</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <div style="padding:10px 20px;font-size:11px;color:#aaa;text-align:center;">${log.length} רשומות</div>`;
}


// ─── Register bus listeners once (called from enterApp) ─────
function _initBusListeners(){
  _bus.on(EV_TRIPS,  ()=>{try{renderLog();}catch(e){}});
  _bus.on(EV_TRIPS,  ()=>{try{renderTimeline();}catch(e){}});
  _bus.on(EV_TRIPS,  ()=>{try{renderCalendar();}catch(e){}});
  _bus.on(EV_TRIPS,  ()=>{try{renderDashboard();}catch(e){}});
  _bus.on(EV_SCHED,  ()=>{try{renderCalendar();}catch(e){} try{renderDailyScheduleSummary();}catch(e){}});
  _bus.on(EV_INSTRS, ()=>{try{populateAllInstrSelects();}catch(e){}});
}

function enterApp(role,name){
  _migrateLocalStorage();
  _initBusListeners();
  currentDate=_localDateStr(new Date()); // always start a fresh session on today, not a stale navigated date

  // 2026-08-19: מנהל הוא זהות יחידה קבועה — לא סומכים על ה-name שהתקבל (עלול
  // להיות שריד מתצוגה מקדימה כמדריך שלא שוחזר כראוי), תמיד אוכפים כאן.
  if(role==='admin') name=MANAGER_NAME;

  currentRole=role; currentUserName=name;
  _updateDemoBtnVisibility();
  _logAction('login', role==='admin'?'כניסת מנהל':'כניסת מדריך: '+name);
  setTimeout(_updateTraineeAlertBadge, 100); // refresh badge visibility per role
  const _grb=document.getElementById('globalReloadBtn');if(_grb)_grb.style.display='block';

  document.getElementById('loginOverlay').classList.add('hidden');

  const badge=document.getElementById('userBadge');

  badge.style.display='flex';

  document.getElementById('userRoleTag').textContent=role==='admin'?'מנהל':'מדריך';

  document.getElementById('userNameLbl').textContent=name;

  // Move manualSection to the appropriate view
  if(role==='instructor'){
    setTimeout(()=>moveManualSectionToInstr(),50);
  } else {
    setTimeout(()=>moveManualSectionToManager(),50);
    setTimeout(()=>_placeTraineeSectionInManager(),80);
  if(_isDemoMode()) setTimeout(_fireDemoTraineeAlerts, 500); // restore badge on login
  }

  if(role==='admin'){

    const mv=document.getElementById('managerView');

    if(mv)mv.style.display='block';

    document.getElementById('instrView').classList.remove('show');

    // Establish default planner tab and SPA visibility after DOM nodes are restored
    setTimeout(()=>{
      try {
        v100NavTo('staffDay'); // שלב 3: ברירת מחדל סגל > יומי (היה 'planner' — אותו מקטע)
      } catch(e) {}
    }, 100);

    // Show admin nav bar
    const adminNav=document.getElementById('v100AdminNav');
    if(adminNav)adminNav.style.display='block';

    // Show switch-to-instructor and mentor buttons for admin
    const swBtn=document.getElementById('switchViewBtn');
    if(swBtn)swBtn.style.display='inline-block';
    const smBtn=document.getElementById('switchMentorBtn');
    if(smBtn)smBtn.style.display='inline-block';
    // Show messages button
    const _mdb=document.getElementById('msgDrawerBtn');if(_mdb)_mdb.style.display='inline-flex';
    try{const raw=localStorage.getItem('v100_msgSettings');if(raw)_msgSettings={..._msgSettings,...JSON.parse(raw)};}catch(e){}
    _startMsgListener();

    // Sync status badges only (no trips listener for admin — uses loadFromStorage)
    setTimeout(()=>{
      try{
        if(window._fbDb){
          _fbRef(_db,statusPath()).on('value',snap=>{
            instrStatuses=snap.exists()?snap.val():{};
            try{renderLog();}catch(e){}
          });
        }
      }catch(e){}
    },500);

  } else {

    document.getElementById('instrView').classList.add('show');

    const mv=document.getElementById('managerView');

    if(mv)mv.style.display='none';

    // Defensive reset — hide admin-only header buttons that may have leaked
    // from a previous admin session in the same tab (doLogout doesn't clear these)
    const _amNav=document.getElementById('v100AdminNav');if(_amNav)_amNav.style.display='none';
    const _amSwBtn=document.getElementById('switchViewBtn');if(_amSwBtn)_amSwBtn.style.display='none';
    const _amSmBtn=document.getElementById('switchMentorBtn');if(_amSmBtn)_amSmBtn.style.display='none';
    const _amSbBtn=document.getElementById('switchBackBtn');if(_amSbBtn)_amSbBtn.style.display='none';
    const _amNavBar=document.getElementById('instrNavBar');if(_amNavBar)_amNavBar.style.display='none';
    const _amMib=document.getElementById('mentorInstrBar');if(_amMib)_amMib.style.display='none';

    const iss=document.getElementById('instrScheduleSection');

    if(iss){iss.style.display='block';iss.style.visibility='visible';}

    startInstrSync();
    // Reset instructor tab to 'home' — prevent leaked state from prior session
    try{v100InstrNavTo('home');}catch(e){}
    // Show messages button and start listener for instructors
    const _mdbI=document.getElementById('msgDrawerBtn');if(_mdbI)_mdbI.style.display='inline-flex';
    try{const raw=localStorage.getItem('v100_msgSettings');if(raw)_msgSettings={..._msgSettings,...JSON.parse(raw)};}catch(e){}
    _startMsgListener();
    _renderUserGreeting(name);

    // Ensure trip journal is rendered for instructor on initial load
    setTimeout(()=>{

      try{renderLog();}catch(e){}

      try{if(typeof renderInstrTripJournal==='function')renderInstrTripJournal();}catch(e){}

      // Load task reports and render today's tasks
      setTimeout(_updateTraineeBtnVisibility, 300);
      // Fix (2026-08-23, per Lavi): real (non-preview) instructor login also never
      // forced the trainee summary dashboard to (re)render for the new role.
      setTimeout(()=>{ try{ if(typeof _renderTraineeSummaryPanel==='function') _renderTraineeSummaryPanel(); }catch(e){} }, 300);
      try{
        const _td=_localDateStr(new Date());
        loadTaskReportsForDate(_td).then(()=>renderTodayTasks()).catch(()=>renderTodayTasks());
      }catch(e){try{renderTodayTasks();}catch(e2){}}

    },300);

  }

  // Set dateSelector to today and update label
  try{updateDateLabel();}catch(e){}

  // Render calendar immediately with whatever data we have
  renderCalendar();

  // Then start sync — re-renders calendar again once data arrives
  startSchedSync();
  // #204: was missing here — trips only had a live listener after the user manually
  // navigated dates (changeDate/onDateChange). On login, trips came from a single
  // one-time loadFromStorage() fetch with no re-render hook; if that fetch resolved
  // after the "תכנון יומי" tab's first paint, the dashboard/day-summary stayed empty
  // until some unrelated action (like changing date) happened to attach the listener.
  try{if(typeof resubscribeTripsListener==='function')resubscribeTripsListener();}catch(e){}

  // Eager load Trainee Summary Analytics Cache 30s after login (background, non-blocking)
  setTimeout(() => {
    try { window._traineeSummaryCache = _generateTraineeSummary(); } catch(e) {}
  }, 30000);

}

function doLogout(){
  _logAction('logout', (currentRole==='admin'?'יציאת מנהל':currentRole==='mentor'?'יציאת חונך':'יציאת מדריך')+': '+(currentUserName||''));
  _clearSession();
  const _grbl=document.getElementById('globalReloadBtn');if(_grbl)_grbl.style.display='none';

  currentRole=null; currentUserName=null;
  renderCalendar();
  const previewNav=document.getElementById('mentorPreviewNav');if(previewNav)previewNav.style.display='none';
  const _smPrevBtnLo=document.getElementById('switchMentorPreviewBtn');if(_smPrevBtnLo)_smPrevBtnLo.style.display='none';
  _hideUserGreeting();

  document.getElementById('loginOverlay').classList.remove('hidden');

  document.getElementById('userBadge').style.display='none';

  document.getElementById('managerView').style.display='none';

  document.getElementById('instrView').classList.remove('show');

  const _mv2=document.getElementById('mentorView');if(_mv2)_mv2.style.display='none';
  // Remove mentor-mode from instrView
  const _iv2=document.getElementById('instrView');if(_iv2)_iv2.classList.remove('mentor-mode');
  const _mib2=document.getElementById('mentorInstrBar');if(_mib2)_mib2.style.display='none';

  const adminNav=document.getElementById('v100AdminNav');
  if(adminNav)adminNav.style.display='none';

  if(_instrSyncOff){_instrSyncOff();_instrSyncOff=null;}

  backRoles();

}

// ── V100 NAV TAB ROUTING ─────────────────────────────────
// שלב 3 (2026-12-17): 4 מימדים כשכבה דקה מעל v100NavTo.
// המנוע נשאר: מפתח פנימי אחד (_v100ActiveTab) ו-_refreshTabVisibility שמציגה/מסתירה לפי id.
// מפתחות פנימיים: staffDay, sched (סגל) | infra (תשתית) | trainees (חניכים) | dash, reports, audit (תוכנית) | settings.
// הישנים 'planner' ו-'trips' עדיין מתקבלים (כינויים), כדי שקריאה ישנה לא תישבר.
let _v100ActiveTab = 'staffDay';

const _V100_TAB_ALIASES = { planner: 'staffDay', trips: 'infra' };
const _V100_TAB_DIM = {
  staffDay: 'staff', sched: 'staff',
  infra: 'infra',
  trainees: 'trainees',
  dash: 'plan', reports: 'plan', audit: 'plan',
  settings: null
};
const _V100_DIM_DEFAULT_TAB = { staff: 'staffDay', infra: 'infra', trainees: 'trainees', plan: 'dash' };
const _v100DimLastTab = { staff: 'staffDay', plan: 'dash' };

function _v100NormTab(tab) {
  return _V100_TAB_ALIASES[tab] || tab;
}

// סימון המימד ותת-הטאב הפעילים. נקראת מתוך _refreshTabVisibility, כך שגם מסלולים
// שלא עוברים דרך v100NavTo (חזרה מתצוגה מקדימה, preview-and-weekly.js) מסמנים נכון.
function _v100SyncNavHighlight() {
  const tab = _v100NormTab((typeof _v100ActiveTab !== 'undefined') ? _v100ActiveTab : 'staffDay');
  const dim = _V100_TAB_DIM[tab];
  const dimBtn = { staff: 'navDimStaff', infra: 'navDimInfra', trainees: 'navDimTrainees', plan: 'navDimPlan' };
  Object.keys(dimBtn).forEach(d => {
    const b = document.getElementById(dimBtn[d]);
    if (b) b.classList.toggle('v100-dim-active', d === dim);
  });
  const sBtn = document.getElementById('navDimSettings');
  if (sBtn) sBtn.classList.toggle('v100-dim-active', tab === 'settings');

  const subBtn = { staffDay: 'navSubStaffDay', sched: 'navSubSched', dash: 'navSubDash', reports: 'navSubReports', audit: 'navSubAudit' };
  Object.keys(subBtn).forEach(k => {
    const b = document.getElementById(subBtn[k]);
    if (b) b.classList.toggle('v100-sub-active', k === tab);
  });
  // #323: "שבועי" ו"חודשי" הם אותו מקטע (sched), לפי מצב הלוח
  const week = tab === 'sched' && typeof _calViewMode !== 'undefined' && _calViewMode === 'week';
  const wb = document.getElementById('navSubSchedWeek');
  if (wb) wb.classList.toggle('v100-sub-active', week);
  const mb = document.getElementById('navSubSched');
  if (mb && week) mb.classList.remove('v100-sub-active');
  const infraBtn = { log: 'navSubInfraLog', manual: 'navSubInfraManual', plan: 'navSubInfraPlan' };
  Object.keys(infraBtn).forEach(k => {
    const b = document.getElementById(infraBtn[k]);
    if (b) b.classList.toggle('v100-sub-active', tab === 'infra' && k === _v100InfraView);
  });
  const subNav = document.getElementById('v100SubNav');
  let anyGroup = false;
  if (subNav) {
    subNav.querySelectorAll('.v100-sub-group').forEach(g => {
      const show = g.getAttribute('data-dim') === dim;
      g.classList.toggle('v100-sub-show', show);
      if (show) anyGroup = true;
    });
    subNav.style.display = anyGroup ? '' : 'none';
  }
}

function _refreshTabVisibility() {
  const dashboard = document.getElementById('dashboardSection');
  const coverageAlerts = document.getElementById('coverageAlertsBanner');
  const schedule = document.getElementById('scheduleSection');
  const monthlyDash = document.getElementById('monthlyDashPanel');
  const trainee = document.getElementById('traineeSection');
  const manual = document.getElementById('manualSection');
  const dayPlanner = document.getElementById('dayPlannerDetails');
  const tripLog = document.getElementById('tripLogSection');
  const timeline = document.getElementById('timelineSectionAdmin');
  const approvalPanel = document.getElementById('approvalPanel');
  const auditLog = document.getElementById('auditLogPanel');
  const settingsSec = document.getElementById('settingsSection');
  const reportsSec = document.getElementById('reportsSection');
  const mv = document.getElementById('managerView');

  const activeTab = _v100NormTab((typeof _v100ActiveTab !== 'undefined') ? _v100ActiveTab : 'staffDay');

  // --- סגל > יומי: הדשבורד היומי (היה בתכנון יומי) ---
  if (dashboard) {
    dashboard.style.display = (activeTab === 'staffDay') ? '' : 'none';
  }

  // --- תשתית (#326): שלושה תתי-טאבים — יומן + ציר זמן / הוספה ידנית / תכנון יום ---
  if (dayPlanner) {
    const on = activeTab === 'infra' && _v100InfraView === 'plan';
    dayPlanner.style.display = on ? '' : 'none';
    if (on) dayPlanner.open = true;
  }
  if (timeline) {
    timeline.style.display = (activeTab === 'infra' && _v100InfraView === 'log') ? '' : 'none';
  }
  if (tripLog) {
    tripLog.style.display = (activeTab === 'infra' && _v100InfraView === 'log') ? '' : 'none';
  }
  if (manual) {
    const containsManual = mv && mv.contains(manual);
    if (containsManual) {
      if (activeTab === 'infra' && _v100InfraView === 'manual') {
        manual.style.display = '';
        manual.open = true;
      } else {
        manual.style.display = 'none';
      }
    } else {
      manual.style.display = '';
    }
  }

  // --- סגל > שבוע/חודש: לוח השיבוצים, התראות כיסוי; פאנל אישור שיבוצים שייך לכאן ---
  if (approvalPanel && activeTab !== 'sched') {
    // הכפתור "אישור שיבוצים" יושב בלוח השיבוצים — הפאנל נסגר כשיוצאים ממנו
    approvalPanel.style.display = 'none';
    _approvalPanelOpen = false;
  }
  if (schedule) {
    schedule.style.display = (activeTab === 'sched') ? '' : 'none';
  }
  if (coverageAlerts) {
    if (activeTab === 'sched') {
      try {
        checkCoverageAlerts();
      } catch (e) {
        const list = document.getElementById('coverageAlertsList');
        coverageAlerts.style.display = (list && list.children.length > 0) ? '' : 'none';
      }
    } else {
      coverageAlerts.style.display = 'none';
    }
  }

  // --- תוכנית > דשבורד חודשי / יומן פעולות (פוצלו מ-'dash') ---
  if (monthlyDash) {
    monthlyDash.style.display = (activeTab === 'dash') ? '' : 'none';
  }
  if (auditLog) {
    auditLog.style.display = (activeTab === 'audit') ? '' : 'none';
  }

  // --- תוכנית > דוחות ---
  if (reportsSec) {
    reportsSec.style.display = (activeTab === 'reports') ? '' : 'none';
  }

  // --- settings ---
  if (settingsSec) {
    settingsSec.style.display = (activeTab === 'settings') ? '' : 'none';
  }

  // --- חניכים ---
  if (trainee) {
    const containsTrainee = mv && mv.contains(trainee);
    if (containsTrainee) {
      if (activeTab === 'trainees') {
        trainee.style.display = '';
        if (trainee.tagName === 'DETAILS') trainee.open = true;
      } else {
        trainee.style.display = 'none';
      }
    } else {
      trainee.style.display = '';
    }
  }

  try { _v100SyncNavHighlight(); } catch (e) {}
}

let _v100InfraView = 'log';   // #326: log | manual | plan
function v100InfraView(view) {
  _v100InfraView = view;
  v100NavTo('infra');
  if (view === 'log') { try { renderLog(); renderTimeline(); } catch (e) {} }
}
// פעולה שפותחת את טופס הנסיעה הידנית (עריכה, מסלול מועדף) — המנהל עובר לתת-הטאב שלו
function v100RevealManual() {
  if (typeof currentRole === 'undefined') return;
  if (currentRole === 'admin') v100InfraView('manual');
  else if (currentRole === 'instructor') v100InstrInfraView('manual');
}
let _v100InstrInfraView = 'log';   // log | manual
function v100InstrInfraView(view) {
  _v100InstrInfraView = view;
  v100InstrNavTo('trips');
}
// הטופס בלי כותרת מתקפלת: אם קוד אחר סוגר אותו (יציאה מעריכה וכו') בזמן שהוא
// התת-טאב המוצג — לפתוח שוב, אחרת נשאר מסך ריק שאין איפה ללחוץ בו.
document.addEventListener('DOMContentLoaded', () => {
  const ms = document.getElementById('manualSection');
  if (ms) ms.addEventListener('toggle', () => {
    if (!ms.open && ms.style.display !== 'none' && ms.closest('#managerView,#instrView')) ms.open = true;
  });
});

function v100SchedView(mode) {
  v100NavTo('sched');
  setCalViewMode(mode);
  _v100SyncNavHighlight();
}

// מעבר למימד: חוזר לתת-הטאב האחרון שנבחר בו (ברירת מחדל: סגל > יומי, תוכנית > דשבורד חודשי)
function v100NavDim(dim) {
  const tab = _v100DimLastTab[dim] || _V100_DIM_DEFAULT_TAB[dim];
  if (tab) v100NavTo(tab);
}

function v100NavTo(tab){
  tab = _v100NormTab(tab);
  if(tab === 'settings'){
    _v100ActiveTab = 'settings';
    document.querySelectorAll('.v100-nav-tab').forEach(b=>b.classList.remove('v100-nav-active'));
    const sBtn=document.getElementById('navTabSettings');
    if(sBtn)sBtn.classList.add('v100-nav-active');
    _refreshTabVisibility();
    // Populate the inline settings section
    try{_populateSettingsInline();}catch(e){console.warn('settings populate:',e);}
    const el=document.getElementById('settingsSection');
    window.scrollTo(0,0);
    return;
  }

  _v100ActiveTab = tab;
  const _dim = _V100_TAB_DIM[tab];
  if (_dim && Object.prototype.hasOwnProperty.call(_v100DimLastTab, _dim)) _v100DimLastTab[_dim] = tab;

  // סימון בסרגל הישן (מוסתר) — נשאר כדי ש-closeSettings וקוד ישן ימשיכו לעבוד
  document.querySelectorAll('.v100-nav-tab').forEach(b=>b.classList.remove('v100-nav-active'));
  const tabIdMap={staffDay:'navTabPlanner',infra:'navTabTrips',sched:'navTabSched',dash:'navTabDash',audit:'navTabDash',trainees:'navTabTrainees',reports:'navTabReports'};
  const activeBtn=document.getElementById(tabIdMap[tab]);
  if(activeBtn)activeBtn.classList.add('v100-nav-active');

  // Enforce SPA display states (כולל סימון המימד ותת-הטאב)
  _refreshTabVisibility();

  // Scroll to active section
  const activeSectionIdMap = {
    staffDay: 'dashboardSection',
    infra: 'manualSection',
    sched: 'scheduleSection',
    dash: 'monthlyDashPanel',
    audit: 'auditLogPanel',
    trainees: 'traineeSection'
  };
  const activeSectionId = activeSectionIdMap[tab];
  if (activeSectionId) {
    const el = document.getElementById(activeSectionId);
    window.scrollTo(0,0);
  }

  const actions={
    staffDay: ()=>{
      setTimeout(()=>{ try{renderDailyScheduleSummary();}catch(e){} },100);
    },
    reports: ()=>{
      // Load monthly data if not yet loaded (needed for monthly reports)
      if(!Object.keys(_monthHistoryCache||{}).length){
        try{loadMonthlyDash();}catch(e){}
      }
    },
    infra: ()=>{
      setTimeout(()=>{ try{renderLog();}catch(e){} },100);
    },
    dash: ()=>{
      const el=document.getElementById('monthlyDashPanel');
      if(el&&el.style.display==='none'){
        try{toggleMonthlyDash();}catch(e){}
      }
      setTimeout(()=>{ try{loadMonthlyDash();}catch(e){} },150);
    },
    audit: ()=>{
      // היה גלוי יחד עם הדשבורד החודשי; renderAuditLog רץ קודם רק מ-toggleAuditLog / עדכון לוג
      try{renderAuditLog();}catch(e){}
    },
    trainees: ()=>{
      try{_initTraineeIfNeeded();}catch(e){}
      setTimeout(()=>{ try{_renderTraineeSummaryPanel();}catch(e){} },200);
    }
  };
  if(actions[tab])actions[tab]();
}

// ══ Instructor/Mentor tab navigation (mirrors admin v100NavTo pattern) ══
let _v100InstrActiveTab='home';

// שלב 1 (2026-12-18): 4 מימדים למדריך/חונך כשכבה דקה מעל v100InstrNavTo (אותו עיקרון כמו אצל המנהל).
// המנוע נשאר: מפתח פנימי אחד (_v100InstrActiveTab) ו-_refreshInstrTabVisibility שמציגה/מסתירה לפי id.
// מפתחות פנימיים (ללא שינוי): home, sched (סגל) | trips (תשתית) | trainees (חניכים) | myreports (תוכנית).
const _V100_INSTR_TAB_DIM = { home:'staff', sched:'staff', trips:'infra', trainees:'trainees', myreports:'plan' };
const _V100_INSTR_DIM_DEFAULT_TAB = { staff:'home', infra:'trips', trainees:'trainees', plan:'myreports' };
const _v100InstrDimLastTab = { staff:'home' };
// מימדים שחונך אינו רואה: מוסתרים ב-CSS (.mentor-mode) וגם נחסמים כאן (שני שערים, כמו הכלל ב-MIGRATION סעיף 5).
const _V100_INSTR_MENTOR_BLOCKED_DIMS = { infra:true, plan:true };

// סימון המימד ותת-הטאב הפעילים. נקראת מסוף _refreshInstrTabVisibility, כך שגם מסלולים שלא עוברים
// דרך v100InstrNavTo (moveManualSectionToInstr, כניסה/יציאה מתצוגה מקדימה) מסמנים נכון.
function _v100InstrSyncNavHighlight(){
  const tab=(typeof _v100InstrActiveTab!=='undefined')?_v100InstrActiveTab:'home';
  const dim=_V100_INSTR_TAB_DIM[tab];
  const dimBtn={staff:'navInstrDimStaff',infra:'navInstrDimInfra',trainees:'navInstrDimTrainees',plan:'navInstrDimPlan'};
  Object.keys(dimBtn).forEach(d=>{
    const b=document.getElementById(dimBtn[d]);
    if(b)b.classList.toggle('v100-dim-active',d===dim);
  });
  [['log','navInstrSubLog'],['manual','navInstrSubManual']].forEach(([k,id])=>{
    const b=document.getElementById(id);
    if(b)b.classList.toggle('v100-sub-active',tab==='trips'&&k===_v100InstrInfraView);
  });
  const subBtn={home:'navInstrSubHome',sched:'navInstrSubSched'};
  Object.keys(subBtn).forEach(k=>{
    const b=document.getElementById(subBtn[k]);
    if(b)b.classList.toggle('v100-sub-active',k===tab);
  });
  const subNav=document.getElementById('v100InstrSubNav');
  if(subNav){
    let anyGroup=false;
    subNav.querySelectorAll('.v100-sub-group').forEach(g=>{
      const show=g.getAttribute('data-dim')===dim;
      g.classList.toggle('v100-sub-show',show);
      if(show)anyGroup=true;
    });
    subNav.style.display=anyGroup?'':'none';
  }
}

// מעבר למימד: חוזר לתת-הטאב האחרון שנבחר בו (ברירת מחדל: סגל > היום)
function v100InstrNavDim(dim){
  if(typeof currentRole!=='undefined'&&currentRole==='mentor'&&_V100_INSTR_MENTOR_BLOCKED_DIMS[dim])return;
  const tab=_v100InstrDimLastTab[dim]||_V100_INSTR_DIM_DEFAULT_TAB[dim];
  if(tab)v100InstrNavTo(tab);
}

function _refreshInstrTabVisibility(){
  const iv=document.getElementById('instrView');
  const tab=(typeof _v100InstrActiveTab!=='undefined')?_v100InstrActiveTab:'home';

  const home1=document.getElementById('todayTasksCard');
  const home2=document.getElementById('nextTripCard');
  if(home1)home1.style.display=(tab==='home')?'':'none';
  if(home2)home2.style.display=(tab==='home')?'':'none';
  // Fix #95: "team today" belongs only to the home tab -- it was leaking into every
  // tab because nothing ever set its display based on the active tab.
  const teamToday=document.getElementById('teamTodaySection');
  if(teamToday)teamToday.style.display=(tab==='home')?'':'none';

  const manual=document.getElementById('manualSection');
  if(manual&&iv&&iv.contains(manual)){
    const on=tab==='trips'&&_v100InstrInfraView==='manual';
    manual.style.display=on?'':'none';
    if(on)manual.open=true;
  }
  const tripLog=document.getElementById('instrTripLogSection');
  if(tripLog)tripLog.style.display=(tab==='trips'&&_v100InstrInfraView==='log')?'':'none';
  const timeline=document.getElementById('timelineSectionInstr');
  if(timeline)timeline.style.display=(tab==='trips'&&_v100InstrInfraView==='log')?'':'none';

  const sched=document.getElementById('instrScheduleSection');
  if(sched)sched.style.display=(tab==='sched')?'':'none';

  const team=document.getElementById('instrTeamSection');
  if(team)team.style.display=(tab==='trips'&&_v100InstrInfraView==='log')?'':'none';

  const trainee=document.getElementById('traineeSection');
  if(trainee&&iv&&iv.contains(trainee)){
    trainee.style.display=(tab==='trainees')?'':'none';
    if(trainee.tagName==='DETAILS'&&tab==='trainees')trainee.open=true;
  }

  const myReports=document.getElementById('instrMyReportsSection');
  if(myReports)myReports.style.display=(tab==='myreports')?'':'none';

  try{_v100InstrSyncNavHighlight();}catch(e){}
}

function v100InstrNavTo(tab){
  _v100InstrActiveTab=tab;
  const _idim=_V100_INSTR_TAB_DIM[tab];
  if(_idim&&Object.prototype.hasOwnProperty.call(_v100InstrDimLastTab,_idim))_v100InstrDimLastTab[_idim]=tab;
  document.querySelectorAll('#v100InstrNav .v100-nav-tab').forEach(b=>b.classList.remove('v100-nav-active'));
  const tabIdMap={home:'navInstrTabHome',trips:'navInstrTabTrips',sched:'navInstrTabSched',trainees:'navInstrTabTrainees',myreports:'navInstrTabMyReports'};
  const btn=document.getElementById(tabIdMap[tab]);
  if(btn)btn.classList.add('v100-nav-active');

  _refreshInstrTabVisibility();

  const sectionIdMap={home:'todayTasksCard',trips:'instrTripLogSection',sched:'instrScheduleSection',trainees:'traineeSection',myreports:'instrMyReportsSection'};
  const secId=sectionIdMap[tab];
  if(secId){
    const el=document.getElementById(secId);
    window.scrollTo(0,0);
  }

  const instrActions={
    trips:()=>{setTimeout(()=>{try{renderLog();renderGanttInto('ganttGridInstr');}catch(e){}},100);},
    sched:()=>{setTimeout(()=>{try{renderCalendar();}catch(e){}},100);},
    trainees:()=>{try{_initTraineeIfNeeded();}catch(e){}},
    myreports:()=>{try{renderMyReportsList();}catch(e){}}
  };
  // Fix (2026-08-23, per Lavi's security-audit precedent): don't rely on the CSS
  // hide alone — mentors have no unified daily reports, and shouldn't be able to
  // reach this tab's content even via devtools/direct call.
  if (tab === 'myreports' && typeof currentRole !== 'undefined' && currentRole === 'mentor') {
    const myReportsGuard = document.getElementById('instrMyReportsSection');
    if (myReportsGuard) myReportsGuard.style.display = 'none';
    return;
  }
  if(instrActions[tab])instrActions[tab]();
}

function populateInstrSelect(){

  if(!_instrNames.length){

    try{

      const raw=localStorage.getItem('v100_instructors');

      if(raw){_instrNames=[...new Set(JSON.parse(raw))];}

    }catch(e){}

  }

  const sel=document.getElementById('instrSel');

  if(!sel)return;

  const cur=sel.value;

  sel.innerHTML='<option value="">— בחר את שמך —</option>';

  _instrNames.forEach(n=>{

    const o=document.createElement('option');

    o.value=n;o.textContent=n;

    if(n===cur)o.selected=true;

    sel.appendChild(o);

  });

}

// ═══════════════════════════════════════════════════════════

// TOAST NOTIFICATIONS (points 4,5)

// ═══════════════════════════════════════════════════════════

function showToast(message, type = 'success') {

  let toast = document.getElementById('toast');

  if (!toast) {

    toast = document.createElement('div');

    toast.id = 'toast';

    document.body.appendChild(toast);

  }

  const colors = {success: 'var(--success)', error: 'var(--danger)', info: 'var(--secondary)'};

  toast.style.background = colors[type] || 'var(--success)';

  toast.textContent = message;

  toast.style.display = 'block';

  setTimeout(() => { toast.style.display = 'none'; }, 2800);

}

// ═══════════════════════════════════════════════════════════
// BUTTON ACTION WRAPPERS — toast notifications for every action
// ═══════════════════════════════════════════════════════════

function wrapAction(fn, successMsg, failMsg){
  try{
    const result=fn();
    if(result&&typeof result.then==='function'){
      result.then(()=>{if(successMsg)showToast(successMsg,'success');})
            .catch(e=>{showToast(failMsg||('שגיאה: '+e.message),'warning');console.error(e);});
    }else{
      if(successMsg)showToast(successMsg,'success');
    }
  }catch(e){
    showToast(failMsg||('שגיאה: '+e.message),'warning');
    console.error(e);
  }
}

// ── STUB FUNCTIONS — prevent ReferenceError on modal open ─

function runAssignPreview(){/* removed — no-op */}

async function confirmAssignTrips(){

  const date=window._pendingAssignDate;
  const entryId=window._pendingAssignEntryId;

  if(!date||!entryId){closeAssignModal();return;}

  window._pendingAssignDate=null;
  window._pendingAssignEntryId=null;

  const entry=(schedData[date]||[]).find(e=>e.id===entryId);
  if(!entry){showToast('שיבוץ לא נמצא','warning');closeAssignModal();return;}

  const confirmBtn=document.getElementById('assignConfirmBtn');
  if(confirmBtn){confirmBtn.disabled=true;confirmBtn.textContent='⏳ מתכנן...';}

  const gap=(_settings&&_settings.defaultGap)||40;
  const breakMin_=(_settings&&_settings.minBreak)||75;
  const isToday=(date===currentDate);
  const nowMin=new Date().getHours()*60+new Date().getMinutes();
  const baseTs=Date.now();

  let dateTrips=await loadTripsForDate(date);

  // #303: אישור לפני מחיקת נסיעות קיימות
  const _gone=dateTrips.filter(t=>t.name===entry.name&&!(isToday&&t.timeline&&t.timeline.length&&t.timeline[t.timeline.length-1].endMin<=nowMin));
  if(_gone.length){
    const _wt=_gone.filter(t=>t.assignedTrainees&&t.assignedTrainees.length);
    const _n=new Set(_wt.flatMap(t=>t.assignedTrainees.map(String))).size;
    const _msg=`תכנון מחדש ימחק ${_gone.length} נסיעות קיימות של ${entry.name}`+(_wt.length?`,\nמתוכן ${_wt.length} עם שיוך חניכים (${_n} חניכים). השיוך יימחק.`:'.')+'\n\nלהמשיך?';
    if(!confirm(_msg)){if(confirmBtn){confirmBtn.disabled=false;confirmBtn.textContent='✅ צור נסיעות';}closeAssignModal();showToast('התכנון בוטל — לא בוצע שינוי','info');return;}
  }
  const _goneIds=_gone.map(t=>String(t.id));
  // Remove unexecuted trips for this instructor
  dateTrips=dateTrips.filter(t=>{
    if(t.name!==entry.name)return true;
    if(isToday&&t.timeline&&t.timeline.length){
      const tripEnd=t.timeline[t.timeline.length-1].endMin;
      if(tripEnd<=nowMin)return true;
    }
    return false;
  });

  const sh=SHIFT_HOURS[entry.shift]||{s:entry.startTime||'07:00',e:entry.endTime||'15:30'};
  let startMin=timeToMin(entry.shift==='custom'?entry.startTime:sh.s);
  let endMin=timeToMin(entry.shift==='custom'?entry.endTime:sh.e);
  if(endMin<=startMin)endMin+=24*60;
  const _tDef=taskDefs.find(t=>t.id===entry.task);
  if(_tDef&&_tDef.durationHours){endMin=startMin+Math.round(_tDef.durationHours*60);}

  const existingTls=dateTrips.filter(t=>t.name!==entry.name).map(t=>({name:t.name,timeline:t.timeline}));
  const row={name:entry.name,startMin,endMin,startSeg:'D3',endSeg:'any',breakMin:breakMin_};
  let instrTrips=[];
  try{instrTrips=buildInstructorTrips(row,[...existingTls],gap);}catch(e){console.warn('buildTrips error:',e);}

  let uidCounter=0;
  instrTrips.forEach(t=>{
    dateTrips.push({id:`${baseTs}_${String(++uidCounter).padStart(5,'0')}`,name:entry.name,route:t.route.slice(),timeline:t.timeline.slice(),startStr:toHHMM(t.startMin),delayMin:0});
  });

  if(typeof tsdAttachNewTrips==='function')await tsdAttachNewTrips(date,dateTrips.filter(t=>String(t.id).startsWith(baseTs+'_')),dateTrips); // #306
  try{await saveTripsForDate(date,dateTrips,_goneIds);}catch(e){console.warn('saveTripsForDate error:',e);}
  if(isToday)await loadFromStorage();
  renderCalendar();

  const previewEl=document.getElementById('assignPreview');
  const titleEl=document.getElementById('assignModalTitle');
  if(titleEl)titleEl.textContent=`✅ נסיעות נוצרו — ${entry.name}`;
  if(previewEl)previewEl.innerHTML=`<div style="background:#eafaf1;border-radius:9px;padding:14px;direction:rtl;">
    <div style="font-size:15px;font-weight:bold;color:var(--success);margin-bottom:8px;">✅ ${instrTrips.length} נסיעות נוצרו בהצלחה</div>
    <div style="font-size:13px;color:#555;">מדריך: <b>${_esc(entry.name)}</b> · ${date}</div>
    <div style="font-size:12px;color:#888;margin-top:8px;">ניתן לצפות ולערוך בלוח הנסיעות.</div>
  </div>`;
  if(confirmBtn){confirmBtn.style.display='none';confirmBtn.disabled=false;}

  showToast(`✅ ${instrTrips.length} נסיעות נוצרו עבור ${entry.name}`,'success');

}

function openAssignTripsModal(date,entryId){

  const entry=(schedData[date]||[]).find(e=>e.id===entryId);

  const modal=document.getElementById('assignModal');

  const previewEl=document.getElementById('assignPreview');

  const confirmBtn=document.getElementById('assignConfirmBtn');

  document.getElementById('assignModalTitle').textContent=entry?`⚡ תכנון נסיעות — ${entry.name}`:`⚡ תכנון נסיעות`;

  if(!entry){

    if(previewEl)previewEl.innerHTML='<div style="color:#e74c3c;padding:14px;text-align:center;">שיבוץ לא נמצא</div>';

    if(confirmBtn)confirmBtn.style.display='none';

    if(modal)modal.classList.add('open');

    return;

  }

  // Store context for confirmAssignTrips
  window._pendingAssignDate=date;
  window._pendingAssignEntryId=entryId;

  const sh=SHIFT_HOURS[entry.shift]||{s:entry.startTime||'07:00',e:entry.endTime||'15:30'};
  const alreadyPlanned=checkTripsPlanned(date,entry.name);
  const existingCount=(trips||[]).filter(t=>t.name===entry.name).length;

  if(previewEl){
    previewEl.innerHTML=`<div style="background:#f8faff;border-radius:9px;padding:14px;direction:rtl;">
      <div style="font-size:14px;font-weight:bold;color:var(--primary);margin-bottom:10px;">⚡ פרטי השיבוץ</div>
      <div style="font-size:13px;color:#555;line-height:2;">
        <div><b>מדריך:</b> ${_esc(entry.name)}</div>
        <div><b>משמרת:</b> ${_esc(SHIFT_LABELS[entry.shift]||entry.shift)} (${sh.s}–${sh.e})</div>
        <div><b>תאריך:</b> ${date}</div>
        ${alreadyPlanned?`<div style="color:#e67e22;margin-top:6px;">⚠️ קיימות כבר ${existingCount} נסיעות — הפעלה מחדש תמחק את הלא-מבוצעות ותיצור חדשות</div>`:'<div style="color:#27ae60;margin-top:6px;">✨ לא קיימות נסיעות עדיין — ייווצרו חדשות</div>'}
      </div>
    </div>`;
  }

  if(confirmBtn){
    confirmBtn.style.display='';
    confirmBtn.textContent='✅ צור נסיעות';
  }

  if(modal)modal.classList.add('open');

}

// ──────────────────────────────────────────────────────────

function closeAssignModal(){
  const m=document.getElementById('assignModal');
  if(m) m.classList.remove('open');
  window._autoGeneratedProposed=null;
  _currentAssignEntry=null;
  _currentAssignTrips=[];
}



// ═══════════════════════════════════════════════════════════

// INSTRUCTOR STATUS

// ═══════════════════════════════════════════════════════════

const statusPath=()=>'instrStatus/'+currentDate;

let instrStatuses={};

let _instrSyncOff=null;

function startInstrSync(){
  if(_isDemoMode()||!window._fbDb){
    try{renderInstrTripJournal();}catch(e){}
    return;
  }

  if(_instrSyncOff){_instrSyncOff();_instrSyncOff=null;}

  let unsubStatus, unsubTrips;
  const _stPath=statusPath(), _trPath=dbPath(); // #303: הניתוק חייב להיות מאותו תאריך שחיברנו
  window._tripsPaths.add(_trPath);

  try{
    unsubStatus=_fbRef(_db,_stPath).on('value',s=>{
      try{
        instrStatuses=s.exists()?s.val():{};
        renderInstrView();
        try{if(currentRole==='admin')renderLog();}catch(e){}
      }catch(e){console.warn('instrSync status handler:',e);}
    });
  }catch(e){showToast('שגיאת חיבור לסטטוסים — נסה לרענן','warning');console.error('instrSync status listener:',e);}

  try{
    unsubTrips=_fbRef(_db,_trPath).on('value',snap=>{
      try{
        trips=snap.exists()?Object.values(snap.val()).map(parseTrip):[];
        try{renderTimeline();}catch(e){}
        if(currentRole==='instructor'){
          try{renderInstrTripJournal();}catch(e){}
          try{renderInstrView();}catch(e){}
        } else {
          try{renderLog();}catch(e){}
        }
      }catch(e){console.warn('instrSync trips handler:',e);}
    });
  }catch(e){showToast('שגיאת חיבור לנסיעות — נסה לרענן','warning');console.error('instrSync trips listener:',e);}

  _instrSyncOff=()=>{

    _fbRef(_db,_stPath).off('value',unsubStatus);

    _fbRef(_db,_trPath).off('value',unsubTrips);

  };

}

async function setMyStatus(status,tripIdx){
  if(!currentUserName)return;
  const nowM=new Date().getHours()*60+new Date().getMinutes();
  const key=currentUserName.replace(/[.#$[\]/]/g,'_');
  const statusObj={name:currentUserName,status,time:toHHMM(nowM),tripIdx:tripIdx??-1};
  // Update local instrStatuses immediately
  if(!instrStatuses)instrStatuses={};
  instrStatuses[key]=statusObj;
  if(_isDemoMode()||!window._fbDb){
    // Save to localStorage
    try{
      const dateKey='instrStatus_'+currentDate;
      const existing=JSON.parse(localStorage.getItem(dateKey)||'{}');
      existing[key]=statusObj;
      localStorage.setItem(dateKey,JSON.stringify(existing));
    }catch(e){}
    renderLog();
    try{renderInstrTripJournal();}catch(e){}
    return;
  }
  // Firebase
  try{_fbSet(_fbRef(_db,statusPath()+'/'+key),statusObj);}catch(e){console.warn('setMyStatus:',e);}
}

// ═══════════════════════════════════════════════════════════

// INSTRUCTOR VIEW RENDER

// ═══════════════════════════════════════════════════════════

function renderInstrView(){

  if(currentRole!=='instructor')return;

  const myTrips=[...trips.filter(t=>t.name===currentUserName)]

    .sort((a,b)=>(a.timeline[0]?.startMin||0)-(b.timeline[0]?.startMin||0));

  const nowM=new Date().getHours()*60+new Date().getMinutes();

  const myKey=currentUserName.replace(/[.#$[\]/]/g,'_');

  const mySt=instrStatuses[myKey]||{status:'pending',tripIdx:-1};

  // ── Next / current trip card ──

  const upcoming=myTrips.find(t=>(t.timeline[t.timeline.length-1]?.endMin||0)>nowM);

  const card=document.getElementById('nextTripCard');

  if(!upcoming){

    card.innerHTML=`<div class="no-trip-card">✅ אין נסיעות נוספות להיום<br><small style="color:#ccc;">תכנון יעודכן על ידי המנהל</small></div>`;

  } else {

    const idx=myTrips.indexOf(upcoming);

    const s0=upcoming.timeline[0]?.startMin||0;

    const se=upcoming.timeline[upcoming.timeline.length-1]?.endMin||0;

    const isOn=mySt.status==='on-trip'&&mySt.tripIdx===idx;

    const routeLbl=_routeLabel(upcoming);

    const tripDur=upcoming.route.reduce((a,r)=>a+r.t,0);

    card.innerHTML=`<div class="next-trip-card">

      <h3>${isOn?'🟢 בנסיעה כעת':'🚋 הנסיעה הבאה'}</h3>

      <div class="next-time">${toHHMM(s0)} → ${toHHMM(se)}</div>

      <div class="next-route">${routeLbl} &nbsp;|&nbsp; ${tripDur} דק' &nbsp;|&nbsp; ${(tripDur/45).toFixed(1)} שיעורים</div>

      <div class="status-btns">

        ${!isOn?`<button class="sbtn" onclick="_trySetOnTrip(${idx})">✅ יצאתי לנסיעה</button>`:''}

        ${isOn?`<button class="sbtn active-s" onclick="setMyStatus('returned',${idx})">🏁 חזרתי</button>`:''}

        <button class="sbtn" style="opacity:.65;font-size:12px;" onclick="setMyStatus('pending',-1)">↺ איפוס</button>

      </div>

    </div>`;

  }

  // ── My trips list — rendered by renderInstrTripJournal() ──
  try{renderInstrTripJournal();}catch(e){}

  // ── Team grid ──

  const allNames=[...new Set(trips.map(t=>t.name))].sort();

  const tg=document.getElementById('teamGrid');

  if(!allNames.length){tg.innerHTML='<div style="color:#aaa;font-size:13px;">אין מדריכים מתוכננים</div>';return;}

  tg.innerHTML=allNames.map(n=>{

    const k=n.replace(/[.#$[\]/]/g,'_');

    const st=instrStatuses[k]||{status:'pending'};

    const hasT=trips.some(t=>t.name===n);

    let cls='pend',stTxt='ממתין',timeTxt='';

    if(hasT){

      if(st.status==='on-trip'){cls='on';stTxt='🟢 בנסיעה';timeTxt=st.time?`יצא ${st.time}`:''}

      else if(st.status==='returned'){cls='ret';stTxt='✔️ חזר';timeTxt=st.time||''}

    } else {cls='pend';stTxt='אין נסיעות';}

    return`<div class="tcard ${cls}">

      <div class="tcard-name">${n}</div>

      <div class="tcard-st">${stTxt}</div>

      ${timeTxt?`<div class="tcard-t">${timeTxt}</div>`:''}

    </div>`;

  }).join('');

  renderGanttInto('ganttGridInstr');
  // Load today's task reports and render (previously in wrapper)
  try{
    loadTaskReportsForDate(currentDate).then(()=>renderTodayTasks()).catch(()=>renderTodayTasks());
  }catch(e){}
}


function renderGanttInto(targetId){
  // Fix (2026-08-23, per Lavi's security audit request): mentors get this whole
  // section hidden by CSS only (.mentor-mode #timelineSectionInstr{display:none}),
  // but the DOM node is still reachable — this function had no role check of its
  // own, so calling it directly (e.g. from devtools console) would still render
  // every instructor's real schedule/route into the page for a mentor session.
  // The CSS hide is now backed by a real data-level gate.
  if (targetId === 'ganttGridInstr' && typeof currentRole !== 'undefined' && currentRole === 'mentor') return;
  const main=document.getElementById('ganttGrid');
  const target=document.getElementById(targetId);
  if(!main||!target)return;
  main.id='_gt';
  target.id='ganttGrid';
  renderTimeline();
  target.id=targetId;
  main.id='ganttGrid';
}

