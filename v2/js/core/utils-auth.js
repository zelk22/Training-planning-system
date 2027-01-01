// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: core-utils  (utils, constants, date helpers)    ║
// ╚══════════════════════════════════════════════════════════╝
// ═══════════════════════════════════════════════════════════

// CONSTANTS

// ═══════════════════════════════════════════════════════════

const RULES={N1:22,N2:22,L1:40,L2:40,O1:6,O2:6,D3:10,D4:10,TURN:7,TURN_ORA:10};

const MATRIX={

  'START':['D3','D4','N2','O2','O1','L1'],

  'D3':['N1'],'N1':['N2','L1'],'N2':['D3','L2'],

  'L1':['D4','N1'],'L2':['O2','L1'],'O2':['O1'],'O1':['L1'],'D4':['L2']

};

const SUGGESTED_FROM={

  'D3':['D3','N1','N2','L2','O2','O1','L1','D4'],

  'D4':['D4','L2','O2','O1','L1','N1','N2','D3'],

  'N1':['N1','N2','L2','O2','O1','L1','D4'],

  'N2':['N2','L2','O2','O1','L1','D4'],

  'L1':['L1','N1','N2','D3'],

  'L2':['L2','O2','O1','L1','N1','N2','D3'],

  'O1':['O1','L1','N1','N2','D3'],

  'O2':['O2','O1','L1','N1','N2','D3'],

};

const SEG_OPTIONS=['D3','D4','N1','N2','L1','L2','O1','O2'];

const INSTR_COLORS=['#2980b9','#27ae60','#8e44ad','#e67e22','#c0392b','#16a085','#d35400','#1abc9c','#b7950b','#2c3e50'];

// D4 south departure restriction: 06:00 (360) – 19:00 (1140)

const D4_RESTRICT_START=360, D4_RESTRICT_END=1140;

function isD4Restricted(startMin){

  const s=window._d4Start??D4_RESTRICT_START;

  const e=window._d4End??D4_RESTRICT_END;

  return startMin>=s&&startMin<e;

}

function isSouthDeparture(route){

  const first=route.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA')[0];

  return first&&first.id==='D4';

}

// ═══════════════════════════════════════════════════════════

// AUTH

// ═══════════════════════════════════════════════════════════

const ADMIN_PASSWORD_HASH='YWRtaW4xMjM0'; // btoa-encoded admin password
let MANAGER_NAME='רמי זכאים'; // 2026-08-19: ברירת מחדל בלבד — נטען/נערך בפועל דרך loadManagerName/saveManagerNameFromSettings (טאב "צוות הדרכה")

let currentRole=null, currentUserName=null;

function selRole(role){

  document.getElementById('rbAdmin').classList.toggle('selected',role==='admin');
  document.getElementById('rbInstr').classList.toggle('selected',role==='instructor');
  document.getElementById('rbMentor').classList.toggle('selected',role==='mentor');

  document.getElementById('ls2admin').style.display=role==='admin'?'block':'none';
  document.getElementById('ls2instr').style.display=role==='instructor'?'block':'none';
  document.getElementById('ls2mentor').style.display=role==='mentor'?'block':'none';

  // Hide the role picker buttons when a role is selected (cleaner UX)
  document.getElementById('ls1').style.display=role?'none':'block';

  if(role==='admin'){
    setTimeout(_placeTraineeSectionInManager,80);
    setTimeout(()=>{
      const p=document.getElementById('adminPass');
      if(p)p.focus();
    },80);
  }

  if(role==='instructor'){
    // Refresh instructor list in case it wasn't populated yet
    populateInstrSelect();
  }

  if(role==='mentor'){
    _populateMentorSelect();
    setTimeout(()=>{const p=document.getElementById('mentorPass');if(p)p.focus();},80);
  }

}

function backRoles(){

  ['rbAdmin','rbInstr','rbMentor'].forEach(id=>document.getElementById(id)?.classList.remove('selected'));

  document.getElementById('ls2admin').style.display='none';
  document.getElementById('ls2instr').style.display='none';
  document.getElementById('ls2mentor').style.display='none';

  document.getElementById('ls1').style.display='block';

  const ap=document.getElementById('adminPass');if(ap)ap.value='';
  const ip=document.getElementById('instrPass');if(ip)ip.value='';
  const mp=document.getElementById('mentorPass');if(mp)mp.value='';

  const ae=document.getElementById('adminErr');if(ae)ae.textContent='';
  const ie=document.getElementById('instrErr');if(ie)ie.textContent='';
  const me=document.getElementById('mentorErr');if(me)me.textContent='';

}

// ── SESSION PERSISTENCE ─────────────────────────────────────
const _SESSION_KEY='v100_session';
function _saveSession(role,name,passHash){
  try{localStorage.setItem(_SESSION_KEY,JSON.stringify({role,name,ts:Date.now(),passHash:passHash||null}));}catch(e){}
}
function _clearSession(){
  try{localStorage.removeItem(_SESSION_KEY);}catch(e){}
}
async function _tryAutoLogin(){
  try{
    const raw=localStorage.getItem(_SESSION_KEY);
    if(!raw)return;
    const s=JSON.parse(raw);
    if(!s||!s.role||!s.name)return;
    // 2026-09-08 (#202): admin session קודם היה "always trusted" — זיוף
    // localStorage (למשל דרך קונסולת דפדפן) נתן כניסת admin מלאה בלי סיסמה.
    // עכשיו מאמתים מחדש בדיוק כמו instructor: משווים את ה-hash שנשמר בסשן
    // מול הערך החי ב-Firebase (לא רק בדיקת קיום) — אם אין hash בסשן (סשן ישן
    // מלפני התיקון), אם הערכים לא תואמים, או אם הסיסמה שונתה — נדרשת כניסה
    // מחדש. גם מגן מפני שינוי סיסמה שלא מבטל סשנים פתוחים בדפדפנים אחרים.
    if(s.role==='admin'){
      if(!s.passHash){_clearSession();return;} // סשן ישן בלי hash — כניסה מחדש
      if(!window._fbDb)return; // Firebase עדיין לא מוכן — ננסה שוב בהמשך
      try{
        const live=await Promise.race([
          _fbGet(_fbRef(_db,'auth/admin/password')),
          new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),3000))
        ]);
        const liveHash=(live&&live.exists())?live.val():(window._adminPasswordHash||ADMIN_PASSWORD_HASH);
        if(liveHash!==s.passHash){_clearSession();return;} // סיסמה שונתה — כניסה מחדש
      }catch(e){
        // Firebase לא זמין — נופלים בחזרה להשוואה מול הקאש המקומי בלבד
        const localHash=window._adminPasswordHash||ADMIN_PASSWORD_HASH;
        if(localHash!==s.passHash){_clearSession();return;}
      }
    }
    // Re-validate instructor password still exists in Firebase
    if(s.role==='instructor'){
      if(!window._fbDb)return; // Firebase not ready — skip, will be retried
      const snap=await _fbGet(_fbRef(_db,'auth/instructors/'+btoa(unescape(encodeURIComponent(s.name)))+'/password'));
      if(!snap.exists())return; // password removed — force re-login
    }
    enterApp(s.role,s.name);
  }catch(e){console.warn('_tryAutoLogin:',e);}
}

async function doAdminLogin(){

  const enteredHash=btoa(document.getElementById('adminPass').value);
  let storedHash=window._adminPasswordHash||ADMIN_PASSWORD_HASH;

  // Try a live check against Firebase first (matches instructor/mentor behavior),
  // but with a short timeout + fallback to the local cache so admin is never
  // locked out if Firebase is slow/unreachable.
  if(window._fbDb){
    try{
      const live=await Promise.race([
        _fbGet(_fbRef(_db,'auth/admin/password')),
        new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),3000))
      ]);
      if(live&&live.exists()){
        storedHash=live.val();
        window._adminPasswordHash=storedHash; // refresh local cache too
      }
    }catch(e){
      console.warn('Live admin password check failed, using local cache:',e);
    }
  }

  if(enteredHash===storedHash){

    _saveSession('admin',MANAGER_NAME,storedHash);
    enterApp('admin',MANAGER_NAME);

  } else {

    document.getElementById('adminErr').textContent='סיסמה שגויה';

    document.getElementById('adminPass').value='';

    document.getElementById('adminPass').focus();

  }

}

async function doInstrLogin(){
  const name=document.getElementById('instrSel').value;
  const pass=document.getElementById('instrPass').value;
  const errEl=document.getElementById('instrErr');
  if(!name){errEl.textContent='יש לבחור שם';return;}
  if(!pass){errEl.textContent='יש להכניס סיסמה';return;}
  errEl.textContent='מאמת...';
  try{
    const snap=await _fbGet(_fbRef(_db,'auth/instructors/'+btoa(unescape(encodeURIComponent(name)))+'/password'));
    if(!snap.exists()){errEl.textContent='אין סיסמה מוגדרת. פנה למנהל';return;}
    if(snap.val()!==btoa(pass)){errEl.textContent='סיסמה שגויה';document.getElementById('instrPass').value='';return;}
    errEl.textContent='';
    _saveSession('instructor',name);
    enterApp('instructor',name);
  }catch(e){
    console.warn('doInstrLogin error:',e);
    errEl.textContent='שגיאת חיבור. נסה שוב';
  }
}

// ── MENTOR AUTH & VIEW ──────────────────────────────────────
let _mentorNames=[];
let _mentorSchedPerms={};
let _hiddenInstrs=new Set();  // instructor names hidden from scheduling
window._examinerInstrs=new Set();  // 2026-08-30: instructor names permitted to document test lessons ("בוחן")
window._msgSenderInstrs=new Set(); // 2026-10-07, #264: instructor names permitted to send messages to other instructors

// 2026-08-30, לפי בקשת לביא: הגדרת שיעורי "טסט" נוספים (לא חלק ממספור 1-50/1-7
// הרגיל) — צ'יפ נפרד, רק "בוחן" יכול לתעד, מסמן אבן-דרך אוטומטית ב"עבר".
// מרוכז כאן במקום אחד כדי שכל שאר הקוד (רינדור צ'יפים, שמירה, תגי אבני דרך,
// דוחות) ישתמש באותה הגדרה — לא לשכפל ב-4 מקומות עם סיכון לאי-עקביות.
const TEST_DEFS = [
  {key:'test10',    mission:'טסט תחזוקה',     aliases:['טסט 10','טסט טכני'],     label:'🎯 טסט תחזוקה',     appliesTo:'sitadis', color:'#f0ad4e'},
  {key:'test30',    mission:'טסט תפעול',   aliases:['טסט 30','טסט תפעולי'],     label:'🎯 טסט תפעול',   appliesTo:'sitadis', color:'#f0ad4e'},
  {key:'test50',    mission:'טסט נוסעים',    aliases:['טסט 50','טסט מסחרי'],     label:'🎯 טסט נוסעים',    appliesTo:'sitadis', color:'#f0ad4e'},
  {key:'testOrbus', mission:'טסט הסבה',     aliases:['טסט אורבוס'], label:'🎯 טסט הסבה',     appliesTo:'orbus',   color:'#f0ad4e'},
];
function _isExaminer(name){ return !!(window._examinerInstrs && name && window._examinerInstrs.has(name)); }
// 2026-10-07, #264, לפי בקשת לביא: הרשאת "שליחת הודעות" למדריך — אותה תבנית בדיוק כמו "בוחן".
function _isMsgSender(name){ return !!(window._msgSenderInstrs && name && window._msgSenderInstrs.has(name)); }
function _canSendMsgs(){ return (typeof currentRole !== 'undefined') && (currentRole === 'admin' || (currentRole === 'instructor' && _isMsgSender(currentUserName))); }
// 2026-11-16: שמות המשימות שונו לשמות לפי שלב; השמות הישנים ("טסט 10" וכו') מוכרים
// כ-aliases — שיעורי טסט שכבר נשמרו ממשיכים להיספר, בלי מיגרציה.
function _testDefByMission(mission){ return TEST_DEFS.find(d => d.mission === mission || (d.aliases || []).includes(mission)) || null; }
function _testAllMissionNames(){ return TEST_DEFS.flatMap(d => [d.mission].concat(d.aliases || [])); }

// 2026-08-30: קובע (לא הופך) סטטוס מיילסטון — בשונה מ-TraineeSystem._toggleMilestonePass
// שהופך את הערך הנוכחי. משמש לסימון אוטומטי כשבוחן מתעד "עבר" בשיעור טסט —
// חייב set מפורש, לא toggle (אחרת סימון חוזר על "עבר" היה מבטל את הקודם).
// פונקציה גלובלית (לא תלויה ב-this) כי נקראת גם מ-submitUnifiedReport וגם
// מ-TraineeSystem.saveLesson.
async function _setMilestonePassExplicit(traineeId, key, value) {
    if (!window._milestonePassMap) window._milestonePassMap = {};
    // 2026-10-06, #259: ר' הערה מפורטת ב-TraineeSystem._toggleMilestonePass —
    // אותו תיקון בדיוק, גם כאן (נתיב ה"סימון אוטומטי" כשבוחן מתעד "עבר").
    const fbKey = (typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey(traineeId) : String(traineeId).replace(/[.#$/\[\]]/g, '_');
    if (!window._milestonePassMap[fbKey]) window._milestonePassMap[fbKey] = {};
    window._milestonePassMap[fbKey][key] = !!value;
    if (window._fbDb) {
        try {
            const ref = window._fbDb.ref('settings/milestones/' + fbKey + '/' + key);
            if (value) { await ref.set(true); } else { await ref.remove(); }
        } catch(e) {
            console.warn('milestone auto-set Firebase:', e);
            if (typeof showToast === 'function') showToast('⚠️ סימון טסט אוטומטי נשמר רק מקומית — לא עלה ל-Firebase (ר׳ קונסול)', 'warning');
        }
    }
    try { localStorage.setItem('v100_milestones', JSON.stringify(window._milestonePassMap)); } catch(e) {}
    window._traineeSummaryCache = null;
    try { if (typeof _renderTraineeSummaryPanel === 'function') _renderTraineeSummaryPanel(); } catch(e) {}
    try { if (typeof TraineeSystem !== 'undefined' && TraineeSystem._renderMilestoneTrainees) TraineeSystem._renderMilestoneTrainees(); } catch(e) {}
}

async function _setExaminerInstr(name, grant){
  if(grant) window._examinerInstrs.add(name); else window._examinerInstrs.delete(name);
  try{localStorage.setItem('v100_examinerInstrs',JSON.stringify([...window._examinerInstrs]));}catch(e){}
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/examinerInstrs/'+_msgKey(name)),grant?name:null);}catch(e){}
  }
  renderSettingsInstrList();
  showToast(grant?`✅ ${name} מוגדר כעת "בוחן" — יכול לתעד שיעורי טסט`:`הוסרה הרשאת "בוחן" מ-${name}`,'info');
}

async function _setMsgSenderInstr(name, grant){
  if(grant) window._msgSenderInstrs.add(name); else window._msgSenderInstrs.delete(name);
  try{localStorage.setItem('v100_msgSenderInstrs',JSON.stringify([...window._msgSenderInstrs]));}catch(e){}
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/msgSenderInstrs/'+_msgKey(name)),grant?name:null);}catch(e){
      console.warn('msgSender permission Firebase:', e);
      showToast('⚠️ ההרשאה נשמרה רק מקומית — לא עלתה ל-Firebase','warning');
    }
  }
  renderSettingsInstrList();
  showToast(grant?`✅ ${name} יכול כעת לשלוח הודעות למדריכים`:`הוסרה הרשאת שליחת הודעות מ-${name}`,'info');
}

let _hiddenMentors=new Set(); // mentor names hidden from scheduling

function _populateMentorSelect(){
  const sel=document.getElementById('mentorSel');
  if(!sel)return;
  sel.innerHTML='<option value="">— בחר את שמך —</option>'+
    _mentorNames.map(n=>`<option value="${_esc(n)}">${_esc(n)}</option>`).join('');
}

async function loadMentors(){
  if(window._fbDb){
    try{
      const snap=await _fbGet(_fbRef(_db,'mentors'));
      if(snap.exists()){
        _mentorNames=Object.values(snap.val()).filter(Boolean).sort();
        try{localStorage.setItem('v100_mentors',JSON.stringify(_mentorNames));}catch(e){}
      }
    }catch(e){}
    try{
      const permSnap=await _fbGet(_fbRef(_db,'settings/mentorSchedPerms'));
      _mentorSchedPerms={};
      if(permSnap.exists()){
        const fbPerms=permSnap.val();
        // ALWAYS store by _msgKey to guarantee consistent lookup
        _mentorNames.forEach(name=>{
          const key=_msgKey(name);
          if(fbPerms[key]){
            _mentorSchedPerms[_msgKey(name)]=true;
          }
        });
      }
      try{localStorage.setItem('v100_mentorSchedPerms',JSON.stringify(_mentorSchedPerms));}catch(e){}
    }catch(e){}
    // Load hidden mentors
    try{
      const hidSnap=await _fbGet(_fbRef(_db,'settings/hiddenMentors'));
      _hiddenMentors=new Set();
      if(hidSnap.exists()){const v=hidSnap.val();Object.keys(v).forEach(k=>{if(v[k])_hiddenMentors.add(typeof v[k]==='string'?v[k]:k);});}
      try{localStorage.setItem('v100_hiddenMentors',JSON.stringify([..._hiddenMentors]));}catch(e){}
    }catch(e){}
    _populateMentorSelect();
    return;
  }
  try{const raw=localStorage.getItem('v100_mentors');_mentorNames=raw?JSON.parse(raw):[];}catch(e){_mentorNames=[];}
  try{const rawPerm=localStorage.getItem('v100_mentorSchedPerms');_mentorSchedPerms=rawPerm?JSON.parse(rawPerm):{};}catch(e){_mentorSchedPerms={};}
  try{const rawH=localStorage.getItem('v100_hiddenMentors');const hm=rawH?JSON.parse(rawH):[];_hiddenMentors=new Set(hm);}catch(e){_hiddenMentors=new Set();}
  _populateMentorSelect();
}

async function _setMentorSchedPerm(mentorName, canSee) {
  const safeKey = _msgKey(mentorName);
  if (canSee) {
    _mentorSchedPerms[safeKey] = true;
  } else {
    delete _mentorSchedPerms[safeKey];
  }
  try {
    localStorage.setItem('v100_mentorSchedPerms', JSON.stringify(_mentorSchedPerms));
  } catch(e) {}
  if (window._fbDb) {
    try {
      const key = _msgKey(mentorName);
      await _fbSet(_fbRef(_db, 'settings/mentorSchedPerms/' + key), canSee ? true : null);
    } catch(e) {
      console.warn('_setMentorSchedPerm Firebase error:', e);
    }
  }
}

async function saveMentor(name){
  if(!name||_mentorNames.includes(name))return;
  _mentorNames.push(name);_mentorNames.sort();
  try{localStorage.setItem('v100_mentors',JSON.stringify(_mentorNames));}catch(e){}
  if(window._fbDb){
    try{
      const key='mentor_'+btoa(unescape(encodeURIComponent(name))).replace(/[^a-zA-Z0-9]/g,'');
      await _fbSet(_fbRef(_db,'mentors/'+key),name);
    }catch(e){console.warn('saveMentor Firebase:',e);}
  }
  _populateMentorSelect();
  renderSettingsMentorList();
  _logAction('add_mentor', 'נוסף חונך: '+name);
}

async function removeMentor(name){
  if(!safeConfirm(`למחוק את "${name}" מרשימת החונכים?`))return;
  _mentorNames=_mentorNames.filter(n=>n!==name);
  delete _mentorSchedPerms[_msgKey(name)];
  try{localStorage.setItem('v100_mentors',JSON.stringify(_mentorNames));}catch(e){}
  try{localStorage.setItem('v100_mentorSchedPerms',JSON.stringify(_mentorSchedPerms));}catch(e){}
  if(window._fbDb){
    try{
      const snap=await _fbGet(_fbRef(_db,'mentors'));
      if(snap.exists()){
        const vals=snap.val();
        for(const k of Object.keys(vals)){if(vals[k]===name)await _fbRef(_db,'mentors/'+k).remove();}
      }
    }catch(e){}
    try{
      const key=_msgKey(name);
      await _fbRef(_db,'settings/mentorSchedPerms/'+key).remove();
    }catch(e){}
  }
  _populateMentorSelect();
  renderSettingsMentorList();
  showToast(`🗑️ החונך "${name}" נמחק`,'success');
  _logAction('remove_mentor', 'הוסר חונך: '+name);
}

function renderSettingsMentorList(){
  const container=document.getElementById('settingsMentorList');
  if(!container)return;

  // Update title with count
  const titleEl=document.getElementById('mentorListTitle');
  if(titleEl) titleEl.textContent=`רשימת חונכים (${_mentorNames.length})`;

  if(!_mentorNames.length){
    container.innerHTML='<div style="padding:14px;font-size:13px;color:#aaa;text-align:center;">אין חונכים שמורים. הוסף חונך למטה.</div>';
    return;
  }
  // String-template with inline onclick/onchange (not addEventListener) so the
  // markup keeps working after being mirrored via innerHTML into the inline
  // settings tab's si_settingsMentorList container.
  container.innerHTML=_mentorNames.map((name,i)=>{
    const isHidden=_hiddenMentors&&_hiddenMentors.has(name);
    const safeName=name.replace(/\\/g,'\\\\').replace(/'/g,"\\'");
    const nameDisplay=isHidden?`<span style="text-decoration:line-through;color:#aaa;">${_esc(name)}</span>`:_esc(name);
    return`<div style="display:flex;align-items:center;gap:8px;padding:10px 14px;border-bottom:1px solid #f0f4f8;${isHidden?'opacity:0.6':''}">
      <span style="font-size:14px;font-weight:500;flex:1;"><span style="color:#aaa;font-size:12px;margin-left:8px;">${i+1}.</span>${nameDisplay}</span>
      <label title="הצג/הסתר בשיבוצים" style="display:flex;align-items:center;gap:4px;cursor:pointer;flex-shrink:0;">
        <input type="checkbox" ${isHidden?'checked':''} onchange="_setHiddenMentor('${safeName}',this.checked)"
          style="accent-color:#e74c3c;width:15px;height:15px;cursor:pointer;">
        <span style="font-size:11px;color:${isHidden?'#e74c3c':'#888'};white-space:nowrap;">${isHidden?'מוסתר משיבוצים':'הסתר משיבוצים'}</span>
      </label>
      <button onclick="removeMentor('${safeName}')"
        style="background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:6px;width:32px;height:32px;padding:0;cursor:pointer;font-size:18px;color:#e74c3c;display:flex;align-items:center;justify-content:center;margin:0;flex-shrink:0;">×</button>
    </div>`;
  }).join('');
  // Keep the inline settings-tab mirror in sync immediately (no tab switch needed)
  const siContainer=document.getElementById('si_settingsMentorList');
  if(siContainer) siContainer.innerHTML=container.innerHTML;
  const siTitle=document.getElementById('si_mentorListTitle');
  if(siTitle&&titleEl) siTitle.textContent=titleEl.textContent;
}


async function _setHiddenInstr(name, hide){
  if(hide) _hiddenInstrs.add(name); else _hiddenInstrs.delete(name);
  try{localStorage.setItem('v100_hiddenInstrs',JSON.stringify([..._hiddenInstrs]));}catch(e){}
  if(window._fbDb){
    // 2026-08-19: שומר את השם המלא כ-value (לא true) — _msgKey ממיר רווחים ל-_,
    // ובלי זה טעינה מחדש הוסיפה את המפתח המקודד במקום השם, וההסתרה "התבטלה" אחרי רענון.
    try{await _fbSet(_fbRef(_db,'settings/hiddenInstrs/'+_msgKey(name)),hide?name:null);}catch(e){}
  }
  renderSettingsInstrList();
  try{_populateSiInstrs();}catch(e){}
}

// 2026-09-01, לפי בקשת לביא: אפשרות ידנית ל"לא נדרש דוח" עבור יום ספציפי של
// מדריך מסוים (למשל יום שהוחלט מראש שלא ידווח) — כפתור ✕ ליד כל שורה בהתרעת
// "טפסי סיכום יום חסרים". נשמר תחת settings/missingReportExclusions/<key>
// (כמו hiddenInstrs — כתיבה לנתיב-ילד ממוקד, לא דורסת שאר settings/). לא ניתן
// לבטל את ההחרגה מתוך ה-UI כרגע (השורה פשוט נעלמת) — אם לביא ירצה לשחזר
// התרעה שהחריג בטעות, כרגע צריך להסיר ידנית מ-Firebase; אפשר להוסיף מסך ניהול
// ייעודי בעתיד אם יתברר שצריך.
async function _dismissMissingReportWarning(name, dateStr){
  // 2026-09-03, לפי בקשת לביא: "הלחיצה לא מגיבה, לא קורה כלום" — אותה תבנית
  // בדיוק כמו התיקון ב-_saveEditedUnifiedReportBasics: הפונקציה חיכתה (await)
  // לכתיבת Firebase לפני שרינדרה מחדש את הרשימה, כך שברשת איטית/תקועה השורה
  // נשארה על המסך בלי שום סימן שהלחיצה נקלטה. עכשיו ה-UI מתעדכן מיידית
  // (מקומי + localStorage), וכתיבת Firebase ממשיכה ברקע.
  if(typeof _settings==='undefined'||!_settings){ if(typeof showToast==='function') showToast('שגיאה: ההגדרות לא נטענו — רענן את הדף ונסה שוב', 'warning'); return; }
  if(!_settings.missingReportExclusions||typeof _settings.missingReportExclusions!=='object')_settings.missingReportExclusions={};
  const key=_msgKey(dateStr+'__'+name);
  _settings.missingReportExclusions[key]=true;
  try{localStorage.setItem('v100_settings',JSON.stringify(_settings));}catch(e){}
  try{_renderMissingDailyReportWarnings();}catch(e){}
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/missingReportExclusions/'+key),true);}catch(e){}
  }
}

// 2026-08-24, לפי בקשת לביא: הרשאת "מעקב טפסים" — צ'קבוקס ליד כל מדריך ברשימת
// "צוות הדרכה" (מיקום נגיש, לא סקציה נפרדת). נשמר ישירות ב-settings (כמו
// _setHiddenInstr) — לא צריך ללחוץ "שמור הגדרות" כדי שהשינוי ייכנס לתוקף.
async function _setFormTrackingInstr(name, grant){
  if(typeof _settings==='undefined'||!_settings)return;
  if(!Array.isArray(_settings.formTrackingInstructors))_settings.formTrackingInstructors=[];
  if(grant){
    if(!_settings.formTrackingInstructors.includes(name))_settings.formTrackingInstructors.push(name);
  }else{
    _settings.formTrackingInstructors=_settings.formTrackingInstructors.filter(n=>n!==name);
  }
  try{localStorage.setItem('v100_settings',JSON.stringify(_settings));}catch(e){}
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/formTrackingInstructors'),_settings.formTrackingInstructors);}catch(e){}
  }
  renderSettingsInstrList();
  showToast(grant?`✅ ${name} יקבל התרעות מעקב טפסים לכל הצוות`:`הוסרה הרשאת מעקב טפסים מ-${name}`,'info');
}

async function _setHiddenMentor(name, hide){
  if(hide) _hiddenMentors.add(name); else _hiddenMentors.delete(name);
  try{localStorage.setItem('v100_hiddenMentors',JSON.stringify([..._hiddenMentors]));}catch(e){}
  if(window._fbDb){
    try{await _fbSet(_fbRef(_db,'settings/hiddenMentors/'+_msgKey(name)),hide?name:null);}catch(e){}
  }
  renderSettingsMentorList();
  try{_populateSiMentors();}catch(e){}
}

function _visibleNameInput(id1,id2){
  const a=document.getElementById(id1), b=document.getElementById(id2);
  if(a&&a.offsetParent!==null)return a;
  if(b&&b.offsetParent!==null)return b;
  return a||b;
}
async function addMentorFromSettings(){
  const input=_visibleNameInput('newMentorName','si_newMentorName');
  if(!input)return;
  const name=input.value.trim();
  if(!name){showToast('יש להזין שם חונך','warning');input.focus();return;}
  if(_mentorNames.includes(name)){showToast(`"${name}" כבר קיים ברשימה`,'warning');return;}
  await saveMentor(name);
  ['newMentorName','si_newMentorName'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
  input.focus();
  showToast(`✅ החונך "${name}" נוסף בהצלחה`,'success');
}

