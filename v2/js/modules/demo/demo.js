// ══════════════════════════════════════════════════════════════
// DEMO MODE ENGINE
// ══════════════════════════════════════════════════════════════

const DEMO_PREFIX='demo_';
const DEMO_BACKUP_PREFIX='realbackup_';
const DEMO_LS_KEYS=['v100_sched_all','v100_instructors','v100_mentors','v100_taskDefs','v100_settings','v100_shifts_def'];

const DEMO_INSTRUCTORS=['אחמד עבדלאל','איאד סולימן','דודו היילו','לואי שהין','סמיר ג\'אבר'];
const DEMO_MENTORS=['נועה שגיא','יובל פרץ','דנה כהן']; // 2026-08-19: לא היו חונכי דמו כלל — טאב/שיבוץ חונכים היה ריק בדמו
const DEMO_TASK_NOTES=[
  'בוצעו 4 בקרות לנהגים: דוד, דני, רונית, מחמד. עצירת רכבות שעה.',
  'כל הנהגים עמדו בסטנדרט. ניהול זמן תקין.',
  '3 בקרות בוצעו — נהג אחד לא הופיע. עיכוב בצומת מנחם בגין.',
  '5 בקרות ללא חריגות. אווירה טובה.',
  'בקרה חריגה: נהג דיווח על תקלה בדלת. הופנה לתחזוקה.',
  'נהגים ציינו חום חריג בקו L2. דווח לממונה.',
  'בוצעה הנחיה לגבי נוהל חירום מעודכן לכל הנהגים.',
  'נהג חדש עבר בקרה ראשונה — ציון 87/100.',
];
function _generateInspectedNames(date,instrName){
  const NAMES=['דוד','דני','רונית','מחמד','אורית','סאמי','לילי','ג\'מאל','מיכל','חסן'];
  const count=Math.round(2+_pseudoRand(date+instrName+'nc')*5);
  const names=[];
  for(let i=0;i<count;i++)names.push(NAMES[Math.floor(_pseudoRand(date+instrName+'n'+i)*NAMES.length)]);
  return[...new Set(names)].join(', ');
}

const DEMO_NOTES=['לדבדיקה מיוחדת','להגיע מוקדם 15 דק\'','לתאם עם ממונה','לסיים עד 22:00 בדיוק','שים לב לפינת נווה יעקב','תלמיד VIP ברכב','נסיעה ארוכה — הכן חטיפים'];

// Fix #103: target skill-score average per demo trainee (matches the intended risk
// tier baked into their hand-authored lessons in _generateTraineeDemoData() -- red
// <6 / yellow 6-7 / green >=7, same thresholds the card-coloring logic uses). Extra
// trip-feedback lessons injected below are generated AROUND this mean instead of a
// flat high range, so a trainee's overall average stays consistent with their tier
// even after months of additional injected feedback -- otherwise the uniformly-high
// injected scores drown out the deliberately-varied hand-authored ones and every
// trainee ends up looking "green".
const DEMO_TRAINEE_PROFILE={
  1013:9.3, 1012:8.7, 1010:8.6, 1006:8.2, 1011:8.3,
  1004:6.8, 1007:7.3, 1014:7.4, 1015:6.4,
  1005:6.4, 1008:5.7, 1003:8.9, 1001:5.2, 1002:6.7
};
const DEMO_DELAY_REASONS=['עומס תנועה חריג','תקלה טכנית ברכב','תלמיד איחר','פקק בכביש 6','בעיה בהחלפת נהג','ביקורת בטיחות','אירוע חירום בדרך'];
const DEMO_ROUTES=['D3','N1','N2','L2','O2','O1','L1','D4'];

// Fix #104: demo mode previously left the messaging inbox and the "פתקים" (sticky
// notes) calendar completely empty -- only schedules/trips/task-reports/trainees had
// fake data. These templates + the two generator functions below fill those gaps so a
// generated demo feels lived-in everywhere, not just on the schedule/dashboard screens.
const DEMO_MSG_TEXTS_TO_ADMIN=[
  'שלום, סיימתי את המשמרת של היום. הכל תקין.',
  'יש לי שאלה לגבי השיבוץ של השבוע הבא — אשמח להבהרה.',
  'תלמיד ציין תקלה קטנה בדלת ברכבת — דיווחתי לתחזוקה, לא דורש טיפול דחוף.',
  'מבקש לתאם יום חופש בשבוע הקרוב, אם אפשר.',
  'ההדרכה של היום הלכה טוב, החניך מתקדם יפה.',
];
const DEMO_MSG_TEXTS_FROM_ADMIN=[
  'תזכורת: ישיבת צוות מחר בבוקר.',
  'שימו לב לעדכון בנוהל הבטיחות שיצא השבוע — אנא קראו בהקדם.',
  'תודה על העבודה הטובה בשבוע האחרון!',
  'נא לעדכן את שעות הנוכחות עד סוף השבוע.',
  'יש עדכון בלוח הזמנים לחודש הקרוב — בדקו בטאב שיבוצים.',
];
const DEMO_NOTE_TEMPLATES=[
  {text:'תזכורת: ביקורת בטיחות מתוכננת השבוע.',color:'#fef08a',visibility:['all']},
  {text:'שינוי בנוהל הבלמים בקו 2 — לתדרך את הצוות.',color:'#fecaca',visibility:['all']},
  {text:'יום עומס גבוה — לתאם משמרות מראש.',color:'#bfdbfe',visibility:['instr_only']},
  {text:'לבדוק את התקדמות ההדרכה עד סוף השבוע.',color:'#bbf7d0',visibility:['self']},
  {text:'ישיבת חונכים בשעה 14:00.',color:'#ddd6fe',visibility:['mentors_all']},
  {text:'לתאם עם ממונה לגבי שינוי בלוח הזמנים.',color:'#fed7aa',visibility:['admin']},
];

// Fake but realistic admin/instructor message inbox — mix of read/unread, and messages
// that require a reply (some already answered, some still pending), spread over the
// last few weeks. Stored under a demo-prefixed key so _startMsgListener()/`_sendMsg()`/
// `_sendMsgToAdmin()` (patched below to check _isDemoMode()) read/write it directly
// instead of ever touching the real `messages/` Firebase node while demo mode is active.
function _generateDemoMessages(instrs){
  const msgs={};
  const now=Date.now();
  const DAY=86400000;
  instrs.forEach((name,i)=>{
    const txt=DEMO_MSG_TEXTS_TO_ADMIN[i%DEMO_MSG_TEXTS_TO_ADMIN.length];
    const daysAgo=1+i*2;
    const read=_pseudoRand(name+'msgread')>0.35;
    msgs['demo_ta_'+i]={
      text:txt, from:name, fromRole:'instructor', toAdmin:true, requiresReply:false,
      recipients:{'מנהל':{name:'מנהל',read,reply:'',readAt:read?now-daysAgo*DAY+3600000:null}},
      createdAt:now-daysAgo*DAY, permanent:true
    };
  });
  DEMO_MSG_TEXTS_FROM_ADMIN.forEach((txt,i)=>{
    const daysAgo=2+i*3;
    const requiresReply=(i===1||i===3);
    const recipients={};
    instrs.forEach(name=>{
      const read=_pseudoRand(name+txt+'read')>0.4;
      const replied=requiresReply&&read&&_pseudoRand(name+txt+'reply')>0.5;
      recipients[_msgKey(name)]={name,read,reply:replied?'תודה, קראתי והבנתי.':'',readAt:read?now-daysAgo*DAY+7200000:null};
    });
    msgs['demo_fa_'+i]={
      text:txt, from:'מנהל', requiresReply, recipients,
      createdAt:now-daysAgo*DAY, expiresAt:null, permanent:true
    };
  });
  try{localStorage.setItem(DEMO_PREFIX+'messages',JSON.stringify(msgs));}catch(e){}
}

// Fake calendar sticky-notes ("פתקים") spread across the generated demo months, one
// roughly every ~6 working days, cycling through the visibility/color templates above.
// Written straight into the exact key _loadNotes()/_saveNotes() already read/write in
// demo mode (cal_notes_<year>_<MM>) -- no extra plumbing needed, that gating already existed.
function _generateDemoNotes(instrs,days){
  const byMonth={};
  days.filter((_,i)=>i%6===0).forEach((date,i)=>{
    const tpl=DEMO_NOTE_TEMPLATES[i%DEMO_NOTE_TEMPLATES.length];
    const d=new Date(date+'T12:00:00');
    const mk=d.getFullYear()+'_'+String(d.getMonth()+1).padStart(2,'0');
    if(!byMonth[mk])byMonth[mk]=[];
    const note={id:Date.now()+i,date,text:tpl.text,visibility:tpl.visibility,color:tpl.color};
    if(tpl.visibility.includes('self'))note.authorName=instrs[i%instrs.length];
    if(tpl.visibility.includes('instr_specific'))note.specificInstrs=[instrs[i%instrs.length]];
    byMonth[mk].push(note);
  });
  Object.entries(byMonth).forEach(([mk,notes])=>{
    try{localStorage.setItem('cal_notes_'+mk,JSON.stringify(notes));}catch(e){}
  });
}

function openDemoPanel(){
  const overlay=document.getElementById('demoPanelOverlay');
  if(!overlay)return;
  // Set default start month to 6 months ago
  const d=new Date();d.setMonth(d.getMonth()-6);
  const inp=document.getElementById('demoStartMonth');
  if(inp){
    const minD=new Date();minD.setFullYear(minD.getFullYear()-1);
    inp.min=minD.toISOString().slice(0,7);
    inp.max=new Date().toISOString().slice(0,7);
    inp.value=d.toISOString().slice(0,7);
  }
  // Show exit button if demo is active
  const isDemo=localStorage.getItem('demo_active')==='1';
  document.getElementById('demoExitBtn').style.display=isDemo?'block':'none';
  document.getElementById('demoGenerateBtn').style.display=isDemo?'none':'block';
  overlay.style.display='flex';
}

function closeDemoPanel(){
  document.getElementById('demoPanelOverlay').style.display='none';
}

// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: demo  (demo data generation)                    ║
// ╚══════════════════════════════════════════════════════════╝
async function generateAndActivateDemo(){
  const startMonth=document.getElementById('demoStartMonth').value;
  const instrCount=parseInt(document.getElementById('demoInstrCount').value)||5;
  if(!startMonth){showToast('בחר חודש התחלה','warning');return;}

  const btn=document.getElementById('demoGenerateBtn');
  const progressEl=document.getElementById('demoProgress');
  const barEl=document.getElementById('demoProgressBar');
  const txtEl=document.getElementById('demoProgressText');
  const setP=(pct,txt)=>{barEl.style.width=pct+'%';txtEl.textContent=txt;};

  btn.disabled=true;
  progressEl.style.display='block';

  try{
    setP(3,'מכין נתונים...');await new Promise(r=>setTimeout(r,30));

    const instrs=DEMO_INSTRUCTORS.slice(0,instrCount);
    const today=new Date();
    const [sy,sm]=startMonth.split('-').map(Number);
    const start=new Date(sy,sm-1,1);

    // Generate list of all weekdays (excluding Saturday)
    const days=[];
    for(let d=new Date(start);d<=today;d.setDate(d.getDate()+1)){
      if(d.getDay()!==6)days.push(_localDateStr(new Date(d)));
    }

    // Use actual taskDefs from settings (not hardcoded)
    const demoTaskDefs=taskDefs.length>0?[...taskDefs]:[
      {id:'training',icon:'🚇',label:'קורס מעשי סיטאדיס',color:'#2980b9',isTrip:true,requiresSummary:false,summaryFields:[],message:''},
    ];

    // Assign tasks from actual taskDefs: trip tasks first, then non-trip
    const _tripTasks=demoTaskDefs.filter(t=>t.isTrip).map(t=>t.id);
    const _nonTripTasks=demoTaskDefs.filter(t=>!t.isTrip).map(t=>t.id);
    const _allDemoTasks=[..._tripTasks,..._nonTripTasks];
    const TASKS_BY_INSTR=instrs.map((_,i)=>{
      if(!_allDemoTasks.length)return 'training';
      // 60% trip tasks, rest distributed among non-trip
      if(i<Math.ceil(instrs.length*0.6)&&_tripTasks.length)
        return _tripTasks[i%_tripTasks.length];
      if(_nonTripTasks.length)
        return _nonTripTasks[(i-Math.ceil(instrs.length*0.6))%_nonTripTasks.length];
      return _tripTasks[0]||'training';
    });
    const _tripTaskIds=new Set(_tripTasks);
    const SHIFTS=['morning','afternoon','evening'];
    const SHIFT_H={morning:{s:'06:00',e:'14:30'},afternoon:{s:'14:00',e:'22:00'},evening:{s:'13:30',e:'22:00'}};
    const STATUSES=['approved','approved','approved','approved','approved','pending','rejected'];
    // 12 real route variants from the system
    const ROUTES=[
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}],
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:0}],
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:10},{id:'D4',t:0}],
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}],
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:0}],
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:55},{id:'L1',t:10},{id:'D4',t:0}],
      [{id:'D4',t:43},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}],
      [{id:'D4',t:43},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:0}],
      [{id:'D4',t:43},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:10},{id:'D4',t:0}],
      [{id:'D4',t:43},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}],
      [{id:'D4',t:43},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:0}],
      [{id:'D4',t:43},{id:'L2',t:55},{id:'L1',t:10},{id:'D4',t:0}],
      [{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}]
    ];
    const ROUTE_LABELS=['D3 N1 N2 L2 O2 O1 L1 N1 N2 D3 (4.9)','D3 N1 N2 L2 O2 O1 L1 N1 (4.0)','D3 N1 N2 L2 O2 O1 L1 D4 (3.8)','D3 N1 N2 L2 L1 N1 N2 D3 (4.7)','D3 N1 N2 L2 L1 N1 (3.8)','D3 N1 N2 L2 L1 D4 (3.6)','D4 L2 O2 O1 L1 N1 N2 D3 (3.8)','D4 L2 O2 O1 L1 N1 (2.9)','D4 L2 O2 O1 L1 D4 (2.6)','D4 L2 L1 N1 N2 D3 (3.6)','D4 L2 L1 N1 (2.7)','D4 L2 L1 D4 (2.4)','D3 N1 N2 D3 (1.6)'];
    const MORNING_ROUTES=[0,1,2,3,4,5];
    const EVENING_ROUTES=[6,7,8,9,10,12];
    const SHORT_ROUTES=[11];

    // Group days by month
    const byMonth={};
    days.forEach(date=>{const mk=date.slice(0,7);if(!byMonth[mk])byMonth[mk]=[];byMonth[mk].push(date);});
    const months=Object.keys(byMonth).sort();

    setP(8,'מייצר שיבוצים...');await new Promise(r=>setTimeout(r,30));

    // Demo task defs
    // demoTaskDefs now defined earlier from system taskDefs

    // Build FULL schedule (all days)
    const fullSched={};
    days.forEach(date=>{
      fullSched[date]=instrs.map((name,i)=>({
        id:'ds_'+date.replace(/-/g,'')+'_'+i,
        name,shift:SHIFTS[Math.floor(_pseudoRand(date+name)*3)],
        task:TASKS_BY_INSTR[i],
        startTime:SHIFT_H[SHIFTS[Math.floor(_pseudoRand(date+name)*3)]].s,
        endTime:SHIFT_H[SHIFTS[Math.floor(_pseudoRand(date+name)*3)]].e,
        status:STATUSES[Math.floor(_pseudoRand(date+name+'st')*STATUSES.length)],
        note:_pseudoRand(date+name+'n')>0.7?DEMO_NOTES[Math.floor(_pseudoRand(date+name+'nt')*DEMO_NOTES.length)]:'',
        createdAt:Date.now(),submittedBy:name
      }));
      // 2026-08-19: שיבוצי חונכים — לא היו קיימים כלל בדמו (טאב חונכים/לוח שיבוצים ריקים)
      DEMO_MENTORS.forEach((mName,mi)=>{
        if(_pseudoRand(date+mName+'men')>0.35)return; // לא כל חונך משובץ כל יום
        const mShift=SHIFTS[Math.floor(_pseudoRand(date+mName+'ms')*3)];
        fullSched[date].push({
          id:'dm_'+date.replace(/-/g,'')+'_'+mi,
          name:mName,shift:mShift,task:'',
          startTime:SHIFT_H[mShift].s,endTime:SHIFT_H[mShift].e,
          status:STATUSES[Math.floor(_pseudoRand(date+mName+'mst')*STATUSES.length)],
          note:'',createdAt:Date.now(),submittedBy:mName,role:'mentor'
        });
      });
    });

    let totalTrips=0,totalDelays=0,totalReports=0;

    // Store per month (one localStorage key per month)
    for(let mi=0;mi<months.length;mi++){
      const mk=months[mi];
      const monthDays=byMonth[mk];
      setP(10+Math.round((mi/months.length)*75),'מייצר '+mk+'...');
      await new Promise(r=>setTimeout(r,10));

      const monthTrips={};  // date → {id:trip}
      const monthReports={};// date → {key:report}
      const monthStatuses={};// date → {instrKey:status}

      monthDays.forEach(date=>{
        const tripMap={};
        const tripInstrs=instrs.filter((_,i)=>_tripTaskIds.has(TASKS_BY_INSTR[i]));
        tripInstrs.forEach((name,ti)=>{
          [0,1].forEach(tn=>{
            const entry=fullSched[date]?.find(e=>e.name===name);
            if(!entry)return;
            const baseMin=entry.shift==='morning'?360:entry.shift==='afternoon'?840:810;
            const startMin=baseMin+tn*255;
            const hasDelay=_pseudoRand(date+name+tn+'dl')>0.78;
            const delayMin=hasDelay?Math.round(5+_pseudoRand(date+name+tn+'dm')*25):0;
            const id='dt_'+date.replace(/-/g,'')+'_'+ti+'_'+tn;
            // Select route variant by weighted random
            const _isEvening=entry.shift==='evening';
            const _pool=_isEvening?EVENING_ROUTES:(_pseudoRand(date+name+tn+'sh')>0.9?SHORT_ROUTES:MORNING_ROUTES);
            const _ri=_pool[Math.floor(_pseudoRand(date+name+tn+'rv')*_pool.length)];
            const selectedRoute=ROUTES[_ri];
            const routeReason=ROUTE_LABELS[_ri]||'';
            let cur=startMin;
            const tl=selectedRoute.map(r=>{const seg={id:r.id,startMin:cur,endMin:cur+r.t};cur+=r.t;return seg;});
            tripMap[id]={id,name,startStr:toHHMM(startMin),route:[...selectedRoute],timeline:tl,
              delayMin,delayNote:hasDelay?DEMO_DELAY_REASONS[Math.floor(_pseudoRand(date+name+tn+'dr')*DEMO_DELAY_REASONS.length)]:routeReason,routeVariant:_ri>0?_ri:0,savedAt:Date.now()};
            totalTrips++;if(hasDelay)totalDelays++;
          });
        });
        if(Object.keys(tripMap).length)monthTrips[date]=tripMap;

        const rptMap={};
        // Non-trip instructors: bakara/driver-training reports
        instrs.filter((name,i)=>TASKS_BY_INSTR[i]!=='training').forEach(name=>{
          if(_pseudoRand(date+name+'rp')>0.28){
            const entry=fullSched[date]?.find(e=>e.name===name);
            if(!entry)return;
            const sk=name.replace(/[.#$[\]/]/g,'_')+'__'+entry.id;
            const taskId=entry.task||'bakara';
            const tDef=demoTaskDefs.find(t=>t.id===taskId);
            rptMap[sk]={date,instructorName:name,taskId,
              taskLabel:tDef?tDef.label:(taskId==='bakara'?'בקרות':'הדרכת נהגים'),
              entryId:entry.id,submittedAt:Date.now(),
              quantity:Math.round(2+_pseudoRand(date+name+'q')*8),
              quantityLabel:'מספר בקרות',
              duration:Math.round(60+_pseudoRand(date+name+'d')*120),
              durationLabel:'זמן (דקות)',
              challenges:_pseudoRand(date+name+'ch')<0.2?'תקלה קלה בדרך':'',
              notes:_pseudoRand(date+name+'nt')>0.3?DEMO_TASK_NOTES[Math.floor(_pseudoRand(date+name+'nts')*DEMO_TASK_NOTES.length)]:'',
              inspectedDrivers:_generateInspectedNames(date,name),
              names:_generateInspectedNames(date,name)};
            totalReports++;
          }
        });
        // Trip instructors: unified day summary (taskReport) for past dates
        const _isToday=(date===_localDateStr(new Date()));
        const _isFuture=(date>_localDateStr(new Date()));
        if(!_isToday&&!_isFuture){
          instrs.filter((_,i)=>_tripTaskIds.has(TASKS_BY_INSTR[i])).forEach(name=>{
            if(_pseudoRand(date+name+'ur')>0.15){// 85% chance of filing unified report
              const entry=fullSched[date]?.find(e=>e.name===name);
              if(!entry)return;
              const myTrips=Object.values(tripMap).filter(t=>t.name===name);
              if(!myTrips.length)return;
              const totalLesson=myTrips.reduce((s,t)=>(t.route||[]).reduce((a,r)=>a+(r.t||0),0)+s,0);
              const sk=name.replace(/[.#$[\]/]/g,'_')+'__unified';
              // Generate 1-4 trainee feedback entries
              const _numFeedback=Math.round(1+_pseudoRand(date+name+'nf')*3);
              const _DEMO_TRAINEE_IDS=[1013,1012,1010,1006,1011,1004,1007,1014,1015,1005,1008,1003,1001,1002];
              const _feedbackEntries=[];
              for(let fi=0;fi<_numFeedback;fi++){
                const tidx=Math.floor(_pseudoRand(date+name+'tid'+fi)*_DEMO_TRAINEE_IDS.length);
                const traineeId=_DEMO_TRAINEE_IDS[tidx];
                // Fix #103: score around this trainee's own profile mean (±1.5ish), clamped
                // 1-10, instead of a flat high range shared by everyone.
                const _mean=DEMO_TRAINEE_PROFILE[traineeId]||7.5;
                const _mkScore=(seed)=>Math.max(1,Math.min(10,Math.round(_mean+(_pseudoRand(date+name+seed+fi)-0.5)*3)));
                const s1=_mkScore('s1'),s2=_mkScore('s2'),s3=_mkScore('s3'),s4=_mkScore('s4'),s5=_mkScore('s5');
                _feedbackEntries.push({traineeId,s1,s2,s3,s4,s5,note:'שיעור שגרתי.'});
              }
              // Fix #101: sinerioHours = total shift hours (realistic 8-12h shift);
              // lightHours is a SUBSET of it (2-8h, never more than the shift itself).
              const _demoSinerioH=Math.round((8+_pseudoRand(date+name+'sh')*4)*2)/2;
              const _demoLightMax=Math.min(8,_demoSinerioH);
              const _demoLightH=Math.round((2+_pseudoRand(date+name+'lh')*(_demoLightMax-2))*2)/2;
              const _demoNotes=_pseudoRand(date+name+'un')>0.5?DEMO_TASK_NOTES[Math.floor(_pseudoRand(date+name+'uns')*DEMO_TASK_NOTES.length)]:'';
              rptMap[sk]={date,instructorName:name,taskId:'training',type:'unified_daily',
                taskLabel:'קורס מעשי סיטאדיס',entryId:entry.id,submittedAt:Date.now(),
                shiftStart:entry.shift==='custom'?entry.startTime:(SHIFT_H[entry.shift]?.s||''),
                shiftEnd:entry.shift==='custom'?entry.endTime:(SHIFT_H[entry.shift]?.e||''),
                quantity:myTrips.length,quantityLabel:'מספר נסיעות',
                duration:totalLesson,durationLabel:'זמן שיעורים (דקות)',
                lightHours:_demoLightH,sinerioHours:_demoSinerioH,
                feedbackCount:_feedbackEntries.length,
                notes:_demoNotes,
                traineeFeedback:_feedbackEntries,
                isUnified:true};
              totalReports++;
            }
          });
        }
        if(Object.keys(rptMap).length)monthReports[date]=rptMap;

        // ── unified reports for non-trip instructors ──
        if(!_isToday&&!_isFuture){
          instrs.filter((_,i)=>!_tripTaskIds.has(TASKS_BY_INSTR[i])).forEach(name=>{
            if(_pseudoRand(date+name+'nur')>0.15){// 85% chance of filing unified report
              const entry=fullSched[date]?.find(e=>e.name===name);
              if(!entry)return;
              const sk=name.replace(/[.#$[\]/]/g,'_')+'__unified';
              if(rptMap[sk])return; // already has one
              // Fix #101: sinerioHours = total shift hours (realistic 8-12h shift);
              // lightHours is a SUBSET of it (2-8h, never more than the shift itself).
              const _sinerioH=Math.round((8+_pseudoRand(date+name+'nsh')*4)*2)/2;
              const _lightMax=Math.min(8,_sinerioH);
              const _lightH=Math.round((2+_pseudoRand(date+name+'nlh')*(_lightMax-2))*2)/2;
              const _nNotes=_pseudoRand(date+name+'nun')>0.5?DEMO_TASK_NOTES[Math.floor(_pseudoRand(date+name+'nuns')*DEMO_TASK_NOTES.length)]:'';
              rptMap[sk]={date,instructorName:name,type:'unified_daily',submittedAt:Date.now(),
                shiftStart:entry.shift==='custom'?entry.startTime:(SHIFT_H[entry.shift]?.s||''),
                shiftEnd:entry.shift==='custom'?entry.endTime:(SHIFT_H[entry.shift]?.e||''),
                lightHours:_lightH,sinerioHours:_sinerioH,feedbackCount:0,notes:_nNotes,isUnified:true};
              totalReports++;
            }
          });
        }

        // ── unified reports for mentors (2026-08-19: מדריכי חונכים היו משובצים
        // בדמו אך מעולם לא הגישו טופס דמו — הארכיון היה מציג "חונכים" ריקים) ──
        if(!_isToday&&!_isFuture){
          DEMO_MENTORS.forEach(mName=>{
            if(_pseudoRand(date+mName+'mur')>0.25){// 75% chance of filing unified report
              const mEntry=fullSched[date]?.find(e=>e.name===mName&&e.role==='mentor');
              if(!mEntry)return;
              const sk=mName.replace(/[.#$[\]/]/g,'_')+'__unified';
              if(rptMap[sk])return;
              const _mSinerioH=Math.round((6+_pseudoRand(date+mName+'msh')*3)*2)/2;
              const _mLightMax=Math.min(6,_mSinerioH);
              const _mLightH=Math.round((1+_pseudoRand(date+mName+'mlh')*(_mLightMax-1))*2)/2;
              rptMap[sk]={date,instructorName:mName,type:'unified_daily',submittedAt:Date.now(),
                shiftStart:mEntry.shift==='custom'?mEntry.startTime:(SHIFT_H[mEntry.shift]?.s||''),
                shiftEnd:mEntry.shift==='custom'?mEntry.endTime:(SHIFT_H[mEntry.shift]?.e||''),
                lightHours:_mLightH,sinerioHours:_mSinerioH,feedbackCount:0,notes:'',isUnified:true};
              totalReports++;
            }
          });
        }

        // ── instrStatus derived from actual trips for consistency ──
        const stMap={};
        instrs.forEach((name,i)=>{
          const k=name.replace(/[.#$[\]/]/g,'_');
          if(_tripTaskIds.has(TASKS_BY_INSTR[i])){
            // Trip instructor: confirm trips that have already ended
            const myTrips=Object.values(tripMap).filter(t=>t.name===name);
            const conf={};
            const _nowMinDemo=new Date().getHours()*60+new Date().getMinutes();
            const _isTodayDemo=(date===_localDateStr(new Date()));
            myTrips.forEach((trip,tn)=>{
              const tripEnd=trip.timeline?.length?trip.timeline[trip.timeline.length-1].endMin||0:0;
              if(!_isTodayDemo||tripEnd<=_nowMinDemo) conf[tn]=true;
            });
            const _lastConfIdx=Object.keys(conf).length?Math.max(...Object.keys(conf).map(Number)):-1;
            const _lastTrip=_lastConfIdx>=0?myTrips[_lastConfIdx]:null;
            const _lastEndMin=_lastTrip?(_lastTrip.timeline?.length?_lastTrip.timeline[_lastTrip.timeline.length-1].endMin:0):0;
            stMap[k]={name,status:_lastConfIdx>=0?'returned':'idle',tripIdx:_lastConfIdx,confirmedTrips:conf,time:_lastEndMin?toHHMM(_lastEndMin):''};
          } else {
            // Non-trip: generic returned status
            stMap[k]={name,status:'returned',tripIdx:-1,confirmedTrips:{}};
          }
        });
        monthStatuses[date]=stMap;
      });

      // ONE key per month per data type
      localStorage.setItem(DEMO_PREFIX+'trips_'+mk,JSON.stringify(monthTrips));
      localStorage.setItem(DEMO_PREFIX+'rpts_'+mk,JSON.stringify(monthReports));
      localStorage.setItem(DEMO_PREFIX+'status_'+mk,JSON.stringify(monthStatuses));
    }

    // Store schedule and task defs
    localStorage.setItem(DEMO_PREFIX+'v100_sched_all',JSON.stringify(fullSched));
    localStorage.setItem(DEMO_PREFIX+'v100_taskDefs',JSON.stringify(demoTaskDefs));
    // Also store currently active taskDefs (backup real ones first if needed)
    localStorage.setItem(DEMO_PREFIX+'v100_instructors',JSON.stringify(instrs));
    localStorage.setItem(DEMO_PREFIX+'v100_mentors',JSON.stringify(DEMO_MENTORS));

    setP(88,'מגבה נתונים ומפעיל...');await new Promise(r=>setTimeout(r,30));

    // Backup real data
    ['v100_sched_all','v100_taskDefs','v100_instructors','v100_mentors'].forEach(k=>{
      const v=localStorage.getItem(k);if(v)localStorage.setItem(DEMO_BACKUP_PREFIX+k,v);
    });

    setP(95,'מפעיל דמו...');await new Promise(r=>setTimeout(r,30));
    _activateDemoData(months);
    localStorage.setItem('demo_active','1');
    localStorage.setItem('demo_months',JSON.stringify(months));
    // Fix #104: fill the messaging inbox and the calendar "פתקים" too, so demo mode
    // feels lived-in everywhere, not just on the schedule/dashboard/trainee screens.
    try{_generateDemoMessages(instrs);}catch(e){console.warn('demo messages:',e);}
    try{_generateDemoNotes(instrs,days);}catch(e){console.warn('demo notes:',e);}
    _logAction('demo_on','הפעלת מצב דמו');
    setTimeout(_fireDemoTraineeAlerts, 400); // show badge immediately after activation

    setP(100,'✅ הדמו מוכן!');await new Promise(r=>setTimeout(r,300));

    document.getElementById('demoStats').style.display='block';
    document.getElementById('demoStats').innerHTML=
      `✅ <b>דמו נוצר בהצלחה</b><br>${days.length} ימי עבודה | ${totalTrips} נסיעות | ${totalDelays} עיכובים (${Math.round(totalDelays/totalTrips*100)}%) | ${totalReports} דיווחי משימות`;
    document.getElementById('demoExitBtn').style.display='block';
    document.getElementById('demoGenerateBtn').style.display='none';
    _reloadAppWithDemoData();
    _updateDemoBanner(true);
    setTimeout(()=>{try{if(typeof _generateTraineeDemoData==='function'&&typeof TraineeSystem!=='undefined'&&window._traineeInitialized)_generateTraineeDemoData();}catch(e){}},400);
    showToast('🎭 מצב דמו פעיל — נטענו נתוני דמו.','success');
  }catch(err){
    showToast('שגיאה ביצירת דמו: '+err.message,'warning');console.error('Demo error:',err);
  }finally{
    btn.disabled=false;progressEl.style.display='none';
  }
}


// מנתק את כל listeners הפעילים של TraineeSystem ומנקה cache בזיכרון
// חובה לקרוא לפני TraineeSystem.init() ביציאה ממצב דמו
function _resetTraineeSystemListeners() {
  if (typeof TraineeSystem === 'undefined') return;
  // Detach all listeners to clear Firebase SDK in-memory cache
  try { if (TraineeSystem.traineesRef)    TraineeSystem.traineesRef.off();    } catch(e) {}
  try { if (TraineeSystem.instructorsRef) TraineeSystem.instructorsRef.off(); } catch(e) {}
  try { if (TraineeSystem.coursesRef)     TraineeSystem.coursesRef.off();     } catch(e) {}
  try { if (TraineeSystem.settingsRef)    TraineeSystem.settingsRef.off();    } catch(e) {}
  // Recreate refs to get fresh Firebase SDK instances (clears SDK value cache)
  try {
    if (TraineeSystem.db) {
      TraineeSystem.traineesRef    = TraineeSystem.db.ref('trainees_v20');
      TraineeSystem.instructorsRef = TraineeSystem.db.ref('instructors_v20');
      TraineeSystem.coursesRef     = TraineeSystem.db.ref('courses_v20');
      TraineeSystem.settingsRef    = TraineeSystem.db.ref('settings_v20');
    }
  } catch(e) {}
  // Clear in-memory data
  TraineeSystem.trainees     = [];
  TraineeSystem.instructors  = [];
  TraineeSystem.courses      = [];
  TraineeSystem.currentCourseId = null;
  // נקה את רשימת הכרטיסים מיד — כדי שלחיצה על כרטיס ישן לא תגרום crash
  try {
    const listEl = document.getElementById('trainee-list');
    if (listEl) listEl.innerHTML = '';
  } catch(e) {}
}

function exitDemoMode(){
  if(!confirm('לצאת ממצב דמו ולשחזר את הנתונים האמיתיים?'))return;
  // Restore backed up real data
  DEMO_LS_KEYS.forEach(k=>{
    const v=localStorage.getItem(DEMO_BACKUP_PREFIX+k);
    if(v)localStorage.setItem(k,v);
    else localStorage.removeItem(k);
  });
  // Remove all per-day demo copies
  const months2=JSON.parse(localStorage.getItem('demo_months')||'[]');
  months2.forEach(mk=>{
    ['trips_','rpts_','status_'].forEach(pfx=>{
      const data=JSON.parse(localStorage.getItem(DEMO_PREFIX+pfx+mk)||'{}');
      Object.keys(data).forEach(date=>['trips_','taskReports_','instrStatus_'].forEach(p=>localStorage.removeItem(p+date)));
    });
    // Fix #104: also drop the demo "פתקים" (sticky notes) generated for this month --
    // cal_notes_ uses an underscore separator (cal_notes_2026_07), unlike the dash-separated mk.
    try{localStorage.removeItem('cal_notes_'+mk.replace('-','_'));}catch(e){}
  });
  localStorage.removeItem(DEMO_PREFIX+'messages'); // Fix #104: demo message inbox
  localStorage.removeItem('demo_months');
  localStorage.removeItem('demo_active');
  localStorage.removeItem('demo_trainee_data');
  localStorage.removeItem('trainee_courses'); // force reload from Firebase on next init
  const _dayPfx=['trips_','taskReports_','instrStatus_'];
  Object.keys(localStorage).forEach(k=>{if(_dayPfx.some(p=>k.startsWith(p)))localStorage.removeItem(k);});

  // Clear memory cache immediately
  window._taskReportsCache = {};
  window._taskReportsCacheDate = null;
  try{if(window._clearMonthCache)window._clearMonthCache();}catch(e){}
  try{if(window._resetMonthlyDash)window._resetMonthlyDash();}catch(e){}

  // Blank out monthly dashboard immediately so stale data not visible
  try{
    const _tbody=document.getElementById('monthlyInstrBody');
    if(_tbody)_tbody.innerHTML='<tr><td colspan="8" style="text-align:center;color:#aaa;padding:16px;">⏳ מנקה נתוני דמו...</td></tr>';
    const _kpi=document.getElementById('monthlyKPIs');
    if(_kpi)_kpi.innerHTML='';
  }catch(e){}

  _logAction('demo_off','יציאה ממצב דמו');
  _updateDemoBanner(false);

  // Reset TraineeSystem — disconnect all Firebase listeners first to clear SDK cache
  localStorage.removeItem('demo_trainee_data'); // ensure no stale demo trainees in memory
  window._traineeInitialized = false;
  if(typeof tsResetListeners === 'function') tsResetListeners(); // #301
  if(typeof TraineeSystem !== 'undefined'){
    if(TraineeSystem._origLoadData) { TraineeSystem.loadData = TraineeSystem._origLoadData; TraineeSystem._origLoadData = null; }
    if(TraineeSystem._origPersist)  { TraineeSystem.persist  = TraineeSystem._origPersist;  TraineeSystem._origPersist  = null; }
    _resetTraineeSystemListeners();
  }
  window._traineeSummaryCache = null;
  setTimeout(()=>{ try{ window._traineeSummaryCache=null; _renderTraineeSummaryPanel(); }catch(e){} }, 1200);
  _traineeOverloadAlerts = _traineeOverloadAlerts.filter(a=>!a._demo);
  try{localStorage.setItem('trainee_overload_alerts',JSON.stringify(_traineeOverloadAlerts));}catch(e){}
  _renderTraineeOverloadBanner();
  const _tsCont = document.getElementById('traineeSystemContainer');
  if(typeof TraineeSystem !== 'undefined'){
    try {
      _resetTraineeSystemListeners();
      TraineeSystem.init('traineeSystemContainer');
      _updateTraineeBtnVisibility();
      // Switch to default course after reload
      setTimeout(()=>{
        try{
          const defCourse = TraineeSystem.courses.find(c=>c.isDefault) || TraineeSystem.courses[0];
          if(defCourse && defCourse.id !== TraineeSystem.currentCourseId){
            TraineeSystem.switchCourse(defCourse.id);
          }
          window._traineeSummaryCache = null;
          _renderTraineeSummaryPanel();
        }catch(e){}
      }, 1500);
    } catch(e) {
      if(_tsCont) _tsCont.innerHTML = '<div style="padding:30px;text-align:center;color:#888;font-size:14px;">⏳ לחץ כאן לטעינת מערכת החניכים...</div>';
    }
  } else if(_tsCont) {
    _tsCont.innerHTML = '<div style="padding:30px;text-align:center;color:#888;font-size:14px;">⏳ לחץ כאן לטעינת מערכת החניכים...</div>';
  }

  // Fix #105 (Part B): the old code here unconditionally ran
  // _fbRef(_db,'history').remove() and _fbRef(_db,'trips').remove() on EVERY exit from
  // demo mode -- a blanket delete of the ENTIRE real trips/ and history/ Firebase trees.
  // That was only ever "needed" because, before Fix #105 Part A, demo-mode trip/report
  // saves leaked straight into real Firebase and had to be scrubbed back out on exit.
  // Part A closed every one of those leaks (saveToStorage/loadTripsForDate/
  // saveTripsForDate/executeCopyDay/confirmRangeReset/saveSchedEntry/deleteSchedEntry/
  // updateSchedStatus/submitUnifiedReport/submitTaskReport/loadTaskReportsForDate all
  // now check _isDemoMode() and never touch real Firebase) -- so demo mode no longer
  // writes anything fake into trips/ or history/ that would need cleaning up here.
  // Per Lavi's explicit instruction ("אני לא רוצה שנתוני אמת ימחקו"), this function must
  // NEVER delete real Firebase data -- the blanket remove() calls are removed entirely
  // (not "scoped down") because there is nothing left for them to legitimately do.
  const _doFirebaseCleanupAndReload=async()=>{
    // Reload real data
    try{schedData={};}catch(e){}
    try{lsLoadSched();}catch(e){}
    try{normalizeTaskDefs();}catch(e){}
    // Fix #105 (Part C): this used to read a stale/nonexistent localStorage
    // 'trips_'+today key -- real trips are only ever fetched from Firebase (never
    // mirrored to localStorage outside demo mode, since Part A). Use the app's own real
    // loader instead, which correctly fetches from Firebase (or localStorage if Firebase
    // is unavailable) for the currently-selected date, and also re-renders the trip log,
    // timeline, calendar and instructor journal.
    try{await loadFromStorage();}catch(e){}
    // Fix #105 (Part C): instrStatuses was left holding stale demo statuses after exit;
    // reset so the instructor board doesn't keep showing demo instructors as "on shift".
    try{instrStatuses={};}catch(e){}
    try{renderCalendar();}catch(e){}
    try{renderLog();}catch(e){}
    try{renderInstrTripJournal();}catch(e){}
    try{if(typeof startSchedSync==='function')startSchedSync();}catch(e){}
    // Fix #105 (Part C): re-subscribe to the real live trips listener now that
    // demo_active is cleared -- previously the app kept whatever listener state (or lack
    // of one) it had from before demo mode, so live sync could stay stale/frozen.
    try{if(typeof resubscribeTripsListener==='function')resubscribeTripsListener();}catch(e){}
    try{if(currentRole==='instructor'&&typeof startInstrSync==='function')startInstrSync();}catch(e){}
    try{renderDailyScheduleSummary();}catch(e){}
    try{renderInstrView();}catch(e){}
    try{renderTodayTasks();}catch(e){}
    try{loadTaskReportsForDate(currentDate);}catch(e){}
    setTimeout(()=>{try{renderCalendar();}catch(e){}},200);
    try{renderDashboard();}catch(e){}
    // If monthly dashboard is open, reload it now that real data is back
    try{
      const _mdp=document.getElementById('monthlyDashPanel');
      if(_mdp&&_mdp.style.display!=='none'&&typeof loadMonthlyDash==='function'){
        setTimeout(()=>{try{loadMonthlyDash();}catch(e){}},300);
      }
    }catch(e){}
    const _genBtn=document.getElementById('demoGenerateBtn');
    const _exitBtn=document.getElementById('demoExitBtn');
    if(_genBtn)_genBtn.style.display='block';
    if(_exitBtn)_exitBtn.style.display='none';
    // Fix #104: re-subscribe to the REAL messages/ Firebase node now that demo_active
    // is cleared -- otherwise the inbox would keep showing the (now-deleted) demo cache.
    try{_startMsgListener();}catch(e){}
    showToast('✅ חזרת לנתונים האמיתיים','success');
  };
  _doFirebaseCleanupAndReload();
}

function clearDemoData(){
  if(!confirm('למחוק את כל נתוני הדמו?'))return;
  // Restore the real data backup FIRST — this button must never leave the real
  // v100_sched_all/instructors/taskDefs/etc. keys sitting overwritten with demo content.
  DEMO_LS_KEYS.forEach(k=>{
    const v=localStorage.getItem(DEMO_BACKUP_PREFIX+k);
    if(v)localStorage.setItem(k,v);
  });
  // Fix #104: grab the demo month list BEFORE it's wiped below (demo_months itself
  // starts with DEMO_PREFIX) so the "פתקים" generated for those months can be cleaned too.
  const _demoMonthsForCleanup=JSON.parse(localStorage.getItem('demo_months')||'[]');
  const keys=Object.keys(localStorage).filter(k=>k.startsWith(DEMO_PREFIX)||k.startsWith(DEMO_BACKUP_PREFIX));
  keys.forEach(k=>localStorage.removeItem(k));
  _demoMonthsForCleanup.forEach(mk=>{try{localStorage.removeItem('cal_notes_'+mk.replace('-','_'));}catch(e){}});
  // Reload in-memory state from the now-restored real data (not just fix localStorage silently)
  try{schedData={};}catch(e){}
  try{lsLoadSched();}catch(e){}
  try{normalizeTaskDefs();}catch(e){}
  try{if(typeof startSchedSync==='function')startSchedSync();}catch(e){}
  try{renderCalendar();}catch(e){}
  try{renderDashboard();}catch(e){}
  try{renderDailyScheduleSummary();}catch(e){}
  localStorage.removeItem('demo_active');
  localStorage.removeItem('demo_days');
  localStorage.removeItem('trainee_courses'); // force reload from Firebase on next init
  localStorage.removeItem('demo_trainee_data'); // ensure no stale demo trainees in memory
  _updateDemoBanner(false);
  window._traineeInitialized = false;
  if(typeof tsResetListeners === 'function') tsResetListeners(); // #301
  if(typeof TraineeSystem !== 'undefined'){
    if(TraineeSystem._origLoadData){TraineeSystem.loadData=TraineeSystem._origLoadData;TraineeSystem._origLoadData=null;}
    if(TraineeSystem._origPersist){TraineeSystem.persist=TraineeSystem._origPersist;TraineeSystem._origPersist=null;}
    _resetTraineeSystemListeners();
  }
  window._traineeSummaryCache = null;
  setTimeout(()=>{ try{ window._traineeSummaryCache=null; _renderTraineeSummaryPanel(); }catch(e){} }, 1200);
  _traineeOverloadAlerts=_traineeOverloadAlerts.filter(a=>!a._demo);
  try{localStorage.setItem('trainee_overload_alerts',JSON.stringify(_traineeOverloadAlerts));}catch(e){}
  _renderTraineeOverloadBanner();
  const _tsCont2=document.getElementById('traineeSystemContainer');
  if(typeof TraineeSystem!=='undefined'){
    try{_resetTraineeSystemListeners();TraineeSystem.init('traineeSystemContainer');_updateTraineeBtnVisibility();}catch(e){
      if(_tsCont2)_tsCont2.innerHTML='<div style="padding:30px;text-align:center;color:#888;font-size:14px;">⏳ לחץ כאן לטעינת מערכת החניכים...</div>';
    }
  } else if(_tsCont2){
    _tsCont2.innerHTML='<div style="padding:30px;text-align:center;color:#888;font-size:14px;">⏳ לחץ כאן לטעינת מערכת החניכים...</div>';
  }
  try{_startMsgListener();}catch(e){} // Fix #104: re-subscribe to real messages/ now that demo_active is gone
  showToast('🗑️ נתוני הדמו נמחקו','info');
}

function _updateDemoBtnVisibility(){
  const btn=document.getElementById('demoBtnMain');
  if(btn) btn.style.display=(currentRole==='admin')?'':'none';
}

function _updateDemoBanner(active){
  const banner=document.getElementById('demoBanner');
  const btn=document.getElementById('demoBtnMain');
  // Banner shows when demo is active
  if(banner)banner.style.display=active?'flex':'none';
  // Button always visible — changes style to indicate state
  if(btn){
    if(active){
      btn.style.background='#f0ad4e';
      btn.style.color='#333';
      btn.style.borderColor='#f0ad4e';
    }else{
      btn.style.background='transparent';
      btn.style.color='#e0982a';
      btn.style.borderColor='#e0982a';
    }
    btn.title=active?'מצב דמו פעיל — לחץ לניהול':'הפעל מצב דמו';
  }
}

// Seeded pseudo-random (deterministic per key)
function _pseudoRand(seed){
  let h=0;for(let i=0;i<seed.length;i++)h=Math.imul(31,h)+seed.charCodeAt(i)|0;
  return((h>>>0)/4294967296);
}

// On load: restore demo state if was active
document.addEventListener('DOMContentLoaded',()=>{
  // Restore overload alerts from previous session and show badge
  try{
    const _savedAlerts = localStorage.getItem('trainee_overload_alerts');
    if(_savedAlerts){
      const _parsed = JSON.parse(_savedAlerts);
      if(_parsed.length) {
        _traineeOverloadAlerts = _parsed;
        setTimeout(_updateTraineeAlertBadge, 200);
      }
    }
  }catch(e){}
  // If demo already active and alerts are empty, fire them after login completes
  if(_isDemoMode() && !_traineeOverloadAlerts.length){
    setTimeout(_fireDemoTraineeAlerts, 1500);
  }
  // Just sync the banner — don't auto-activate demo data on load
  // (real data is always loaded on start; demo is opt-in only)
  const isDemo=localStorage.getItem('demo_active')==='1';
  _updateDemoBanner(isDemo);
});


function _activateDemoData(months){
  // Restore schedule and defs
  const ds=localStorage.getItem(DEMO_PREFIX+'v100_sched_all');if(ds)localStorage.setItem('v100_sched_all',ds);
  const dt=localStorage.getItem(DEMO_PREFIX+'v100_taskDefs');if(dt)localStorage.setItem('v100_taskDefs',dt);
  const di=localStorage.getItem(DEMO_PREFIX+'v100_instructors');if(di)localStorage.setItem('v100_instructors',di);
  const dm=localStorage.getItem(DEMO_PREFIX+'v100_mentors');if(dm)localStorage.setItem('v100_mentors',dm);

  // Copy monthly buckets into per-day keys for existing code compatibility
  (months||[]).forEach(mk=>{
    const trips=JSON.parse(localStorage.getItem(DEMO_PREFIX+'trips_'+mk)||'{}');
    Object.entries(trips).forEach(([date,tripMap])=>localStorage.setItem('trips_'+date,JSON.stringify(tripMap)));
    const rpts=JSON.parse(localStorage.getItem(DEMO_PREFIX+'rpts_'+mk)||'{}');
    Object.entries(rpts).forEach(([date,rptMap])=>localStorage.setItem('taskReports_'+date,JSON.stringify(rptMap)));
    const sts=JSON.parse(localStorage.getItem(DEMO_PREFIX+'status_'+mk)||'{}');
    Object.entries(sts).forEach(([date,stMap])=>localStorage.setItem('instrStatus_'+date,JSON.stringify(stMap)));
  });
}

function _reloadAppWithDemoData(){
  try{lsLoadSched();}catch(e){}
  try{normalizeTaskDefs();}catch(e){}
  const today=_localDateStr(new Date());
  try{const raw=localStorage.getItem('trips_'+today);trips=raw?Object.values(JSON.parse(raw)).map(parseTrip):[];}catch(e){trips=[];}
  try{renderCalendar();}catch(e){}
  try{renderLog();}catch(e){}
  try{renderDashboard();}catch(e){}
  try{renderInstrTripJournal();}catch(e){}
  // Fix #104: re-subscribe so the message inbox switches from the real Firebase
  // node to the freshly-generated demo cache (login-time _startMsgListener() already
  // ran before demo mode existed this session, so it needs to re-run here).
  try{_startMsgListener();}catch(e){}
}




// ════════════════════════════════════════════════════════════
// PREDEFINED ROUTES — 12 official routes for this line
// ════════════════════════════════════════════════════════════
const PREDEFINED_ROUTES=[
  {id:'r1', label:'סיבוב הדסה → D3 (4.9)', lessons:4.9, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}]},
  {id:'r2', label:'סיבוב הדסה → N1 (4.0)', lessons:4.0, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:0}]},
  {id:'r3', label:'סיבוב הדסה → D4 (3.8)', lessons:3.8, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:10},{id:'D4',t:0}]},
  {id:'r4', label:'סיבוב אורה → D3 (4.7)', lessons:4.7, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}]},
  {id:'r5', label:'סיבוב אורה → N1 (3.8)', lessons:3.8, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:0}]},
  {id:'r6', label:'סיבוב אורה → D4 (3.6)', lessons:3.6, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:45},{id:'L2',t:55},{id:'L1',t:10},{id:'D4',t:0}]},
  {id:'r7', label:'ערב הדסה D4 → D3 (3.8)', lessons:3.8, startDepot:'D4', isEvening:true,
   route:[{id:'D4',t:43},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}]},
  {id:'r8', label:'ערב הדסה D4 → N1 (2.9)', lessons:2.9, startDepot:'D4', isEvening:true,
   route:[{id:'D4',t:43},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:19},{id:'N1',t:0}]},
  {id:'r9', label:'ערב הדסה D4 → D4 (2.6)', lessons:2.6, startDepot:'D4', isEvening:true,
   route:[{id:'D4',t:43},{id:'L2',t:20},{id:'O2',t:22},{id:'O1',t:22},{id:'L1',t:10},{id:'D4',t:0}]},
  {id:'r10', label:'ערב אורה D4 → D3 (3.6)', lessons:3.6, startDepot:'D4', isEvening:true,
   route:[{id:'D4',t:43},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}]},
  {id:'r11', label:'ערב אורה D4 → N1 (2.7)', lessons:2.7, startDepot:'D4', isEvening:true,
   route:[{id:'D4',t:43},{id:'L2',t:55},{id:'L1',t:19},{id:'N1',t:0}]},
  {id:'r13', label:'ערב אורה D4 → D4 (2.4)', lessons:2.4, startDepot:'D4', isEvening:true,
   route:[{id:'D4',t:43},{id:'L2',t:55},{id:'L1',t:10},{id:'D4',t:0}]},
  {id:'r12', label:'קצרה D3 → N2 → D3 (1.6)', lessons:1.6, startDepot:'D3', isEvening:false,
   route:[{id:'D3',t:32},{id:'N1',t:20},{id:'N2',t:20},{id:'D3',t:0}]},
];

// Save predefined routes to settings
function savePredefinedRoutes(){
  localStorage.setItem('v100_predefined_routes',JSON.stringify(PREDEFINED_ROUTES));
}

// Apply a predefined route to the current route builder
function applyPredefinedRoute(routeId){
  const pr=PREDEFINED_ROUTES.find(r=>r.id===routeId);
  if(!pr){showToast('מסלול לא נמצא','warning');return;}
  curRoute=pr.route.filter(s=>s.t>0).map(s=>({...s}));
  updateUI();val();
  showToast('מסלול "'+pr.label+'" נטען','success');
}



// Demo mode helper — when active, always read from localStorage
function _isDemoMode(){return localStorage.getItem('demo_active')==='1';}

// Demo mode — sync across tabs of the SAME browser only (local, not Firebase).
// Fires when another tab in this browser changes 'demo_active' in localStorage.
window.addEventListener('storage', function(e){
  if(e.key !== 'demo_active') return;
  if(window.TraineeSystem && window.TraineeSystem._lcDirty){
    if(!confirm('מצב הדמו השתנה בטאב אחר. יש לך שינויים לא שמורים כאן — לרענן בכל זאת?')) return;
  }
  location.reload();
});



