  // גרסת קוד נוכחית — יש להעלות מספר זה ב-1 בכל deploy עתידי (ראה PROJECT_STATUS_7.txt, תיקון #65).
  // משמש למנגנון "טאב פתוח ישן מזהה גרסה חדשה ומציע רענון" למטה.
  const APP_VERSION = 282;

  // 2026-09-07, לפי בקשת לביא: היה קשה לבדוק באיזו גרסה הדפדפן בפועל טוען
  // (כותרת הטאב נחתכת כשיש הרבה טאבים פתוחים, ואי אפשר תמיד לראות "DEPLOYED
  // NNN"). מציג את מספר הבנייה גם בתוך האפליקציה עצמה (ליד "v1.0"), עם tooltip
  // שמסביר מה זה — כדי שבדיקה תהיה מיידית, בלי לרחף מעל טאבים.
  document.addEventListener('DOMContentLoaded', () => {
    const chip = document.getElementById('v100VersionChip');
    if (chip) {
      chip.textContent = 'v1.0 · build ' + APP_VERSION;
      chip.title = 'גרסה פנימית (build ' + APP_VERSION + ') — לבדיקת עדכניות מול "DEPLOYED" בכותרת הדף';
    }
  });

  function initFirebase() {
    try {
      const firebaseConfig = {
        apiKey: "AIzaSyC7oMxJlYkLaCTt3rymorGb9TElDv4Q58s",
        authDomain: "training-planning-system.firebaseapp.com",
        databaseURL: "https://training-planning-system-default-rtdb.europe-west1.firebasedatabase.app",
        projectId: "training-planning-system",
        storageBucket: "training-planning-system.firebasestorage.app",
        messagingSenderId: "700538094136",
        appId: "1:700538094136:web:ced2caa5e22bb59af71ccd"
      };

      if (typeof firebase !== 'undefined') {
        firebase.initializeApp(firebaseConfig);
        const _db = firebase.database();
        
        // חשיפה של כל המשתנים שהקוד הישן מחפש
        window._fbDb = _db;
        window._db = _db;                    // ← זה התיקון החשוב
        window._fbRef = (db, p) => db.ref(p);
        window._fbSet = (ref, v) => ref.set(v);
        // 2026-08-30, לפי בקשת לביא: נדרש עבור saveSettings() — .set() בנתיב
        // 'settings' השורש היה מוחק (דורס) לגמרי כל תת-מפתח שלא נכלל במפורש
        // באובייקט שנשמר, כולל settings/hiddenInstrs, settings/hiddenMentors,
        // settings/milestones — זו הייתה הסיבה האמיתית ש"הסתר משיבוצים" (וגם
        // מיילסטונים) "נשכחו" בכל שמירת הגדרות כלליות. .update() ממזג ברמה
        // העליונה בלבד — משנה רק את המפתחות שכן נכללים, לא נוגע בשאר.
        window._fbUpdate = (ref, v) => ref.update(v);
        window._fbGet = ref => ref.once('value').then(s => ({exists: () => s.exists(), val: () => s.val()}));
        window._fbOnValue = (ref, cb) => ref.on('value', s => cb({exists: () => s.exists(), val: () => s.val()}));
        window._fbPush = (ref, v) => ref.push(v); // 2026-08-19: לוג פעולות — מפתח כרונולוגי ייחודי אוטומטי
        window._firebaseOK = true;
        
        console.log('✅ Firebase initialized successfully');
        _watchAppVersion();

        // 2026-09-08 (#201), לפי בקשת לביא: Firebase Security Rules עברו מ-פתוח
        // (".read"/".write": true) ל-"auth != null", בעקבות אזהרת Firebase
        // "insecure rules — any user can read/write the entire database".
        // עד כה האפליקציה לא השתמשה ב-Firebase Auth כלל — מסך ה-login היה UI
        // בלבד, לא אימות מול השרת. בלי signInAnonymously() כאן, כל קריאה/כתיבה
        // ל-DB הייתה נכשלת בשקט אחרי שינוי ה-Rules. מחכים לסיום ההתחברות
        // האנונימית לפני dispatch של firebaseReady, כדי שטעינת הנתונים
        // הראשונית (שמאזינה לאירוע הזה) לא תרוץ לפני שיש הרשאה בפועל.
        firebase.auth().signInAnonymously()
          .then(() => console.log('✅ Anonymous auth OK (main app)'))
          .catch(e => console.error('Anonymous auth failed (main app):', e))
          .finally(() => window.dispatchEvent(new Event('firebaseReady')));
        return;
      }
    } catch(e) {
      console.error('Firebase init error:', e);
    }
    window.dispatchEvent(new Event('firebaseReady'));
  }

  // תיקון #65: טאב שנשאר פתוח שעות (מדריך/חונך שלא סוגר את הדפדפן) ממשיך להריץ את ה-JS הישן
  // בזיכרון גם אחרי שהועלה קובץ חדש לאתר — תגי ה-no-cache (תיקון #63) עוזרים רק לטעינה חדשה,
  // לא "דוחפים" רענון לטאב שכבר טעון. זה מה שאיפשר לגרסה ישנה לדרוס בשקט תיקונים (למשל #64)
  // באמצעות persist()/שמירות ישנות מטאב שלא התעדכן. הפתרון: כל טאב מכריז את הגרסה שלו
  // ב-Firebase (נתיב חדש, לא נוגע בנתוני אמת קיימים), ומאזין בזמן אמת לגרסאות חדשות מטאבים אחרים.
  function _watchAppVersion() {
    try {
      const verRef = window._db.ref('systemVersion/current');
      verRef.once('value').then(snap => {
        const remote = snap.val();
        window._remoteAppVersion = remote || APP_VERSION;
        if (!remote || remote < APP_VERSION) {
          verRef.set(APP_VERSION).catch(()=>{});
        } else if (remote > APP_VERSION) {
          _showVersionBanner();
        }
      }).catch(()=>{});
      // מאזין חי — תופס גרסה חדשה שהוכרזה ממכשיר אחר גם אם הטאב הזה נשאר פתוח שעות
      verRef.on('value', snap => {
        const remote = snap.val();
        if (remote) window._remoteAppVersion = remote;
        if (remote && remote > APP_VERSION) _showVersionBanner();
      });
    } catch(e) { console.warn('_watchAppVersion:', e); }
  }

  function _showVersionBanner() {
    const b = document.getElementById('versionUpdateBanner');
    if (b) b.style.display = 'flex';
  }

  // 2026-09-06, לפי בקשת לביא: הגנה נוספת נגד מרוץ-כתיבה (#178) — טאב ישן
  // שנשאר פתוח ממשיך להריץ קוד פגיע גם אחרי שהתיקון עלה. שילוב שני שכבות:
  // (א) בפתיחת טופס "סיכום יום" — אם כבר ידועה גרסה חדשה, חסימה מוחלטת
  // (מודאל בלי אפשרות המשך) *לפני* שהטופס נפתח למילוי — שום דבר עוד לא הוקלד,
  // אז אין סיכון נתונים בחסימה גורפת. (ב) בשמירה בפועל (טופס חדש/עריכת דוח/
  // מחיקת דוח) — רשת ביטחון לתרחיש הנדיר שגרסה חדשה עלתה *באמצע* המילוי:
  // רק הודעה שחוסמת את הכתיבה, בלי רענון כפוי ובלי טיוטה — מה שהוקלד נשאר
  // על המסך, המשתמש מחליט בעצמו מתי לרענן ולמלא מחדש.
  function _isNewerVersionKnown() {
    return typeof window._remoteAppVersion === 'number' && window._remoteAppVersion > APP_VERSION;
  }

  function _blockFormOpenIfNewerVersion() {
    if (!_isNewerVersionKnown()) return false;
    const overlay = document.createElement('div');
    overlay.id = 'versionHardBlockOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:99998;display:flex;align-items:center;justify-content:center;';
    overlay.innerHTML = `<div style="background:white;border-radius:16px;padding:28px 24px;width:min(380px,90vw);text-align:center;direction:rtl;">
      <div style="font-size:32px;margin-bottom:10px;">🔄</div>
      <div style="font-size:15px;font-weight:bold;color:#1a5276;margin-bottom:8px;">יש גרסה חדשה של המערכת</div>
      <div style="font-size:13px;color:#666;margin-bottom:18px;">יש לרענן לפני שממשיכים, כדי לוודא שהתיקונים האחרונים פעילים.</div>
      <button onclick="location.replace(location.pathname+'?v='+Date.now());" style="width:100%;padding:10px;background:#3498db;color:white;border:none;border-radius:8px;cursor:pointer;font-size:14px;font-weight:bold;">🔄 רענן עכשיו</button>
    </div>`;
    document.body.appendChild(overlay);
    return true;
  }

  function _blockSaveIfNewerVersion(errEl) {
    if (!_isNewerVersionKnown()) return false;
    const msg = '⚠️ זוהתה גרסה חדשה של המערכת מאז שפתחת את הטופס. יש לרענן ולמלא מחדש לפני השמירה — מה שהקלדת כאן לא נמחק, אבל לא יישמר עד שתרעננו.';
    if (errEl) { errEl.textContent = msg; }
    if (typeof showToast === 'function') showToast(msg, 'warning');
    return true;
  }

  window.addEventListener('load', initFirebase);
