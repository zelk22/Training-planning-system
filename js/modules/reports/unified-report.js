// ══════════════════════════════════════════════════════
// UNIFIED DAILY REPORT — B
// ══════════════════════════════════════════════════════

let _urFeedbackCount = 0;
let _urDelayCount = 0;

function openUnifiedReport(prefillDate) {
  if (_blockFormOpenIfNewerVersion()) return;
  const overlay = document.getElementById('unifiedReportOverlay');
  if (!overlay) return;

  // Prefill date
  let today = prefillDate || currentDate || _localDateStr(new Date());

  // #211: a shift that starts in the evening and runs past midnight (e.g. Motzash) can
  // get an instructor filling the form after 00:00, when the app's own "today" has
  // already rolled to the next calendar day — the report then gets silently filed under
  // the wrong day, and (per #157's "add to existing report" merge) can even overwrite
  // that next day's real hours if the instructor later re-opens the form for it. Only
  // fires for the automatic "today" default (not an explicit date, e.g. from the
  // archive), and only asks — never silently switches the date on its own.
  if (!prefillDate && (currentRole === 'instructor' || currentRole === 'mentor')) {
    const _now = new Date();
    if (_now.getHours() < 5) {
      const _yestStr = _localDateStr(new Date(_now.getTime() - 24*60*60*1000));
      const _yestEntry = (schedData[_yestStr] || []).find(e => e.name === currentUserName && (e.shift === 'evening' || e.shift === 'night' || e.shift === 'custom'));
      const _yestKey = `${_yestStr}__${currentUserName}__unified`;
      const _yestAlreadyReported = window._taskReportsCache && window._taskReportsCache[_yestKey];
      if (_yestEntry && !_yestAlreadyReported) {
        const _d = new Date(_yestStr + 'T12:00:00');
        const _label = _d.toLocaleDateString('he-IL', {weekday:'long', day:'numeric', month:'numeric'});
        if (confirm(`נראה שסיימת עכשיו משמרת שהתחילה אתמול (${_label}) — ועדיין לא הוגש עליה דוח.\n\nהאם הדוח הזה מיועד לאתמול?`)) {
          today = _yestStr;
        }
      }
    }
  }

  const dateEl = document.getElementById('ur-date');
  if (dateEl) dateEl.value = today;

  _urLoadForDate(today);

  overlay.classList.add('open');
  overlay.scrollTop = 0;

  // 2026-09-02, לפי בקשת לביא: שיעורים שכבר דווחו ע"י מדריך אחר (בסשן/מכשיר
  // נפרד) המשיכו להופיע כ"זמינים" בבוחר השיעורים (chips) — כי TraineeSystem.courses
  // נטען פעם אחת בלבד (once, לא listener חי) בעת אתחול המודול, ולא מתעדכן
  // אוטומטית כשמדריך אחר שולח דוח במקביל. לא הופכים את הפתיחה עצמה ל-async
  // (זה היה מעכב את פתיחת החלון) — במקום זה, ברקע, טוענים מחדש את הקורסים
  // מ-Firebase ואז מרעננים את ה-chips של כל בלוקי המשוב הפתוחים כרגע, כדי
  // שבזמן שהמדריך בפועל מגיע לבחירת מספרי שיעור, הנתונים כבר עדכניים.
  if (typeof TraineeSystem !== 'undefined' && typeof TraineeSystem.loadCourses === 'function') {
    // #210: if TraineeSystem was never initialized this session, coursesRef is null and
    // loadCourses() silently reads a stale per-device localStorage snapshot instead of
    // Firebase (see #180 precedent) — the #208 "refresh" would then be a no-op. Force
    // real init first so the refresh actually reaches live data.
    if (!TraineeSystem.db) { try { TraineeSystem.init('traineeSystemContainer'); } catch(e) { console.warn('openUnifiedReport TraineeSystem init:', e); } }
    Promise.all([
      TraineeSystem.loadCourses(),
      (typeof loadSettings === 'function') ? loadSettings() : Promise.resolve(),
      (typeof _loadMilestonePassMap === 'function') ? _loadMilestonePassMap() : Promise.resolve(),
      (typeof loadInstructors === 'function') ? loadInstructors() : Promise.resolve()
    ]).then(() => {
      document.querySelectorAll('[id^="ur-fb-"][id$="-chips-wrap"]').forEach(wrap => {
        const m = /^ur-fb-(\d+)-chips-wrap$/.exec(wrap.id);
        if (m && typeof _urUpdateChips === 'function') { try { _urUpdateChips(m[1]); } catch(e) {} }
      });
    }).catch(()=>{
      try{ showToast('⚠️ לא הצלחנו לרענן נתוני התקדמות — ייתכן שהתצוגה אינה עדכנית. בדוק חיבור ונסה שוב', 'warning'); }catch(e){}
    });
  }
}

// 2026-09-01, לפי בקשת לביא: שינוי שדה התאריך בתוך הטופס הפתוח לא עשה כלום —
// אם המדריך פתח "סיכום יום" (שנפתח תמיד עם תאריך היום ונכנס אוטומטית ל"הוספת
// פרטים" אם כבר יש דוח להיום) ורצה בפועל להגיש/להוסיף לתאריך אחר (למשל אתמול),
// שינוי התאריך לא בדק אם יש כבר דוח לתאריך *החדש* — הטופס נשאר נעול על מצב
// "עריכת היום" גם אחרי שהתאריך הוצג כאחר. עכשיו onchange על ur-date קורא לאותה
// לוגיקת בדיקה/טעינה מחדש (_urLoadForDate) שרצה גם בפתיחה הראשונית.
function _urOnDateChange() {
  const dateEl = document.getElementById('ur-date');
  const d = dateEl && dateEl.value;
  if (!d) return;
  const fb = document.getElementById('ur-feedback-blocks');
  const db = document.getElementById('ur-delay-blocks');
  const hasUnsaved = (fb && fb.children.length) || (db && db.children.length);
  if (hasUnsaved && !confirm('שינוי התאריך ינקה את שורות המשוב/העיכובים שהוזנו כאן ויטען מחדש לפי התאריך החדש. להמשיך?')) {
    dateEl.value = window._urCurrentLoadedDate || dateEl.value;
    _urUpdateNotTodayBanner();
    return;
  }
  _urLoadForDate(d);
}

// 2026-10-01, #255, לפי בקשת לביא: התרעה ויזואלית (לא חוסמת) כששדה התאריך
// בטופס שונה מהיום הנוכחי בפועל — בדומה ברוח להתרעת "התחלפות יום" (#211),
// אך כללית לכל מילוי בדיעבד, לא רק מעבר חצות. מתעדכנת בכל טעינה/שינוי תאריך.
function _urUpdateNotTodayBanner() {
  const banner = document.getElementById('ur-notoday-banner');
  const dateEl = document.getElementById('ur-date');
  if (!banner || !dateEl || !dateEl.value) return;
  const _todayStr = _localDateStr(new Date());
  if (dateEl.value !== _todayStr) {
    const _d = new Date(dateEl.value + 'T12:00:00');
    const _label = _d.toLocaleDateString('he-IL', {weekday:'long', day:'numeric', month:'numeric'});
    banner.innerText = `⚠️ שים לב — אתה ממלא דוח לתאריך ${_label}, לא להיום.`;
    banner.style.display = 'block';
  } else {
    banner.style.display = 'none';
  }
}

function _urLoadForDate(today) {
  window._urCurrentLoadedDate = today;
  try { _urUpdateNotTodayBanner(); } catch(e) {}

  // Prefill instructor (locked)
  const instrEl = document.getElementById('ur-instructor');
  if (instrEl) instrEl.value = currentUserName || '';

  // 2026-08-30, לפי בקשת לביא: אם כבר קיים דוח "סיכום יום" לתאריך+מדריך הזה,
  // נכנסים אוטומטית למצב "הוספת פרטים" — לא חוסמים בשקט רק בזמן שמירה
  // (מה שקרה עד עכשיו והפתיע רק בסוף). מציגים את המשוב הקיים כקריאה-בלבד,
  // ומאפשרים להוסיף עוד שורות/לעדכן שעות משמרת על אותו דוח.
  const _reportKey = `${today}__${currentUserName}__unified`;
  let _existingReport = (window._taskReportsCache && window._taskReportsCache[_reportKey]) || null;
  if (!_existingReport) {
    try {
      const _ls = JSON.parse(localStorage.getItem('taskReports_' + today) || '{}');
      _existingReport = _ls[_reportKey] || null;
    } catch(e) {}
  }
  window._urAddMode = _existingReport ? { ..._existingReport, _key: _reportKey } : null;

  const titleEl  = document.getElementById('ur-title');
  const bannerEl = document.getElementById('ur-addmode-banner');
  const submitBtn = document.getElementById('ur-submit-btn');
  const existingFbEl = document.getElementById('ur-existing-feedback-summary');

  if (window._urAddMode) {
    if (titleEl) titleEl.textContent = '📝 הוספת פרטים לסיכום יום קיים';
    if (bannerEl) {
      bannerEl.style.display = 'block';
      bannerEl.innerHTML = `⚠️ כבר קיים סיכום יום לתאריך זה. אתה יכול לעדכן את שעות המשמרת ולהוסיף עוד משוב חניכים — המשוב שכבר נשמר (למטה, לא ניתן לעריכה) יישאר כפי שהוא.`;
    }
    if (submitBtn) submitBtn.textContent = '💾 הוסף לדוח הקיים';
    // Prefill shift fields FROM the existing report (authoritative — instructor already entered these)
    const startEl = document.getElementById('ur-shift-start');
    const endEl   = document.getElementById('ur-shift-end');
    const sinerioEl = document.getElementById('ur-sinerio-hours');
    const lightEl   = document.getElementById('ur-light-hours');
    const notesEl2  = document.getElementById('ur-notes');
    if (startEl)   startEl.value   = window._urAddMode.shiftStart || '';
    if (endEl)     endEl.value     = window._urAddMode.shiftEnd || '';
    if (sinerioEl) sinerioEl.value = window._urAddMode.sinerioHours || '';
    if (lightEl)   lightEl.value   = window._urAddMode.lightHours || '';
    if (notesEl2)  notesEl2.value  = window._urAddMode.notes || '';
    // 2026-09-14, לפי בקשת לביא: משחזרים את מצב החרגת "שעות הדרכה קלה" (אם
    // סומנה בהגשה המקורית) — אחרת חוזר לדרוש מחדש שדה שכבר תועד כמוחרג.
    if (window._urAddMode.lightHoursExempt) {
      const exemptCb = document.getElementById('ur-light-hours-exempt');
      const exemptReasonEl = document.getElementById('ur-light-hours-exempt-reason');
      if (exemptCb) { exemptCb.checked = true; try { _toggleLightHoursExempt(exemptCb); } catch(e) {} }
      if (exemptReasonEl) exemptReasonEl.value = window._urAddMode.lightHoursExemptReason || '';
    }
    // Read-only summary of existing feedback
    if (existingFbEl) {
      const details = window._urAddMode.feedbackDetails || [];
      const labelMap = {};
      (window._urAddMode.skillLabels || []).forEach(s => { labelMap[s.id] = s.name; });
      existingFbEl.innerHTML = !details.length ? '' : (
        '<div style="font-size:11.5px;color:#888;margin-bottom:6px;">משוב שכבר נשמר בדוח זה (לא ניתן לעריכה כאן):</div>'
        + details.map(fb => {
            const scoresHtml = Object.keys(fb.skills || {}).map(id =>
              `<span style="display:inline-flex;align-items:center;gap:4px;background:#eef3fb;border-radius:6px;padding:2px 8px;font-size:11.5px;margin:2px 2px 2px 0;"><b>${_esc(labelMap[id] || id)}:</b> ${fb.skills[id]}/10</span>`
            ).join('');
            const lessonNumsStr = (fb.lessonNums || []).length ? `שיעורים: ${fb.lessonNums.join(', ')}` : '';
            return `<div style="border:1px solid #eee;border-radius:8px;padding:8px 10px;margin-bottom:6px;background:#fafbfc;opacity:0.85;">
              <div style="font-weight:bold;font-size:12.5px;">${_esc(fb.name)} <span style="color:#888;font-weight:400;font-size:11.5px;">— ${_esc(fb.mission||'')}</span></div>
              ${lessonNumsStr ? `<div style="font-size:11.5px;color:#666;">${_esc(lessonNumsStr)}</div>` : ''}
              ${scoresHtml ? `<div style="margin-top:3px;">${scoresHtml}</div>` : ''}
            </div>`;
          }).join('')
      );
    }
  } else {
    if (titleEl) titleEl.textContent = '📝 סיכום יום מאוחד';
    if (bannerEl) { bannerEl.style.display = 'none'; bannerEl.innerHTML = ''; }
    if (submitBtn) submitBtn.textContent = '💾 שמור סיכום יום';
    if (existingFbEl) existingFbEl.innerHTML = '';

    // Prefill shift times from today's schedule entry (only when NOT in add-mode —
    // add-mode already prefilled from the existing report above, which is authoritative)
    const entries = (schedData[today] || []).filter(e => e.name === currentUserName);
    if (entries.length) {
      const sh = SHIFT_HOURS[entries[0].shift] || {};
      const startEl = document.getElementById('ur-shift-start');
      const endEl = document.getElementById('ur-shift-end');
      if (startEl) startEl.value = entries[0].startTime || sh.s || '';
      if (endEl) endEl.value = entries[0].endTime || sh.e || '';
    }
    const notesEl = document.getElementById('ur-notes');
    if (notesEl) notesEl.value = '';
    ['ur-light-hours'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  }

  // Auto-calculate sinerio hours from shift start/end
  const _calcSinerioHours = () => {
    const s = document.getElementById('ur-shift-start')?.value;
    const e = document.getElementById('ur-shift-end')?.value;
    if (!s || !e) return;
    const [sh, sm] = s.split(':').map(Number);
    const [eh, em] = e.split(':').map(Number);
    let mins = (eh * 60 + em) - (sh * 60 + sm);
    if (mins <= 0) mins += 24 * 60; // חצות
    const hours = Math.round(mins / 60 * 2) / 2; // עיגול ל-0.5
    const sinerioEl = document.getElementById('ur-sinerio-hours');
    if (sinerioEl) sinerioEl.value = hours > 0 ? hours : '';
  };
  // Register listeners (remove old ones first to avoid duplicates)
  const startEl2 = document.getElementById('ur-shift-start');
  const endEl2   = document.getElementById('ur-shift-end');
  if (startEl2) { startEl2.removeEventListener('change', _calcSinerioHours); startEl2.addEventListener('change', _calcSinerioHours); }
  if (endEl2)   { endEl2.removeEventListener('change', _calcSinerioHours);   endEl2.addEventListener('change', _calcSinerioHours); }
  // Run immediately if times already prefilled
  _calcSinerioHours();

  // Render custom fields
  _urRenderCustomFields();

  // Clear feedback blocks
  _urFeedbackCount = 0;
  const fb = document.getElementById('ur-feedback-blocks');
  if (fb) fb.innerHTML = '';

  // Clear delay blocks
  _urDelayCount = 0;
  const db = document.getElementById('ur-delay-blocks');
  if (db) db.innerHTML = '';
}

function closeUnifiedReport() {
  // Clean up any temporary courses created during this session (not saved)
  if (typeof TraineeSystem !== 'undefined' && TraineeSystem.courses) {
    TraineeSystem.courses = TraineeSystem.courses.filter(c => !c._temp);
  }
  window._urAddMode = null;
  const overlay = document.getElementById('unifiedReportOverlay');
  if (overlay) overlay.classList.remove('open');
}

function _urRenderCustomFields() {
  const container = document.getElementById('ur-custom-fields');
  if (!container) return;
  const customFields = _getUrCustomFields();
  if (!customFields.length) { container.innerHTML = ''; return; }
  container.innerHTML = customFields.map(f => `
    <div class="ur-field">
      <label>${_esc(f.label)}</label>
      ${f.type === 'number'
        ? `<input type="number" id="ur-custom-${f.id}" min="0" placeholder="0" style="width:100px;">`
        : f.type === 'checkbox'
        ? `<label style="display:flex;align-items:center;gap:8px;font-weight:400;"><input type="checkbox" id="ur-custom-${f.id}" style="width:18px;height:18px;"> ${_esc(f.label)}</label>`
        : `<input type="text" id="ur-custom-${f.id}" placeholder="${_esc(f.label)}...">`}
    </div>`).join('');
}

function _getUrCustomFields() {
  try { return JSON.parse(localStorage.getItem('ur_custom_fields') || '[]'); } catch(e) { return []; }
}

// 2026-08-24, לפי בקשת לביא: "עיכובים" בטופס סיכום יום — שכבת דיווח נוספת
// לצד הדרך הקיימת (⏱️ על נסיעה ספציפית ביומן הנסיעות), נספרת לאותו מדד
// "עיכובים" בדוחות/דשבורדים (לא מחליפה, נערמת עליה). כמה עיכובים אפשריים
// באותה משמרת, כל אחד עם משך ("כמה זמן") וסיבה חופשית.
function _urAddDelayBlock() {
  _urDelayCount++;
  const idx = _urDelayCount;
  const container = document.getElementById('ur-delay-blocks');
  if (!container) return;
  const block = document.createElement('div');
  block.className = 'ur-delay-block';
  block.id = 'ur-delay-block-' + idx;
  block.style.cssText = 'display:flex;flex-direction:column;gap:8px;margin-bottom:8px;padding:10px;background:#fdf6ec;border:1px solid #f5deb3;border-radius:8px;';
  // Fix (2026-08-24, per Lavi — תיקון שני): "סיבת העיכוב" מקבלת שורה משלה, מלאה
  // עד הקצה, עם textarea שמתרחב אוטומטית אם הטקסט ארוך (לא input חד-שורתי
  // שגולש/נחתך). "דק'" ותיבת ההסרה יושבות יחד בשורה קטנה ונפרדת.
  block.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;">
      <label style="font-size:11px;color:#888;white-space:nowrap;">משך (דק')</label>
      <input type="number" id="ur-delay-${idx}-min" min="1" max="480" step="5" placeholder="0" style="width:64px;padding:6px 4px;border:1.5px solid #ddd;border-radius:6px;text-align:center;">
      <div style="flex:1;"></div>
      <button type="button" onclick="_urRemoveDelayBlock(${idx})" title="הסר עיכוב" style="background:none;border:none;color:#e74c3c;font-size:17px;cursor:pointer;padding:2px 6px;flex-shrink:0;">✕</button>
    </div>
    <div>
      <label style="font-size:11px;color:#888;display:block;margin-bottom:3px;">סיבת העיכוב</label>
      <textarea id="ur-delay-${idx}-reason" placeholder="תאר בקצרה מה גרם לעיכוב..." rows="1"
        oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px';"
        style="width:100%;box-sizing:border-box;padding:8px 10px;border:1.5px solid #ddd;border-radius:6px;font-size:14px;font-family:inherit;resize:vertical;overflow:hidden;min-height:38px;"></textarea>
    </div>
  `;
  container.appendChild(block);
}

function _urRemoveDelayBlock(idx) {
  const el = document.getElementById('ur-delay-block-' + idx);
  if (el) el.remove();
}

async function _urAddFeedbackBlock() {
  _urFeedbackCount++;
  const idx = _urFeedbackCount;
  const container = document.getElementById('ur-feedback-blocks');
  if (!container) return;

  // 2026-08-19: תיקון באג — מדריך שנכנס ישירות ל"סיכום יום" (בלי לפתוח קודם את
  // טאב "חניכים ומשובים") מעולם לא הפעיל את TraineeSystem.init(), ולכן
  // TraineeSystem.settings.skills נשאר ריק ושמות המיומנויות נפלו לברירת המחדל
  // הגנרית ("מיומנות 1" וכו'). אותו דפוס בדיוק כבר קיים למטה עבור קורסים/חניכים —
  // עכשיו מיושם גם לשמות המיומנויות עצמם.
  if (typeof TraineeSystem !== 'undefined' && !(TraineeSystem.settings?.skills?.length)
      && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
    try {
      if (!TraineeSystem.settingsRef) TraineeSystem.initFirebase();
      await TraineeSystem.loadSettings();
    } catch(e) { console.warn('[unifiedReport] on-demand settings load failed:', e); }
  }

  // Build trainee select asynchronously so it works even if TraineeSystem isn't rendered yet
  const _urPopulateTraineeSelect = async (selectEl, courseSelectEl, freeEl) => {
    if (!selectEl) return;

    // Read courses directly from localStorage (fast, no init needed)
    let courses = [];
    try {
      const raw = localStorage.getItem('trainee_courses');
      if (raw) courses = JSON.parse(raw);
    } catch(e) {}

    // If TraineeSystem already loaded, prefer its data (may be more up-to-date)
    if (typeof TraineeSystem !== 'undefined' && TraineeSystem.courses && TraineeSystem.courses.length) {
      courses = TraineeSystem.courses;
    } else if (typeof TraineeSystem !== 'undefined' && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
      // Entered instructor/mentor view directly — TraineeSystem's own UI was never initialized,
      // so courses were never fetched. Connect to Firebase and load them now, on demand.
      try {
        if (!TraineeSystem.coursesRef) TraineeSystem.initFirebase();
        await TraineeSystem.loadCourses();
        if (TraineeSystem.courses && TraineeSystem.courses.length) courses = TraineeSystem.courses;
      } catch(e) { console.warn('[unifiedReport] on-demand course load failed:', e); }
    }

    // Build course selector
    const activeCourses = courses.filter(c => c.status !== 'archived');
    if (courseSelectEl) {
      courseSelectEl.innerHTML = activeCourses.map(c =>
        `<option value="${c.id}" ${c.isDefault ? 'selected' : ''}>${_esc(c.name)}</option>`
      ).join('');
      courseSelectEl.onchange = () => {
        const chosen = courses.find(cc => cc.id === courseSelectEl.value);
        // Fix #69: alphabetical (Hebrew collation) trainee order in the day-summary form.
        // Fix #78: archived (soft-deleted) trainees shouldn't be selectable for new feedback.
        const ts = chosen ? (chosen.trainees || []).slice().sort((a,b) => (a.name||'').localeCompare(b.name||'', 'he')) : [];
        selectEl.innerHTML = '<option value="">— בחר חניך —</option>'
          + ts.map(t => `<option value="${t.id}">${_esc(t.name)}</option>`).join('');
        if (freeEl) { freeEl.value = ''; }
      };
    }

    // Default course trainees
    const defCourse = activeCourses.find(c => c.isDefault) || activeCourses[0];
    // Fix #69: alphabetical (Hebrew collation) trainee order in the day-summary form.
    // Fix #78: archived (soft-deleted) trainees shouldn't be selectable for new feedback.
    const defTrainees = defCourse ? (defCourse.trainees || []).slice().sort((a,b) => (a.name||'').localeCompare(b.name||'', 'he')) : [];

    selectEl.innerHTML = '<option value="">— בחר חניך —</option>'
      + defTrainees.map(t => `<option value="${t.id}">${_esc(t.name)}</option>`).join('');
  };

  const traineeOpts = '<option value="">— בחר חניך —</option>';

  // Always use the fixed training-phase types (locked mission types)
  const mTypes = [
    {id:'course', name:'קורס מעשי סיטאדיס'},
    {id:'mt1',   name:'חניכה'},
    {id:'mt2',   name:'כשירות מעשית/ שעות נוספות'}
  ];
  // orbus only for instructors/admins, not mentors
  if (typeof currentRole === 'undefined' || currentRole !== 'mentor') {
    mTypes.splice(1, 0, {id:'orbus', name:'קורס מעשי אורבוס'});
  }
  const missionOpts = mTypes.map(m =>
    `<option value="${m.id}" data-name="${_esc(m.name)}">${_esc(m.name)}</option>`).join('');

  // קרא מיומניות: TraineeSystem → localStorage → ברירת מחדל
  let skills = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings?.skills?.length)
    ? TraineeSystem.settings.skills
    : null;
  if (!skills) {
    try {
      const _raw = localStorage.getItem('trainee_settings');
      if (_raw) { const _s = JSON.parse(_raw); if (_s.skills?.length) skills = _s.skills; }
    } catch(e) {}
  }
  if (!skills || !skills.length)
    skills = [{id:'s1',name:'מיומנות 1'},{id:'s2',name:'מיומנות 2'},{id:'s3',name:'מיומנות 3'},{id:'s4',name:'מיומנות 4'},{id:'s5',name:'מיומנות 5'}];
  const skillsHtml = skills.map(sk => `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
      <label style="font-size:12px;color:#555;flex:1;text-align:right;">${_esc(sk.name)}${_skillHelpIcon(sk.name, sk.desc)}</label>
      <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
        <button type="button" onclick="_urSkillStep('ur-fb-${idx}-${sk.id}',-1)"
          style="width:auto !important;height:28px;padding:0 10px;border-radius:6px;border:1.5px solid #bbb;background:#efefef;color:#333;font-size:18px;font-weight:900;cursor:pointer;line-height:1;letter-spacing:-1px;">−</button>
        <input type="number" id="ur-fb-${idx}-${sk.id}" min="1" max="10" placeholder=""
          style="width:44px;height:28px;padding:0;border:1.5px solid #ddd;border-radius:6px;text-align:center;font-size:14px;font-weight:700;color:#1a2a3a;background:white;">
        <button type="button" onclick="_urSkillStep('ur-fb-${idx}-${sk.id}',1)"
          style="width:auto !important;height:28px;padding:0 10px;border-radius:6px;border:1.5px solid #bbb;background:#efefef;color:#333;font-size:18px;font-weight:900;cursor:pointer;line-height:1;">+</button>
      </div>
    </div>`).join('');

  const block = document.createElement('div');
  block.className = 'ur-trainee-block';
  block.dataset.fbIdx = idx;
  block.innerHTML = `
    <div class="ur-trainee-block-hdr">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <span style="font-size:13px;font-weight:bold;color:#2980b9;">🎓 חניך</span>
        <select id="ur-fb-${idx}-course"
          style="padding:6px 10px;border:1.5px solid #c5d8f5;border-radius:7px;font-size:12px;direction:rtl;background:#f5f9ff;max-width:120px;">
          <option value="">⏳ טוען...</option>
        </select>
        <select id="ur-fb-${idx}-trainee" onchange="_urOnTraineeChange(${idx})"
          style="padding:6px 10px;border:1.5px solid #b5d4f4;border-radius:7px;font-size:13px;direction:rtl;">${traineeOpts}</select>
        <span style="font-size:11px;color:#aaa;flex-shrink:0;">או</span>
        <button type="button" id="ur-fb-${idx}-free-toggle" onclick="_urToggleFreeName(${idx})"
          style="width:auto !important;padding:5px 6px;background:none;border:none;color:#b07800;font-size:11px;cursor:pointer;text-decoration:underline;white-space:nowrap;">➕ לחץ כאן להוספת שם ידני</button>
        <div id="ur-fb-${idx}-free-box" style="display:none;flex-direction:column;gap:3px;">
          <div style="display:flex;gap:4px;align-items:center;">
            <input id="ur-fb-${idx}-free" type="text" placeholder="הזן שם חופשי..."
              style="padding:6px 10px;border:1.5px dashed #f0a500;border-radius:7px;font-size:13px;direction:rtl;width:120px;background:#fffdf5;"
              oninput="_urOnFreeInput(${idx})">
            <button type="button" onclick="_urConfirmFreeName(${idx})"
              style="width:auto !important;padding:5px 10px;background:#e67e22;color:white;border:none;border-radius:7px;font-size:12px;font-weight:bold;cursor:pointer;white-space:nowrap;">שמור שם ▶</button>
          </div>
          <span style="font-size:10px;color:#b07800;padding-right:2px;">לאחר הזנת שם חדש יש ללחוץ על "שמור שם"</span>
        </div>
        <select id="ur-fb-${idx}-mission" onchange="_urUpdateChips(${idx})"
          style="padding:6px 10px;border:1.5px solid #c8e0f5;border-radius:7px;font-size:13px;direction:rtl;background:#f0f8ff;">${missionOpts}</select>
      </div>
      <button class="ur-remove-feedback" onclick="_urRemoveFeedbackBlock(this)">✕</button>
    </div>
    <!-- Chips area — populated by _urUpdateChips -->
    <div id="ur-fb-${idx}-chips-wrap" style="margin:10px 0 4px;">
      <div id="ur-fb-${idx}-chips-label" style="font-size:12px;font-weight:600;color:#555;margin-bottom:6px;">סמן שיעורים שבוצעו:</div>
      <div id="ur-fb-${idx}-chips" style="display:flex;flex-wrap:wrap;gap:5px;"></div>
      <input id="ur-fb-${idx}-extra" type="text" placeholder="פרט את נושא השיעור ומספר השיעורים שניתנו..."
        style="display:none;width:100%;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;box-sizing:border-box;margin-top:6px;">
      <!-- 2026-08-24, לפי בקשת לביא: משך בשעות למפגש "שעות נוספות/כשירות" — כדי
           שדוחות יוכלו לסכם שעות בפועל, לא רק לספור מפגשים. -->
      <input id="ur-fb-${idx}-extra-hours" type="number" min="0" max="24" step="0.5" placeholder="משך (שעות)"
        style="display:none;width:140px;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;box-sizing:border-box;margin-top:6px;">
      <!-- 2026-08-30, לפי בקשת לביא: שיעורי "טסט" — נפרדים לגמרי מהמספור 1-50/1-7,
           רק "בוחן" יכול לתעד. מתמלא ע"י _urUpdateChips. -->
      <div id="ur-fb-${idx}-testchips-wrap" style="margin-top:8px;"></div>
    </div>
    <div style="margin-bottom:10px;">
      <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:6px;">ציוני מיומניות (1–10)</label>
      ${skillsHtml}
    </div>
    <div>
      <label style="font-size:12px;font-weight:600;color:#555;display:block;margin-bottom:4px;">הערכה מילולית</label>
      <textarea id="ur-fb-${idx}-note" rows="2" placeholder="הערות מקצועיות, דגשים לשיפור או נקודות לשימור..." style="width:100%;padding:7px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;font-family:inherit;resize:vertical;box-sizing:border-box;"></textarea>
    </div>`;
  container.appendChild(block);
  // Populate trainee select asynchronously (reads from localStorage directly)
  const traineeEl = document.getElementById(`ur-fb-${idx}-trainee`);
  const courseEl  = document.getElementById(`ur-fb-${idx}-course`);
  const freeEl    = document.getElementById(`ur-fb-${idx}-free`);
  _urPopulateTraineeSelect(traineeEl, courseEl, freeEl);
  // Init chips for first trainee + default mission
  _urUpdateChips(idx);
}

function _urRemoveFeedbackBlock(btn) {
  const block = btn.closest('.ur-trainee-block');
  if (!block) return;
  // If a temp course was created for this block — remove it from memory
  const courseId = block.dataset.confirmedCourseId;
  if (courseId && typeof TraineeSystem !== 'undefined' && TraineeSystem.courses) {
    const course = TraineeSystem.courses.find(c => c.id === courseId);
    if (course && course._temp) {
      TraineeSystem.courses = TraineeSystem.courses.filter(c => c.id !== courseId);
    }
  }
}

// 2026-09-16, לפי בקשת לביא (#243): ברירת מחדל אוטומטית ל"סוג משימה"/"קורס"
// בטפסי משוב (גם "סיכום יום" וגם "משוב בתיק") — לפי השלב הנוכחי של החניך.
// לפי אישור לביא: מבוסס *אך ורק* על milestones שסומנו (test50/testOrbus),
// לא על מספר שיעורים/היוריסטיקות אחרות. סיטאדיס הוא ברירת המחדל ההתחלתית.
// 2026-11-12, מסלולים ספרינט 3: מסתיר בטופס סיכום יום משימות שאינן במסלול של
// החניך (רכב שלא במסלול; חניכה במסלול ללא חניכה) ומסדר את משימות הרכב לפי
// סדר השלבים. בלי חניך (או שם חופשי) — כל המשימות, בסדר המקורי.
function _urApplyTrackMissions(idx, traineeId) {
  const missionSel = document.getElementById(`ur-fb-${idx}-mission`);
  if (!missionSel) return;
  const opts = [...missionSel.options];
  if (!missionSel._origOrder) missionSel._origOrder = opts.map(o => o.value);
  const orig = missionSel._origOrder;
  const tr = (traineeId && typeof TraineeSystem !== 'undefined')
    ? (TraineeSystem.trainees || []).find(x => String(x.id) === String(traineeId)) : null;
  // החזרה לסדר המקורי
  const byVal = {}; opts.forEach(o => { byVal[o.value] = o; });
  orig.forEach(v => { if (byVal[v]) missionSel.appendChild(byVal[v]); });
  [...missionSel.options].forEach(o => { o.hidden = false; o.disabled = false; });
  if (!tr) return;
  const cur = [...missionSel.options];
  const courseOpts = cur.filter(o => _trackIsCourseMission(o.dataset.name) || o.value === 'course' || o.value === 'orbus');
  const sorted = courseOpts.slice().sort((a, b) =>
    _trackMissionOrder(tr, a.dataset.name, a.value) - _trackMissionOrder(tr, b.dataset.name, b.value));
  if (sorted.some((o, i) => o !== courseOpts[i])) {
    const keepVal = missionSel.value;
    const lastSlot = Math.max(...courseOpts.map(o => cur.indexOf(o)));
    const next = cur.slice(lastSlot + 1).find(o => !courseOpts.includes(o)) || null;
    courseOpts.forEach(o => o.remove());
    sorted.forEach(o => missionSel.insertBefore(o, next));
    missionSel.value = keepVal;
  }
  [...missionSel.options].forEach(o => {
    const ok = _trackMissionAllowed(tr, o.dataset.name, o.value);
    o.hidden = !ok; o.disabled = !ok;
  });
  if (missionSel.selectedOptions[0] && missionSel.selectedOptions[0].disabled) {
    const firstOk = [...missionSel.options].find(o => !o.disabled);
    if (firstOk) missionSel.value = firstOk.value;
  }
}

const _MISSION_ID_TO_NAME = {course:'קורס מעשי סיטאדיס', orbus:'קורס מעשי אורבוס', mt1:'חניכה', mt2:'כשירות מעשית/ שעות נוספות'};
function _defaultMissionIdForTrainee(traineeId) {
  // מסלולים ספרינט 1: מזהי המשימה של השלבים נלקחים מהמסלול של החניך
  // (בברירת המחדל: course ← orbus ← mt1, בדיוק כמו קודם).
  let _tr = null;
  if (traineeId && typeof TraineeSystem !== 'undefined')
    _tr = (TraineeSystem.trainees || []).find(x => String(x.id) === String(traineeId)) || null;
  const _mainId = _trackStageMissionId(_tr, 'main') || 'course';
  const _convId = _trackStageMissionId(_tr, 'conv');
  if (!traineeId) return _mainId;
  const ms = (window._milestonePassMap || {})[String(traineeId)] || {};
  // מסלולים ספרינט 3: אחרי טסט הסיום של השלב האחרון → חניכה (אם יש במסלול),
  // אחרת נשארים ברכב של השלב האחרון.
  const _lastId = _convId || _mainId;
  const _hasCh = _tr ? _trackHasChinuch(_tr) : true;
  if (_convId) {
    if (ms.testOrbus) return _hasCh ? 'mt1' : _lastId;
    if (ms.test50) return _convId;
    return _mainId;
  }
  if (_tr && ms[_trackMainFinalKey(_tr)]) return _hasCh ? 'mt1' : _mainId;
  return _mainId;
}
function _urOnTraineeChange(idx) {
  const sel = document.getElementById(`ur-fb-${idx}-trainee`);
  const freeEl = document.getElementById(`ur-fb-${idx}-free`);
  // Selecting a real trainee clears the free field and confirmed state
  if (freeEl && sel && sel.value) {
    freeEl.value = '';
    const block = freeEl.closest('.ur-trainee-block');
    if (block) { delete block.dataset.confirmedFree; delete block.dataset.confirmedTraineeId; }
    _urResetFreeConfirmUI(idx);
  }
  // 2026-09-16, לפי בקשת לביא (#243): "סוג משימה" קופץ אוטומטית לשלב הנוכחי
  // של החניך שנבחר (סיטאדיס/אורבוס/חניכה) — עדיין ניתן לשנות ידנית אחרי.
  // 2026-11-12, מסלולים ספרינט 3: רשימת המשימות לפי המסלול של החניך שנבחר.
  _urApplyTrackMissions(idx, sel ? sel.value : '');
  if (sel && sel.value) {
    const missionSel = document.getElementById(`ur-fb-${idx}-mission`);
    if (missionSel) {
      const defId = _defaultMissionIdForTrainee(sel.value);
      if (missionSel.querySelector(`option[value="${defId}"]`)) missionSel.value = defId;
    }
  }
  _urUpdateChips(idx);
}

// 2026-08-30, לפי בקשת לביא: שדה "הזן שם חופשי" היה גלוי תמיד למרות שנדיר
// שצריך אותו — עכשיו מקופל מאחורי קישור קטן, ונפתח רק בלחיצה.
function _urToggleFreeName(idx) {
  const box = document.getElementById(`ur-fb-${idx}-free-box`);
  const toggle = document.getElementById(`ur-fb-${idx}-free-toggle`);
  if (!box) return;
  box.style.display = 'flex';
  if (toggle) toggle.style.display = 'none';
  const input = document.getElementById(`ur-fb-${idx}-free`);
  if (input) input.focus();
}

function _urOnFreeInput(idx) {
  const freeEl = document.getElementById(`ur-fb-${idx}-free`);
  const sel = document.getElementById(`ur-fb-${idx}-trainee`);
  // Typing a free name resets the select and clears confirmed state
  if (sel && freeEl && freeEl.value.trim()) sel.value = '';
  // Reset confirmed state if user edits after confirming
  const block = freeEl?.closest('.ur-trainee-block');
  if (block && block.dataset.confirmedFree) {
    delete block.dataset.confirmedFree;
    delete block.dataset.confirmedTraineeId;
    _urResetFreeConfirmUI(idx);
  }
}

function _urResetFreeConfirmUI(idx) {
  const freeEl = document.getElementById(`ur-fb-${idx}-free`);
  if (!freeEl) return;
  freeEl.style.borderColor = '#f0a500';
  freeEl.style.background = '#fffdf5';
  freeEl.disabled = false;
  const btn = freeEl.parentElement?.querySelector('button');
  if (btn) { btn.textContent = 'שמור שם ▶'; btn.style.background = '#e67e22'; }
  // Restore all mission options
  const missionSel = document.getElementById(`ur-fb-${idx}-mission`);
  if (missionSel) {
    const _restoreTypes = [
      {id:'course', name:'קורס מעשי סיטאדיס'},
      {id:'mt1',   name:'חניכה'},
      {id:'mt2',   name:'כשירות מעשית/ שעות נוספות'}
    ];
    if (typeof currentRole === 'undefined' || currentRole !== 'mentor') {
      _restoreTypes.splice(1, 0, {id:'orbus', name:'קורס מעשי אורבוס'});
    }
    missionSel.innerHTML = _restoreTypes.map(m=>`<option value="${m.id}" data-name="${_esc(m.name)}">${_esc(m.name)}</option>`).join('');
    missionSel.value = 'course';
    missionSel.dispatchEvent(new Event('change'));
  }
}

function _urConfirmFreeName(idx) {
  const freeEl = document.getElementById(`ur-fb-${idx}-free`);
  const freeName = freeEl?.value.trim();
  if (!freeName) { freeEl?.focus(); return; }

  const block = freeEl.closest('.ur-trainee-block');
  const courseEl = document.getElementById(`ur-fb-${idx}-course`);

  // Build courses list
  const courses = (typeof TraineeSystem !== 'undefined' && TraineeSystem.courses)
    ? TraineeSystem.courses.filter(c=>c.status!=='archived') : [];
  const currentCourseId = courseEl?.value || null;
  const courseOpts = courses.map(c=>
    `<option value="${c.id}"${c.id===currentCourseId?' selected':''}>${_esc(c.name)}</option>`
  ).join('');

  const dlg = document.createElement('div');
  dlg.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99999;display:flex;align-items:center;justify-content:center;';
  dlg.innerHTML=`
    <div style="background:white;border-radius:16px;padding:24px;width:min(420px,92vw);direction:rtl;box-shadow:0 8px 40px rgba(0,0,0,.3);">
      <div style="font-size:16px;font-weight:bold;color:#1a5276;margin-bottom:6px;">🎓 חניך חדש: ${_esc(freeName)}</div>
      <div style="font-size:13px;color:#666;margin-bottom:18px;">"${_esc(freeName)}" אינו ברשימת החניכים הקיימים.</div>

      <div style="display:flex;flex-direction:column;gap:10px;margin-bottom:20px;">

        <label style="display:flex;align-items:flex-start;gap:10px;padding:12px 14px;border:2px solid #ddd;border-radius:10px;cursor:pointer;text-align:right;" id="_dlgOptFile_${idx}">
          <div style="flex:1;min-width:0;">
            <div style="font-weight:bold;font-size:14px;">📁 פתח תיק חניך</div>
            <div style="font-size:12px;color:#888;margin-top:3px;">יצירת תיק חניך חדש ושמירת המשוב בתיקו</div>
          </div>
          <input type="radio" name="_freeMode_${idx}" value="file" style="margin-top:3px;flex-shrink:0;width:18px;height:18px;">
        </label>

        <!-- Course selection — shown when "file" is selected, outside the label to avoid click conflicts -->
        <div id="_dlgCourseWrap_${idx}" style="display:none;padding:10px 14px;background:#f0f8ff;border:1.5px solid #b5d4f4;border-radius:10px;">
          <label style="font-size:12px;font-weight:600;color:#1a5276;display:block;margin-bottom:6px;">בחר קורס לשיוך החניך:</label>
          <select id="_dlgCourseSelect_${idx}" style="width:100%;padding:7px 10px;border:1.5px solid #b5d4f4;border-radius:7px;font-size:13px;direction:rtl;box-sizing:border-box;background:white;">
            ${courseOpts}
            <option value="_new_">➕ קורס חדש...</option>
          </select>
          <input id="_dlgNewCourse_${idx}" type="text" placeholder="הזן שם לקורס החדש..."
            style="display:none;margin-top:8px;padding:8px 10px;border:2px solid #f0a500;border-radius:7px;font-size:13px;direction:rtl;width:100%;box-sizing:border-box;background:#fffdf5;">
        </div>

        <label style="display:flex;align-items:center;gap:10px;padding:12px 14px;border:2px solid #ddd;border-radius:10px;cursor:pointer;text-align:right;" id="_dlgOptOneTime_${idx}">
          <div style="flex:1;">
            <div style="font-weight:bold;font-size:14px;">📋 נהג חיצוני חד-פעמי</div>
            <div style="font-size:12px;color:#888;margin-top:3px;">תיעוד בדוח היומי בלבד, ללא פתיחת תיק</div>
          </div>
          <input type="radio" name="_freeMode_${idx}" value="onetime" style="flex-shrink:0;width:18px;height:18px;">
        </label>

      </div>

      <div style="display:flex;gap:8px;">
        <button id="_dlgConfirm_${idx}" style="flex:1;padding:11px;background:#27ae60;color:white;border:none;border-radius:9px;font-size:14px;font-weight:bold;cursor:pointer;">אישור</button>
        <button id="_dlgCancel_${idx}" style="padding:11px 18px;background:#f5f5f5;color:#666;border:1.5px solid #ddd;border-radius:9px;font-size:13px;cursor:pointer;">ביטול</button>
      </div>
    </div>`;

  document.body.appendChild(dlg);

  // Radio highlight + course wrap toggle
  dlg.querySelectorAll(`input[name="_freeMode_${idx}"]`).forEach(r=>{
    r.addEventListener('change',()=>{
      dlg.querySelector(`#_dlgOptFile_${idx}`).style.borderColor    = r.value==='file'    ?'#27ae60':'#ddd';
      dlg.querySelector(`#_dlgOptOneTime_${idx}`).style.borderColor = r.value==='onetime' ?'#27ae60':'#ddd';
      const wrap = dlg.querySelector(`#_dlgCourseWrap_${idx}`);
      if(wrap) {
        wrap.style.display = r.value==='file' ? 'block' : 'none';
        // If _new_ is already selected in the dropdown, show text field immediately
        if(r.value==='file') {
          const cSel = document.getElementById(`_dlgCourseSelect_${idx}`);
          const nInp = document.getElementById(`_dlgNewCourse_${idx}`);
          if(cSel && nInp && cSel.value==='_new_') {
            nInp.style.display='block';
            setTimeout(()=>nInp.focus(),50);
          }
        }
      }
    });
  });

  // course select → new course input (after DOM insertion so getElementById works)
  const _courseSelEl = document.getElementById(`_dlgCourseSelect_${idx}`);
  const _newCourseEl = document.getElementById(`_dlgNewCourse_${idx}`);
  if (_courseSelEl && _newCourseEl) {
    _courseSelEl.addEventListener('change', () => {
      _newCourseEl.style.display = _courseSelEl.value === '_new_' ? 'block' : 'none';
      if (_courseSelEl.value === '_new_') _newCourseEl.focus();
    });
    // If _new_ is already the selected/only option, show input immediately
    if (_courseSelEl.value === '_new_') {
      _newCourseEl.style.display = 'block';
      // Also make sure the wrap is visible if radio already checked
      const wrap = document.getElementById(`_dlgCourseWrap_${idx}`);
      const checkedRadio = dlg.querySelector(`input[name="_freeMode_${idx}"]:checked`);
      if (wrap && checkedRadio?.value === 'file') {
        wrap.style.display = 'block';
        setTimeout(()=>_newCourseEl.focus(), 50);
      }
    }
  }

  dlg.querySelector(`#_dlgConfirm_${idx}`).onclick = async () => {
    const mode = dlg.querySelector(`input[name="_freeMode_${idx}"]:checked`)?.value;
    if (!mode) { alert('יש לבחור אפשרות'); return; }

    if (mode === 'file' && typeof TraineeSystem !== 'undefined') {
      const courseSelVal = dlg.querySelector(`#_dlgCourseSelect_${idx}`)?.value;
      let targetCourse = null;

      if (courseSelVal === '_new_') {
        const newCourseName = dlg.querySelector(`#_dlgNewCourse_${idx}`)?.value.trim();
        if (!newCourseName) { alert('יש להזין שם לקורס החדש'); return; }
        // Create TEMPORARY course in memory only — will be saved on "שמור סיכום יום"
        targetCourse = { id:'course_'+Date.now(), name:newCourseName, status:'active', isDefault:false, trainees:[], priority:99, _temp:true };
        if (!TraineeSystem.courses) TraineeSystem.courses = [];
        TraineeSystem.courses.push(targetCourse);
      } else {
        targetCourse = TraineeSystem.courses?.find(c=>c.id===courseSelVal);
      }

      if (targetCourse) {
        if (!targetCourse.trainees) targetCourse.trainees = [];
        const newTrainee = { id: Date.now() + '_' + Math.random().toString(36).slice(2,8), name: freeName, lessons: [] };
        targetCourse.trainees.push(newTrainee);
        // NO SAVE HERE — saving happens only on "שמור סיכום יום"

        // Mark block as confirmed with trainee id
        block.dataset.confirmedFree = 'file';
        block.dataset.confirmedTraineeId = String(newTrainee.id);
        block.dataset.confirmedCourseId = targetCourse.id;
        block.dataset.confirmedCourseName = targetCourse.name;
        showToast(`✅ תיק נפתח עבור ${freeName}${courseSelVal==='_new_'?` (קורס: ${targetCourse.name}) — יישמר בלחיצת "שמור סיכום יום"`:''}`, 'success');
      }
    } else {
      block.dataset.confirmedFree = 'onetime';
      showToast(`📋 ${freeName} יתועד כנהג חיצוני`, 'info');
    }

    // Update UI to show confirmed state
    freeEl.style.borderColor = mode==='file' ? '#27ae60' : '#7f8c8d';
    freeEl.style.background  = mode==='file' ? '#eafaf1' : '#f5f5f5';
    freeEl.disabled = true;
    const btn = freeEl.parentElement?.querySelector('button');
    if (btn) { btn.textContent = mode==='file' ? '✅ תיק נפתח' : '📋 חיצוני'; btn.style.background = mode==='file'?'#27ae60':'#7f8c8d'; }

    // Restrict mission select — only "כשירות מעשית/שעות נוספות" for new/external persons
    const missionSel = document.getElementById(`ur-fb-${idx}-mission`);
    if (missionSel) {
      missionSel.innerHTML = `<option value="mt2" data-name="כשירות מעשית/ שעות נוספות">כשירות מעשית/ שעות נוספות</option>`;
      missionSel.value = 'mt2';
      missionSel.dispatchEvent(new Event('change'));
    }

    document.body.removeChild(dlg);
  };

  dlg.querySelector(`#_dlgCancel_${idx}`).onclick = () => document.body.removeChild(dlg);
}

function _urSkillStep(inputId, delta) {
  const el = document.getElementById(inputId);
  if (!el) return;
  const cur = parseInt(el.value || '', 10);
  const base = isNaN(cur) ? (delta > 0 ? 0 : 1) : cur;
  const next = Math.max(1, Math.min(10, base + delta));
  el.value = next;
}

function _urUpdateChips(idx) {
  const traineeId = document.getElementById(`ur-fb-${idx}-trainee`)?.value;
  const missionSel = document.getElementById(`ur-fb-${idx}-mission`);
  const missionId = missionSel?.value || 'course';
  const missionName = missionSel?.options[missionSel.selectedIndex]?.dataset?.name || 'קורס מעשי סיטאדיס';
  const chipsWrap = document.getElementById(`ur-fb-${idx}-chips-wrap`);
  const chipsEl   = document.getElementById(`ur-fb-${idx}-chips`);
  const extraEl   = document.getElementById(`ur-fb-${idx}-extra`);
  const extraHoursEl = document.getElementById(`ur-fb-${idx}-extra-hours`);
  if (!chipsEl) return;

  // כשירות/שעות נוספות → text field only, no chips
  if (missionId === 'mt2' || missionName.includes('כשירות')) {
    chipsEl.style.display = 'none';
    document.getElementById(`ur-fb-${idx}-chips-label`).style.display = 'none';
    if (extraEl) { extraEl.style.display = 'block'; extraEl.placeholder = 'פרט את נושא השיעור ומספר השיעורים שניתנו...'; }
    if (extraHoursEl) extraHoursEl.style.display = 'block';
    return;
  }
  // All other types → show chips 1-50
  if (extraEl) extraEl.style.display = 'none';
  if (extraHoursEl) extraHoursEl.style.display = 'none';
  chipsEl.style.display = 'flex';
  document.getElementById(`ur-fb-${idx}-chips-label`).style.display = 'block';

  // Get already-done lessons for this trainee + mission
  // חפש ב-כל הקורסים (לא רק ברירת מחדל)
  let trainee = null;
  if (typeof TraineeSystem !== 'undefined') {
    const courseEl2 = document.getElementById(`ur-fb-${idx}-course`);
    const courseId  = courseEl2?.value;
    if (courseId && TraineeSystem.courses) {
      const course = TraineeSystem.courses.find(c => String(c.id) === String(courseId));
      if (course) trainee = (course.trainees || []).find(t => String(t.id) === String(traineeId));
    }
    // fallback: חפש בכל הקורסים
    if (!trainee && TraineeSystem.courses) {
      for (const c of TraineeSystem.courses) {
        trainee = (c.trainees || []).find(t => String(t.id) === String(traineeId));
        if (trainee) break;
      }
    }
  }
  const done = new Set();
  (trainee?.lessons || []).forEach(l => {
    if (l.mission === missionName) (l.lessonNums || []).forEach(n => done.add(n));
  });

  const isFree = (missionId === 'mt1' || missionName === 'חניכה');
  // מסלולים ספרינט 1: שייכות לשלב לפי המסלול של החניך (שמות המשתנים נשמרו).
  // שים לב: הבדיקה לפי missionId נשמרה בדיוק כמו קודם — בזיהוי שלב עבור
  // isOrbus/_isSitadis, אבל לא בהחרגה של isChinuchMission (שם רק לפי שם).
  const isOrbus = (_trackRoleOfMission(trainee, missionName, missionId) === 'conv');
  const isChinuchMission = (isFree || missionName === 'חניכה') && !isOrbus
    && _trackRoleOfMission(trainee, missionName) !== 'main';
  const maxChip = isOrbus ? _trackStageTarget(trainee, 'conv') : _trackStageTarget(trainee, 'main');
  const _isSitadis = (_trackRoleOfMission(trainee, missionName, missionId) === 'main');

  // 2026-08-31, לפי בקשת לביא: תיקון באג — הבלוק הזה היה בסוף הפונקציה, אז
  // כל "return" מוקדם (למשל חסימת אורבוס לפני טסט 50, למטה) דילג עליו לגמרי
  // והשאיר בתצוגה את הצ'יפים מהרנדור הקודם (למשל טסט 10/30/50 שנשארו על
  // המסך גם כשעברו למשימת אורבוס). מועבר לכאן — מוקדם, לפני כל return.
  // גם: לביא ביקש שהסקציה תוסתר *לגמרי* ממדריך שאינו בוחן, לא רק תנוטרל.
  const testWrap = document.getElementById(`ur-fb-${idx}-testchips-wrap`);
  if (testWrap) {
    const canExamine = _isExaminer(typeof currentUserName !== 'undefined' ? currentUserName : '');
    if (isChinuchMission || !canExamine) {
      testWrap.innerHTML = '';
    } else {
      const applies = _trackTestAppliesForRole(_isSitadis ? 'main' : isOrbus ? 'conv' : null); // ספרינט 2
      // 2026-11-12: רק הטסטים שרלוונטיים ליעד של החניך (יעד 7 → "טסט 7" בלבד).
      const relevant = applies ? TEST_DEFS.filter(d => d.appliesTo === applies && (!trainee || _trackMilestoneKeys(trainee).includes(d.key))) : [];
      testWrap.innerHTML = !relevant.length ? '' : (
        '<div style="font-size:11.5px;font-weight:600;color:#8a6d1a;margin-bottom:5px;">🎯 שיעורי טסט (בוחן בלבד):</div>'
        + '<div style="display:flex;flex-wrap:wrap;gap:6px;">'
        + relevant.map(d => {
            return '<button type="button" data-test-key="' + d.key + '" data-fb-idx="' + idx + '" data-selected="false"'
              + (' onclick="_urToggleTestChip(' + idx + ',\'' + d.key + '\')"')
              + ' style="padding:5px 12px;border-radius:16px;border:1.5px solid ' + d.color + ';background:white;color:#8a6d1a;font-size:12px;font-weight:bold;cursor:pointer;">'
              + _trackTestChipLabel(trainee, d) + '</button>';
          }).join('')
        + '</div>'
        + '<div id="ur-fb-' + idx + '-testresult-wrap" style="display:none;margin-top:8px;"></div>'
      );
    }
  }

  // -- שער חניכה: בדיקה לפני כניסה לחניכה --
  // 2026-09-09, לפי בקשת לביא: chinuch-ms הוסר כאבן דרך עצמאית (כפילות
  // לוגית ל-testOrbus). השער נבדק כעת ישירות מול testOrbus.
  if (isChinuchMission && traineeId && typeof _hasMilestonePassed === 'function') {
    const _maxOrbusGate = _trackMaxLesson(trainee, 'conv');
    // מסלולים ספרינט 3: בלי הסבה במסלול — השער הוא טסט הסיום של ההכשרה לנהג.
    const _chinuchPassed = (!trainee || _trackStage(trainee, 'conv'))
      ? _hasMilestonePassed(traineeId, 'testOrbus', _maxOrbusGate, trainee)
      : _trackFinalPassed(trainee, (window._milestonePassMap || {})[(typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey(trainee.id) : String(trainee.id)] || {});
    const _chinuchMode   = (typeof _getMilestoneMode === 'function') ? _getMilestoneMode('testOrbus') : 'warn';
    if (!_chinuchPassed && _chinuchMode === 'warn') {
      if (typeof showToast === 'function')
        showToast('שים לב: חניך זה טרם עבר ' + _trackFinalTestLabel(trainee) + ' — תנאי לכניסה לחניכה', 'warning');
    }
  }
  // -------------------------------------------------

  // ── מיילסטון טסט-50: חסימת אורבוס ──────────────────────────────
  if (isOrbus && traineeId && typeof _hasMilestonePassed === 'function') {
    const _maxSitadis = _trackMaxLesson(trainee, 'main');
    const _ms50passed = _hasMilestonePassed(traineeId, 'test50', _maxSitadis, trainee);
    const _ms50mode   = (typeof _getMilestoneMode === 'function') ? _getMilestoneMode('test50') : 'block';
    const _ms50target = (typeof _sitadisTarget === 'function') ? _sitadisTarget(trainee) : 50;
    if (!_ms50passed) {
      if (_ms50mode === 'block') {
        chipsEl.innerHTML = '<div style="padding:10px 14px;background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:9px;color:#c0392b;font-size:13px;font-weight:bold;width:100%;">' +
          '\uD83D\uDD12 חניך זה טרם עבר טסט ' + _ms50target + ' — לא ניתן לדווח קורס מעשי אורבוס.<br>' +
          '<span style="font-weight:400;font-size:12px;">סמן את טסט ' + _ms50target + ' כ"עבר" בתיק החניך כדי לאפשר דיווח אורבוס.</span></div>';
        return;
      } else if (_ms50mode === 'warn') {
        if (typeof showToast === 'function') showToast('⚠️ שים לב: חניך זה טרם עבר טסט ' + _ms50target + ' רשמית', 'warning');
      }
    }
  }

  // ── מיילסטון טסט-10 / טסט-30: חסימת chips בסיטאדיס ────────────
  let _urMsBlockAbove = 0;
  let _urMsWarnAbove  = 0;
  if (_isSitadis && traineeId && typeof _hasMilestonePassed === 'function') {
    const _maxSitadis2 = _trackMaxLesson(trainee, 'main');
    const _msChecks = [{key:'test10', blockFrom:_trackTechEnd(trainee) + 1}, {key:'test30', blockFrom:_trackOpEnd(trainee) + 1}]; // 2026-11-16
    for (const {key, blockFrom} of _msChecks) {
      const _passed = _hasMilestonePassed(traineeId, key, _maxSitadis2, trainee);
      if (!_passed) {
        const _mode = (typeof _getMilestoneMode === 'function') ? _getMilestoneMode(key) : 'block';
        if (_mode === 'block' && (!_urMsBlockAbove || blockFrom < _urMsBlockAbove)) _urMsBlockAbove = blockFrom;
        else if (_mode === 'warn' && (!_urMsWarnAbove || blockFrom < _urMsWarnAbove)) _urMsWarnAbove = blockFrom;
      }
    }
  }
  // ─────────────────────────────────────────────────────────────────

  // 2026-08-31, לפי בקשת לביא: סימון ✓ קטן על משבצת המספר (10/30/50 בסיטאדיס,
  // 7 באורבוס) כשהטסט המתאים כבר סומן "עבר" ע"י בוחן — אינדיקציה בתוך המספור
  // הרגיל, בנוסף לתגי אבני הדרך בתיק החניך.
  const _passedTestChips = {};
  if (traineeId && typeof _hasMilestonePassed === 'function') {
    if (_isSitadis) {
      if (_hasMilestonePassed(traineeId, 'test10', 0, trainee)) _passedTestChips[_trackTechEnd(trainee)] = true;
      if (_hasMilestonePassed(traineeId, 'test30', 0, trainee)) _passedTestChips[_trackOpEnd(trainee)] = true;
      const _tTargetChips = (typeof _sitadisTarget === 'function') ? _sitadisTarget(trainee) : 50;
      if (_hasMilestonePassed(traineeId, 'test50', 0, trainee)) _passedTestChips[_tTargetChips] = true;
    } else if (isOrbus) {
      if (_hasMilestonePassed(traineeId, 'testOrbus', 0, trainee)) _passedTestChips[_trackStageTarget(trainee, 'conv')] = true;
    }
  }

  chipsEl.innerHTML = Array.from({length:maxChip},(_,i)=>i+1).map(n => {
    const isDone      = done.has(n);
    const isMsBlocked = (_urMsBlockAbove > 0 && n >= _urMsBlockAbove);
    // 2026-08-19: הוסרה חסימת "כל מספר נמוך מהמקסימום שבוצע" (isLocked/n<maxDone) —
    // היא מנעה מילוי "חורים" ברצף (למשל: 2 ו-4 בוצעו אך 3 דולג בטעות ולא ניתן
    // היה לפתוח אותו לעולם, כי הוא נמוך מ-4). עכשיו נחסם רק מספר שכבר בוצע בעצמו.
    const state = isDone ? 'done' : isMsBlocked ? 'blocked' : 'available';
    const style = state==='done'     ? 'background:#d5f0e0;color:#1e8449;border-color:#a9dfbf;cursor:not-allowed;text-decoration:line-through;text-decoration-thickness:2px;'
                : state==='blocked'  ? 'background:#fdecea;color:#c0392b;border-color:#e74c3c;cursor:not-allowed;'
                :                      'background:white;color:#333;border-color:#aaa;cursor:pointer;';
    const isMsWarn = (state==='available' && _urMsWarnAbove > 0 && n >= _urMsWarnAbove);
    const passedTestMark = _passedTestChips[n] ? ' ✓' : '';
    const title = state==='done' ? 'שיעור זה כבר בוצע ותועד — לא ניתן לבחור שוב'
                : state==='blocked' ? ('חסום — ' + (_urMsBlockAbove === _trackTechEnd(trainee) + 1 ? 'טסט תחזוקה' : 'טסט תפעול') + ' טרם עבר')
                : passedTestMark ? 'הטסט המתאים סומן "עבר"'
                : '';
    const clickAttr = state==='available'
      ? ' onclick="_urToggleChip(this,' + n + ',' + (isMsWarn?'true':'false') + ',\'' + (_urMsWarnAbove === _trackTechEnd(trainee) + 1 ? 'טסט תחזוקה' : 'טסט תפעול') + '\')"'
      : '';
    return '<button type="button" data-chip-n="' + n + '" data-fb-idx="' + idx + '" data-state="' + state + '"' +
      clickAttr +
      (title ? ' title="' + title + '"' : '') +
      ' style="width:30px;height:30px;border-radius:50%;border:1.5px solid;font-size:11px;font-weight:bold;' + style + 'padding:0;width:auto !important;min-width:28px;">' +
      n + passedTestMark + '</button>';
  }).join('');
}

// 2026-08-30: בחירת/ביטול צ'יפ טסט — מדדדד הדדית עם הצ'יפים הממוספרים (רק
// אחד משני הסוגים יכול להיות נבחר בשורת משוב אחת), ומציג/מסתיר את כפתורי
// עבר/לא-עבר.
function _urToggleTestChip(idx, key) {
  const block = document.querySelector(`.ur-trainee-block[data-fb-idx="${idx}"]`);
  const btn = document.querySelector(`[data-test-key="${key}"][data-fb-idx="${idx}"]`);
  if (!block || !btn) return;
  const testDef = TEST_DEFS.find(d => d.key === key);
  const wasSelected = btn.dataset.selected === 'true';

  // Deselect all test chips in this row first
  document.querySelectorAll(`[data-test-key][data-fb-idx="${idx}"]`).forEach(b => {
    b.dataset.selected = 'false';
    b.style.background = 'white';
    b.style.color = '#8a6d1a';
  });

  const resultWrap = document.getElementById(`ur-fb-${idx}-testresult-wrap`);

  if (wasSelected) {
    // Toggling off
    delete block.dataset.testKey;
    delete block.dataset.testResult;
    if (resultWrap) { resultWrap.style.display = 'none'; resultWrap.innerHTML = ''; }
    return;
  }

  // Selecting this test — deselect any numbered lesson chip in the same row
  document.querySelectorAll(`[data-chip-n][data-fb-idx="${idx}"]`).forEach(b => {
    if (b.dataset.state === 'selected') {
      b.dataset.state = 'available';
      b.style.background = 'white';
      b.style.color = '#333';
      b.style.borderColor = '#aaa';
    }
  });

  btn.dataset.selected = 'true';
  btn.style.background = testDef ? testDef.color : '#f0ad4e';
  btn.style.color = 'white';
  block.dataset.testKey = key;
  delete block.dataset.testResult;

  if (resultWrap) {
    resultWrap.style.display = 'block';
    resultWrap.innerHTML =
      '<div style="font-size:11.5px;color:#555;margin-bottom:4px;">תוצאה (חובה):</div>'
      + '<div style="display:flex;gap:8px;">'
      + '<button type="button" data-result-btn="pass" data-fb-idx="' + idx + '" onclick="_urSetTestResult(' + idx + ',\'pass\')" style="padding:6px 16px;border-radius:8px;border:1.5px solid #27ae60;background:white;color:#1e8449;font-size:12.5px;font-weight:bold;cursor:pointer;">✅ עבר</button>'
      + '<button type="button" data-result-btn="fail" data-fb-idx="' + idx + '" onclick="_urSetTestResult(' + idx + ',\'fail\')" style="padding:6px 16px;border-radius:8px;border:1.5px solid #e74c3c;background:white;color:#c0392b;font-size:12.5px;font-weight:bold;cursor:pointer;">❌ לא עבר</button>'
      + '</div>';
  }
}

function _urSetTestResult(idx, result) {
  const block = document.querySelector(`.ur-trainee-block[data-fb-idx="${idx}"]`);
  if (!block) return;
  block.dataset.testResult = result;
  document.querySelectorAll(`[data-result-btn][data-fb-idx="${idx}"]`).forEach(b => {
    const isThis = b.dataset.resultBtn === result;
    if (b.dataset.resultBtn === 'pass') { b.style.background = isThis ? '#27ae60' : 'white'; b.style.color = isThis ? 'white' : '#1e8449'; }
    else { b.style.background = isThis ? '#e74c3c' : 'white'; b.style.color = isThis ? 'white' : '#c0392b'; }
  });
}

// לחיצה על שנתון פנוי (available) — טוגל אמיתי: בחירה (selected) או ביטול בחירה
// (חזרה ל-available). שנתונים שכבר בוצעו (done) לא מקבלים בכלל onclick — לא ניתן
// ללחוץ עליהם, כמבוקש.
function _urToggleChip(btn, n, isMsWarn, msWarnTestNum) {
  const nowSelected = btn.dataset.state === 'selected';
  if (!nowSelected && isMsWarn && typeof showToast === 'function')
    showToast('⚠️ שים לב: ' + msWarnTestNum + ' טרם עבר רשמית', 'warning'); // 2026-11-16: מועבר שם הטסט
  if (nowSelected) {
    btn.dataset.state = 'available';
    btn.style.background = 'white';
    btn.style.color = '#333';
    btn.style.borderColor = '#aaa';
  } else {
    btn.dataset.state = 'selected';
    btn.style.background = '#2980b9';
    btn.style.color = 'white';
    btn.style.borderColor = '#2980b9';
    // 2026-08-30: מדדדד הדדית — בחירת שיעור ממוספר מבטלת צ'יפ טסט נבחר באותה שורה.
    const idx = btn.dataset.fbIdx;
    const block = document.querySelector(`.ur-trainee-block[data-fb-idx="${idx}"]`);
    if (block && block.dataset.testKey) {
      document.querySelectorAll(`[data-test-key][data-fb-idx="${idx}"]`).forEach(b => {
        b.dataset.selected = 'false';
        b.style.background = 'white';
        b.style.color = '#8a6d1a';
      });
      delete block.dataset.testKey;
      delete block.dataset.testResult;
      const resultWrap = document.getElementById(`ur-fb-${idx}-testresult-wrap`);
      if (resultWrap) { resultWrap.style.display = 'none'; resultWrap.innerHTML = ''; }
    }
  }
}

// 2026-09-14, לפי בקשת לביא: החרגה ל"שעות הדרכה קלה" — מקרה שבו המדריך היה
// משובץ לקורס מעשי אבל לא ביצע בפועל שעות הדרכה קלה (למשל שיעור כיתה/חזרה על
// חומר במקום נסיעה). נועלת את השדה המספרי ל-0 ופותחת שדה תיאור חובה, כדי
// שדוחות עתידיים יבחינו בין "0 מתועד בכוונה" לבין פער-נתונים אמיתי. גם חובת
// "משוב חניך אחד לפחות" מתרפה באותו מקרה (ר' submitUnifiedReport).
function _toggleLightHoursExempt(cb) {
  const lightEl  = document.getElementById('ur-light-hours');
  const reasonEl = document.getElementById('ur-light-hours-exempt-reason');
  const starEl   = document.getElementById('ur-light-hours-star');
  if (cb.checked) {
    if (lightEl) { lightEl.value = '0'; lightEl.disabled = true; lightEl.required = false; lightEl.style.border = ''; }
    if (starEl) starEl.style.display = 'none';
    if (reasonEl) { reasonEl.style.display = 'block'; reasonEl.focus(); }
  } else {
    if (lightEl) { lightEl.disabled = false; lightEl.required = true; lightEl.value = ''; }
    if (starEl) starEl.style.display = '';
    if (reasonEl) { reasonEl.style.display = 'none'; reasonEl.value = ''; reasonEl.style.border = ''; }
  }
}

async function submitUnifiedReport() {
  if (_blockSaveIfNewerVersion()) return;
  const date = document.getElementById('ur-date')?.value || currentDate;
  const instructor = currentUserName;
  if (!date || !instructor) { showToast('שגיאה: חסר תאריך או שם מדריך', 'error'); return; }

  // 2026-08-27, לפי בקשת לביא: חסימת הגשה כפולה — הגשה חוזרת לאותו תאריך+מדריך
  // הייתה דורסת את רשומת הדוח עצמה (מפתח קבוע) אך גם דוחפת רשומות שיעור נוספות
  // (כפולות) לתיקי החניכים, כי addLessonFromExternal תמיד מוסיף ולא מחליף.
  // 2026-08-30, לפי בקשת לביא: אם המשתמש נכנס דרך מצב "הוספה לטופס קיים"
  // (openUnifiedReport זיהה דוח קיים ופתח את הטופס במפורש במצב הזה — ר'
  // window._urAddMode) — זו כן הכוונה המפורשת, לא הגשה כפולה בטעות. עוברים
  // הלאה, וההוספה תמוזג (לא תדרוס) בהמשך הפונקציה.
  {
    const _dupKey = `${date}__${instructor}__unified`;
    let _existing = (window._taskReportsCache && window._taskReportsCache[_dupKey]) || null;
    if (!_existing) {
      try {
        const _ls = JSON.parse(localStorage.getItem('taskReports_' + date) || '{}');
        _existing = _ls[_dupKey] || null;
      } catch(e) {}
    }
    const _inAddModeForThis = window._urAddMode && window._urAddMode._key === _dupKey;
    if (_existing && !_inAddModeForThis) {
      showToast('⚠️ כבר קיים דוח "סיכום יום" לתאריך זה — הוא ייפתח אוטומטית במצב "הוספת פרטים". אם זה לא קרה, סגור ופתח שוב את הטופס.', 'warning');
      return;
    }
  }

  // 2026-09-15, לפי בקשת לביא (#230): נקרא כאן — לפני הוולידציה — כדי לבדוק אם
  // עיכוב מדווח מכסה את כל המשמרת. עיכוב כזה הוא סיבה מספקת ל-0 שיעורים/0
  // משוב, באותה קטגוריה כמו "לא בוצעה הדרכה קלה" (תקלה תפעולית שמנעה הדרכה
  // לגמרי — לא "פעילות חלופית מתוכננת", ולכן לא דורש לסמן את התיבה ההיא).
  const _delayBlocksEarly = document.querySelectorAll('#ur-delay-blocks .ur-delay-block');
  const _delaysList = [];
  _delayBlocksEarly.forEach(block => {
    const idx = block.id.replace('ur-delay-block-', '');
    const minEl = document.getElementById('ur-delay-' + idx + '-min');
    const reasonEl = document.getElementById('ur-delay-' + idx + '-reason');
    const minutes = parseFloat(minEl?.value || '0') || 0;
    const reason = reasonEl?.value.trim() || '';
    if (minutes > 0 || reason) _delaysList.push({ minutes, reason });
  });
  const _totalDelayMin = _delaysList.reduce((a,d)=>a+(d.minutes||0),0);
  const _shiftStartVal = document.getElementById('ur-shift-start')?.value || '';
  const _shiftEndVal = document.getElementById('ur-shift-end')?.value || '';
  const _shiftDurMin = (_shiftStartVal && _shiftEndVal && typeof timeToMin === 'function')
    ? Math.max(0, timeToMin(_shiftEndVal) - timeToMin(_shiftStartVal)) : 0;
  const _delayCoversFullShift = _shiftDurMin > 0 && _totalDelayMin >= _shiftDurMin;

  // 2026-08-23, לפי בקשת לביא: "שעות הדרכה קלה" הפך לשדה חובה — הטופס לא
  // נשלח/נסגר בלעדיו, רק מתריע ומדגיש את השדה החסר.
  // 2026-09-03, לפי בקשת לביא: הדרישה הייתה חלה על כולם כולל מדריכים ששובצו
  // למשימות שאינן "קורס מעשי" (למשל "קו") — אצלם אין בכלל הדרכה קלה לדווח
  // עליה. הוגבל לאותו תנאי בדיוק שכבר משמש לחובת משוב חניך — _wasAssignedToTripTaskOnDate
  // (משבצת נסיעה/קורס מעשי בפועל, בתאריך שנבחר בטופס).
  const _wasTripDayForLight = (typeof _wasAssignedToTripTaskOnDateFresh === 'function') && await _wasAssignedToTripTaskOnDateFresh(instructor, date);
  const _lightHoursEl = document.getElementById('ur-light-hours');
  const _lightHoursRaw = _lightHoursEl?.value?.trim() || '';
  // 2026-09-14, לפי בקשת לביא: החרגה — המדריך היה משובץ לקורס מעשי אבל לא
  // ביצע בפועל שעות הדרכה קלה (למשל שיעור כיתה/חזרה על חומר במקום נסיעה).
  // כשמסומן — "שעות הדרכה קלה" מדלגת על החובה (השדה ננעל ל-0 מ-_toggleLightHoursExempt),
  // אבל שדה התיאור החלופי הופך הוא עצמו לחובה, כדי שלא "ייעלם" מה שבאמת קרה.
  const _lightExemptCb = document.getElementById('ur-light-hours-exempt');
  const _lightExempt = !!_lightExemptCb?.checked;
  const _lightExemptReasonEl = document.getElementById('ur-light-hours-exempt-reason');
  const _lightExemptReason = _lightExemptReasonEl?.value?.trim() || '';
  if (_lightExempt && !_lightExemptReason) {
    showToast('⚠️ סומן "לא בוצעה הדרכה קלה" — יש לפרט מה בוצע במקום', 'warning');
    if (_lightExemptReasonEl) { _lightExemptReasonEl.style.border = '2px solid #e74c3c'; _lightExemptReasonEl.focus(); _lightExemptReasonEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    return;
  }
  if (_wasTripDayForLight && !_lightExempt && !_delayCoversFullShift && _lightHoursRaw === '') {
    showToast('⚠️ יש להשלים את שדה "שעות הדרכה קלה" לפני שמירת הטופס', 'warning');
    if (_lightHoursEl) {
      _lightHoursEl.style.border = '2px solid #e74c3c';
      _lightHoursEl.focus();
      _lightHoursEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      _lightHoursEl.addEventListener('input', function _clearLightHoursErr() {
        _lightHoursEl.style.border = '';
        _lightHoursEl.removeEventListener('input', _clearLightHoursErr);
      });
    }
    return;
  }

  // ── Section A: Day summary ──
  const report = {
    date, instructorName: instructor,
    type: 'unified_daily',
    submittedAt: Date.now(),
    shiftStart: document.getElementById('ur-shift-start')?.value || '',
    shiftEnd:   document.getElementById('ur-shift-end')?.value   || '',
    lightHours: parseFloat(_lightHoursRaw) || 0,
    sinerioHours: parseFloat(document.getElementById('ur-sinerio-hours')?.value || '0') || 0,
    notes: document.getElementById('ur-notes')?.value.trim() || ''
  };
  if (_lightExempt) {
    report.lightHoursExempt = true;
    report.lightHoursExemptReason = _lightExemptReason;
  }
  // 2026-09-15, לפי בקשת לביא (#230): מסומן במפורש (לא רק נגזר מסכום העיכובים
  // בזמן קריאה) — כדי שדשבורדים/סריקות עתידיים יזהו את המקרה הזה באופן יציב.
  if (_delayCoversFullShift) {
    report.fullShiftDelay = true;
  }
  // Custom fields
  _getUrCustomFields().forEach(f => {
    const el = document.getElementById('ur-custom-' + f.id);
    if (!el) return;
    report['custom_' + f.id] = f.type === 'checkbox' ? el.checked : (f.type === 'number' ? (parseFloat(el.value)||0) : el.value.trim());
  });


  // ── Section A2: Delays reported by the instructor (2026-08-24, per Lavi) ──
  // 2026-09-15: הקריאה מה-DOM עברה למעלה (_delaysList) כדי שתהיה זמינה גם
  // לוולידציה (_delayCoversFullShift); כאן רק שימוש בתוצאה, בלי קריאה כפולה.
  report.delays = _delaysList;

  // ── Section B: Trainee feedback ──
  const feedbackBlocks = document.querySelectorAll('#ur-feedback-blocks .ur-trainee-block');
  const lessonResults = [];
  let skills = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings?.skills?.length)
    ? TraineeSystem.settings.skills : null;
  if (!skills) { try { const _r=localStorage.getItem('trainee_settings'); if(_r){const _s=JSON.parse(_r); if(_s.skills?.length) skills=_s.skills;} } catch(e){} }
  if (!skills || !skills.length) skills = [{id:'s1'},{id:'s2'},{id:'s3'},{id:'s4'},{id:'s5'}];

  feedbackBlocks.forEach(block => {
    const idx = block.dataset.fbIdx;
    let traineeId = document.getElementById(`ur-fb-${idx}-trainee`)?.value;
    let freeName = null;
    let freeCourseId = null;

    // Check free-text field — takes priority if filled
    const freeVal = document.getElementById(`ur-fb-${idx}-free`)?.value.trim();
    if (freeVal) {
      freeName = freeVal;
      freeCourseId = document.getElementById(`ur-fb-${idx}-course`)?.value || null;
      traineeId = '_free_:' + freeName;
    }
    if (!traineeId) return;
    const mSel = document.getElementById(`ur-fb-${idx}-mission`);
    let missionName = mSel?.options[mSel?.selectedIndex]?.dataset?.name || 'קורס מעשי סיטאדיס';
    const missionId   = mSel?.value || 'course';
    // Collect selected chip numbers
    const lessonNums = [];
    block.querySelectorAll('[data-chip-n]').forEach(btn => {
      if (btn.dataset.state === 'selected')
        lessonNums.push(parseInt(btn.dataset.chipN));
    });
    // 2026-08-30, לפי בקשת לביא: שיעור "טסט" — נפרד לגמרי מהמספור 1-50/1-7.
    // אם נבחר, ה-mission של השורה הופך ל-mission הטסט עצמו (למשל "טסט 10"),
    // lessonNums נשאר ריק (לא משפיע על "מספר שיעור נוכחי"), ומתועדים
    // testKey+testResult לצורך הסימון האוטומטי בהמשך.
    const testKey = block.dataset.testKey || null;
    let testResult = null;
    if (testKey) {
      const testDef = TEST_DEFS.find(d => d.key === testKey);
      if (testDef) missionName = testDef.mission;
      testResult = block.dataset.testResult || null;
    }
    // Extra text for כשירות
    const extraEl = document.getElementById(`ur-fb-${idx}-extra`);
    const extraDesc = extraEl?.style.display !== 'none' ? (extraEl?.value.trim() || '') : '';
    // 2026-08-24, לפי בקשת לביא: משך בשעות בפועל למפגש "שעות נוספות/כשירות".
    const extraHoursEl = document.getElementById(`ur-fb-${idx}-extra-hours`);
    const extraHours = (extraHoursEl?.style.display !== 'none') ? (parseFloat(extraHoursEl?.value) || 0) : 0;
    const lesson = {
      date, instructor, mission: missionName,
      lessonNums: testKey ? [] : lessonNums.sort((a,b)=>a-b),
      extraDesc,
      extraHours,
      note: document.getElementById(`ur-fb-${idx}-note`)?.value.trim() || ''
    };
    if (testKey) { lesson.testKey = testKey; lesson.testResult = testResult; }
    skills.forEach(sk => {
      const val = parseInt(document.getElementById(`ur-fb-${idx}-${sk.id}`)?.value || '', 10);
      if (!isNaN(val) && val >= 1 && val <= 10) lesson[sk.id] = val;
    });
    // 2026-08-30, לפי בקשת לביא: שם תצוגה נלכד כאן, ישירות מהטופס, ולא משוחזר
    // מאוחר יותר על ידי חיפוש חוזר בתיקי החניכים (ר' report.feedbackDetails
    // למטה) — זה מה שגרם ל"לא נמצא פירוט" גם עבור חניכים אמיתיים (לא רק שם
    // חד-פעמי): כל תלות בשחזור אחורי היא שברירית (שם/תאריך שלא תואמים בדיוק
    // יותר, חניך שהוזרק בכשל שקט וכו').
    const traineeSel = document.getElementById(`ur-fb-${idx}-trainee`);
    const traineeName = freeName || traineeSel?.options[traineeSel?.selectedIndex]?.textContent || '?';
    lessonResults.push({ traineeId, freeName, freeCourseId, lesson, idx, traineeName, testKey, testResult });
  });

  // 2026-08-30, לפי בקשת לביא: אם נבחר צ'יפ טסט, חובה לבחור תוצאה (עבר/לא עבר)
  // לפני שמירה — בלי קשר לדירוג מיומנויות, שנשאר אופציונלי גם לשיעורי טסט.
  const _missingTestResult = lessonResults.filter(r => r.testKey && !r.testResult);
  if (_missingTestResult.length) {
    const _names = _missingTestResult.map(r => {
      const sel = document.getElementById(`ur-fb-${r.idx}-trainee`);
      return sel?.options[sel?.selectedIndex]?.textContent || r.freeName || '?';
    }).join(', ');
    showToast(`⚠️ יש לבחור תוצאה (עבר/לא עבר) עבור שיעור הטסט של: ${_names}`, 'warning');
    return;
  }

  // 2026-08-24, לפי בקשת לביא: "לפחות משוב חניך אחד" נדרש רק אם המדריך היה
  // בפועל משובץ למשימת נסיעה/קורס מעשי **באותו תאריך שנבחר בטופס** (לא
  // בהכרח היום הנוכחי — דוח יכול להיות מוגש בדיעבד לתאריך קודם) — לא לכל יום
  // סתם (יום עיוני/atp/חופש וכו' לא אמור לדרוש משוב חניך).
  // 2026-08-30: לא רלוונטי במצב "הוספה לטופס קיים" — כבר יש משוב מההגשה
  // המקורית; הוספה עם 0 שורות חדשות עדיין תקינה (למשל רק עדכון שעת סיום).
  const _wasTripDay = (typeof _wasAssignedToTripTaskOnDateFresh === 'function') && await _wasAssignedToTripTaskOnDateFresh(instructor, date);
  // 2026-09-14, לפי בקשת לביא: באותה החרגה (ר' _lightExempt למעלה) — חובת
  // משוב חניך גם היא מתרפה, כי פעילות כיתתית כללית לא בהכרח נקשרת למשוב אישי
  // עם מספרי שיעור.
  // 2026-09-15, לפי בקשת לביא (#230): גם עיכוב שמכסה את כל המשמרת (_delayCoversFullShift,
  // מחושב למעלה) מתרפה מאותה חובה — תקלה תפעולית שמנעה הדרכה לגמרי היא סיבה
  // מספקת ל-0 משוב, בלי לסמן זאת כ"פעילות חלופית".
  if (_wasTripDay && !_lightExempt && !_delayCoversFullShift && !lessonResults.length && !window._urAddMode) {
    showToast('⚠️ יש להוסיף לפחות משוב חניך אחד לפני שמירת הטופס (היית משובץ לקורס מעשי בתאריך זה)', 'warning');
    const fbSection = document.getElementById('ur-feedback-blocks');
    if (fbSection) fbSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // 2026-08-19: תיקון באג — משוב חניך נשמר לפעמים עם ציונים אך בלי מספר שיעור
  // נבחר (lessonNums ריק), כי לא הייתה ולידציה שמחייבת בחירת שנתון. setTrain()
  // (התקדמות הרכבת) מסתמך אך ורק על lessonNums — כך שמשוב תקין נראה "נעלם"
  // מבחינת ההתקדמות הוויזואלית, גם שהוא כן נשמר ומופיע במונה הדיווחים.
  // 2026-10-01, לפי בקשת לביא: תיקון — משימת "כשירות מעשית/ שעות נוספות"
  // אין לה צ'יפים כלל (lessonNums ריק זה תקין לה), ולא אמורה להיחסם או
  // להיחשב עבור התקדמות. ר' isNoChipsMission למעלה לאותו היגיון.
  const _isNoChipsMission = m => (m === 'כשירות מעשית/ שעות נוספות' || m === 'שעות נוספות' || (m || '').includes('כשירות'));
  const _missingLessonNum = lessonResults.filter(r => !r.testKey && !_isNoChipsMission(r.lesson.mission) && !r.lesson.lessonNums.length);
  if (_missingLessonNum.length) {
    const _names = _missingLessonNum.map(r => {
      const block = document.querySelector(`.ur-trainee-block[data-fb-idx="${r.idx}"]`);
      const sel = document.getElementById(`ur-fb-${r.idx}-trainee`);
      return sel?.options[sel?.selectedIndex]?.textContent || r.freeName || '?';
    }).join(', ');
    showToast(`⚠️ יש לבחור מספר שיעור (שנתון) עבור: ${_names} — אחרת ההתקדמות לא תתעדכן`, 'warning');
    return;
  }

  // 2026-09-23, #252, לפי בקשת לביא: דירוג מיומנויות חובה כברירת מחדל בטופס
  // "סיכום יום" (בדיוק כמו ב"הוסף משוב" בתיק חניך), למעט שיעורי טסט — ניתן
  // לכיבוי ב-⚙️ הגדרות → מיומנויות (TraineeSystem.settings.requireSkillRating).
  const _skillRatingRequired = !(typeof TraineeSystem !== 'undefined' && TraineeSystem.settings && TraineeSystem.settings.requireSkillRating === false);
  if (_skillRatingRequired) {
    const _missingSkillRating = lessonResults.filter(r => !r.testKey && skills.some(sk => r.lesson[sk.id] == null));
    if (_missingSkillRating.length) {
      const _names = _missingSkillRating.map(r => {
        const sel = document.getElementById(`ur-fb-${r.idx}-trainee`);
        return sel?.options[sel?.selectedIndex]?.textContent || r.freeName || '?';
      }).join(', ');
      showToast(`⚠️ יש לדרג את כל המיומנויות עבור: ${_names}`, 'warning');
      return;
    }
  }

  // Attach feedback count to report before saving
  // 2026-08-30, לפי בקשת לביא: במצב "הוספה לטופס קיים" (window._urAddMode)
  // ממזגים את המשוב החדש *לתוך* הרשימה הקיימת מההגשה המקורית — לא דורסים
  // אותה. השורות הקיימות מוצגות למעלה כקריאה-בלבד (ur-existing-feedback-summary)
  // ולא חוזרות דרך lessonResults, אז אין סכנת הזרקה כפולה לתיקי החניכים.
  const _existingDetails = (window._urAddMode && Array.isArray(window._urAddMode.feedbackDetails))
    ? window._urAddMode.feedbackDetails : [];
  const _newDetails = lessonResults.map(r => {
    const sk = {};
    skills.forEach(s => { if (r.lesson[s.id] != null) sk[s.id] = r.lesson[s.id]; });
    return {
      name:       r.traineeName,
      mission:    r.lesson.mission,
      lessonNums: r.lesson.lessonNums,
      extraDesc:  r.lesson.extraDesc || '',
      note:       r.lesson.note || '',
      skills:     sk,
      testResult: r.testResult || null,
    };
  });
  report.feedbackDetails = _existingDetails.concat(_newDetails);
  report.feedbackCount = report.feedbackDetails.length;
  // שמות המיומנויות בזמן ההגשה (למקרה שיתעדכנו/יתחלפו בעתיד — הדוח יישאר קריא).
  report.skillLabels = skills.map(s => ({ id: s.id, name: s.name || s.id }));

  // Save day summary to taskReports
  const reportKey = `${date}__${instructor}__unified`;
  if (!window._taskReportsCache) window._taskReportsCache = {};
  window._taskReportsCache[reportKey] = report;
  try {
    const lsKey = 'taskReports_' + date;
    const existing = JSON.parse(localStorage.getItem(lsKey) || '{}');
    existing[reportKey] = report;
    localStorage.setItem(lsKey, JSON.stringify(existing));
  } catch(e) {}
  // Fix #105 (Part A): a unified day-report submitted while testing in demo mode
  // must never land in the real Firebase taskReports/{date} node -- the localStorage
  // write above already covers demo mode correctly, so just skip Firebase here.
  if (window._fbDb && !_isDemoMode()) {
    try {
      const safeKey = instructor.replace(/[.#$[\]/]/g,'_') + '__unified';
      await _fbSet(_fbRef(_db, `taskReports/${date}/${safeKey}`), report);
    } catch(e) { console.warn('unified report Firebase:', e); }
  }

  // Handle free-text trainees — already confirmed via _urConfirmFreeName dialog
  const _processFreeEntries = async () => {
    // Apply confirmed free entries
    lessonResults.forEach(item => {
      if (!item.freeName) return;
      const block = document.querySelector(`.ur-trainee-block[data-fb-idx="${item.idx}"]`);
      const confirmedMode = block?.dataset.confirmedFree;
      const confirmedId   = block?.dataset.confirmedTraineeId;

      if (confirmedMode === 'file' && confirmedId) {
        item.traineeId = confirmedId;
      } else if (confirmedMode === 'onetime') {
        item.traineeId = null;
      } else {
        // Not confirmed — warn and skip
        const freeEl = document.getElementById(`ur-fb-${item.idx}-free`);
        const name = freeEl?.value.trim() || item.freeName;
        showToast(`⚠️ "${name}" לא אושר — יש ללחוץ "שמור שם" לפני שמירת הטופס`, 'warning');
        item.traineeId = null;
      }
    });

    // Inject lessons for all confirmed trainees
    // 2026-09-02, לפי בקשת לביא: היה forEach שלא חיכה בכלל ל-addLessonFromExternal
    // (שהפכה ל-async כדי לתקן מרוץ-כתיבה) — הוחלף ל-for...of עם await, כדי
    // שכל הזרקה תסיים לקרוא-מזג-לכתוב לפני שהבאה מתחילה (ואם כמה שורות
    // באותו טופס עצמו נוגעות באותו חניך, גם הן לא ידרסו זו את זו).
    if (typeof TraineeSystem !== 'undefined') {
      for (const { traineeId, lesson } of lessonResults) {
        if (!traineeId || traineeId.startsWith('_free_')) continue;
        try { await TraineeSystem.addLessonFromExternal(traineeId, lesson); } catch(e) { console.warn('addLesson:', e); }
      }

      // 2026-08-30, לפי בקשת לביא: אם בוחן תיעד "עבר" בשיעור טסט — סימון
      // אוטומטי של אבן הדרך המתאימה (בלי צורך בסימון ידני נפרד אחר כך).
      // "לא עבר" לא נוגע בסטטוס הקיים — רק נשמר כניסיון מתועד (כבר קרה למעלה
      // דרך addLessonFromExternal, כל שיעור טסט נשמר בין אם עבר או נכשל).
      // #199, לפי בקשת לביא: forEach כאן קרא ל-_setMilestonePassExplicit (async,
      // כותב ל-Firebase) בלי await — בדיוק אותה משפחת-באג שתוקנה כבר ב-#178
      // ל-addLessonFromExternal. אם המשתמש סוגר/מנווט מהר (בוחן שממלא כמה
      // חניכים ברצף, בדיוק המקרה שדווח), הכתיבה יכולה להיקטע לפני שהושלמה.
      // הוחלף ל-for...of עם await, כדי שהשמירה בפועל תסתיים לפני שהטופס נחשב הושלם.
      for (const { traineeId, testKey, testResult } of lessonResults) {
        if (!traineeId || traineeId.startsWith('_free_') || !testKey || testResult !== 'pass') continue;
        try { await _setMilestonePassExplicit(traineeId, testKey, true); } catch(e) { console.warn('milestone auto-set:', e); }
      }

      // 2026-09-09, לפי בקשת לביא: אזהרת מיילסטון (לא חסימה) — אחידות מול הפאנל
      // הידני בכרטיס חניך. פעם אחת per חניך ייחודי בטופס, לא per שורה.
      if (typeof _checkMilestoneWarnings === 'function') {
        const _warnedTrainees = new Set();
        for (const { traineeId } of lessonResults) {
          if (!traineeId || traineeId.startsWith('_free_') || _warnedTrainees.has(traineeId)) continue;
          _warnedTrainees.add(traineeId);
          try { _checkMilestoneWarnings(traineeId); } catch(e) { console.warn('milestone warn check:', e); }
        }
      }

      // Now save all courses (including any temp ones that survived) to Firebase + localStorage
      if (TraineeSystem.courses && TraineeSystem.courses.length) {
        // #268: רק קורסים שנוצרו בטופס הזה (_temp) נכתבים — לא מטא-דאטה של כל הקורסים
        // מהזיכרון של המדריך (שעלול להיות ישן ולהחזיר קורס ראשי/עדיפות קודמים).
        const _newCourses = TraineeSystem.courses.filter(c => c._temp);
        // Remove _temp flag — they're now permanent
        TraineeSystem.courses.forEach(c => { delete c._temp; });
        try { localStorage.setItem('trainee_courses', JSON.stringify(TraineeSystem.courses)); } catch(e) {}
        if (window._fbDb) {
          try {
            // 2026-09-02, לפי בקשת לביא: תוקן מרוץ-כתיבה חמור נוסף (ואף גרוע יותר
            // מזה שתוקן ב-addLessonFromExternal) — השורה הזו כתבה .set() על **כל
            // עץ courses_v20** (כל הקורסים, עם כל התלמידים שלהם!) לפי המצב המקומי
            // בזיכרון של הסשן הזה, בכל שמירת "סיכום יום" — גם כשלא נוצר אף קורס
            // חדש. שני מדריכים ששולחים דוחות בקירוב זמן (אפילו לחניכים שונים
            // לגמרי!) גרמו למי ששלח אחרון למחוק בשקט את מה שהראשון כתב. זה
            // הסבר סביר יותר עוד מה-fix הקודם למקרה של עידן. המטרה האמיתית של
            // הבלוק הזה — לשמור מטא-דאטה של קורס *חדש* שנוצר בטופס עצמו — לא
            // דורשת בכלל לגעת בתלמידים (שכבר נשמרים בנפרד, ממוקד, למעלה).
            // עכשיו נשלחים רק שדות מטא-דאטה של קורס (בלי trainees) — כ-multi-path
            // update עם מפתחות שטוחים "courseId/field" (לא set() מקונן), כדי
            // שבאמת ייגע רק בשדות המטא-דאטה עצמם ולא ידרוס/ימחק את trainees.
            const _cData = {};
            _newCourses.forEach(c => {
              Object.keys(c).forEach(k => {
                if (k === 'trainees' || c[k] === undefined) return;
                _cData[`${c.id}/${k}`] = c[k];
              });
            });
            if (Object.keys(_cData).length) {
              _fbRef(_db, 'courses_v20').update(_cData);
              if (TraineeSystem._fbCourseIds) _newCourses.forEach(c => { TraineeSystem._fbCourseIds.add(c.id); TraineeSystem._fbCourseKeys && TraineeSystem._fbCourseKeys.add(c.id); });
            }
          } catch(e) { console.warn('save courses final:', e); }
        }
        // #268: הוסר TraineeSystem.persist() — השיעורים כבר נכתבו ממוקד לכל חניך
        // (addLessonFromExternal, למעלה). persist כאן כתב את כל רשימת החניכים של
        // הקורס הפעיל מהזיכרון של המדריך — מיותר, ומסוכן בטאב ישן.
        // Update course selector UI so new courses appear immediately
        try { TraineeSystem._updateCourseSelector(); } catch(e) {}
        try { TraineeSystem._renderTab_courses(); } catch(e) {}
      }
    }

    closeUnifiedReport();
    showToast(`✅ סיכום יום נשמר${lessonResults.length ? ` + ${lessonResults.length} משובי חניכים` : ''}`, 'success');
    _logAction('save_unified_report', `סיכום יום ${date}`);
  };
  await _processFreeEntries();
}

// ── Fix #98: read-only admin view of a submitted unified report ──
// 2026-08-30: הערה מעודכנת — מ-DEPLOYED 84 report.feedbackDetails שומר את
// פרטי המשוב המלאים בתוך הדוח עצמו (לא רק feedbackCount). openViewUnifiedReport
// עדיין כולל גם את מנגנון השחזור הישן (סריקת תיקי חניכים) כ-fallback לדוחות
// ישנים שהוגשו לפני התיקון, שלהם עדיין אין feedbackDetails.
// 2026-08-19: "מנהל שמור" של טפסי סיכום יום — הדרך היחידה הקודמת לגשת לטופס
// שהוגש הייתה דרך שורת "קיים" בטבלת "סיכום יום" ליום ספציפי אחד. כאן מרוכזים כל
// הטפסים בטווח התאריכים הנבחר (בורר משותף לדוחות), עם חיפוש, ופתיחה לאותה חלונית
// תצוגה קומפקטית (openViewUnifiedReport) בלי לשכפל אותה.
// 2026-09-02, לפי בקשת לביא: כלי אבחון (סימולציה בלבד — לא כותב שום דבר) לבדיקת
// שיעורים שדווחו בטופסי "סיכום יום" (taskReports) אך חסרים בתיק החניך
// (courses_v20/trainees/.../lessons) — התוצאה של מרוץ-הכתיבה שתוקן ב-#178.
// חשוב: feedbackDetails בדוח שומר רק "name" (טקסט תצוגה), לא traineeId —
// ההתאמה לחניך נעשית לפי שם מדויק בלבד. שם כפול/שונה מעט = לא ימצא/עלול
// להתאים לחניך הלא נכון, ולכן כל תוצאה מסומנת עם רמת ודאות ההתאמה.
async function _runMissingLessonScan(){
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') { showToast('רק למנהל','warning'); return; }
  showToast('⏳ סורק דוחות...', 'info');
  const {start,end,label}=_resolveReportDates();
  const allReports = await loadDateRangeTaskReports(start,end);
  const unified = Object.values(allReports).filter(v=>v&&v.type==='unified_daily'&&Array.isArray(v.feedbackDetails)&&v.feedbackDetails.length);

  // 2026-09-02 תיקון: כל 14 השורות חזרו "לא נמצא" — כי TraineeSystem מעולם לא
  // אותחל בסשן הזה (למשל אם המנהל פתח "ארכיון טפסי סיכום יום" בלי לעבור דרך
  // "ניהול חניכים" קודם) — TraineeSystem.db/coursesRef היו null, ו-courses
  // נשאר [] (ברירת המחדל). אם צריך, מאתחלים במפורש (init יוצר את חיבורי
  // Firebase; container קיים תמיד ב-DOM גם אם הטאב לא פתוח, אז זה בטוח) ואז
  // טוענים קורסים מפורשות ומחכים בפועל — לא סומכים על ה-then() הפנימי של init().
  if (typeof TraineeSystem !== 'undefined') {
    if (!TraineeSystem.db) { try { TraineeSystem.init('traineeSystemContainer'); } catch(e) { console.warn('_runMissingLessonScan init:', e); } }
    if (typeof TraineeSystem.loadCourses === 'function') {
      try { await TraineeSystem.loadCourses(); } catch(e) { console.warn('_runMissingLessonScan loadCourses:', e); }
    }
  }

  // 2026-09-14, לפי בקשת לביא: לביא מצא ברשימת "חסר" רשומה שהוא עצמו מחק
  // בכוונה מתיק חניך (הוזנה בטעות מלכתחילה) — הסריקה חזרה והציעה "לשחזר" אותה
  // בכל הרצה מחדש, בלי דרך לסמן "לא, זה בכוונה, לא לשחזר". טוענים כאן רשימת
  // החרגות שמורה מ-Firebase (settings/missingLessonIgnoreList) לפני הסיווג.
  const _ignoreList = await _loadMissingLessonIgnoreList();

  // בונים אינדקס שם→[{trainee,course}] מכל התלמידים בכל הקורסים, לזיהוי כפילויות שם
  const byName = {};
  if (typeof TraineeSystem !== 'undefined' && Array.isArray(TraineeSystem.courses)) {
    TraineeSystem.courses.forEach(c => (c.trainees||[]).forEach(t => {
      const key = (t.name||'').trim();
      if (!key) return;
      (byName[key] = byName[key] || []).push({ t, courseId: c.id });
    }));
  }
  if (!Object.keys(byName).length) {
    showToast('⚠️ לא נטענו חניכים בכלל — פתח קודם את "ניהול חניכים" בהגדרות ונסה שוב', 'warning');
  }

  const results = []; // {reportDate, instructor, traineeName, mission, lessonNums, status, note}
  unified.forEach(report => {
    report.feedbackDetails.forEach(fb => {
      if (!fb.lessonNums || !fb.lessonNums.length) return; // טסטים/כשירות — אין lessonNums, לא רלוונטי לסריקה הזו
      const matches = byName[(fb.name||'').trim()] || [];
      let status, note, targetTrainee = null, targetCourseId = null;
      if (matches.length === 0) {
        status = 'not_found'; note = 'לא נמצא חניך בשם הזה בתיקים הנוכחיים';
      } else if (matches.length > 1) {
        status = 'ambiguous'; note = `${matches.length} חניכים עם השם הזה — לא ניתן להתאים אוטומטית`;
      } else {
        targetTrainee = matches[0].t; targetCourseId = matches[0].courseId;
        const already = (targetTrainee.lessons||[]).some(l =>
          l._fromUnifiedReport && l.date === report.date && l.ins === report.instructorName && l.mission === fb.mission &&
          Array.isArray(l.lessonNums) && fb.lessonNums.every(n => l.lessonNums.includes(n))
        );
        if (already) { status = 'ok'; note = 'קיים בתיק — תקין'; }
        else { status = 'missing'; note = 'לא נמצאה רשומה תואמת בתיק — מועמד לשחזור'; }
      }
      const rowObj = {
        reportDate: report.date, instructor: report.instructorName, traineeName: fb.name,
        mission: fb.mission, lessonNums: fb.lessonNums, status, note,
        traineeId: targetTrainee ? targetTrainee.id : null, courseId: targetCourseId,
        fbFull: fb, // שדות מלאים (skills/note/extraDesc) — לשימוש שלב 2 (שחזור)
        _idx: results.length
      };
      // רשומה שסומנה בעבר כ"החרגה" — מוצגת ככזו במקום "חסר", ולא נכנסת למניין השחזור.
      if (rowObj.status === 'missing') {
        const ig = _ignoreList[_missingLessonIgnoreKey(rowObj)];
        if (ig) {
          rowObj.status = 'ignored';
          rowObj.note = 'הוחרג ע"י ' + (ig.ignoredBy || '?') + (ig.reason ? (' — ' + ig.reason) : '');
        }
      }
      results.push(rowObj);
    });
  });

  window._lastMissingLessonScan = results; // בשימוש שלב 2 (_runMissingLessonRepair)
  _showMissingLessonScanResults(results, label);
}

// ══════════════════════════════════════════════════════════════════════
// 2026-11-08, #266, לפי בקשת לביא: שחזור חניכי קורס מטופסי "סיכום יום".
// רקע: #265 — רשימת החניכים של קורס 20 נדרסה ברשימת קורס 21, ולא נמצא עותק
// תקין במטמון ולא גיבוי. המקור היחיד: report.feedbackDetails בטופסי סיכום יום
// (שם חניך בלבד, בלי מזהה — קיים מאז DEPLOYED 84). אבני דרך: 13 מזהים יתומים
// ב-settings/milestones (בלי שם) — הצעת קישור אוטומטית לפי התאמה מלאה של
// הטסטים שעבר, וניתנת לשינוי ידני. שני שלבים: תצוגה מקדימה → אישור → כתיבה.
// לפני הכתיבה נשמר גיבוי של מצב הקורס הנוכחי ב-recovery_backups/.
// ══════════════════════════════════════════════════════════════════════
function _crIdDate(id){ const n=parseInt(String(id),10); return (n>1e12&&n<4e12)? new Date(n).toLocaleDateString('he-IL') : '—'; }
function _crLessonKey(l){ return [l.date||'',l.ins||'',l.mission||'',(Array.isArray(l.lessonNums)?l.lessonNums:Object.values(l.lessonNums||{})).slice().sort((a,b)=>a-b).join('-'),l.testKey||'',l.testResult||''].join('|'); }
function _crArr(v){ return Array.isArray(v) ? v.filter(Boolean) : (v ? Object.values(v) : []); }
const _CR_TEST_SHORT = {test10:'תחזוקה', test30:'תפעול', test50:'נוסעים', testOrbus:'הסבה'}; // 2026-11-16

async function _openCourseRecovery(courseId){
  if (typeof currentRole!=='undefined' && currentRole!=='admin'){ showToast('רק למנהל','warning'); return; }
  if (typeof _isDemoMode==='function' && _isDemoMode()){ showToast('לא זמין במצב דמו','warning'); return; }
  const TS = TraineeSystem;
  if (!TS.db) { try { TS.init('traineeSystemContainer'); } catch(e) { console.warn('_openCourseRecovery init:', e); } }
  if (!TS.coursesRef || !window._fbDb) { showToast('❌ אין חיבור ל-Firebase','error'); return; }
  showToast('⏳ טוען טפסי סיכום יום ונתוני קורסים...','info');
  let coursesRaw, reportsRaw, msRaw;
  try {
    [coursesRaw, reportsRaw, msRaw] = await Promise.all([
      TS.coursesRef.once('value').then(s=>s.val()||{}),
      _fbGet(_fbRef(_db,'taskReports')).then(s=>s.val()||{}),
      window._fbDb.ref('settings/milestones').once('value').then(s=>s.val()||{})
    ]);
  } catch(e) { showToast('❌ הטעינה נכשלה: '+(e&&e.message||e),'error'); return; }
  const courses = Object.entries(coursesRaw).map(([k,c])=>({ ...c, _key:k, trainees:_crArr(c.trainees) }));
  const target = courses.find(c => c.id===courseId || c._key===courseId);
  if (!target) { showToast('הקורס לא נמצא','error'); return; }
  const existingNames = new Set(), allKeys = new Set();
  courses.forEach(c => c.trainees.forEach(t => { if (t && t.name) existingNames.add(String(t.name).trim()); if (t) allKeys.add(TS._fbKey(t.id)); }));
  const orphans = Object.entries(msRaw)
    .filter(([k]) => !allKeys.has(k))
    .map(([k,v]) => ({ key:k, passed:Object.keys(v||{}).filter(x=>v[x]===true).sort() }));
  // כפילויות: חניכים בקורס היעד שהמזהה שלהם קיים גם בקורס אחר
  const dupInfo = [];
  target.trainees.forEach(t => {
    const k = TS._fbKey(t.id);
    const other = courses.find(c => c !== target && c.trainees.some(x => TS._fbKey(x.id)===k));
    if (other) dupInfo.push({ key:k, name:t.name, otherName:other.name });
  });
  const idTs = parseInt(String(target.id).replace(/^course_/,''),10);
  const created = (idTs>1e12 && idTs<4e12) ? _localDateStr(new Date(idTs)) : '';
  const from = [target.startDate, created].filter(Boolean).sort()[0] || '';
  window._crState = { courseKey:target._key, courseName:target.name, reportsRaw, existingNames, orphans, dupInfo, from };
  _crRender();
}

function _crCompute(){
  const S = window._crState;
  const byName = {}; let scanned = 0, noDetail = 0;
  Object.entries(S.reportsRaw).forEach(([dateKey, day]) => {
    if (!day || typeof day !== 'object') return;
    Object.values(day).forEach(r => {
      if (!r || r.type !== 'unified_daily') return;
      const date = r.date || dateKey;
      if (S.from && date < S.from) return;
      scanned++;
      const det = _crArr(r.feedbackDetails);
      if (!det.length) { if ((r.feedbackCount||0) > 0) noDetail++; return; }
      det.forEach(fb => {
        const name = String(fb.name||'').trim();
        if (!name || name === '?' || S.existingNames.has(name)) return;
        const td = (typeof _testDefByMission === 'function') ? _testDefByMission(fb.mission) : null;
        const l = { date, ins:r.instructorName||'', mission:fb.mission||'קורס מעשי סיטאדיס',
          lessonNums:_crArr(fb.lessonNums).map(Number).sort((a,b)=>a-b),
          extraDesc:fb.extraDesc||'', note:fb.note||'', _fromUnifiedReport:true, _restoredFromReport:true };
        if (td) { l.testKey = td.key; if (fb.testResult) l.testResult = fb.testResult; }
        Object.entries(fb.skills||{}).forEach(([k,v]) => { if (v != null) l[k] = v; });
        Object.keys(l).forEach(k => { if (l[k]==='' || (Array.isArray(l[k]) && !l[k].length)) delete l[k]; });
        const g = byName[name] || (byName[name] = { name, lessons:[], _keys:new Set() });
        const lk = _crLessonKey(l); if (g._keys.has(lk)) return;
        g._keys.add(lk); g.lessons.push(l);
      });
    });
  });
  const cands = Object.values(byName).map(g => {
    g.lessons.sort((a,b) => (a.date||'').localeCompare(b.date||''));
    const passed = [...new Set(g.lessons.filter(l=>l.testKey && l.testResult==='pass').map(l=>l.testKey))].sort();
    let maxL = 0;
    g.lessons.forEach(l => { if (!l.testKey && /סיטאדיס|^קורס מעשי$|^קורס$/.test(l.mission||'')) (l.lessonNums||[]).forEach(n => { if (n>maxL) maxL=n; }); });
    const onlyExtra = g.lessons.every(l => /כשירות/.test(l.mission||''));
    return { name:g.name, lessons:g.lessons, passed, maxL, onlyExtra,
      first:g.lessons[0]?.date||'', last:g.lessons[g.lessons.length-1]?.date||'', checked:!onlyExtra, link:'' };
  }).sort((a,b) => a.name.localeCompare(b.name,'he'));
  // הצעת קישור לאבני דרך יתומות — רק התאמה מלאה וחד-חד-ערכית של רשימת הטסטים שעבר
  const sig = arr => arr.join(',');
  const orphBySig = {}; S.orphans.filter(o=>o.passed.length).forEach(o => (orphBySig[sig(o.passed)] = orphBySig[sig(o.passed)]||[]).push(o));
  const candBySig = {}; cands.filter(c=>c.checked && c.passed.length).forEach(c => (candBySig[sig(c.passed)] = candBySig[sig(c.passed)]||[]).push(c));
  Object.keys(candBySig).forEach(s => {
    if (candBySig[s].length===1 && (orphBySig[s]||[]).length===1) candBySig[s][0].link = orphBySig[s][0].key;
  });
  S.cands = cands; S.scanned = scanned; S.noDetail = noDetail;
}

function _crRender(){
  const S = window._crState; _crCompute();
  document.getElementById('courseRecoveryOverlay')?.remove();
  const orphOpts = sel => `<option value="">🆕 מזהה חדש — אבני דרך לפי הטסטים בטפסים</option>` +
    S.orphans.map(o => `<option value="${_esc(o.key)}" ${o.key===sel?'selected':''}>🔗 נוצר ${_crIdDate(o.key)} · ${o.passed.length ? 'עבר: '+o.passed.map(k=>_CR_TEST_SHORT[k]||k).join(', ') : 'ללא טסטים'}</option>`).join('');
  const rows = S.cands.length ? S.cands.map((c,i) => `
    <tr style="border-bottom:1px solid #f0f2f7;${c.checked?'':'opacity:.55;'}" data-cr-row="${i}">
      <td style="padding:6px 8px;text-align:center;"><input type="checkbox" data-cr-check="${i}" ${c.checked?'checked':''} onchange="window._crState.cands[${i}].checked=this.checked;this.closest('tr').style.opacity=this.checked?'1':'.55';_crUpdateSummary()" style="width:16px;height:16px;"></td>
      <td style="padding:6px 8px;font-weight:bold;">${_esc(c.name)}${c.onlyExtra?' <span style="font-size:10.5px;color:#a0522d;font-weight:400;">(רק כשירות/שעות נוספות — ייתכן נהג חיצוני)</span>':''}</td>
      <td style="padding:6px 8px;text-align:center;">${c.lessons.length}</td>
      <td style="padding:6px 8px;text-align:center;">${c.maxL||'—'}</td>
      <td style="padding:6px 8px;font-size:11.5px;white-space:nowrap;">${c.first}${c.last&&c.last!==c.first?' ← '+c.last:''}</td>
      <td style="padding:6px 8px;font-size:11.5px;">${c.passed.length ? c.passed.map(k=>_CR_TEST_SHORT[k]||k).join(', ') : '—'}</td>
      <td style="padding:6px 8px;"><select data-cr-link="${i}" onchange="window._crState.cands[${i}].link=this.value" style="width:auto !important;max-width:260px;font-size:11.5px;padding:3px;">${orphOpts(c.link)}</select></td>
    </tr>`).join('')
    : `<tr><td colspan="7" style="text-align:center;padding:24px;color:#888;">לא נמצאו בטפסים שמות שאינם קיימים כבר באחד הקורסים</td></tr>`;
  const ov = document.createElement('div');
  ov.id = 'courseRecoveryOverlay'; ov.className = 'log-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9900;display:flex;align-items:center;justify-content:center;';
  ov.innerHTML = `
    <div style="background:white;border-radius:16px;width:min(1000px,96vw);max-height:88vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">🛟 שחזור חניכים מטופסי סיכום יום — ${_esc(S.courseName)}</h3>
        <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
      </div>
      <div style="padding:10px 20px;font-size:12.5px;line-height:1.7;border-bottom:1px solid #eef2f8;background:#fafbfe;">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span>טפסים מתאריך:</span>
          <input type="date" id="cr-from" value="${_esc(S.from)}" style="width:auto !important;padding:3px 6px;font-size:12px;">
          <button onclick="window._crState.from=document.getElementById('cr-from').value;_crRender()" style="width:auto !important;padding:4px 10px;font-size:11.5px;border:1px solid #ccd;border-radius:6px;background:white;cursor:pointer;">רענן</button>
          <span style="color:#666;">· נסרקו ${S.scanned} טפסים · נמצאו ${S.cands.length} שמות שאינם קיימים באף קורס</span>
        </div>
        ${S.noDetail ? `<div style="color:#b9770e;">⚠️ ${S.noDetail} טפסים בטווח הוגשו לפני שהמערכת שמרה פירוט משוב — השיעורים מהם לא ניתנים לשחזור.</div>` : ''}
        ${S.dupInfo.length ? `<div style="color:#1a5276;">ℹ️ ${S.dupInfo.length} חניכים שמופיעים כרגע בקורס הזה הם כפילות של "${_esc(S.dupInfo[0].otherName)}" — יוסרו מכאן בלבד (נשארים בקורס המקורי; שיעורים שנרשמו רק בעותק הזה יועברו אליו).</div>` : ''}
        <div style="color:#666;">לא ישוחזרו: משובים שהוזנו ישירות בתיק החניך (לא דרך סיכום יום), שעות של כשירות/שעות נוספות, וסטטוס הסרה/סיום. לפני הכתיבה נשמר גיבוי של מצב הקורס הנוכחי.</div>
      </div>
      <div style="overflow-y:auto;flex:1;padding:0 20px 10px;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <thead><tr style="background:#f8faff;position:sticky;top:0;">
            <th style="padding:7px 8px;font-size:11px;color:#888;">שחזר</th>
            <th style="padding:7px 8px;text-align:right;font-size:11px;color:#888;">שם</th>
            <th style="padding:7px 8px;font-size:11px;color:#888;">רשומות</th>
            <th style="padding:7px 8px;font-size:11px;color:#888;">שיעור אחרון</th>
            <th style="padding:7px 8px;text-align:right;font-size:11px;color:#888;">טווח תאריכים</th>
            <th style="padding:7px 8px;text-align:right;font-size:11px;color:#888;">טסטים שעבר</th>
            <th style="padding:7px 8px;text-align:right;font-size:11px;color:#888;">אבני דרך</th>
          </tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="padding:12px 20px;border-top:2px solid #eef2f8;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
        <span id="cr-summary" style="font-size:12.5px;color:#444;"></span>
        <button id="cr-go" onclick="_crRestore()" style="width:auto !important;padding:8px 18px;background:#27ae60;color:white;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:bold;">✅ שחזר לקורס</button>
      </div>
    </div>`;
  document.body.appendChild(ov);
  _crUpdateSummary();
}

function _crUpdateSummary(){
  const S = window._crState; const el = document.getElementById('cr-summary'); if (!el) return;
  const sel = S.cands.filter(c => c.checked);
  el.textContent = `ישוחזרו ${sel.length} חניכים עם ${sel.reduce((s,c)=>s+c.lessons.length,0)} רשומות` + (S.dupInfo.length ? ` · יוסרו ${S.dupInfo.length} כפילויות` : '');
}

async function _crRestore(){
  const S = window._crState, TS = TraineeSystem;
  const sel = S.cands.filter(c => c.checked);
  if (!sel.length && !S.dupInfo.length) { showToast('לא נבחר אף חניך','warning'); return; }
  const used = {};
  for (const c of sel) { if (!c.link) continue; if (used[c.link]) { showToast(`⚠️ אותן אבני דרך שויכו גם ל-${used[c.link]} וגם ל-${c.name}`,'warning'); return; } used[c.link] = c.name; }
  if (!confirm(`לשחזר ${sel.length} חניכים לקורס "${S.courseName}"${S.dupInfo.length ? ` ולהסיר ממנו ${S.dupInfo.length} כפילויות` : ''}?\nלפני הכתיבה יישמר גיבוי של מצב הקורס הנוכחי.`)) return;
  const btn = document.getElementById('cr-go'); if (btn) { btn.disabled = true; btn.textContent = '⏳ משחזר...'; }
  try {
    const coursesRaw = (await TS.coursesRef.once('value')).val() || {};
    const fresh = (coursesRaw[S.courseKey] && coursesRaw[S.courseKey].trainees) || {};
    // 1. גיבוי — אם נכשל, לא ממשיכים
    await TS.db.ref('recovery_backups/' + S.courseKey + '_' + Date.now()).set({ courseKey:S.courseKey, courseName:S.courseName, savedAt:Date.now(), trainees:fresh });
    // 2. כפילויות: הסרה מקורס היעד בלבד + העברת שיעורים שקיימים רק בעותק הזה
    const updates = {}; let moved = 0;
    for (const [k, t] of Object.entries(fresh)) {
      const otherKey = Object.keys(coursesRaw).find(ck => ck !== S.courseKey && coursesRaw[ck] && coursesRaw[ck].trainees && coursesRaw[ck].trainees[k]);
      if (!otherKey) continue; // חניך ייחודי לקורס הזה — לא נוגעים
      const lRef = TS.coursesRef.child(otherKey).child('trainees').child(k).child('lessons');
      const otherLessons = _crArr((await lRef.once('value')).val());
      const have = new Set(otherLessons.map(_crLessonKey));
      const extra = _crArr(t && t.lessons).filter(l => !have.has(_crLessonKey(l)));
      if (extra.length) { await lRef.set(otherLessons.concat(extra)); moved += extra.length; }
      updates[k] = null;
    }
    // 3. החניכים המשוחזרים
    const msUpd = {};
    sel.forEach((c, i) => {
      const id = c.link || (Date.now() + i) + '_' + Math.random().toString(36).slice(2,8);
      const key = TS._fbKey(id);
      updates[key] = { id, name:c.name, lessons:c.lessons, _restoredAt:Date.now() };
      c.passed.forEach(tk => { msUpd[key + '/' + tk] = true; });
    });
    await TS.coursesRef.child(S.courseKey).child('trainees').update(updates);
    if (Object.keys(msUpd).length) await window._fbDb.ref('settings/milestones').update(msUpd);
    // 4. רענון
    try { await TS.loadCourses(); } catch(e) {}
    const cur = TS.courses.find(c => c.id === TS.currentCourseId);
    if (cur) TS.trainees = cur.trainees || [];
    try { TS.renderList(); } catch(e) {}
    try { if (typeof _loadMilestonePassMap === 'function') await _loadMilestonePassMap(); } catch(e) {}
    window._traineeSummaryCache = null;
    try { _renderTraineeSummaryPanel(); } catch(e) {}
    try { TS._renderTab_courses(); } catch(e) {}
    document.getElementById('courseRecoveryOverlay')?.remove();
    showToast(`✅ שוחזרו ${sel.length} חניכים${S.dupInfo.length ? ` · הוסרו ${S.dupInfo.length} כפילויות` : ''}${moved ? ` · ${moved} שיעורים הועברו לקורס המקורי` : ''}`, 'success');
  } catch(e) {
    console.error('_crRestore:', e);
    showToast('❌ השחזור נכשל: ' + (e && e.message || e) + ' — אם חלק נכתב, הגיבוי נשמר ב-recovery_backups', 'error');
    if (btn) { btn.disabled = false; btn.textContent = '✅ שחזר לקורס'; }
  }
}

// 2026-09-14, לפי בקשת לביא: מפתח יציב לרשומה בודדת ברשימת "שיעורים חסרים" —
// תאריך+מדריך+חניך+משימה+מספרי שיעור — כדי שהחרגה שנשמרה תזוהה שוב בסריקות
// עתידיות, גם אם סדר הרשומות משתנה. עובר דרך _msgKey לתקינות כמפתח Firebase.
function _missingLessonIgnoreKey(r) {
  const raw = [r.reportDate, r.instructor, r.traineeName, r.mission, (r.lessonNums||[]).slice().sort((a,b)=>a-b).join('-')].join('__');
  return _msgKey(raw);
}

async function _loadMissingLessonIgnoreList() {
  try {
    if (typeof _db === 'undefined' || !_db) return {};
    const snap = await _fbGet(_fbRef(_db, 'settings/missingLessonIgnoreList'));
    return snap.exists() ? (snap.val() || {}) : {};
  } catch(e) { console.warn('_loadMissingLessonIgnoreList:', e); return {}; }
}

// מסמן רשומה בודדת (שכבר סווגה "חסר") כ"הוחרג" — לא צריך לשחזר, זו הייתה טעות
// מקורית שנמחקה ביודעין. נשמר קבוע ב-Firebase כדי שסריקות עתידיות יזהו את זה
// אוטומטית, ומוציא אותה מהמניין/מכפתור "שחזר X" באותה הרצה.
async function _markMissingLessonIgnored(idx) {
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') { showToast('רק למנהל','warning'); return; }
  const results = window._missingLessonScanAll || [];
  const r = results[idx];
  if (!r || r.status !== 'missing') return;
  const reason = (prompt('סיבה (אופציונלי) — למשל "הוזן בטעות, נמחק ביודעין":', '') || '').trim();
  const key = _missingLessonIgnoreKey(r);
  try {
    if (typeof _db !== 'undefined' && _db) {
      await _fbSet(_fbRef(_db, `settings/missingLessonIgnoreList/${key}`), {
        reportDate: r.reportDate, instructor: r.instructor, traineeName: r.traineeName,
        mission: r.mission, lessonNums: r.lessonNums || [],
        reason, ignoredBy: (typeof currentUserName !== 'undefined' && currentUserName) || '', ignoredAt: Date.now()
      });
    }
  } catch(e) { console.warn('_markMissingLessonIgnored:', e); showToast('שגיאה בשמירת ההחרגה', 'error'); return; }
  r.status = 'ignored';
  r.note = 'הוחרג ע"י ' + ((typeof currentUserName !== 'undefined' && currentUserName) || '') + (reason ? (' — ' + reason) : '');
  showToast('✅ סומן כלא-רלוונטי — לא ייחשב "חסר" יותר, גם בסריקות עתידיות', 'success');
  _refreshMissingLessonScanView();
}

// ביטול החרגה קודמת — חוזר להיחשב "חסר" (למשל אם סומן בטעות).
async function _unmarkMissingLessonIgnored(idx) {
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') { showToast('רק למנהל','warning'); return; }
  const results = window._missingLessonScanAll || [];
  const r = results[idx];
  if (!r || r.status !== 'ignored') return;
  const key = _missingLessonIgnoreKey(r);
  try {
    if (typeof _db !== 'undefined' && _db) await _fbSet(_fbRef(_db, `settings/missingLessonIgnoreList/${key}`), null);
  } catch(e) { console.warn('_unmarkMissingLessonIgnored:', e); showToast('שגיאה בביטול ההחרגה', 'error'); return; }
  r.status = 'missing';
  r.note = 'לא נמצאה רשומה תואמת בתיק — מועמד לשחזור';
  showToast('בוטלה ההחרגה — חוזר להיחשב "חסר"', 'info');
  _refreshMissingLessonScanView();
}

// רענון תצוגת הטבלה+התגיות+כפתור השחזור אחרי שינוי סטטוס של רשומה בודדת —
// בלי להריץ מחדש את כל הסריקה האסינכרונית.
function _refreshMissingLessonScanView() {
  const showAll = document.getElementById('missingLessonScanShowAll')?.checked || false;
  _toggleMissingLessonScanShowAll(showAll);
  const results = window._missingLessonScanAll || [];
  const counts = { ok:0, missing:0, ambiguous:0, not_found:0, ignored:0 };
  results.forEach(r => counts[r.status]++);
  const badges = document.getElementById('missingLessonScanBadges');
  if (badges) badges.innerHTML = _missingLessonScanBadgesHtml(counts);
  const repairWrap = document.getElementById('missingLessonScanRepairBtnWrap');
  if (repairWrap) repairWrap.innerHTML = (counts.missing) ? `<button onclick="_runMissingLessonRepair()" style="width:auto !important;padding:6px 14px;background:#27ae60;color:white;border:none;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:bold;">🔧 שחזר ${counts.missing} רשומות חסרות</button>` : '';
}

function _missingLessonScanBadgesHtml(counts) {
  return `<span style="background:#fdecea;color:#c0392b;border:1px solid #f5b7b1;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.missing}</b> חסרים — מועמדים לשחזור</span>
    <span style="background:#fff8ee;color:#b9770e;border:1px solid #f5d9a8;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.ambiguous}</b> שם כפול</span>
    <span style="background:#f4f4f4;color:#777;border:1px solid #ddd;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.not_found}</b> לא נמצא</span>
    <span style="background:#eafaf1;color:#1e8449;border:1px solid #a9dfbf;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.ok}</b> תקינים</span>
    <span style="background:#eef2f7;color:#5d6d7e;border:1px solid #cfd8e3;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.ignored}</b> 🚫 הוחרגו (לא לשחזר)</span>`;
}

// שורת טבלה יחידה — פונקציה משותפת ל-_showMissingLessonScanResults וגם
// ל-_toggleMissingLessonScanShowAll, כדי שעמודת ה"פעולה" לא תיכתב פעמיים בנפרד
// (ותסתכן באי-התאמה בין השניים).
function _missingLessonScanRowHtml(r) {
  const styleFor = { ok:'#eafaf1;color:#1e8449;border-color:#a9dfbf', missing:'#fdecea;color:#c0392b;border-color:#f5b7b1',
    ambiguous:'#fff8ee;color:#b9770e;border-color:#f5d9a8', not_found:'#f4f4f4;color:#777;border-color:#ddd',
    ignored:'#eef2f7;color:#5d6d7e;border-color:#cfd8e3' };
  const labelFor = { ok:'✅ תקין', missing:'❌ חסר בתיק', ambiguous:'⚠️ שם כפול', not_found:'❓ לא נמצא', ignored:'🚫 הוחרג' };
  const st = styleFor[r.status];
  let actionHtml = '';
  if (r.status === 'missing') actionHtml = `<button onclick="_markMissingLessonIgnored(${r._idx})" style="width:auto !important;padding:3px 9px;background:white;color:#777;border:1px solid #ccc;border-radius:6px;cursor:pointer;font-size:10.5px;">🚫 לא לשחזר</button>`;
  else if (r.status === 'ignored') actionHtml = `<button onclick="_unmarkMissingLessonIgnored(${r._idx})" style="width:auto !important;padding:3px 9px;background:white;color:#2980b9;border:1px solid #aac7e0;border-radius:6px;cursor:pointer;font-size:10.5px;">↩️ בטל החרגה</button>`;
  return `<tr style="border-bottom:1px solid #f0f0f0;">
    <td style="padding:7px 10px;font-size:12px;color:#888;white-space:nowrap;">${_esc(r.reportDate)}</td>
    <td style="padding:7px 10px;font-size:12.5px;font-weight:bold;">${_esc(r.traineeName)}</td>
    <td style="padding:7px 10px;font-size:12px;">${_esc(r.instructor)}</td>
    <td style="padding:7px 10px;font-size:12px;">${_esc(r.mission)}</td>
    <td style="padding:7px 10px;font-size:12px;text-align:center;">${(r.lessonNums||[]).join(',')}</td>
    <td style="padding:7px 10px;"><span style="background:${st};border:1px solid;border-radius:12px;padding:2px 10px;font-size:11px;font-weight:bold;">${labelFor[r.status]}</span></td>
    <td style="padding:7px 10px;font-size:11px;color:#888;">${_esc(r.note)}</td>
    <td style="padding:7px 10px;text-align:center;">${actionHtml}</td>
  </tr>`;
}

function _showMissingLessonScanResults(results, label){
  document.getElementById('missingLessonScanOverlay')?.remove();
  const counts = { ok:0, missing:0, ambiguous:0, not_found:0, ignored:0 };
  results.forEach(r => counts[r.status]++);
  window._missingLessonScanAll = results; // לשימוש הטוגל "הצג הכול" (ר' _toggleMissingLessonScanShowAll)

  const buildRows = (showAll) => {
    const rows = showAll ? results : results.filter(r => r.status !== 'ok' && r.status !== 'ignored');
    return rows.length ? rows.map(_missingLessonScanRowHtml).join('')
      : `<tr><td colspan="8" style="text-align:center;padding:24px;color:#27ae60;font-weight:bold;">✅ לא נמצאו פערים — כל השיעורים המדווחים קיימים בתיקי החניכים</td></tr>`;
  };

  const isAdmin = (typeof currentRole === 'undefined' || currentRole === 'admin');
  const repairBtnHtml = (isAdmin && counts.missing) ? `<button onclick="_runMissingLessonRepair()" style="width:auto !important;padding:6px 14px;background:#27ae60;color:white;border:none;border-radius:8px;cursor:pointer;font-size:12.5px;font-weight:bold;">🔧 שחזר ${counts.missing} רשומות חסרות</button>` : '';

  const overlay=document.createElement('div');
  overlay.id='missingLessonScanOverlay';
  overlay.className='log-overlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9900;display:flex;align-items:center;justify-content:center;';
  overlay.innerHTML=`
    <div style="background:white;border-radius:16px;width:min(960px,96vw);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">🔍 סריקת שיעורים חסרים בתיקי חניכים <span style="font-size:11px;font-weight:400;color:#888;">— ${_esc(label)}</span></h3>
        <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
      </div>
      <div style="padding:12px 20px;display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:space-between;border-bottom:1px solid #eef2f8;">
        <div id="missingLessonScanBadges" style="display:flex;gap:10px;flex-wrap:wrap;">${_missingLessonScanBadgesHtml(counts)}</div>
        <div id="missingLessonScanRepairBtnWrap">${repairBtnHtml}</div>
      </div>
      <div style="padding:8px 20px 0;">
        <label style="font-size:11.5px;color:#888;display:flex;align-items:center;gap:5px;cursor:pointer;width:fit-content;">
          <input type="checkbox" id="missingLessonScanShowAll" onchange="_toggleMissingLessonScanShowAll(this.checked)">
          הצג גם רשומות תקינות/הוחרגו (לבדיקת-אמינות של הסריקה עצמה)
        </label>
      </div>
      <div style="overflow-y:auto;flex:1;padding:0 20px 16px;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="background:#f8faff;position:sticky;top:0;">
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">תאריך דוח</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">חניך</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">מדריך</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">משימה</th>
            <th style="padding:7px 10px;text-align:center;font-size:11px;color:#888;">שיעורים</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">סטטוס</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">הערה</th>
            <th style="padding:7px 10px;text-align:center;font-size:11px;color:#888;">פעולה</th>
          </tr></thead>
          <tbody id="missingLessonScanTbody">${buildRows(false)}</tbody>
        </table>
      </div>
      <div style="padding:10px 20px;font-size:11px;color:#aaa;text-align:center;border-top:1px solid #eef2f8;">שלב 1 (סימולציה) הריץ בלי לכתוב כלום. לחיצה על "שחזר" בשלב 2 היא הפעולה שבאמת כותבת לחניכים המסומנים "חסר" בלבד. "🚫 לא לשחזר" נשמר קבוע ולא יוצע שוב בסריקות עתידיות.</div>
    </div>`;
  document.body.appendChild(overlay);
}

function _toggleMissingLessonScanShowAll(showAll){
  const tbody = document.getElementById('missingLessonScanTbody');
  const results = window._missingLessonScanAll || [];
  if (!tbody) return;
  const rows = showAll ? results : results.filter(r => r.status !== 'ok' && r.status !== 'ignored');
  tbody.innerHTML = rows.length ? rows.map(_missingLessonScanRowHtml).join('')
    : `<tr><td colspan="8" style="text-align:center;padding:24px;color:#27ae60;font-weight:bold;">✅ לא נמצאו פערים — כל השיעורים המדווחים קיימים בתיקי החניכים</td></tr>`;
}

// 2026-09-02, לפי בקשת לביא: שלב 2 — שחזור בפועל של רשומות "חסר" שנמצאו בשלב 1.
// כותב רק לחניכים המסומנים "missing" (לא נוגע ב-ok/ambiguous/not_found), דרך
// addLessonFromExternal המתוקנת (כתיבה ממוקדת+קריאה טרייה, בטוחה ממרוץ-כתיבה).
// לפני כל הזרקה — בדיקת-ביטחון נוספת שהרשומה עדיין באמת חסרה (מונעת הכפלה אם
// לוחצים "שחזר" פעמיים, או אם משהו כבר תוקן בינתיים).
async function _runMissingLessonRepair(){
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') { showToast('רק למנהל','warning'); return; }
  const scan = window._lastMissingLessonScan || [];
  const toRepair = scan.filter(r => r.status === 'missing');
  if (!toRepair.length) { showToast('אין מה לשחזר','info'); return; }
  if (!confirm(`לשחזר ${toRepair.length} רשומות שיעור חסרות בתיקי חניכים?\n\nהפעולה רק מוסיפה רשומות שנקבע שהן חסרות — לא דורסת/מוחקת שום דבר קיים. לא ניתן לבטל אוטומטית אחרי ביצוע (אפשר למחוק ידנית מתיק החניך אם צריך).`)) return;

  showToast('⏳ משחזר...', 'info');
  let success = 0, skippedAlready = 0, failed = 0;
  for (const r of toRepair) {
    try {
      // בדיקה טרייה — אולי כבר תוקן (למשל שחזור קודם, או דיווח חדש שנכנס)
      const t = TraineeSystem.trainees.find(x => String(x.id) === String(r.traineeId))
        || (TraineeSystem.courses || []).flatMap(c => c.trainees || []).find(x => String(x.id) === String(r.traineeId));
      const already = t && (t.lessons||[]).some(l =>
        l._fromUnifiedReport && l.date === r.reportDate && l.ins === r.instructor && l.mission === r.mission &&
        Array.isArray(l.lessonNums) && r.lessonNums.every(n => l.lessonNums.includes(n))
      );
      if (already) { skippedAlready++; continue; }

      const fb = r.fbFull || {};
      await TraineeSystem.addLessonFromExternal(r.traineeId, {
        date: r.reportDate, instructor: r.instructor, mission: r.mission,
        lessonNums: r.lessonNums, extraDesc: fb.extraDesc || '', note: fb.note || '',
        ...(fb.skills || {})
      });
      success++;
    } catch(e) { console.warn('missing lesson repair failed for', r, e); failed++; }
  }

  const msg = `✅ שוחזרו ${success} רשומות` + (skippedAlready ? ` • ${skippedAlready} כבר היו תקינות` : '') + (failed ? ` • ❌ ${failed} נכשלו` : '');
  showToast(msg, failed ? 'warning' : 'success');
  try { _logAction('missing_lesson_repair', `שחזור שיעורים חסרים: ${success} שוחזרו, ${skippedAlready} כבר תקינים, ${failed} נכשלו`); } catch(e) {}

  document.getElementById('missingLessonScanOverlay')?.remove();
  // מריצים סריקה טרייה כדי להראות את המצב אחרי השחזור
  _runMissingLessonScan();
}

// 2026-09-14, לפי בקשת לביא (המשך #199/#216): שלב 1 (סימולציה בלבד) של סריקה
// לשחזור testResult חסר ברשומות טסט בתיק החניך. השורש (#199): לפני APP_VERSION
// ═══════════════════════════════════════════════════════════
// FEATURE: "כל ההערות" — מסך מרוכז לצפייה בהערות שיעור (l.note) מכמה חניכים
// במקביל. 2026-09-16, לפי בקשת לביא (#244), אחרי דיון מלא ואישור. שתי נקודות
// כניסה: (1) כפתור "📝 כל ההערות" בדשבורד ניהול חניכים — ללא סינון מראש.
// (2) checkbox על כרטיסי חניך בטאב "תיקים" + כפתור "הצג הערות מרוכז" —
// מסונן מראש לחניכים המסומנים. ברירת מחדל: כל ההערות של החניכים הנבחרים,
// מכל השלבים ומכל התאריכים (לא רק השלב הנוכחי — הוחלט במפורש בדיון), ממוין
// חדש→ישן. מקור יחיד: l.note (הערת שיעור בודד מ"סיכום יום") — לא ההערה
// הכללית על המשמרת (report.notes), שאינה קשורה לחניך/שיעור ספציפי.
// ═══════════════════════════════════════════════════════════

// אותה לולאת-סריקה בדיוק כמו _runMissingTestResultScan (courses→trainees→
// lessons) — קריטריון שונה (l.note קיים) במקום testResult חסר.
function _collectAllTraineeNotes() {
  const rows = [];
  if (typeof TraineeSystem === 'undefined' || !Array.isArray(TraineeSystem.courses)) return rows;
  TraineeSystem.courses.forEach(course => {
    (course.trainees || []).forEach(t => {
      (t.lessons || []).forEach(l => {
        const noteVal = (l.notes || l.note || '').trim();
        if (!noteVal) return;
        rows.push({
          date: l.date || '',
          traineeId: t.id,
          traineeName: t.name || '',
          mission: l.mission || '',
          lessonNums: Array.isArray(l.lessonNums) ? l.lessonNums : [],
          note: noteVal,
          score: (typeof _lessonScoreAvg === 'function') ? _lessonScoreAvg(l) : null,
          instructor: l.ins || ''
        });
      });
    });
  });
  rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return rows;
}

// preSelectedTraineeIds: מערך מזהים (נקודת כניסה 2) או undefined/null (נקודת
// כניסה 1 — ללא סינון, "הכל").
function openAllNotesView(preSelectedTraineeIds) {
  document.getElementById('allNotesOverlay')?.remove();
  window._allNotesActiveTraineeIds = new Set((preSelectedTraineeIds || []).map(String));
  window._allNotesData = _collectAllTraineeNotes();

  const overlay = document.createElement('div');
  overlay.id = 'allNotesOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9500;display:flex;align-items:center;justify-content:center;';
  overlay.innerHTML = `
    <div style="background:#eef1f5;border-radius:14px;width:min(96vw,1100px);max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,.3);direction:rtl;">
      <div style="background:#1b2733;padding:16px 22px;display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">
        <div style="display:flex;align-items:center;gap:10px;">
          <span style="font-size:17px;">📝</span>
          <span style="font-size:16px;font-weight:700;color:#fff;">כל ההערות</span>
          <span style="font-size:11px;color:#8fa0b3;">— תצוגה מרוכזת מכל תיקי החניכים</span>
        </div>
        <button onclick="document.getElementById('allNotesOverlay').remove()" style="width:auto;background:transparent;border:1px solid #3c4a5a;color:#c7d0da;border-radius:8px;padding:6px 12px;font-size:12px;cursor:pointer;">✕ סגור</button>
      </div>
      <div style="padding:18px 22px;display:flex;flex-direction:column;gap:12px;overflow-y:auto;flex:1;min-height:0;">
        <div style="background:#fff;border-radius:10px;padding:14px 16px;box-shadow:0 1px 4px rgba(0,0,0,.06);display:flex;flex-direction:column;gap:10px;flex-shrink:0;">
          <input type="text" id="allNotesSearch" placeholder="חיפוש בטקסט ההערה או בשם חניך..." oninput="_renderAllNotesTable()" style="width:100%;padding:9px 12px;border:1.5px solid #e3e7ee;border-radius:8px;font-size:13px;font-family:inherit;box-sizing:border-box;">
          <div id="allNotesTraineeChips" style="display:flex;gap:6px;flex-wrap:wrap;max-height:60px;overflow-y:auto;padding-left:2px;"></div>
          <div style="display:flex;gap:8px;flex-wrap:nowrap;align-items:center;overflow-x:auto;">
            <select id="allNotesCourseFilter" onchange="_renderAllNotesTable()" style="width:auto;flex:0 0 auto;margin:0;padding:5px 8px;border:1.5px solid #e3e7ee;border-radius:7px;font-size:11px;font-family:inherit;">
              <option value="">כל הקורסים/שלבים</option>
              <option value="קורס מעשי סיטאדיס">קורס מעשי סיטאדיס</option>
              <option value="קורס מעשי אורבוס">קורס מעשי אורבוס</option>
              <option value="חניכה">חניכה</option>
            </select>
            <input type="date" id="allNotesDateFrom" onchange="_renderAllNotesTable()" style="width:auto;flex:0 0 130px;margin:0;padding:5px 8px;border:1.5px solid #e3e7ee;border-radius:7px;font-size:11px;font-family:inherit;">
            <span style="font-size:11px;color:#8a94a3;flex:0 0 auto;">עד</span>
            <input type="date" id="allNotesDateTo" onchange="_renderAllNotesTable()" style="width:auto;flex:0 0 130px;margin:0;padding:5px 8px;border:1.5px solid #e3e7ee;border-radius:7px;font-size:11px;font-family:inherit;">
            <button onclick="_clearAllNotesFilters()" style="width:auto;flex:0 0 auto;margin:0;padding:5px 10px;background:#f4f6f9;border:1px solid #e3e7ee;border-radius:7px;font-size:11px;cursor:pointer;color:#6b7685;white-space:nowrap;">נקה סינון</button>
          </div>
        </div>
        <div id="allNotesSummary" style="display:flex;align-items:center;justify-content:space-between;"></div>
        <div style="background:#fff;border-radius:10px;box-shadow:0 1px 4px rgba(0,0,0,.06);overflow:hidden;flex:1;display:flex;flex-direction:column;">
          <div style="display:grid;grid-template-columns:95px 140px 160px 70px 1fr 70px;background:#1b2733;padding:10px 16px;font-size:11px;font-weight:700;color:#c7d0da;">
            <div>תאריך</div><div>חניך</div><div>קורס/שלב</div><div>שיעור</div><div>הערה</div><div>ציון</div>
          </div>
          <div id="allNotesTableBody" style="overflow-y:auto;flex:1;"></div>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

  _buildAllNotesTraineeChips();
  _renderAllNotesTable();
}

function _buildAllNotesTraineeChips() {
  const wrap = document.getElementById('allNotesTraineeChips');
  if (!wrap) return;
  const seen = new Set();
  const allTrainees = [];
  (TraineeSystem.courses || []).forEach(c => (c.trainees || []).forEach(t => {
    if (seen.has(String(t.id))) return;
    seen.add(String(t.id));
    allTrainees.push(t);
  }));
  allTrainees.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'he'));
  const active = window._allNotesActiveTraineeIds || new Set();
  wrap.innerHTML = allTrainees.map(t => {
    const isActive = active.has(String(t.id));
    return `<button type="button" onclick='_toggleAllNotesTrainee(${JSON.stringify(String(t.id))})'
      style="width:auto;margin:0;padding:5px 12px;border-radius:14px;font-size:11px;cursor:pointer;font-weight:${isActive ? '700' : '400'};border:1.5px solid ${isActive ? '#2980b9' : '#e3e7ee'};background:${isActive ? '#2980b9' : '#fff'};color:${isActive ? '#fff' : '#4a5568'};">${_esc(t.name)}</button>`;
  }).join('') || '<span style="font-size:12px;color:#aaa;">אין חניכים</span>';
}

function _toggleAllNotesTrainee(id) {
  const set = window._allNotesActiveTraineeIds || (window._allNotesActiveTraineeIds = new Set());
  const key = String(id);
  if (set.has(key)) set.delete(key); else set.add(key);
  _buildAllNotesTraineeChips();
  _renderAllNotesTable();
}

function _clearAllNotesFilters() {
  window._allNotesActiveTraineeIds = new Set();
  const s = document.getElementById('allNotesSearch'); if (s) s.value = '';
  const c = document.getElementById('allNotesCourseFilter'); if (c) c.value = '';
  const df = document.getElementById('allNotesDateFrom'); if (df) df.value = '';
  const dt = document.getElementById('allNotesDateTo'); if (dt) dt.value = '';
  _buildAllNotesTraineeChips();
  _renderAllNotesTable();
}

function _renderAllNotesTable() {
  const body = document.getElementById('allNotesTableBody');
  if (!body) return;
  const q = (document.getElementById('allNotesSearch')?.value || '').trim().toLowerCase();
  const courseFilter = document.getElementById('allNotesCourseFilter')?.value || '';
  const dFrom = document.getElementById('allNotesDateFrom')?.value || '';
  const dTo = document.getElementById('allNotesDateTo')?.value || '';
  const activeIds = window._allNotesActiveTraineeIds || new Set();

  // 2026-09-16, #244, לפי אישור מפורש של לביא: ברירת המחדל היא כל השלבים/
  // התאריכים של החניכים הנבחרים — לא רק השלב הנוכחי. courseFilter/dFrom/dTo
  // הם סינון נוסף ואופציונלי בלבד, לא ברירת מחדל מצמצמת.
  let rows = (window._allNotesData || []).filter(r => {
    if (activeIds.size && !activeIds.has(String(r.traineeId))) return false;
    if (courseFilter && r.mission !== courseFilter) return false;
    if (dFrom && r.date < dFrom) return false;
    if (dTo && r.date > dTo) return false;
    if (q && !(r.note.toLowerCase().includes(q) || (r.traineeName || '').toLowerCase().includes(q))) return false;
    return true;
  });

  // 2026-09-23, לפי בקשת לביא: כשנבחרו כמה חניכים (>1), ההערות מקובצות
  // במרוכז לפי חניך (לפי סדר הבחירה), ולא מעורבבות לפי תאריך גלובלי.
  window._allNotesGroupHeaders = null;
  const activeArr = [...activeIds];
  if (activeArr.length > 1) {
    const byTrainee = new Map();
    rows.forEach(r => {
      const key = String(r.traineeId);
      if (!byTrainee.has(key)) byTrainee.set(key, []);
      byTrainee.get(key).push(r);
    });
    const orderedRows = [];
    const headerBeforeIdx = new Map(); // index in orderedRows -> {name, count}
    activeArr.forEach(id => {
      const key = String(id);
      const arr = byTrainee.get(key);
      if (arr && arr.length) {
        headerBeforeIdx.set(orderedRows.length, { name: arr[0].traineeName, count: arr.length });
        orderedRows.push(...arr);
        byTrainee.delete(key);
      }
    });
    // חניכים שנופלים בתוצאה אך לא ברשימת activeArr (לא אמור לקרות בגלל הסינון, רשת ביטחון)
    byTrainee.forEach(arr => {
      if (arr.length) {
        headerBeforeIdx.set(orderedRows.length, { name: arr[0].traineeName, count: arr.length });
        orderedRows.push(...arr);
      }
    });
    rows = orderedRows;
    window._allNotesGroupHeaders = headerBeforeIdx;
  }

  const traineeCount = new Set(rows.map(r => r.traineeId)).size;
  const summary = document.getElementById('allNotesSummary');
  if (summary) summary.innerHTML = `
    <div style="display:flex;gap:8px;">
      <div style="background:#eaf4fd;color:#2980b9;padding:4px 12px;border-radius:14px;font-size:11px;font-weight:700;">${rows.length} הערות</div>
      <div style="background:#f4f6f9;color:#6b7685;padding:4px 12px;border-radius:14px;font-size:11px;">מתוך ${traineeCount} חניכים</div>
    </div>
    <div style="font-size:11px;color:#8a94a3;">ממוין: חדש ← ישן</div>`;

  if (!rows.length) {
    body.innerHTML = '<div style="padding:30px;text-align:center;color:#9aa4b2;font-size:13px;">אין הערות תואמות</div>';
    return;
  }

  const groupHeaders = window._allNotesGroupHeaders;
  body.innerHTML = rows.map((r, i) => {
    const scoreTxt = r.score != null ? r.score.toFixed(1) : '—';
    const scoreColor = r.score == null ? '#aaa' : r.score < 5 ? '#e74c3c' : r.score < 8 ? '#e67e22' : '#27ae60';
    const lessonTxt = r.lessonNums.length ? '#' + r.lessonNums.join(',') : '—';
    const bg = i % 2 ? '#fbfcfd' : '#fff';
    let headerHtml = '';
    if (groupHeaders && groupHeaders.has(i)) {
      const g = groupHeaders.get(i);
      headerHtml = `<div style="padding:8px 16px;background:#eaf4fd;border-top:${i ? '2px solid #2980b9' : 'none'};font-size:12px;font-weight:700;color:#2980b9;">${_esc(g.name)} <span style="font-weight:400;color:#6b93ab;">(${g.count} הערות)</span></div>`;
    }
    return headerHtml + `<div onclick='_jumpToNoteSource(${JSON.stringify(String(r.traineeId))})' style="display:grid;grid-template-columns:95px 140px 160px 70px 1fr 70px;padding:11px 16px;border-top:1px solid #eef1f5;cursor:pointer;background:${bg};" onmouseover="this.style.background='#f0f6fb'" onmouseout="this.style.background='${bg}'">
      <div style="font-size:11px;color:#8a94a3;white-space:nowrap;">${_esc(r.date)}</div>
      <div style="font-size:12px;font-weight:700;color:#2c3e50;">${_esc(r.traineeName)}</div>
      <div style="font-size:11px;color:#4a5568;">${_esc(r.mission)}</div>
      <div style="font-size:11px;color:#4a5568;">${_esc(lessonTxt)}</div>
      <div style="font-size:12px;color:#374151;line-height:1.4;">${_esc(r.note)}</div>
      <div style="font-size:12px;font-weight:700;color:${scoreColor};">${scoreTxt}</div>
    </div>`;
  }).join('');
}

function _jumpToNoteSource(traineeId) {
  document.getElementById('allNotesOverlay')?.remove();
  try { _setTraineeSubView('files'); } catch (e) {}
  if (typeof TraineeSystem !== 'undefined') TraineeSystem.openTrainee(traineeId);
}

// --- נקודת כניסה 2: בחירה מרובה בכרטיסי "תיקים" ---
window._notesSelection = window._notesSelection || new Set();
// 2026-09-16, לפי בקשת לביא (#244, תיקון): התיבות מוסתרות כברירת מחדל —
// דולקות רק כש-window._notesSelectModeOn=true, מופעל ע"י הכפתור בראש main-view.
window._notesSelectModeOn = window._notesSelectModeOn || false;

function _toggleNotesSelectMode() {
  window._notesSelectModeOn = !window._notesSelectModeOn;
  if (!window._notesSelectModeOn) window._notesSelection.clear(); // יציאה ממצב-בחירה מנקה גם את הבחירה עצמה
  const btn = document.getElementById('notesSelectModeBtn');
  if (btn) {
    // 2026-09-23, #249: כפתור אייקון עגול (לא טקסט) — במצב פעיל: אייקון ✕ + צבע כהה יותר + כותרת (tooltip) מתעדכנת
    // 2026-11-12: כפתור עם טקסט — במצב פעיל: ✕ + "בטל בחירה" + צבע מלא (class active).
    const _ic = btn.querySelector('.tsib-ic'), _lb = btn.querySelector('.tsib-lbl');
    if (_ic) _ic.textContent = window._notesSelectModeOn ? '✕' : '☑️';
    if (_lb) _lb.textContent = window._notesSelectModeOn ? 'בטל בחירה' : 'בחירת חניכים';
    btn.classList.toggle('active', !!window._notesSelectModeOn);
    btn.title = window._notesSelectModeOn ? 'בטל בחירת חניכים' : 'בחר חניכים להצגה';
  }
  try { TraineeSystem.renderList(); } catch (e) {}
  _updateNotesSelectBar();
}

function _toggleNoteSelect(id, checked) {
  const key = String(id);
  if (checked) window._notesSelection.add(key); else window._notesSelection.delete(key);
  _updateNotesSelectBar();
}

function _updateNotesSelectBar() {
  const bar = document.getElementById('notesSelectBar');
  if (!bar) return;
  const n = window._notesSelection.size;
  if (!n) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  const countEl = document.getElementById('notesSelectCount');
  if (countEl) countEl.textContent = n;
}

function _openNotesForSelection() {
  openAllNotesView([...window._notesSelection]);
}

function _clearNotesSelection() {
  window._notesSelection.clear();
  document.querySelectorAll('.card-select-cb').forEach(cb => { cb.checked = false; });
  _updateNotesSelectBar();
}

// 192, addLessonFromExternal לא העתיקה testKey/testResult ל-t.lessons — אבל
// report.feedbackDetails (הדוח היומי עצמו) שמר testResult נכון מאז ומעולם
// (ר' submitUnifiedReport). לכן ניתן להצליב: לכל שורת-טסט בתיק חניך שחסרה לה
// testResult, מחפשים רשומת feedbackDetails תואמת (תאריך+מדריך+שם חניך+משימת-
// טסט) שבה כן קיים testResult. בכוונה **לא** משתמשים ב-_milestonePassMap
// (סטטוס-על נוכחי) — הוא עלול לייחס "עבר" גם לניסיון שבפועל נכשל, אצל חניך
// עם כמה ניסיונות. הצלבה מול הדוח עצמו משחזרת את תוצאת אותו ניסיון הספציפי.
async function _runMissingTestResultScan(){
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') { showToast('רק למנהל','warning'); return; }
  showToast('⏳ סורק תוצאות טסט חסרות...', 'info');
  const {start,end,label}=_resolveReportDates();
  const allReports = await loadDateRangeTaskReports(start,end);
  const unified = Object.values(allReports).filter(v=>v&&v.type==='unified_daily'&&Array.isArray(v.feedbackDetails)&&v.feedbackDetails.length);

  // אותו תיקון אתחול כמו ב-_runMissingLessonScan (#180) — TraineeSystem עלול
  // מעולם לא להיות מאותחל בסשן הזה.
  if (typeof TraineeSystem !== 'undefined') {
    if (!TraineeSystem.db) { try { TraineeSystem.init('traineeSystemContainer'); } catch(e) { console.warn('_runMissingTestResultScan init:', e); } }
    if (typeof TraineeSystem.loadCourses === 'function') {
      try { await TraineeSystem.loadCourses(); } catch(e) { console.warn('_runMissingTestResultScan loadCourses:', e); }
    }
  }

  const _testMissions = _testAllMissionNames(); // 2026-11-16: כולל שמות ישנים

  // אינדקס תוצאות ידועות מתוך הדוחות עצמם: תאריך|מדריך|שם חניך|משימת-טסט → [תוצאות]
  const fbIndex = {};
  unified.forEach(report => {
    report.feedbackDetails.forEach(fb => {
      if (!_testMissions.includes(fb.mission) || fb.testResult == null) return;
      const key = `${report.date}|${report.instructorName}|${(fb.name||'').trim()}|${fb.mission}`;
      (fbIndex[key] = fbIndex[key] || []).push(fb.testResult);
    });
  });

  const results = []; // {date, instructor, traineeName, mission, status, recoveredResult, note, traineeId, courseId}
  if (typeof TraineeSystem !== 'undefined' && Array.isArray(TraineeSystem.courses)) {
    TraineeSystem.courses.forEach(course => {
      (course.trainees || []).forEach(t => {
        (t.lessons || []).forEach(l => {
          if (!l.testKey || l.testResult) return; // רק שורות-טסט שחסר להן testResult
          const key = `${l.date}|${l.ins}|${(t.name||'').trim()}|${l.mission}`;
          const found = fbIndex[key] || [];
          let status, note, recoveredResult = null;
          if (!found.length) { status = 'not_found'; note = 'לא נמצאה רשומה תואמת בדוחות בטווח הנבחר — ייתכן שהדוח מחוץ לטווח או נמחק'; }
          else {
            const uniqueResults = [...new Set(found)];
            if (uniqueResults.length > 1) { status = 'ambiguous'; note = 'נמצאו כמה תוצאות שונות תואמות — לא ניתן להכריע אוטומטית'; }
            else { status = 'recoverable'; recoveredResult = uniqueResults[0]; note = 'נמצאה התאמה חד-משמעית בדוח — מועמד לשחזור'; }
          }
          results.push({ date: l.date, instructor: l.ins, traineeName: t.name, mission: l.mission,
            status, note, recoveredResult, traineeId: t.id, courseId: course.id });
        });
      });
    });
  }

  window._lastMissingTestResultScan = results; // לשימוש שלב 2 עתידי (טרם נבנה)
  _showMissingTestResultScanResults(results, label);
}

function _showMissingTestResultScanResults(results, label){
  document.getElementById('missingTestResultScanOverlay')?.remove();
  const counts = { recoverable:0, ambiguous:0, not_found:0 };
  results.forEach(r => counts[r.status]++);
  const styleFor = { recoverable:'#eafaf1;color:#1e8449;border-color:#a9dfbf', ambiguous:'#fff8ee;color:#b9770e;border-color:#f5d9a8', not_found:'#f4f4f4;color:#777;border-color:#ddd' };
  const labelFor = { recoverable:'🟢 ניתן לשחזור', ambiguous:'⚠️ שם כפול', not_found:'❓ לא נמצא' };
  const resultTxt = r => r.recoveredResult === 'pass' ? '✅ עבר' : r.recoveredResult === 'fail' ? '❌ לא עבר' : '—';

  const overlay=document.createElement('div');
  overlay.id='missingTestResultScanOverlay';
  overlay.className='log-overlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9900;display:flex;align-items:center;justify-content:center;';
  overlay.innerHTML=`
    <div style="background:white;border-radius:16px;width:min(920px,96vw);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">🔍 סריקת תוצאות טסט חסרות <span style="font-size:11px;font-weight:400;color:#888;">— ${_esc(label)}</span></h3>
        <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
      </div>
      <div style="padding:12px 20px;display:flex;gap:10px;flex-wrap:wrap;border-bottom:1px solid #eef2f8;">
        <span style="background:#eafaf1;color:#1e8449;border:1px solid #a9dfbf;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.recoverable}</b> ניתן לשחזור</span>
        <span style="background:#fff8ee;color:#b9770e;border:1px solid #f5d9a8;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.ambiguous}</b> שם כפול</span>
        <span style="background:#f4f4f4;color:#777;border:1px solid #ddd;border-radius:20px;padding:4px 12px;font-size:12px;"><b>${counts.not_found}</b> לא נמצא</span>
      </div>
      <div style="overflow-y:auto;flex:1;padding:0 20px 16px;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="background:#f8faff;position:sticky;top:0;">
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">תאריך</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">חניך</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">מדריך</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">טסט</th>
            <th style="padding:7px 10px;text-align:center;font-size:11px;color:#888;">תוצאה שנמצאה</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">סטטוס</th>
            <th style="padding:7px 10px;text-align:right;font-size:11px;color:#888;">הערה</th>
          </tr></thead>
          <tbody>${results.length ? results.map(r => {
            const st = styleFor[r.status];
            return `<tr style="border-bottom:1px solid #f0f0f0;">
              <td style="padding:7px 10px;font-size:12px;color:#888;white-space:nowrap;">${_esc(r.date)}</td>
              <td style="padding:7px 10px;font-size:12.5px;font-weight:bold;">${_esc(r.traineeName)}</td>
              <td style="padding:7px 10px;font-size:12px;">${_esc(r.instructor)}</td>
              <td style="padding:7px 10px;font-size:12px;">${_esc(r.mission)}</td>
              <td style="padding:7px 10px;text-align:center;font-size:12px;">${resultTxt(r)}</td>
              <td style="padding:7px 10px;"><span style="background:${st};border:1px solid;border-radius:12px;padding:2px 10px;font-size:11px;font-weight:bold;">${labelFor[r.status]}</span></td>
              <td style="padding:7px 10px;font-size:11px;color:#888;">${_esc(r.note)}</td>
            </tr>`;
          }).join('') : `<tr><td colspan="7" style="text-align:center;padding:24px;color:#27ae60;font-weight:bold;">✅ לא נמצאו שורות טסט חסרות-תוצאה בטווח זה</td></tr>`}</tbody>
        </table>
      </div>
      <div style="padding:10px 20px;font-size:11px;color:#aaa;text-align:center;border-top:1px solid #eef2f8;">שלב 1 (סימולציה) בלבד — לא נכתב שום דבר. אם התוצאות נראות נכון, ניתן לבקש שלב 2 (שחזור בפועל, רק ל"ניתן לשחזור").</div>
    </div>`;
  document.body.appendChild(overlay);
}

async function openUnifiedReportsArchive(){
  document.getElementById('unifiedArchiveOverlay')?.remove(); // מונע חלוניות כפולות אם כבר פתוחה
  const {start,end,label}=_resolveReportDates();
  showToast('⏳ טוען טפסים...','info');
  const allReports=await loadDateRangeTaskReports(start,end);
  const unified=Object.entries(allReports).filter(([k,v])=>v&&v.type==='unified_daily');
  // ממזג למטמון הגלובלי כדי ש"צפה" יעבוד (openViewUnifiedReport קורא משם)
  unified.forEach(([k,v])=>{ window._taskReportsCache[k]=v; });
  // מיון: תאריך יורד → שעת תחילת משמרת עולה (סדר כרונולוגי של יום העבודה) → שם מדריך (תיקו בלבד)
  unified.sort((a,b)=> b[1].date.localeCompare(a[1].date) || (a[1].shiftStart||'').localeCompare(b[1].shiftStart||'') || (a[1].instructorName||'').localeCompare(b[1].instructorName||''));

  const overlay=document.createElement('div');
  overlay.id='unifiedArchiveOverlay';
  overlay.className='log-overlay';
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9800;display:flex;align-items:center;justify-content:center;';

  const rowsHtml=unified.length?unified.map(([k,v])=>{
    const dObj=new Date(v.date+'T12:00:00');
    const dLabel=dObj.toLocaleDateString('he-IL',{day:'2-digit',month:'2-digit',year:'2-digit',weekday:'short'});
    const shiftStr=(v.shiftStart&&v.shiftEnd)?`${v.shiftStart}–${v.shiftEnd}`:'—';
    const safeName=(v.instructorName||'').replace(/'/g,"\\'").replace(/"/g,'&quot;');
    return`<tr style="border-bottom:1px solid #f0f0f0;cursor:pointer;" onclick="openViewUnifiedReport('${v.date}','${safeName}')">
      <td style="padding:8px 10px;font-size:12px;color:#888;white-space:nowrap;">${dLabel}</td>
      <td style="padding:8px 10px;font-size:13px;font-weight:bold;">${_esc(v.instructorName||'')}</td>
      <td style="padding:8px 10px;font-size:12px;">${_esc(shiftStr)}</td>
      <td style="padding:8px 10px;font-size:12px;text-align:center;">${v.lightHours||0}</td>
      <td style="padding:8px 10px;font-size:12px;text-align:center;">${v.feedbackCount?`${v.feedbackCount} 🎓`:'—'}</td>
    </tr>`;
  }).join(''):`<tr><td colspan="5" style="text-align:center;padding:24px;color:#aaa;">אין טפסים בטווח זה</td></tr>`;

  overlay.innerHTML=`
    <div style="background:white;border-radius:16px;width:min(820px,96vw);max-height:85vh;overflow:hidden;display:flex;flex-direction:column;direction:rtl;">
      <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:2px solid #eef2f8;">
        <h3 style="margin:0;font-size:16px;">🗂️ ארכיון טפסי סיכום יום <span style="font-size:11px;font-weight:400;color:#888;">— ${_esc(label)}</span></h3>
        <div style="display:flex;align-items:center;gap:10px;">
          ${(typeof currentRole === 'undefined' || currentRole === 'admin') ? `<button onclick="_runMissingLessonScan()" style="width:auto !important;padding:6px 12px;background:#fff3cd;color:#8a6d1a;border:1px solid #f0d78c;border-radius:8px;cursor:pointer;font-size:11.5px;font-weight:bold;">🔍 בדוק שיעורים חסרים בתיקים</button>` : ''}
          ${(typeof currentRole === 'undefined' || currentRole === 'admin') ? `<button onclick="_runMissingTestResultScan()" style="width:auto !important;padding:6px 12px;background:#fff3cd;color:#8a6d1a;border:1px solid #f0d78c;border-radius:8px;cursor:pointer;font-size:11.5px;font-weight:bold;">🔍 בדוק תוצאות טסט חסרות</button>` : ''}
          <button onclick="this.closest('.log-overlay').remove()" style="width:auto !important;background:none;border:none;font-size:22px;cursor:pointer;color:#888;">×</button>
        </div>
      </div>
      <div style="padding:12px 20px 8px;">
        <input type="text" id="uraSearchInput" placeholder="🔍 חיפוש לפי שם מדריך..." oninput="_filterUnifiedArchive(this.value)" style="width:100%;padding:8px 12px;border:1.5px solid #ddd;border-radius:8px;font-size:13px;">
      </div>
      <div style="overflow-y:auto;flex:1;padding:0 20px 16px;">
        <table style="width:100%;border-collapse:collapse;">
          <thead><tr style="background:#f8faff;position:sticky;top:0;">
            <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;">תאריך</th>
            <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;">מדריך</th>
            <th style="padding:8px 10px;text-align:right;font-size:12px;color:#888;">משמרת</th>
            <th style="padding:8px 10px;text-align:center;font-size:12px;color:#888;">הדרכה קלה</th>
            <th style="padding:8px 10px;text-align:center;font-size:12px;color:#888;">משובים</th>
          </tr></thead>
          <tbody id="uraTbody">${rowsHtml}</tbody>
        </table>
      </div>
      <div style="padding:8px 20px;font-size:11px;color:#aaa;text-align:center;border-top:1px solid #eef2f8;">${unified.length} טפסים • לחץ על שורה לצפייה מלאה</div>
    </div>`;
  document.body.appendChild(overlay);
}

function _filterUnifiedArchive(query){
  const q=query.trim().toLowerCase();
  document.querySelectorAll('#uraTbody tr').forEach(tr=>{
    const name=tr.children[1]?.textContent.toLowerCase()||'';
    tr.style.display=(!q||name.includes(q))?'':'none';
  });
}

// 2026-08-23, לפי בקשת לביא: "הדוחות שלי" — טאב במדריך שמציג את כל טפסי סיכום
// היום שהמדריך עצמו הגיש, לצפייה בלבד. שימוש חוזר מלא בתשתית הארכיון הקיימת של
// המנהל (loadDateRangeTaskReports + openViewUnifiedReport), רק מסונן לפי השם של
// המדריך המחובר. טווח ברירת מחדל: שנה אחורה — מספיק להיסטוריה מלאה בלי בורר טווח.
async function renderMyReportsList(){
  const listEl = document.getElementById('instrMyReportsList');
  if (!listEl) return;
  if (typeof currentRole !== 'undefined' && currentRole === 'mentor') return;
  listEl.innerHTML = '<div style="padding:24px;text-align:center;color:#aaa;font-size:13px;">⏳ טוען דוחות...</div>';
  const end = _localDateStr(new Date());
  const startD = new Date(); startD.setDate(startD.getDate() - 365);
  const start = _localDateStr(startD);
  let allReports = {};
  try { allReports = await loadDateRangeTaskReports(start, end); } catch(e) { console.warn('renderMyReportsList:', e); }
  const mine = Object.entries(allReports || {})
    .filter(([k,v]) => v && v.type === 'unified_daily' && v.instructorName === currentUserName);
  mine.forEach(([k,v]) => { window._taskReportsCache[k] = v; });
  mine.sort((a,b) => b[1].date.localeCompare(a[1].date));

  if (!mine.length) {
    listEl.innerHTML = '<div style="padding:24px;text-align:center;color:#aaa;font-size:13px;">אין עדיין דוחות שהוגשו בשנה האחרונה.</div>';
    return;
  }

  const rowsHtml = mine.map(([k,v]) => {
    const dObj = new Date(v.date+'T12:00:00');
    const dLabel = dObj.toLocaleDateString('he-IL',{day:'2-digit',month:'2-digit',year:'2-digit',weekday:'short'});
    const shiftStr = (v.shiftStart && v.shiftEnd) ? `${v.shiftStart}–${v.shiftEnd}` : '—';
    const safeName = (v.instructorName||'').replace(/'/g,"\\'").replace(/"/g,'&quot;');
    return `<div class="my-report-row" data-date-label="${_esc(dLabel)}" onclick="openViewUnifiedReport('${v.date}','${safeName}')"
      style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;background:white;border:1px solid #eee;border-radius:9px;margin-bottom:6px;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,0.05);">
      <span style="font-size:13px;color:#888;min-width:90px;">${dLabel}</span>
      <span style="font-size:12px;color:#555;flex:1;text-align:center;">${_esc(shiftStr)}</span>
      <span style="font-size:12px;color:#555;">${v.lightHours||0} ש' הדרכה קלה</span>
      <span style="font-size:12px;color:#2980b9;">${v.feedbackCount ? `${v.feedbackCount} 🎓` : '—'}</span>
    </div>`;
  }).join('');
  listEl.innerHTML = `<div style="font-size:11px;color:#aaa;margin-bottom:6px;">${mine.length} דוחות • השנה האחרונה</div>` + rowsHtml;
}

function _filterMyReportsList(query){
  const q = query.trim();
  document.querySelectorAll('#instrMyReportsList .my-report-row').forEach(row => {
    const label = row.getAttribute('data-date-label') || '';
    row.style.display = (!q || label.includes(q)) ? '' : 'none';
  });
}

async function openViewUnifiedReport(date, instructorName) {
  const reportKey = `${date}__${instructorName}__unified`;
  const report = (window._taskReportsCache && window._taskReportsCache[reportKey]) || null;
  if (!report) { showToast('⚠️ לא נמצא סיכום יום לתאריך זה', 'warning'); return; }

  // 2026-08-19: שומר הקשר נוכחי לצורך יכולת עריכה (תיקון תאריך שגוי וכו')
  window._vurCurrent = { date, instructorName };
  const editBtn = document.getElementById('vur-edit-btn');
  if (editBtn) editBtn.style.display = (currentRole === 'admin') ? 'inline-block' : 'none';
  const deleteBtn = document.getElementById('vur-delete-btn');
  if (deleteBtn) deleteBtn.style.display = (currentRole === 'admin') ? 'inline-block' : 'none';

  const dObj = new Date(date + 'T12:00:00');
  const dateLabel = dObj.toLocaleDateString('he-IL', {weekday:'long', day:'numeric', month:'long', year:'numeric'});
  const titleEl = document.getElementById('vur-title');
  if (titleEl) titleEl.textContent = `📝 ${instructorName} — ${dateLabel}`;

  // ── Basic shift fields ──
  // Fix #99 follow-up (per Lavi's correction): sinerioHours IS the total shift duration
  // (computed from shiftStart/shiftEnd — see _calcSinerioHours() in openUnifiedReport()),
  // and lightHours is a SUBSET of it (how many of those hours were light-instruction). They
  // are not two separate/additive totals, so there is no third "total" to show — only these
  // two fields belong in this summary.
  const basicRows = [
    `<div><b>🕒 משמרת:</b> ${report.shiftStart&&report.shiftEnd?`${report.shiftStart}–${report.shiftEnd}`:'—'}</div>`,
    `<div><b>שעות סינריון:</b> ${report.sinerioHours || 0}</div>`,
    `<div><b>שעות הדרכה קלה:</b> ${report.lightHours || 0}${report.lightHoursExempt ? ' <span style="color:#b9770e;font-weight:bold;">(הוחרג — ' + _esc(report.lightHoursExemptReason || '') + ')</span>' : ''}${report.fullShiftDelay ? ' <span style="color:#c0392b;font-weight:bold;">(עיכוב כיסה את כל המשמרת)</span>' : ''}</div>`
  ];
  // 2026-08-24, לפי בקשת לביא: הצגת עיכובים שדווחו בטופס (שכבה נוספת לצד
  // עיכובי הנסיעות שכבר מוצגים בטבלת הנסיעות של אותו יום).
  if (Array.isArray(report.delays) && report.delays.length) {
    const delaySummary = report.delays.map(d => `${d.minutes||0} דק'${d.reason ? ' — ' + _esc(d.reason) : ''}`).join(' | ');
    basicRows.push(`<div><b>⏱️ עיכובים שדווחו:</b> ${delaySummary}</div>`);
  }
  const customFields = (typeof _getUrCustomFields === 'function') ? _getUrCustomFields() : [];
  customFields.forEach(f => {
    const val = report['custom_' + f.id];
    if (val === undefined || val === '' || val === false) return;
    const shown = f.type === 'checkbox' ? '✔️' : _esc(String(val));
    basicRows.push(`<div><b>${_esc(f.label)}:</b> ${shown}</div>`);
  });
  const basicEl = document.getElementById('vur-basic');
  if (basicEl) basicEl.innerHTML = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 14px;font-size:13px;">${basicRows.join('')}</div>`;

  // ── Notes (full text) ──
  const notesEl = document.getElementById('vur-notes');
  if (notesEl) {
    notesEl.innerHTML = report.notes
      ? `<div style="white-space:pre-wrap;background:#f8faff;border:1px solid #e0e8f5;border-radius:8px;padding:10px 12px;font-size:13px;line-height:1.5;">${_esc(report.notes)}</div>`
      : `<div style="color:#aaa;font-size:13px;">אין הערות</div>`;
  }

  // פותחים את החלונית כאן — מיד אחרי הפרטים הבסיסיים, לא ממתינים לטעינת החניכים
  const overlay = document.getElementById('viewUnifiedReportOverlay');
  if (overlay) { overlay.classList.add('open'); overlay.scrollTop = 0; }

  // ── Trainee feedback (reconstructed from trainee lesson logs) ──
  const feedbackEl = document.getElementById('vur-feedback');
  if (feedbackEl) {
    feedbackEl.innerHTML = '<div style="color:#aaa;font-size:13px;">⏳ טוען נתוני חניכים...</div>';

    // 2026-08-19: תיקון באג אמיתי (לא רק דמו) — אם המנהל ניגש לארכיון/לצפייה בלי
    // לפתוח קודם את טאב "חניכים ומשובים" באותו סשן, TraineeSystem.courses מעולם
    // לא נטען, כך שהחיפוש למטה תמיד היה מפספס גם חניכים אמיתיים שקיימים בפועל.
    // אותו דפוס בדיוק שכבר קיים ל-_urPopulateTraineeSelect, מיושם כאן.
    if (typeof TraineeSystem !== 'undefined' && !(TraineeSystem.courses?.length)
        && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
      try {
        if (!TraineeSystem.coursesRef) TraineeSystem.initFirebase();
        await TraineeSystem.loadCourses();
      } catch(e) { console.warn('[viewUnifiedReport] on-demand course load failed:', e); }
    }
    if (typeof TraineeSystem !== 'undefined' && !(TraineeSystem.settings?.skills?.length)
        && !(typeof _isDemoMode === 'function' && _isDemoMode())) {
      try {
        if (!TraineeSystem.settingsRef) TraineeSystem.initFirebase();
        await TraineeSystem.loadSettings();
      } catch(e) { console.warn('[viewUnifiedReport] on-demand settings load failed:', e); }
    }

    // 2026-08-19: לחפש בכל הקורסים, לא רק ב-TraineeSystem.trainees (שמשקף רק את
    // הקורס הפעיל כרגע בזיכרון) — חניך יכול להיות בקורס שאינו הנבחר הנוכחי.
    let allTrainees = [];
    if (typeof TraineeSystem !== 'undefined') {
      if (Array.isArray(TraineeSystem.courses) && TraineeSystem.courses.length) {
        TraineeSystem.courses.forEach(c => { if (Array.isArray(c.trainees)) allTrainees.push(...c.trainees); });
      } else if (Array.isArray(TraineeSystem.trainees)) {
        allTrainees = TraineeSystem.trainees;
      }
    }

    let matches = [];
    try {
      allTrainees.forEach(t => {
        (t.lessons || []).forEach(les => {
          if (les.date === date && les.ins === instructorName) matches.push({trainee: t, lesson: les});
        });
      });
    } catch(e) {}
    window._vurMatches = matches; // 2026-08-19: לשימוש _assignInlineLessonNum בשיוך שנתון ישירות מכאן

    const skills = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings?.skills?.length)
      ? TraineeSystem.settings.skills : [];

    if (!matches.length || matches.length < (report.feedbackCount || 0)) {
      // 2026-08-30, לפי בקשת לביא: כשהשחזור האחורי חלקי/ריק (חניך שהוזרק בכשל
      // שקט, נתונים שהשתנו מאז, וכו') — מציגים במקום זאת ישירות מ-
      // report.feedbackDetails (נשמר בתוך הדוח כבר בזמן ההגשה — ר' submitUnifiedReport),
      // שמובטח שלם ומדויק, גם אם זה אומר לוותר כאן על עריכת שנתון inline (אפשר
      // עדיין דרך תיק החניך עצמו). לדוחות ישנים בלי feedbackDetails נשאר ההודעה
      // הישנה בדיוק כפי שהייתה.
      if (report.feedbackDetails && report.feedbackDetails.length) {
        const labelMap = {};
        (report.skillLabels || []).forEach(s => { labelMap[s.id] = s.name; });
        feedbackEl.innerHTML = report.feedbackDetails.map((fb, fbIdx) => {
          const scoresHtml = Object.keys(fb.skills || {}).map(id => {
            return `<span style="display:inline-flex;align-items:center;gap:4px;background:#eef3fb;border-radius:6px;padding:2px 8px;font-size:12px;margin:2px 2px 2px 0;"><b>${_esc(labelMap[id] || id)}:</b> ${fb.skills[id]}/10</span>`;
          }).join('');
          const lessonNumsStr = (fb.lessonNums || []).length ? `שיעורים: ${fb.lessonNums.join(', ')}` : '';
          const resultBadge = fb.testResult === 'pass' ? '<span style="background:#d5f0e0;color:#1e8449;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:bold;margin-right:6px;">✅ עבר</span>'
                            : fb.testResult === 'fail' ? '<span style="background:#fdecea;color:#c0392b;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:bold;margin-right:6px;">❌ לא עבר</span>'
                            : '';
          // 2026-09-10, לפי בקשת לביא: הסרת משוב שגוי של חניך בודד, בלי למחוק
          // את כל הדוח (ר' _deleteReportFeedbackEntry) — מנהל בלבד.
          const _delBtn = (typeof currentRole === 'undefined' || currentRole === 'admin')
            ? `<button onclick="_deleteReportFeedbackEntry('fb', ${fbIdx})" title="הסר משוב זה מהדוח" style="background:none;border:1px solid #e74c3c;color:#e74c3c;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:11px;float:left;">🗑️ הסר</button>`
            : '';
          return `<div style="border:1px solid #eee;border-radius:8px;padding:10px 12px;margin-bottom:8px;background:#fff;">
            ${_delBtn}
            <div style="font-weight:bold;font-size:13px;margin-bottom:4px;">${_esc(fb.name)} <span style="color:#888;font-weight:400;font-size:12px;">— ${_esc(fb.mission||'')}</span> ${resultBadge}</div>
            ${lessonNumsStr ? `<div style="font-size:12px;color:#666;margin-bottom:4px;">${_esc(lessonNumsStr)}</div>` : ''}
            ${scoresHtml ? `<div style="margin-bottom:4px;">${scoresHtml}</div>` : ''}
            ${fb.extraDesc ? `<div style="font-size:12px;color:#555;margin-bottom:4px;">${_esc(fb.extraDesc)}</div>` : ''}
            ${fb.note ? `<div style="font-size:12px;color:#333;white-space:pre-wrap;">💬 ${_esc(fb.note)}</div>` : ''}
          </div>`;
        }).join('');
      } else {
        feedbackEl.innerHTML = (report.feedbackCount > 0)
          ? `<div style="color:#aaa;font-size:13px;">דווחו ${report.feedbackCount} משובים, אך לא נמצא פירוט (ייתכן שנשמרו כשם חד-פעמי שלא נקשר לחניך קבוע).</div>`
          : `<div style="color:#aaa;font-size:13px;">לא מולאו משובי חניכים ביום זה.</div>`;
      }
    } else {
      let html = matches.map(({trainee, lesson}, idx) => {
        const scoresHtml = skills.map(sk => {
          const v = lesson[sk.id];
          if (v === undefined || v === null) return '';
          return `<span style="display:inline-flex;align-items:center;gap:4px;background:#eef3fb;border-radius:6px;padding:2px 8px;font-size:12px;margin:2px 2px 2px 0;"><b>${_esc(sk.name)}:</b> ${v}/10</span>`;
        }).join('');
        const hasNums = (lesson.lessonNums || []).length > 0;
        const lessonNumsStr = hasNums ? `שיעורים: ${lesson.lessonNums.join(', ')}` : '';
        // #199, לפי בקשת לביא: טסט (10/30/50/אורבוס) הוא תחנת אבן-דרך, לא שיעור
        // ממאגר ה-50 — אין לו lessonNums מעצם הטבע, ולא נכון להציג לו את אזהרת
        // "אין מספר שיעור" + כפתור שיוך (שמיועדים לשיעור רגיל שבאמת חסר לו מספר).
        // במקום זאת מוצג תג התוצאה (✅ עבר / ❌ לא עבר), כמו בתצוגת feedbackDetails.
        const isTestLesson = !!lesson.testKey;
        const resultBadge = lesson.testResult === 'pass' ? '<span style="background:#d5f0e0;color:#1e8449;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:bold;margin-right:6px;">✅ עבר</span>'
                          : lesson.testResult === 'fail' ? '<span style="background:#fdecea;color:#c0392b;border-radius:6px;padding:2px 8px;font-size:11.5px;font-weight:bold;margin-right:6px;">❌ לא עבר</span>'
                          : '';
        // 2026-09-10, לפי בקשת לביא: הסרת משוב שגוי של חניך בודד. כאן כבר יש
        // הפניה ישירה ל-trainee+lesson (לא רק ל-feedbackDetails), אז המחיקה גם
        // מנקה את יומן השיעורים של החניך, לא רק את הדוח.
        const _delBtnM = (typeof currentRole === 'undefined' || currentRole === 'admin')
          ? `<button onclick="_deleteReportFeedbackEntry('match', ${idx})" title="הסר משוב זה מהדוח ומיומן השיעורים" style="background:none;border:1px solid #e74c3c;color:#e74c3c;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:11px;float:left;">🗑️ הסר</button>`
          : '';
        // 2026-08-19: אם אין מספר שיעור משויך — שדה שיוך ישיר כאן, במקום להפנות
        // לכלי נפרד. שיוך מיידי מחשב מחדש את בר ההתקדמות וחוסם את השיעור בטופס.
        const assignHtml = (!hasNums && !isTestLesson)
          ? `<div style="display:flex;align-items:center;gap:6px;margin-bottom:4px;background:#fff8ee;border:1px solid #f5d9a8;border-radius:8px;padding:6px 10px;">
              <span style="font-size:11px;color:#8a5a1a;">⚠️ אין מספר שיעור — לא נכלל בהתקדמות</span>
              <input type="text" id="vur-assign-input-${idx}" placeholder="למשל: 23" style="width:80px;padding:3px 6px;border:1.5px solid #ddd;border-radius:6px;font-size:12px;">
              <button onclick="_assignInlineLessonNum(${idx})" style="width:auto;padding:3px 10px;background:var(--success);color:white;border:none;border-radius:6px;font-size:11px;font-weight:bold;cursor:pointer;">💾 שייך</button>
            </div>`
          : '';
        return `<div id="vur-match-row-${idx}" style="border:1px solid #eee;border-radius:8px;padding:10px 12px;margin-bottom:8px;background:#fff;">
          ${_delBtnM}
          <div style="font-weight:bold;font-size:13px;margin-bottom:4px;">${_esc(trainee.name)} <span style="color:#888;font-weight:400;font-size:12px;">— ${_esc(lesson.mission||'')}</span> ${resultBadge}</div>
          ${lessonNumsStr ? `<div style="font-size:12px;color:#666;margin-bottom:4px;">${_esc(lessonNumsStr)}</div>` : ''}
          ${assignHtml}
          ${scoresHtml ? `<div style="margin-bottom:4px;">${scoresHtml}</div>` : ''}
          ${lesson.extraDesc ? `<div style="font-size:12px;color:#555;margin-bottom:4px;">${_esc(lesson.extraDesc)}</div>` : ''}
          ${lesson.note ? `<div style="font-size:12px;color:#333;white-space:pre-wrap;">💬 ${_esc(lesson.note)}</div>` : ''}
        </div>`;
      }).join('');
      if ((report.feedbackCount||0) > matches.length) {
        html += `<div style="color:#aaa;font-size:12px;margin-top:4px;">⚠️ דווחו ${report.feedbackCount} משובים בסך הכל, נמצא פירוט עבור ${matches.length} (משוב על שם חד-פעמי ללא קישור לחניך קבוע לא נשמר).</div>`;
      }
      feedbackEl.innerHTML = html;
    }
  }
}

// 2026-08-19: שיוך מספר שיעור ישירות מתוך חלונית הצפייה בדוח — אותה לוגיקה כמו
// כלי "שיוך מספרי שיעור לדיווחים ישנים" הגלובלי, אבל בהקשר הממוקד של דוח ספציפי.
async function _assignInlineLessonNum(idx) {
  const m = window._vurMatches?.[idx];
  if (!m) return;
  const input = document.getElementById(`vur-assign-input-${idx}`);
  const nums = _parseLessonNumsInput(input?.value);
  if (!nums.length) { showToast('יש להזין מספר שיעור תקין', 'warning'); return; }

  m.lesson.lessonNums = nums;

  try {
    if (typeof TraineeSystem !== 'undefined') {
      if (typeof _isDemoMode === 'function' && _isDemoMode()) {
        try { _saveDemoTraineeData(TraineeSystem.trainees, TraineeSystem.instructors); } catch(e) {}
      } else {
        // מאתר את הקורס של החניך הזה לשמירה נכונה (לא persist() הגנרי שרק שומר קורס פעיל)
        let courseId = null;
        if (Array.isArray(TraineeSystem.courses)) {
          const owner = TraineeSystem.courses.find(c => (c.trainees||[]).some(t => t.id === m.trainee.id));
          if (owner) courseId = owner.id;
        }
        if (courseId && TraineeSystem.coursesRef) {
          const course = TraineeSystem.courses.find(c => c.id === courseId);
          const tData = {};
          (course?.trainees || []).forEach(tt => { tData[TraineeSystem._fbKey(tt.id)] = tt; });
          await TraineeSystem.coursesRef.child(courseId).child('trainees').set(tData);
        } else {
          TraineeSystem.persist();
        }
      }
      TraineeSystem.renderList();
      if (TraineeSystem.currentId === m.trainee.id) TraineeSystem.renderDetail();
      // 2026-08-19: אותו תיקון — התפלגות שלבים/רמות בדשבורד ממוטמנת ולא מתעדכנת לבד.
      window._traineeSummaryCache = null;
      try { _renderTraineeSummaryPanel(); } catch(e) {}
    }
  } catch(e) { console.warn('assign inline lesson num:', e); showToast('שגיאה בשמירה', 'warning'); return; }

  _logAction('fix_stuck_lesson', `שויך מספר שיעור ${nums.join(',')} ל${m.trainee.name} (${m.lesson.date}) — מתוך תצוגת דוח`);
  showToast('✅ מספר השיעור שויך — ההתקדמות עודכנה', 'success');
  // רענון התצוגה כדי להראות את המצב המעודכן (כולל נעילת השדה)
  if (window._vurCurrent) openViewUnifiedReport(window._vurCurrent.date, window._vurCurrent.instructorName);
}

function closeViewUnifiedReport() {
  const overlay = document.getElementById('viewUnifiedReportOverlay');
  if (overlay) overlay.classList.remove('open');
}

// 2026-09-10, לפי בקשת לביא: הסרת משוב שגוי של **חניך בודד** מתוך דוח, בלי
// למחוק את כל הדוח (בניגוד ל-deleteUnifiedReport שמוחקת הכול). שני מקורות
// אחסון נפרדים (ר' #211) — feedbackDetails בתוך הדוח, ורשומת שיעור נפרדת
// בתיק החניך — שניהם מנוקים כשאפשר לזהות התאמה בטוחה:
// kind='match': מגיע משורה שכבר יש לה הפניה ישירה ל-trainee+lesson (נבנתה
//   מ-t.lessons, ר' window._vurMatches) — הסרה וודאית משני המקומות.
// kind='fb': מגיע משורה שהוצגה ישירות מ-feedbackDetails (כי ההתאמה הכללית
//   לא הייתה שלמה) — מבצעת חיפוש-התאמה ממוקד (שם+משימה+מספרי שיעור) רק
//   עבור הפריט הזה; אם לא נמצאה התאמה חד-משמעית, מוסר רק מהדוח (ומוצגת
//   הודעה מפורשת על כך, לא שקט).
async function _deleteReportFeedbackEntry(kind, idx) {
  const cur = window._vurCurrent;
  if (!cur) return;
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
  if (typeof _blockSaveIfNewerVersion === 'function' && _blockSaveIfNewerVersion()) return;

  const { date, instructorName } = cur;
  const reportKey = `${date}__${instructorName}__unified`;
  const report = (window._taskReportsCache && window._taskReportsCache[reportKey]) || null;
  if (!report || !Array.isArray(report.feedbackDetails)) {
    showToast('שגיאה: הדוח לא נמצא בזיכרון — סגור ופתח מחדש את הצפייה ונסה שוב', 'warning');
    return;
  }

  let traineeObj = null, lessonObj = null, fbArrIdx = -1, fbEntry = null;
  const _sortedNums = arr => JSON.stringify((arr || []).slice().sort((a, b) => a - b));

  if (kind === 'match') {
    const m = (window._vurMatches || [])[idx];
    if (!m) { showToast('שגיאה: השורה לא נמצאה — רענן ונסה שוב', 'warning'); return; }
    traineeObj = m.trainee; lessonObj = m.lesson;
    fbArrIdx = report.feedbackDetails.findIndex(fb =>
      fb.name === traineeObj.name && fb.mission === lessonObj.mission && _sortedNums(fb.lessonNums) === _sortedNums(lessonObj.lessonNums));
    if (fbArrIdx >= 0) fbEntry = report.feedbackDetails[fbArrIdx];
  } else {
    fbEntry = report.feedbackDetails[idx];
    if (!fbEntry) { showToast('שגיאה: הפריט לא נמצא — רענן ונסה שוב', 'warning'); return; }
    fbArrIdx = idx;
    let allTrainees = [];
    if (typeof TraineeSystem !== 'undefined') {
      if (Array.isArray(TraineeSystem.courses) && TraineeSystem.courses.length)
        TraineeSystem.courses.forEach(c => { if (Array.isArray(c.trainees)) allTrainees.push(...c.trainees); });
      else if (Array.isArray(TraineeSystem.trainees)) allTrainees = TraineeSystem.trainees;
    }
    const candidate = allTrainees.find(t => t.name === fbEntry.name);
    if (candidate) {
      const lessonMatch = (candidate.lessons || []).find(l =>
        l.date === date && l.ins === instructorName && l.mission === fbEntry.mission && _sortedNums(l.lessonNums) === _sortedNums(fbEntry.lessonNums));
      if (lessonMatch) { traineeObj = candidate; lessonObj = lessonMatch; }
    }
  }

  const label = (fbEntry && fbEntry.name) || (traineeObj && traineeObj.name) || 'חניך';
  const confirmMsg = `להסיר את המשוב של <b>${_esc(label)}</b> מהדוח?`
    + (traineeObj && lessonObj
        ? '<br><small>נמצאה גם רשומת שיעור תואמת בתיק החניך — גם היא תוסר.</small>'
        : '<br><small style="color:#e67e22;">⚠️ לא אותרה רשומת שיעור תואמת בתיק החניך באופן חד-משמעי — יוסר רק המשוב מהדוח. אם קיימת רשומה בתיק החניך, יש למחוק אותה משם בנפרד.</small>')
    + '<br><br>⚠️ פעולה זו אינה הפיכה.';

  const _doDelete = async () => {
    // 1. הסרה מ-feedbackDetails ושמירת הדוח (נתיב ממוקד, לא .set() על כל העץ)
    report.feedbackDetails.splice(fbArrIdx, 1);
    report.feedbackCount = report.feedbackDetails.length;
    try {
      const lsKey = 'taskReports_' + date;
      const existing = JSON.parse(localStorage.getItem(lsKey) || '{}');
      existing[reportKey] = report;
      localStorage.setItem(lsKey, JSON.stringify(existing));
      if (window._taskReportsCache) window._taskReportsCache[reportKey] = report;
      if (window._fbDb) {
        const safeKey = instructorName.replace(/[.#$[\]/]/g, '_') + '__unified';
        await _fbSet(_fbRef(_db, `taskReports/${date}/${safeKey}`), report);
      }
    } catch(e) { console.warn('_deleteReportFeedbackEntry report save:', e); showToast('שגיאה בשמירת הדוח', 'warning'); return; }

    // 2. הסרת רשומת השיעור התואמת מתיק החניך, אם אותרה (כתיבה ממוקדת לחניך
    //    הזה בלבד — אותו דפוס בדיוק כמו addLessonFromExternal/deleteUnifiedReport).
    if (traineeObj && lessonObj) {
      try {
        const lIdx = traineeObj.lessons.indexOf(lessonObj);
        if (lIdx >= 0) traineeObj.lessons.splice(lIdx, 1);
        if (typeof TraineeSystem !== 'undefined' && window._fbDb) {
          let ownCourse = null;
          TraineeSystem.courses.forEach(c => { if ((c.trainees || []).includes(traineeObj)) ownCourse = c; });
          if (ownCourse) await TraineeSystem.coursesRef.child(ownCourse.id).child('trainees').child(TraineeSystem._fbKey(traineeObj.id)).set(traineeObj);
        }
        try { localStorage.setItem('trainee_courses', JSON.stringify(TraineeSystem.courses)); } catch(e) {}
      } catch(e) { console.warn('_deleteReportFeedbackEntry lesson cleanup:', e); }
    }

    window._traineeSummaryCache = null;
    try { TraineeSystem.renderList(); } catch(e) {}
    try { if (TraineeSystem.currentId) TraineeSystem.renderDetail(); } catch(e) {}
    try { _renderTraineeSummaryPanel(); } catch(e) {}

    _logAction('delete_report_feedback_entry', `הוסר משוב יחיד (${label}) מדוח ${instructorName} — ${date}${traineeObj && lessonObj ? ' (כולל רשומת שיעור בתיק)' : ' (רק מהדוח)'}`);
    showToast(traineeObj && lessonObj ? '🗑️ המשוב הוסר מהדוח ומתיק החניך' : '🗑️ המשוב הוסר מהדוח', 'success');
    openViewUnifiedReport(date, instructorName);
  };

  if (typeof TraineeSystem !== 'undefined' && typeof TraineeSystem.showConfirm === 'function') {
    TraineeSystem.showConfirm(confirmMsg, _doDelete);
  } else if (confirm(confirmMsg.replace(/<[^>]+>/g, ''))) {
    _doDelete();
  }
}

// 2026-08-30, לפי בקשת לביא: מחיקת דוח "סיכום יום" קיים (מנהל בלבד) — כדי
// לאפשר מילוי מחדש מלא במקרה הצורך (עד עכשיו אפשר היה רק "לערוך פרטים"
// בסיסיים, לא למחוק ולהתחיל מחדש — וגם היה חסום להגיש טופס נוסף לאותו
// תאריך+מדריך כל עוד הדוח הישן קיים). מוחקת גם את רשומות השיעור שהוזרקו
// מהדוח הזה לתיקי החניכים (_fromUnifiedReport===true, תאריך+מדריך תואמים) —
// אחרת מילוי מחדש היה יוצר כפילויות (התקדמות/ציונים כפולים).
async function deleteUnifiedReport() {
  const cur = window._vurCurrent;
  if (!cur) return;
  if (typeof currentRole !== 'undefined' && currentRole !== 'admin') return;
  if (_blockSaveIfNewerVersion()) return;
  if (!confirm(`למחוק לצמיתות את דוח "סיכום יום" של ${cur.instructorName} מתאריך ${cur.date}?\n\nפעולה זו גם תמחק את רשומות השיעור שנוצרו מדוח זה בתיקי החניכים (כדי למנוע כפילויות במילוי מחדש). לא ניתן לשחזר.`)) return;

  const { date, instructorName } = cur;
  const reportKey = `${date}__${instructorName}__unified`;

  // 1. Remove injected trainee lessons tied to this exact report (date+instructor+flag)
  try {
    if (typeof TraineeSystem !== 'undefined' && Array.isArray(TraineeSystem.courses)) {
      // 2026-09-02, לפי בקשת לביא: אותו תיקון מרוץ-כתיבה כמו ב-addLessonFromExternal —
      // כאן היה .set() על כל עץ courses_v20 (כל הקורסים/התלמידים), למרות שרק
      // תלמידים בודדים (עם רשומת שיעור מהדוח הזה בדיוק) באמת משתנים. עכשיו
      // נכתב רק לתלמידים שבאמת הושפעו, נתיב ממוקד לכל אחד.
      const _affected = [];
      TraineeSystem.courses.forEach(course => {
        (course.trainees || []).forEach(t => {
          if (!Array.isArray(t.lessons)) return;
          const before = t.lessons.length;
          t.lessons = t.lessons.filter(l => !(l._fromUnifiedReport && l.date === date && l.ins === instructorName));
          if (t.lessons.length !== before) _affected.push({ courseId: course.id, t });
        });
      });
      try { localStorage.setItem('trainee_courses', JSON.stringify(TraineeSystem.courses)); } catch(e) {}
      try {
        if (window._fbDb && _affected.length) {
          for (const { courseId, t } of _affected) {
            try {
              await TraineeSystem.coursesRef.child(courseId).child('trainees').child(TraineeSystem._fbKey(t.id)).set(t);
            } catch(e) { console.warn('deleteUnifiedReport targeted write failed for', t.id, e); }
          }
        }
      } catch(e) { console.warn('deleteUnifiedReport trainee cleanup save:', e); }
    }
  } catch(e) { console.warn('deleteUnifiedReport trainee cleanup:', e); }

  // 2. Remove the report record itself — cache, localStorage, Firebase
  if (window._taskReportsCache) delete window._taskReportsCache[reportKey];
  try {
    const lsKey = 'taskReports_' + date;
    const existing = JSON.parse(localStorage.getItem(lsKey) || '{}');
    delete existing[reportKey];
    localStorage.setItem(lsKey, JSON.stringify(existing));
  } catch(e) {}
  if (window._fbDb) {
    try {
      const safeKey = instructorName.replace(/[.#$[\]/]/g,'_') + '__unified';
      await _fbRef(_db, `taskReports/${date}/${safeKey}`).remove();
    } catch(e) { console.warn('deleteUnifiedReport Firebase:', e); }
  }

  closeViewUnifiedReport();
  showToast('🗑️ הדוח נמחק — ניתן למלא טופס חדש לתאריך זה', 'success');
  try { window._traineeSummaryCache = null; } catch(e) {}
  // 2026-08-30: לא מרעננים כאן אוטומטית את הארכיון/הדוח היומי ברקע (לא בטוח
  // איזה מהם פתוח מאחורי המודל הזה) — המשתמש יראה את הרשימה מעודכנת בפתיחה
  // הבאה שלה, וזה מספיק כדי למנוע פתיחת מודל לא-רצוי בטעות.
}

// 2026-08-19: אפשרות עריכה לטופס סיכום יום שכבר בוצע — למשל מדריך שטעה בתאריך.
// מוגבל לפרטי המשמרת הבסיסיים (תאריך, שעות, סינריון/הדרכה קלה, הערות) — לא
// עורך משוב חניכים פרטני (שנשמר בנפרד בתיקי החניכים עצמם, לא בטופס).
function toggleEditUnifiedReport() {
  const cur = window._vurCurrent;
  if (!cur) return;
  const reportKey = `${cur.date}__${cur.instructorName}__unified`;
  const report = (window._taskReportsCache && window._taskReportsCache[reportKey]) || null;
  if (!report) return;
  const basicEl = document.getElementById('vur-basic');
  if (!basicEl) return;

  basicEl.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
      <div style="font-size:11px;color:#e67e22;background:#fff8ee;border:1px solid #f5d9a8;border-radius:8px;padding:6px 10px;">⚠️ עריכת פרטי הדוח בלבד — משוב חניכים פרטני נשמר בתיק כל חניך בנפרד ואינו נערך כאן.</div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <label style="flex:1;min-width:130px;">תאריך<br><input type="date" id="vur-edit-date" value="${cur.date}" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;"></label>
        <label style="flex:1;min-width:100px;">שעת התחלה<br><input type="time" id="vur-edit-start" value="${report.shiftStart||''}" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;"></label>
        <label style="flex:1;min-width:100px;">שעת סיום<br><input type="time" id="vur-edit-end" value="${report.shiftEnd||''}" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;"></label>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <label style="flex:1;min-width:120px;">שעות סינריון<br><input type="number" step="0.5" id="vur-edit-sinerio" value="${report.sinerioHours||0}" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;"></label>
        <label style="flex:1;min-width:120px;">שעות הדרכה קלה<br><input type="number" step="0.5" id="vur-edit-light" value="${report.lightHours||0}" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;"></label>
      </div>
      <label>הערות<br><textarea id="vur-edit-notes" rows="2" style="width:100%;padding:6px;border:1.5px solid #ddd;border-radius:6px;">${report.notes||''}</textarea></label>
      <div style="display:flex;gap:8px;">
        <button id="vur-save-btn" onclick="_saveEditedUnifiedReportBasics()" style="width:auto;padding:8px 16px;background:var(--success);color:white;border:none;border-radius:8px;font-size:13px;font-weight:bold;cursor:pointer;">💾 שמור שינויים</button>
        <button onclick="openViewUnifiedReport('${cur.date}','${cur.instructorName.replace(/'/g,"\\'")}')" style="width:auto;padding:8px 16px;background:#f5f5f5;color:#666;border:none;border-radius:8px;font-size:13px;cursor:pointer;">ביטול</button>
      </div>
    </div>`;

  // 2026-09-07, לפי בקשת לביא: אותו חישוב אוטומטי בדיוק כמו בטופס המילוי
  // המקורי (_calcSinerioHours ב-openUnifiedReport) — היה קיים רק שם; בטופס
  // עריכת דוח קיים, שינוי שעת התחלה/סיום לא עדכן את "שעות סינריון" בכלל.
  const _calcSinerioHoursEdit = () => {
    const s = document.getElementById('vur-edit-start')?.value;
    const e = document.getElementById('vur-edit-end')?.value;
    if (!s || !e) return;
    const [sh, sm] = s.split(':').map(Number);
    const [eh, em] = e.split(':').map(Number);
    let mins = (eh * 60 + em) - (sh * 60 + sm);
    if (mins <= 0) mins += 24 * 60; // חצות
    const hours = Math.round(mins / 60 * 2) / 2; // עיגול ל-0.5
    const sinerioEl = document.getElementById('vur-edit-sinerio');
    if (sinerioEl) sinerioEl.value = hours > 0 ? hours : '';
  };
  const startElEdit = document.getElementById('vur-edit-start');
  const endElEdit   = document.getElementById('vur-edit-end');
  if (startElEdit) startElEdit.addEventListener('change', _calcSinerioHoursEdit);
  if (endElEdit)   endElEdit.addEventListener('change', _calcSinerioHoursEdit);
}

async function _saveEditedUnifiedReportBasics() {
  if (_blockSaveIfNewerVersion()) return;
  // 2026-09-03, לפי בקשת לביא: "העריכה מתבצעת אבל אין אינדיקציה, נראה לא מגיב" —
  // ניתנת משוב מיידי בלחיצה (לפני כל await ל-Firebase), כדי שהמשתמש ידע שהלחיצה
  // נקלטה גם אם השמירה עצמה אורכת זמן. ה-toast הקיים בסוף עדיין מציג הצלחה/שגיאה.
  const _saveBtn = document.getElementById('vur-save-btn');
  if (_saveBtn) { _saveBtn.disabled = true; _saveBtn.textContent = '⏳ שומר...'; _saveBtn.style.opacity = '0.7'; _saveBtn.style.cursor = 'default'; }
  const cur = window._vurCurrent;
  if (!cur) { showToast('שגיאה: אין דוח פתוח לעריכה — נסה לפתוח מחדש', 'warning'); if (_saveBtn) { _saveBtn.disabled = false; _saveBtn.textContent = '💾 שמור שינויים'; _saveBtn.style.opacity = '1'; _saveBtn.style.cursor = 'pointer'; } return; }
  const oldKey = `${cur.date}__${cur.instructorName}__unified`;
  // 2026-09-02, לפי בקשת לביא: "לא מתבצעת שמירה, לא מגיב" — שורש אפשרי: הפונקציה
  // הסתמכה אך ורק על window._taskReportsCache, ואם המטמון התרוקן/התחלף ברקע
  // (למשל דיווח אחר שהוגש ע"י מדריך אחר תוך כדי שהחלון פתוח) — report היה null
  // וה-return היה שקט לגמרי, בלי שום הודעה למשתמש. נוסף fallback ל-localStorage
  // (כמו ב-openUnifiedReport) ותמיד מוצגת הודעת שגיאה אם באמת לא נמצא דוח, כדי
  // שלא יראה כאילו "כלום לא קרה".
  let report = (window._taskReportsCache && window._taskReportsCache[oldKey]) || null;
  if (!report) {
    try {
      const _ls = JSON.parse(localStorage.getItem('taskReports_' + cur.date) || '{}');
      report = _ls[oldKey] || null;
      if (report) { if (!window._taskReportsCache) window._taskReportsCache = {}; window._taskReportsCache[oldKey] = report; }
    } catch(e) {}
  }
  if (!report) { showToast('שגיאה: הדוח לא נמצא בזיכרון — סגור ופתח מחדש את הצפייה בדוח ונסה שוב', 'warning'); if (_saveBtn) { _saveBtn.disabled = false; _saveBtn.textContent = '💾 שמור שינויים'; _saveBtn.style.opacity = '1'; _saveBtn.style.cursor = 'pointer'; } return; }

  const newDate = document.getElementById('vur-edit-date')?.value || cur.date;
  report.shiftStart = document.getElementById('vur-edit-start')?.value || '';
  report.shiftEnd = document.getElementById('vur-edit-end')?.value || '';
  report.sinerioHours = parseFloat(document.getElementById('vur-edit-sinerio')?.value) || 0;
  report.lightHours = parseFloat(document.getElementById('vur-edit-light')?.value) || 0;
  report.notes = document.getElementById('vur-edit-notes')?.value.trim() || '';
  report.editedAt = Date.now();
  report.editedBy = currentUserName || '';

  const dateChanged = newDate !== cur.date;
  const newKey = `${newDate}__${cur.instructorName}__unified`;
  report.date = newDate;

  try {
    // מסיר מהתאריך הישן (אם השתנה), כותב לתאריך החדש
    if (dateChanged) {
      const oldLs = JSON.parse(localStorage.getItem('taskReports_' + cur.date) || '{}');
      delete oldLs[oldKey];
      localStorage.setItem('taskReports_' + cur.date, JSON.stringify(oldLs));
      delete window._taskReportsCache[oldKey];
    }
    const newLs = JSON.parse(localStorage.getItem('taskReports_' + newDate) || '{}');
    newLs[newKey] = report;
    localStorage.setItem('taskReports_' + newDate, JSON.stringify(newLs));
    window._taskReportsCache[newKey] = report;

    if (window._fbDb && !_isDemoMode()) {
      const safeKey = cur.instructorName.replace(/[.#$[\]/]/g,'_') + '__unified';
      if (dateChanged) {
        try { await _fbRef(_db, `taskReports/${cur.date}/${safeKey}`).remove(); } catch(e) {}
      }
      await _fbSet(_fbRef(_db, `taskReports/${newDate}/${safeKey}`), report);
    }

    // 2026-08-19: תיקון פער ארכיטקטוני — הדוח (taskReports) ורשומות השיעור
    // הפרטניות בתיק כל חניך (t.lessons[], עם שדה date משלהן) הן שני מקומות
    // נפרדים לגמרי. עריכת תאריך בדוח בלבד השאירה את רשומות השיעור עם התאריך
    // הישן — כלים אחרים (שיוך שנתונים, תיק החניך עצמו) המשיכו להתייחס לתאריך
    // הקודם. כאן "מודבק" עדכון התאריך גם לכל רשומה מקושרת (אותו מדריך+תאריך).
    let _lessonsFixed = 0;
    if (dateChanged && typeof TraineeSystem !== 'undefined') {
      const affectedCourseIds = new Set();
      const affectedTraineeIdsByCourse = {}; // courseId(or 'null') -> Set of trainee ids whose lessons[] were mutated
      const courseGroups = (Array.isArray(TraineeSystem.courses) && TraineeSystem.courses.length)
        ? TraineeSystem.courses.map(c => ({courseId: c.id, trainees: c.trainees||[]}))
        : [{courseId: null, trainees: TraineeSystem.trainees||[]}];
      courseGroups.forEach(({courseId, trainees}) => {
        trainees.forEach(t => {
          (t.lessons||[]).forEach(les => {
            if (les.ins === cur.instructorName && les.date === cur.date) {
              les.date = newDate;
              _lessonsFixed++;
              affectedCourseIds.add(courseId);
              const key = String(courseId);
              if (!affectedTraineeIdsByCourse[key]) affectedTraineeIdsByCourse[key] = new Set();
              affectedTraineeIdsByCourse[key].add(t.id);
            }
          });
        });
      });
      for (const courseId of affectedCourseIds) {
        try {
          const protectedIds = Array.from(affectedTraineeIdsByCourse[String(courseId)] || []);
          if (typeof _isDemoMode === 'function' && _isDemoMode()) {
            _saveDemoTraineeData(TraineeSystem.trainees, TraineeSystem.instructors);
          } else if (courseId && TraineeSystem.coursesRef) {
            const course = TraineeSystem.courses.find(c => c.id === courseId);
            // 2026-09-07, לפי בקשת לביא: אותו תיקון-שורש כמו persist()/_saveCourses —
            // אבל כאן *בדיוק* הטריגר עצמו הוא עריכה בתוך lessons[] (les.date), אז
            // חובה להגן על התלמידים שזה עתה נערכו (protectedIds) — אחרת הרענון
            // ימחק בשקט את תיקון התאריך שרק עשינו, לפני שהוא נשמר בכלל.
            await TraineeSystem._refreshLessonsBeforeWrite(courseId, course?.trainees || [], protectedIds);
            const tData = {};
            (course?.trainees || []).forEach(tt => { tData[TraineeSystem._fbKey(tt.id)] = tt; });
            await TraineeSystem.coursesRef.child(courseId).child('trainees').set(tData);
          } else {
            TraineeSystem.persist(protectedIds);
          }
        } catch(e) { console.warn('cascade date update persist:', e); }
      }
      if (affectedCourseIds.size) {
        try { TraineeSystem.renderList(); } catch(e) {}
        try { if (TraineeSystem.currentId) TraineeSystem.renderDetail(); } catch(e) {}
        // 2026-08-19: אותו תיקון — התפלגות שלבים/רמות בדשבורד ממוטמנת ולא מתעדכנת לבד.
        window._traineeSummaryCache = null;
        try { _renderTraineeSummaryPanel(); } catch(e) {}
      }
    }
  } catch(e) { console.warn('edit unified report save:', e); showToast('שגיאה בשמירת השינויים', 'warning'); if (_saveBtn) { _saveBtn.disabled = false; _saveBtn.textContent = '💾 שמור שינויים'; _saveBtn.style.opacity = '1'; _saveBtn.style.cursor = 'pointer'; } return; }

  _logAction('edit_unified_report', `עריכת סיכום יום: ${cur.instructorName} — ${cur.date}${dateChanged ? ' → ' + newDate : ''}${_lessonsFixed ? ` (${_lessonsFixed} רשומות שיעור עודכנו)` : ''}`);
  showToast(_lessonsFixed ? `✅ השינויים נשמרו (כולל ${_lessonsFixed} רשומות שיעור בתיקי חניכים)` : '✅ השינויים נשמרו', 'success');
  // 2026-09-15, לפי בקשת לביא (#236): "אין חיווי שהשמירה הצליחה, נראה תקוע".
  // התיקון מ-2026-09-07 (למטה בהיסטוריה) פתר "תקוע על ⏳ שומר..." ע"י איפוס
  // מיידי חזרה ל-"💾 שמור שינויים" — אבל זה בדיוק הטקסט שהיה *לפני* הלחיצה,
  // כך שאין שום הבדל חזותי בין "לפני" ל"אחרי הצלחה". טוסט לבדו חולף מהר וקל
  // לפספס כשהמבט על המודל. עכשיו: אישור ירוק ברור בתוך הכפתור עצמו קודם, ורק
  // אחריו (בעיכוב קצר) הרענון המלא של התצוגה (openViewUnifiedReport, שעלול
  // להיות איטי כי הוא קורא מחדש מ-Firebase) — כדי שהאישור יספיק להיראות.
  if (_saveBtn) { _saveBtn.disabled = true; _saveBtn.textContent = '✅ נשמר!'; _saveBtn.style.opacity = '1'; _saveBtn.style.cursor = 'default'; _saveBtn.style.background = '#27ae60'; }
  try { renderDaySummary(); } catch(e) {}
  // 2026-08-19: תיקון באג — אם חלונית הארכיון פתוחה ברקע, שורתה הייתה נשארת עם
  // הנתונים הישנים (כולל התאריך הישן), וללחוץ עליה שוב חיפש לפי מפתח שכבר נמחק/
  // הועבר — "לא נמצא סיכום יום". מרעננים את הארכיון בפועל אם הוא פתוח.
  if (document.getElementById('unifiedArchiveOverlay')) {
    try { openUnifiedReportsArchive(); } catch(e) {}
  }
  if (document.getElementById('stuckLessonsOverlay')) {
    try { openStuckLessonsManager(); } catch(e) {}
  }
  setTimeout(() => {
    try { openViewUnifiedReport(newDate, cur.instructorName); } catch(e) { console.warn('openViewUnifiedReport after edit:', e); }
  }, 650);
}

// ── Custom fields settings (manager) ──
function _urOpenCustomFieldsSettings() {
  const fields = _getUrCustomFields();
  const container = document.getElementById('ur-settings-list');
  if (!container) return;
  container.innerHTML = fields.length
    ? fields.map((f, i) => `
      <div style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:#f8faff;border:1px solid #e0e8f5;border-radius:8px;margin-bottom:6px;">
        <span style="flex:1;font-size:13px;">${_esc(f.label)} <small style="color:#aaa;">[${f.type}]</small></span>
        <button onclick="_urDeleteCustomField(${i})" style="width:auto !important;background:none;border:none;color:#e74c3c;cursor:pointer;font-size:15px;">🗑</button>
      </div>`).join('')
    : '<div style="color:#aaa;font-size:13px;text-align:center;padding:12px;">אין שדות מותאמים</div>';
}
function _urDeleteCustomField(idx) {
  const fields = _getUrCustomFields();
  fields.splice(idx, 1);
  localStorage.setItem('ur_custom_fields', JSON.stringify(fields));
  _urOpenCustomFieldsSettings();
  showToast('שדה הוסר', 'info');
}
function _urAddCustomField() {
  const nameEl = document.getElementById('ur-new-field-name');
  const typeEl = document.getElementById('ur-new-field-type');
  if (!nameEl || !typeEl) return;
  const label = nameEl.value.trim();
  if (!label) { showToast('יש להזין שם לשדה', 'warning'); return; }
  const fields = _getUrCustomFields();
  fields.push({ id: 'cf_' + Date.now(), label, type: typeEl.value });
  localStorage.setItem('ur_custom_fields', JSON.stringify(fields));
  nameEl.value = '';
  _urOpenCustomFieldsSettings();
  showToast('✅ שדה נוסף: ' + label, 'success');
}

function openInstrAddTask(){
  const modal=document.getElementById('instrAddTaskModal');
  if(!modal)return;
  const sel=document.getElementById('instrAddTaskType');
  if(sel){
    sel.innerHTML=taskDefs.length
      ?taskDefs.filter(t=>!t.hidden).map(t=>`<option value="${t.id}">${_esc(t.icon||'')} ${_esc(t.label)}</option>`).join('')
      :`<option value="training">🚇 הדרכה</option>`;
  }
  const noteEl=document.getElementById('instrAddTaskNote');
  if(noteEl)noteEl.value='';
  modal.style.display='flex';
}
function closeInstrAddTask(){
  const m=document.getElementById('instrAddTaskModal');
  if(m)m.style.display='none';
}
async function confirmInstrAddTask(){
  const taskId=document.getElementById('instrAddTaskType')?.value;
  const note=document.getElementById('instrAddTaskNote')?.value.trim()||'';
  if(!taskId){showToast('בחר סוג משימה','warning');return;}
  const today=currentDate||_localDateStr(new Date());
  // Find existing entry for this instructor to get shift
  const existing=(schedData[today]||[]).filter(e=>e.name===currentUserName);
  const shift=existing[0]?.shift||'custom';
  const newEntry={
    id:Date.now()+'_'+Math.random().toString(36).slice(2,6),
    name:currentUserName,shift,task:taskId,note,
    startTime:existing[0]?.startTime||'',endTime:existing[0]?.endTime||'',
    status:'approved',_selfAdded:true
  };
  if(!schedData[today])schedData[today]=[];
  schedData[today].push(newEntry);
  // Save to Firebase/localStorage
  try{
    if(window._fbDb){
      // Use same path as saveSchedEntry for consistency
      const _iPath=schedPathForDate(today)+'/'+today+'/'+newEntry.id;
      await _fbSet(_fbRef(_db,_iPath),newEntry);
    }
    const lsKey='v100_sched_all';
    const ls=JSON.parse(localStorage.getItem(lsKey)||'{}');
    if(!ls[today])ls[today]=[];
    ls[today].push(newEntry);
    localStorage.setItem(lsKey,JSON.stringify(ls));
  }catch(e){console.warn('instrAddTask save:',e);}
  closeInstrAddTask();
  renderTodayTasks();
  _bus.emit(EV_SCHED);
  showToast('✅ משימה נוספה: '+(taskDefs.find(t=>t.id===taskId)?.label||taskId),'success');
}

// Build task details section (instructions + personal note)
function _buildTaskDetails(taskDef,entry){
  const parts=[];

  // Task instructions from taskDef.message
  if(taskDef.message&&taskDef.message.trim()){
    parts.push(`<div style="display:flex;gap:6px;align-items:flex-start;">
      <span style="font-size:13px;flex-shrink:0;">📋</span>
      <div>
        <span class="today-detail-label" style="font-size:11px;font-weight:bold;color:#555;display:block;margin-bottom:2px;">פרטי משימה</span>
        <span class="today-detail-text" style="font-size:12px;color:#333;white-space:pre-wrap;">${taskDef.message.trim()}</span>
      </div>
    </div>`);
  }

  // Personal note from schedEntry.note
  if(entry.note&&entry.note.trim()){
    parts.push(`<div style="display:flex;gap:6px;align-items:flex-start;">
      <span style="font-size:13px;flex-shrink:0;">💬</span>
      <div>
        <span class="today-detail-label" style="font-size:11px;font-weight:bold;color:#555;display:block;margin-bottom:2px;">הערה מהמנהל</span>
        <span class="today-detail-text" style="font-size:12px;color:#333;">${entry.note.trim()}</span>
      </div>
    </div>`);
  }

  if(!parts.length)return'';
  return`<div style="display:flex;flex-direction:column;gap:8px;padding-top:8px;border-top:1px solid rgba(0,0,0,0.07);">${parts.join('')}</div>`;
}

function formatReportSummary(report,taskDef){
  const parts=[];
  if(report.quantity!==undefined&&report.quantity!==''){
    const lbl=(taskDef.summaryFields||[]).find(f=>f.type==='quantity')?.label||'כמות';
    parts.push(`${lbl}: <b>${_esc(String(report.quantity))}</b>`);
  }
  if(report.duration!==undefined&&report.duration!==''){
    const lbl=(taskDef.summaryFields||[]).find(f=>f.type==='duration')?.label||'משך';
    parts.push(`${lbl}: <b>${_esc(String(report.duration))}</b>`);
  }
  return parts.join(' | ');
}

