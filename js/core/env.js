// בחירת סביבה (#301): אמת או בדיקות, לפי כתובת האתר. זה המקום היחיד שבו מוגדרים
// חיבורי ה-Firebase. רק הכתובות ב-REAL_HOSTS מתחברות לנתוני אמת; כל כתובת אחרת
// (כולל localhost ותצוגות מקדימות) היא סביבת בדיקות.
(function () {
    var REAL_HOSTS = [
        'zelk22.github.io',
        'training-planning-system.web.app',
        'training-planning-system.firebaseapp.com'
    ];
    var REAL = {
        main: {
            apiKey: "AIzaSyC7oMxJlYkLaCTt3rymorGb9TElDv4Q58s",
            authDomain: "training-planning-system.firebaseapp.com",
            databaseURL: "https://training-planning-system-default-rtdb.europe-west1.firebasedatabase.app",
            projectId: "training-planning-system",
            storageBucket: "training-planning-system.firebasestorage.app",
            messagingSenderId: "700538094136",
            appId: "1:700538094136:web:ced2caa5e22bb59af71ccd"
        },
        trainee: {
            apiKey: "AIzaSyCnv_TtezNA_vC2VaCKgW9uENlkXlPcOxs",
            authDomain: "dynamic-feedback-system.firebaseapp.com",
            databaseURL: "https://dynamic-feedback-system-default-rtdb.europe-west1.firebasedatabase.app",
            projectId: "dynamic-feedback-system",
            storageBucket: "dynamic-feedback-system.firebasestorage.app",
            messagingSenderId: "608824054092",
            appId: "1:608824054092:web:dedb20d936f223aa00ffe9"
        }
    };
    // פרויקטי הבדיקות (נתוני דמה בלבד). אם אחד מהם null, סביבת הבדיקות
    // לא מתחברת לשום נתונים.
    var TEST = {
        main: {
            apiKey: "AIzaSyAxGv8-i1rOBlNOb0rKqjjcacz7gs3RgCE",
            authDomain: "v100-test-main.firebaseapp.com",
            databaseURL: "https://v100-test-main-default-rtdb.europe-west1.firebasedatabase.app",
            projectId: "v100-test-main",
            storageBucket: "v100-test-main.firebasestorage.app",
            messagingSenderId: "982152396886",
            appId: "1:982152396886:web:90b1634b95f1cbccd23bf7"
        },
        trainee: {
            apiKey: "AIzaSyDNmneH46UCCnEv6HcS4W7Cfy2Xy4jGSrU",
            authDomain: "v100-test-trainee.firebaseapp.com",
            databaseURL: "https://v100-test-trainee-default-rtdb.europe-west1.firebasedatabase.app",
            projectId: "v100-test-trainee",
            storageBucket: "v100-test-trainee.firebasestorage.app",
            messagingSenderId: "1058863200765",
            appId: "1:1058863200765:web:2e865eae6932021fd78194"
        }
    };

    // מאגר הסידור שפורסם (#329): רק לדף החניכים. לאמת עדיין אין פרויקט, ולכן null.
    var PUB_TEST = {
        apiKey: "AIzaSyBrsqbAYhcJut4ddiOK9Dfb9wNa-sRiUD0",
        authDomain: "v100-test-pub.firebaseapp.com",
        databaseURL: "https://v100-test-pub-default-rtdb.europe-west1.firebasedatabase.app",
        projectId: "v100-test-pub",
        storageBucket: "v100-test-pub.firebasestorage.app",
        messagingSenderId: "1055096641229",
        appId: "1:1055096641229:web:d1d7b91883102b66847b84"
    };

    function placeholder(name) {
        var id = 'v100-unconfigured-' + name;
        return { apiKey: 'unconfigured', authDomain: id + '.invalid',
                 databaseURL: 'https://' + id + '.firebaseio.invalid', projectId: id, appId: 'unconfigured' };
    }

    var isTest = REAL_HOSTS.indexOf(String(location.hostname).toLowerCase()) === -1;
    var configured = !isTest || !!(TEST.main && TEST.trainee);
    window.V100_ENV = {
        isTest: isTest,
        configured: configured,
        main: !isTest ? REAL.main : (configured ? TEST.main : placeholder('main')),
        trainee: !isTest ? REAL.trainee : (configured ? TEST.trainee : placeholder('trainee')),
        pub: isTest ? PUB_TEST : null
    };

    if (isTest) {
        document.addEventListener('DOMContentLoaded', function () {
            var el = document.createElement('div');
            el.id = 'v100EnvBanner';
            el.textContent = configured ? '🧪 סביבת בדיקות' : '🧪 סביבת בדיקות – לא הוגדרה, אין חיבור לנתונים';
            el.style.cssText = 'position:fixed;bottom:6px;left:6px;z-index:2147483647;background:#c0392b;color:#fff;' +
                'font:700 13px sans-serif;padding:5px 12px;border-radius:14px;direction:rtl;pointer-events:none;';
            document.body.appendChild(el);
        });
    }
})();
