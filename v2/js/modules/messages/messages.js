// ═══════════════════════════════════════════════════════════════
// MESSAGING SYSTEM
// ═══════════════════════════════════════════════════════════════
let _msgsCache = {};          // {msgId: msgObj}
let _msgsListener = null;     // Firebase off() handle
let _msgSettings = { showAdminBadge: true }; // configurable

// Start realtime listener for messages relevant to current user
function _startMsgListener() {
  if (_msgsListener) { try{_msgsListener();}catch(e){} _msgsListener=null; }

  // Fix #104: demo mode never had its own message data -- this used to subscribe to the
  // REAL `messages/` Firebase node regardless of demo state, so testing in demo mode
  // showed live production messages (and, worse, _sendMsg()/_sendMsgToAdmin() -- also
  // patched in #104 -- used to write test messages straight into that real node). Demo
  // mode now reads/writes a local demo-only cache instead and never touches Firebase here.
  if (_isDemoMode()) {
    try { _msgsCache = JSON.parse(localStorage.getItem(DEMO_PREFIX+'messages') || '{}'); }
    catch(e) { _msgsCache = {}; }
    _refreshMsgBadge();
    if (document.getElementById('msgDrawer')?.classList.contains('open')) {
      _renderMsgDrawer();
    }
    _renderInstrMsgBanner();
    return;
  }

  if (!window._fbDb) return;
  window._fbDb.ref('messages').on('value', snap => {
    _msgsCache = snap.exists() ? snap.val() : {};
    _refreshMsgBadge();
    if (document.getElementById('msgDrawer')?.classList.contains('open')) {
      _renderMsgDrawer();
    }
    // Refresh inline banners for current user
    _renderInstrMsgBanner();
  });
}

function _stopMsgListener() {
  if (_msgsListener) { try{window._fbDb.ref('messages').off('value', _msgsListener);}catch(e){} _msgsListener=null; }
}

// Count unread messages for current user
function _countUnreadForMe() {
  let count = 0;
  const me = currentUserName;
  Object.values(_msgsCache).forEach(msg => {
    if (!msg || !msg.recipients || msg.toAdmin) return; // toAdmin msgs not counted for employees
    const r = msg.recipients[_msgKey(me)];
    if (r && !r.read) count++;
  });
  return count;
}

// Count unread incoming messages for admin (messages sent TO admin, not yet read by admin)
function _countTotalUnread() {
  let count = 0;
  Object.values(_msgsCache).forEach(msg => {
    if (!msg || !msg.toAdmin) return;
    if (!msg.recipients?.['מנהל']?.read) count++;
  });
  return count;
}

function _msgKey(name) {
  return name.replace(/[.#$[\]/\s]/g, '_');
}

function _refreshMsgBadge() {
  const isAdmin = (currentRole === 'admin');
  let count;
  if (isAdmin) {
    count = _msgSettings.showAdminBadge ? _countTotalUnread() : 0;
  } else {
    count = _countUnreadForMe();
  }
  const btn = document.getElementById('msgDrawerBtn');
  const badge1 = document.getElementById('msgBadgeCount');
  const badge2 = document.getElementById('msgDrawerBadge');
  if (badge1) { badge1.style.display = count > 0 ? 'inline-flex' : 'none'; badge1.textContent = count; }
  if (badge2) { badge2.style.display = count > 0 ? 'inline-flex' : 'none'; badge2.textContent = count; }
}

function _toggleMsgDrawer() {
  const drawer = document.getElementById('msgDrawer');
  const backdrop = document.getElementById('msgDrawerBackdrop');
  if (drawer.classList.contains('open')) { _closeMsgDrawer(); return; }
  drawer.classList.add('open');
  backdrop.classList.add('open');
  _renderMsgDrawer();
}

function _closeMsgDrawer() {
  document.getElementById('msgDrawer')?.classList.remove('open');
  document.getElementById('msgDrawerBackdrop')?.classList.remove('open');
  // Hide gear when closing
  const _g = document.getElementById('msgSettingsGearHeader');
  if (_g) _g.style.display = 'none';
  // Close settings panel
  const _p = document.getElementById('msgSettingsPanel');
  if (_p) _p.style.display = 'none';
}

// 2026-10-07, #264: טופס "שליחת הודעה חדשה" — הוצא לפונקציה כדי שישמש גם מדריך
// עם הרשאת "שליחת הודעות" (לא רק מנהל). המבנה זהה לחלוטין למה שהיה אצל המנהל.
function _msgComposeHtml() {
  return `<div class="msg-drawer-section">✍️ שליחת הודעה חדשה</div>
    <div class="msg-card" id="msgComposeCard">
      <div style="margin-bottom:10px;">
        <label style="font-size:12px;font-weight:bold;color:#555;display:block;margin-bottom:6px;">נמענים</label>
        <div id="msgRecipientsWrap" style="max-height:220px;overflow-y:auto;border:1.5px solid #e0e7ef;border-radius:8px;padding:8px 10px;"></div>
      </div>
      <div style="margin-bottom:10px;">
        <label style="font-size:12px;font-weight:bold;color:#555;display:block;margin-bottom:6px;">סוג הודעה</label>
        <div style="display:flex;gap:8px;">
          <label style="display:flex;align-items:center;gap:5px;font-size:13px;cursor:pointer;">
            <input type="radio" name="msgType" value="info" checked style="accent-color:var(--primary);"> מידע (אישור קריאה)
          </label>
          <label style="display:flex;align-items:center;gap:5px;font-size:13px;cursor:pointer;">
            <input type="radio" name="msgType" value="reply" style="accent-color:var(--primary);"> נדרשת תגובה
          </label>
        </div>
      </div>
      <div style="margin-bottom:10px;">
        <label style="font-size:12px;font-weight:bold;color:#555;display:block;margin-bottom:6px;">טקסט ההודעה</label>
        <textarea id="msgComposeText" rows="3" placeholder="כתוב הודעה..."
          style="width:100%;box-sizing:border-box;padding:9px 11px;border:1.5px solid #ddd;border-radius:8px;font-size:13px;direction:rtl;font-family:inherit;resize:vertical;"></textarea>
      </div>
      <div style="margin-bottom:12px;">
        <label style="font-size:12px;font-weight:bold;color:#555;display:block;margin-bottom:6px;">משך תוקף</label>
        <select id="msgComposeDur" style="padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;width:100%;">
          <option value="day">יום אחד (ברירת מחדל)</option>
          <option value="3days">3 ימים</option>
          <option value="week">שבוע</option>
          <option value="permanent">קבוע</option>
        </select>
      </div>
      <button onclick="_sendMsg()" style="width:100%;padding:10px;background:var(--primary);color:white;border:none;border-radius:8px;cursor:pointer;font-size:14px;font-weight:bold;">📨 שלח הודעה</button>
    </div>`;
}

// 2026-10-07, #264: מילוי רשימת הנמענים. מנהל — מדריכים + חונכים (כמו קודם).
// מדריך עם הרשאה — מדריכים בלבד, בלי עצמו.
function _populateMsgRecipients() {
  const wrap = document.getElementById('msgRecipientsWrap');
  if (!wrap) return;
  const isAdmin = (currentRole === 'admin');
  const me = currentUserName;
  const instrList = (_instrNames || []).filter(n => isAdmin || n !== me);
  const mentorList = isAdmin ? (_mentorNames || []) : [];
  if (!instrList.length && !mentorList.length) {
    wrap.innerHTML = '<div style="color:#aaa;font-size:12px;text-align:center;padding:8px;">אין מדריכים/חונכים מוגדרים</div>';
    return;
  }
  const rowHtml = (name, group) => `<label style="display:flex;align-items:center;gap:8px;padding:6px 4px;border-radius:6px;cursor:pointer;font-size:13px;">
    <input type="checkbox" class="msgRecipientChk" data-name="${_esc(name)}" data-group="${group}" onchange="_updateMsgRecipientsCount()" style="accent-color:var(--primary);width:15px;height:15px;flex-shrink:0;">
    <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${_esc(name)}</span>
  </label>`;
  const groupHtml = (icon, label, list, group) => !list.length ? '' : `
    <div style="display:flex;align-items:center;justify-content:space-between;margin:10px 0 4px;padding:0 2px;">
      <span style="font-size:11px;font-weight:bold;color:#888;">${icon} ${label} (${list.length})</span>
      <label style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:var(--primary);cursor:pointer;font-weight:bold;">
        <input type="checkbox" class="msgGroupSelectAll" data-group="${group}" onchange="_toggleGroupRecipients('${group}',this.checked)" style="accent-color:var(--primary);width:13px;height:13px;"> בחר הכל
      </label>
    </div>
    ${list.map(n => rowHtml(n, group)).join('')}`;
  wrap.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding-bottom:8px;margin-bottom:4px;border-bottom:1.5px solid #e0e7ef;">
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:bold;cursor:pointer;">
        <input type="checkbox" id="msgSelectAll" onchange="_toggleSelectAllRecipients(this.checked)" style="accent-color:var(--primary);width:15px;height:15px;"> בחר הכל (הכל)
      </label>
      <span id="msgRecipientsCount" style="font-size:11px;color:#aaa;"></span>
    </div>
    ${groupHtml('👤','מדריכים', instrList, 'instr')}
    ${groupHtml('🎓','חונכים', mentorList, 'mentor')}
  `;
}

function _renderMsgDrawer() {
  const body = document.getElementById('msgDrawerBody');
  if (!body) return;
  const isAdmin = (currentRole === 'admin');
  const me = currentUserName;

  let html = '';

  // ── Admin view ──
  if (isAdmin) {
    const checked = _msgSettings.showAdminBadge !== false ? 'checked' : '';

    // ── 1. Incoming messages from employees (TOP) ──
    const incomingMsgsTop = Object.entries(_msgsCache)
      .filter(([,m]) => m && m.toAdmin)
      .sort((a,b) => (b[1].createdAt||0)-(a[1].createdAt||0));
    const unreadIncomingTop = incomingMsgsTop.filter(([,m]) => !m.recipients?.['מנהל']?.read).length;

    // Show gear in header for admin
    const _gearH = document.getElementById('msgSettingsGearHeader');
    if (_gearH) _gearH.style.display = 'flex';

    html += `<div class="msg-drawer-section" style="display:flex;align-items:center;justify-content:space-between;">
      <span>📥 הודעות נכנסות${incomingMsgsTop.length?' ('+incomingMsgsTop.length+')':''}</span>
      ${incomingMsgsTop.length ? `<label style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:#e74c3c;cursor:pointer;font-weight:bold;text-transform:none;letter-spacing:normal;">
        <input type="checkbox" id="msgSelectAllIncoming" onchange="_toggleAllMsgBulk('incoming',this.checked)" style="accent-color:#e74c3c;width:13px;height:13px;"> בחר הכל
      </label>` : ''}
    </div>
    <div id="msgBulkBarIncoming" style="display:none;align-items:center;justify-content:space-between;background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:8px;padding:8px 12px;margin-bottom:8px;">
      <span id="msgBulkCountIncoming" style="font-size:12px;color:#c0392b;font-weight:bold;"></span>
      <button onclick="_deleteSelectedMsgs('incoming')" style="width:auto;padding:5px 12px;background:#e74c3c;color:white;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;">🗑️ מחק נבחרים</button>
    </div>
    <div id="msgSettingsPanel" style="display:none;margin-bottom:10px;">
      <div class="msg-card" style="margin-bottom:0;">
        <label style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:13px;">
          <input type="checkbox" id="msgBadgeToggle" ${checked} onchange="_toggleMsgBadgeSetting(this.checked)"
            style="accent-color:var(--primary);width:16px;height:16px;">
          הצג badge הודעות לא-נקראות בטופבר
        </label>
      </div>
    </div>`;

    if (!incomingMsgsTop.length) {
      html += `<div style="text-align:center;color:#aaa;padding:14px;font-size:13px;">אין הודעות נכנסות</div>`;
    } else {
      incomingMsgsTop.forEach(([id, msg]) => {
        if (!msg) return;
        const isRead = msg.recipients?.['מנהל']?.read;
        const date = msg.createdAt ? new Date(msg.createdAt).toLocaleDateString('he-IL') : '';
        html += `<div class="msg-card ${!isRead?'unread-admin':''}">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <input type="checkbox" class="msgBulkChk" data-id="${id}" data-section="incoming" onchange="_updateMsgBulkBar('incoming')" style="accent-color:#e74c3c;width:14px;height:14px;flex-shrink:0;">
              <div style="font-size:11px;color:#888;">${date} · <b>${_esc(msg.from||'')}</b> · ${_esc(msg.fromRole==='mentor'?'חונך':'מדריך')}</div>
            </div>
            <button onclick="_deleteMsg('${id}')" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;padding:0;">🗑️</button>
          </div>
          <div style="font-size:13px;color:#222;white-space:pre-wrap;margin-bottom:8px;">${_esc(msg.text||'')}</div>
          ${!isRead
            ? `<button onclick="_markMsgReadAdmin('${id}')" style="padding:5px 12px;background:#eafaf1;border:1.5px solid #27ae60;color:#1a7a42;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;width:auto;">✓ סמן כנקרא</button>`
            : `<div style="font-size:11px;color:#27ae60;">✓ נקרא</div>`}
        </div>`;
      });
    }

    // ── 2. Compose section ──
    html += _msgComposeHtml();

    // ── 3. Sent messages (BOTTOM) ──
    const msgs = Object.entries(_msgsCache)
      .filter(([,m]) => m && !m.toAdmin)
      .sort((a,b) => (b[1].createdAt||0)-(a[1].createdAt||0));
    if (msgs.length) {
      html += `<div class="msg-drawer-section" style="display:flex;align-items:center;justify-content:space-between;">
        <span>📋 הודעות שנשלחו (${msgs.length})</span>
        <label style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:#e74c3c;cursor:pointer;font-weight:bold;text-transform:none;letter-spacing:normal;">
          <input type="checkbox" id="msgSelectAllSent" onchange="_toggleAllMsgBulk('sent',this.checked)" style="accent-color:#e74c3c;width:13px;height:13px;"> בחר הכל
        </label>
      </div>
      <div id="msgBulkBarSent" style="display:none;align-items:center;justify-content:space-between;background:#fdf2f2;border:1.5px solid #e74c3c;border-radius:8px;padding:8px 12px;margin-bottom:8px;">
        <span id="msgBulkCountSent" style="font-size:12px;color:#c0392b;font-weight:bold;"></span>
        <button onclick="_deleteSelectedMsgs('sent')" style="width:auto;padding:5px 12px;background:#e74c3c;color:white;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;">🗑️ מחק נבחרים</button>
      </div>`;
      msgs.forEach(([id, msg]) => {
        if (!msg) return;
        const totalR = Object.keys(msg.recipients||{}).length;
        const readR  = Object.values(msg.recipients||{}).filter(r=>r.read).length;
        const repliedR = Object.values(msg.recipients||{}).filter(r=>r.reply).length;
        const date = msg.createdAt ? new Date(msg.createdAt).toLocaleDateString('he-IL') : '';
        const typeLabel = msg.requiresReply ? '💬 תגובה נדרשת' : 'ℹ️ מידע';
        const recipientChips = Object.entries(msg.recipients||{}).map(([k,r]) => {
          const cls = r.reply ? 'replied' : r.read ? 'read' : '';
          const icon = r.reply ? '💬' : r.read ? '✓' : '○';
          return `<span class="msg-recipient-chip ${cls}">${icon} ${_esc(r.name||k)}</span>`;
        }).join('');
        html += `<div class="msg-card ${readR < totalR ? 'unread-admin' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
            <div style="display:flex;align-items:center;gap:8px;">
              <input type="checkbox" class="msgBulkChk" data-id="${id}" data-section="sent" onchange="_updateMsgBulkBar('sent')" style="accent-color:#e74c3c;width:14px;height:14px;flex-shrink:0;margin-top:2px;">
              <div style="font-size:11px;color:#888;">${date} · ${typeLabel} · ${readR}/${totalR} נקראו${msg.fromRole === 'instructor' ? ' · מאת <b>' + _esc(msg.from||'') + '</b>' : ''}</div>
            </div>
            <button onclick="_deleteMsg('${id}')" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;padding:0;" title="מחק">🗑️</button>
          </div>
          <div style="font-size:13px;color:#222;margin-bottom:8px;white-space:pre-wrap;">${_esc(msg.text||'')}</div>
          <div style="flex-wrap:wrap;display:flex;">${recipientChips}</div>
          ${repliedR > 0 ? `<div style="margin-top:8px;border-top:1px solid #eee;padding-top:8px;">
            ${Object.entries(msg.recipients||{}).filter(([,r])=>r.reply).map(([k,r])=>
              `<div style="font-size:12px;color:#555;margin-bottom:4px;"><b>${_esc(r.name||k)}:</b> ${_esc(r.reply)}</div>`
            ).join('')}
          </div>` : ''}
        </div>`;
      });
    }
  } else {
    // 2026-10-07, #264: מדריך עם הרשאת "שליחת הודעות" — טופס שליחה + ההודעות ששלח (עם סטטוס קריאה/תגובות).
    if (_canSendMsgs()) {
      html += _msgComposeHtml();
      const mySent = Object.entries(_msgsCache)
        .filter(([,m]) => m && !m.toAdmin && m.fromRole === 'instructor' && m.from === me)
        .sort((a,b) => (b[1].createdAt||0)-(a[1].createdAt||0));
      if (mySent.length) {
        html += `<div class="msg-drawer-section">📋 הודעות ששלחתי (${mySent.length})</div>`;
        mySent.forEach(([id, msg]) => {
          const totalR = Object.keys(msg.recipients||{}).length;
          const readR  = Object.values(msg.recipients||{}).filter(r=>r.read).length;
          const date = msg.createdAt ? new Date(msg.createdAt).toLocaleDateString('he-IL') : '';
          const chips = Object.entries(msg.recipients||{}).map(([k,r]) => {
            const cls = r.reply ? 'replied' : r.read ? 'read' : '';
            const icon = r.reply ? '💬' : r.read ? '✓' : '○';
            return `<span class="msg-recipient-chip ${cls}">${icon} ${_esc(r.name||k)}</span>`;
          }).join('');
          const replies = Object.entries(msg.recipients||{}).filter(([,r])=>r.reply)
            .map(([k,r]) => `<div style="font-size:12px;color:#555;margin-bottom:4px;"><b>${_esc(r.name||k)}:</b> ${_esc(r.reply)}</div>`).join('');
          html += `<div class="msg-card">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:6px;">
              <div style="font-size:11px;color:#888;">${date} · ${msg.requiresReply ? '💬 תגובה נדרשת' : 'ℹ️ מידע'} · ${readR}/${totalR} נקראו</div>
              <button onclick="_deleteMsg('${id}')" style="background:none;border:none;color:#e74c3c;cursor:pointer;font-size:14px;padding:0;width:auto;" title="מחק">🗑️</button>
            </div>
            <div style="font-size:13px;color:#222;margin-bottom:8px;white-space:pre-wrap;">${_esc(msg.text||'')}</div>
            <div style="flex-wrap:wrap;display:flex;">${chips}</div>
            ${replies ? `<div style="margin-top:8px;border-top:1px solid #eee;padding-top:8px;">${replies}</div>` : ''}
          </div>`;
        });
      }
    }

    // ── Employee view: send message to admin ──
    html += `<div class="msg-drawer-section">✍️ שלח הודעה למנהל</div>
    <div class="msg-card" style="margin-bottom:14px;">
      <textarea id="msgToAdminText" rows="3" placeholder="כתוב הודעה למנהל..."
        style="width:100%;box-sizing:border-box;padding:9px 11px;border:1.5px solid #ddd;border-radius:8px;font-size:13px;direction:rtl;font-family:inherit;resize:vertical;margin-bottom:8px;"></textarea>
      <button onclick="_sendMsgToAdmin()" style="width:100%;padding:9px;background:var(--primary);color:white;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:bold;">📨 שלח</button>
    </div>`;

    // ── Employee view: my messages ──
    const myMsgs = Object.entries(_msgsCache)
      .filter(([,msg]) => msg && msg.recipients && msg.recipients[_msgKey(me)])
      .sort((a,b) => (b[1].createdAt||0)-(a[1].createdAt||0));

    if (!myMsgs.length) {
      html += `<div class="msg-drawer-section">📬 הודעות שהתקבלו</div><div style="text-align:center;color:#aaa;padding:20px;font-size:13px;">אין הודעות</div>`;
    } else {
      html += `<div class="msg-drawer-section">📬 הודעות שהתקבלו (${myMsgs.length})</div>`;
      myMsgs.forEach(([id, msg]) => {
        const r = msg.recipients[_msgKey(me)];
        const date = msg.createdAt ? new Date(msg.createdAt).toLocaleDateString('he-IL') : '';
        html += `<div class="msg-card ${!r.read ? 'unread-admin' : ''}">
          <div style="font-size:11px;color:#888;margin-bottom:6px;">${date} · מאת: ${_esc(msg.from||'מנהל')}</div>
          <div style="font-size:14px;color:#222;margin-bottom:10px;white-space:pre-wrap;">${_esc(msg.text||'')}</div>
          ${!r.read ? `<button onclick="_markMsgRead('${id}')"
            style="width:100%;padding:8px;background:#eafaf1;border:1.5px solid #27ae60;color:#1a7a42;border-radius:7px;cursor:pointer;font-size:13px;font-weight:bold;margin-bottom:8px;">✓ קראתי</button>` : `<div style="font-size:11px;color:#27ae60;margin-bottom:8px;">✓ נקרא</div>`}
          ${msg.requiresReply ? (!r.reply
            ? `<div style="display:flex;gap:6px;">
                <input id="msgReply_${id}" type="text" placeholder="כתוב תגובה..."
                  style="flex:1;padding:7px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:13px;direction:rtl;">
                <button onclick="_sendMsgReply('${id}')"
                  style="padding:7px 12px;background:var(--primary);color:white;border:none;border-radius:7px;cursor:pointer;font-size:13px;width:auto;">שלח</button>
              </div>`
            : `<div style="font-size:12px;color:#2980b9;">💬 תגובתך: ${_esc(r.reply)}</div>`)
            : ''}
        </div>`;
      });
    }
  }

  body.innerHTML = html;

  // Populate recipients checkboxes (admin, or instructor with send permission — #264)
  if (isAdmin || _canSendMsgs()) { try { _populateMsgRecipients(); } catch(e) { console.warn('_populateMsgRecipients:', e); } }
}

function _updateMsgRecipientsCount() {
  const n = document.querySelectorAll('.msgRecipientChk:checked').length;
  const el = document.getElementById('msgRecipientsCount');
  if (el) el.textContent = n > 0 ? n + ' נבחרו' : '';
  const total = document.querySelectorAll('.msgRecipientChk').length;
  const allChk = document.getElementById('msgSelectAll');
  if (allChk) allChk.checked = total > 0 && n === total;
  document.querySelectorAll('.msgGroupSelectAll').forEach(gChk => {
    const groupBoxes = document.querySelectorAll('.msgRecipientChk[data-group="'+gChk.dataset.group+'"]');
    gChk.checked = groupBoxes.length > 0 && [...groupBoxes].every(c => c.checked);
  });
}

function _toggleGroupRecipients(group, checked) {
  document.querySelectorAll('.msgRecipientChk[data-group="'+group+'"]').forEach(chk => chk.checked = checked);
  _updateMsgRecipientsCount();
}

function _toggleSelectAllRecipients(checked) {
  document.querySelectorAll('.msgRecipientChk').forEach(chk => chk.checked = checked);
  _updateMsgRecipientsCount();
}

function _toggleMsgSettings() {
  const panel = document.getElementById('msgSettingsPanel');
  if (!panel) return;
  const isOpen = panel.style.display !== 'none';
  panel.style.display = isOpen ? 'none' : 'block';
  const gear = document.getElementById('msgSettingsGearHeader');
  if (gear) gear.style.background = isOpen ? 'rgba(255,255,255,.15)' : 'rgba(255,255,255,.4)';
}

function _toggleMsgBadgeSetting(val) {
  _msgSettings.showAdminBadge = val;
  try { localStorage.setItem('v100_msgSettings', JSON.stringify(_msgSettings)); } catch(e) {}
  _refreshMsgBadge();
}

async function _sendMsg() {
  if (!_canSendMsgs()) { showToast('אין לך הרשאה לשלוח הודעות', 'warning'); return; }
  const text = document.getElementById('msgComposeText')?.value.trim();
  if (!text) { showToast('יש לכתוב הודעה', 'warning'); return; }

  const selected = [...document.querySelectorAll('.msgRecipientChk:checked')].map(c => c.dataset.name);
  if (!selected.length) { showToast('יש לבחור לפחות נמען אחד', 'warning'); return; }

  const typeEl = document.querySelector('[name="msgType"]:checked');
  const requiresReply = typeEl?.value === 'reply';
  const dur = document.getElementById('msgComposeDur')?.value || 'day';
  const durMap = { day: 86400000, '3days': 259200000, week: 604800000, permanent: 0 };
  const ms = durMap[dur] || 86400000;
  const expiresAt = ms ? Date.now() + ms : null;

  const recipients = {};
  selected.forEach(name => {
    recipients[_msgKey(name)] = { name, read: false, reply: '', readAt: null };
  });

  const msg = {
    text, from: currentUserName || 'מנהל',
    // 2026-10-07, #264: מבחין בין הודעת מנהל להודעת מדריך (כותרת ההתרעה אצל הנמען).
    // הודעות ישנות בלי השדה ממשיכות להיחשב "מהמנהל".
    fromRole: (currentRole === 'admin') ? 'admin' : 'instructor',
    requiresReply, recipients,
    createdAt: Date.now(), expiresAt, permanent: !expiresAt
  };

  try {
    // Fix #104: a message composed while testing in demo mode must never land in the
    // real Firebase `messages/` node -- write it to the same demo-only cache that
    // _startMsgListener() reads in demo mode instead.
    if (_isDemoMode()) {
      const id = 'demo_sent_' + Date.now();
      let all = {};
      try { all = JSON.parse(localStorage.getItem(DEMO_PREFIX+'messages') || '{}'); } catch(e) {}
      all[id] = msg;
      localStorage.setItem(DEMO_PREFIX+'messages', JSON.stringify(all));
      _msgsCache = all;
      _refreshMsgBadge();
      if (document.getElementById('msgDrawer')?.classList.contains('open')) _renderMsgDrawer();
    } else if (window._fbDb) {
      await window._fbDb.ref('messages').push(msg);
    }
    showToast(`✅ הודעה נשלחה ל-${selected.length} נמענים`, 'success');
    _logAction('send_message', `נשלח ל-${selected.length} נמענים: ${selected.join(', ')}`);
    // Clear form
    const ta = document.getElementById('msgComposeText');
    if (ta) ta.value = '';
    document.querySelectorAll('.msgRecipientChk').forEach(c => c.checked = false);
    const allChk = document.getElementById('msgSelectAll');
    if (allChk) allChk.checked = false;
  } catch(e) {
    showToast('שגיאה בשליחה', 'error');
    console.warn('_sendMsg:', e);
  }
}

async function _markMsgRead(msgId) {
  const me = _msgKey(currentUserName);
  try {
    if (window._fbDb) {
      await window._fbDb.ref(`messages/${msgId}/recipients/${me}`).update({
        read: true, readAt: Date.now()
      });
    }
  } catch(e) { console.warn('_markMsgRead:', e); }
}

async function _markMsgReadAdmin(msgId) {
  try {
    if (window._fbDb) {
      await window._fbDb.ref(`messages/${msgId}/recipients/מנהל`).update({
        read: true, readAt: Date.now()
      });
    }
  } catch(e) { console.warn('_markMsgReadAdmin:', e); }
}

async function _sendMsgReply(msgId) {
  const inp = document.getElementById(`msgReply_${msgId}`);
  const reply = inp?.value.trim();
  if (!reply) { showToast('יש לכתוב תגובה', 'warning'); return; }
  const me = _msgKey(currentUserName);
  try {
    if (window._fbDb) {
      await window._fbDb.ref(`messages/${msgId}/recipients/${me}`).update({
        reply, read: true, readAt: Date.now(), repliedAt: Date.now()
      });
    }
    showToast('✅ תגובה נשלחה', 'success');
  } catch(e) {
    showToast('שגיאה בשליחת תגובה', 'error');
    console.warn('_sendMsgReply:', e);
  }
}

async function _deleteMsg(msgId) {
  if (!safeConfirm('למחוק הודעה זו לכל הנמענים?')) return;
  try {
    if (window._fbDb) await window._fbDb.ref(`messages/${msgId}`).remove();
    showToast('🗑️ הודעה נמחקה', 'info');
  } catch(e) {
    showToast('שגיאה במחיקה', 'error');
  }
}

function _toggleAllMsgBulk(section, checked) {
  document.querySelectorAll('.msgBulkChk[data-section="'+section+'"]').forEach(c => c.checked = checked);
  _updateMsgBulkBar(section);
}

function _updateMsgBulkBar(section) {
  const all = document.querySelectorAll('.msgBulkChk[data-section="'+section+'"]');
  const chks = document.querySelectorAll('.msgBulkChk[data-section="'+section+'"]:checked');
  const barId = section === 'incoming' ? 'msgBulkBarIncoming' : 'msgBulkBarSent';
  const countId = section === 'incoming' ? 'msgBulkCountIncoming' : 'msgBulkCountSent';
  const selectAllId = section === 'incoming' ? 'msgSelectAllIncoming' : 'msgSelectAllSent';
  const bar = document.getElementById(barId);
  const countEl = document.getElementById(countId);
  const selectAllEl = document.getElementById(selectAllId);
  if (selectAllEl) selectAllEl.checked = all.length > 0 && chks.length === all.length;
  if (!bar) return;
  if (chks.length > 0) {
    bar.style.display = 'flex';
    if (countEl) countEl.textContent = chks.length + ' נבחרו';
  } else {
    bar.style.display = 'none';
  }
}

async function _deleteSelectedMsgs(section) {
  const chks = [...document.querySelectorAll('.msgBulkChk[data-section="'+section+'"]:checked')];
  if (!chks.length) return;
  if (!safeConfirm('למחוק ' + chks.length + ' הודעות נבחרות? הפעולה סופית.')) return;
  try {
    if (window._fbDb) {
      await Promise.all(chks.map(c => window._fbDb.ref('messages/' + c.dataset.id).remove()));
    }
    showToast('🗑️ ' + chks.length + ' הודעות נמחקו', 'info');
  } catch(e) {
    showToast('שגיאה במחיקה', 'error');
    console.warn('_deleteSelectedMsgs:', e);
  }
}

// Send message to admin from employee
async function _sendMsgToAdmin() {
  const ta = document.getElementById('msgToAdminText');
  const text = ta?.value.trim();
  if (!text) { showToast('יש לכתוב הודעה', 'warning'); return; }

  const msg = {
    text,
    from: currentUserName || 'עובד',
    fromRole: currentRole || 'instructor',
    toAdmin: true,
    requiresReply: false,
    recipients: { 'מנהל': { name: 'מנהל', read: false, reply: '', readAt: null } },
    createdAt: Date.now(),
    permanent: true
  };

  try {
    // Fix #104: same demo-safety fix as _sendMsg() -- never let a demo-mode test
    // message reach the real Firebase `messages/` node.
    if (_isDemoMode()) {
      const id = 'demo_sent_' + Date.now();
      let all = {};
      try { all = JSON.parse(localStorage.getItem(DEMO_PREFIX+'messages') || '{}'); } catch(e) {}
      all[id] = msg;
      localStorage.setItem(DEMO_PREFIX+'messages', JSON.stringify(all));
      _msgsCache = all;
      _refreshMsgBadge();
      if (document.getElementById('msgDrawer')?.classList.contains('open')) _renderMsgDrawer();
    } else if (window._fbDb) {
      await window._fbDb.ref('messages').push(msg);
    }
    if (ta) ta.value = '';
    showToast('✅ ההודעה נשלחה למנהל', 'success');
    _logAction('send_message_to_admin', text.slice(0,80));
  } catch(e) {
    showToast('שגיאה בשליחה', 'error');
    console.warn('_sendMsgToAdmin:', e);
  }
}

// Render inline message banner inside instrView (for instructors/mentors)
// Friendly greeting for real login (instructor/mentor) — by time of day + first name
function _renderUserGreeting(name, elId) {
  const el = document.getElementById(elId || 'userGreeting');
  if (!el || !name) return;
  const firstName = name.trim().split(' ')[0];
  const h = new Date().getHours();
  let icon, label;
  if (h < 12) { icon='☀️'; label='בוקר טוב'; }
  else if (h < 17) { icon='🌤️'; label='צהריים טובים'; }
  else if (h < 21) { icon='🌆'; label='ערב טוב'; }
  else { icon='🌙'; label='לילה טוב'; }
  el.textContent = `${icon} ${label}, ${firstName}!`;
  el.style.display = 'block';
}

function _hideUserGreeting() {
  const el = document.getElementById('userGreeting');
  if (el) el.style.display = 'none';
}

function _renderInstrMsgBanner() {
  const me = currentUserName;
  if (!me || currentRole === 'admin') return;

  // Find unread messages for me
  const myUnread = Object.entries(_msgsCache)
    .filter(([,msg]) => msg?.recipients?.[_msgKey(me)] && !msg.recipients[_msgKey(me)].read)
    .sort((a,b) => (b[1].createdAt||0)-(a[1].createdAt||0));

  let bannerId = 'instrMsgBanner';
  let anchor = document.getElementById('todayTasksCard');
  if (!anchor) return;

  let banner = document.getElementById(bannerId);
  if (!banner) {
    banner = document.createElement('div');
    banner.id = bannerId;
    anchor.parentNode.insertBefore(banner, anchor);
  }

  if (!myUnread.length) { banner.innerHTML = ''; banner.style.display = 'none'; return; }

  banner.style.display = 'block';
  // 2026-10-07, #264, לפי בקשת לביא: עיצוב כמו התרעת "טפסי סיכום יום חסרים" —
  // גופן 12.5px, שורת כותרת עם קו מפריד, תוכן ההודעה מתחת, וכפתור "קראתי" בקצה
  // השמאלי של שורת ההודעה (במקום ה-✕ שם). הצבעים הצהובים נשארו.
  banner.innerHTML = myUnread.map(([id, msg]) => {
    const fromInstr = msg.fromRole === 'instructor' && msg.from;
    const title = fromInstr ? 'הודעה מ' + _esc(msg.from) : 'הודעה מהמנהל';
    const needsReply = msg.requiresReply && !msg.recipients[_msgKey(me)].reply;
    return `
    <div class="instr-msg-banner" style="margin-bottom:8px;padding:0;overflow:hidden;">
      <div style="padding:7px 12px;font-weight:bold;color:#856404;font-size:12.5px;border-bottom:1px solid #f0d78c;">📌 ${title}</div>
      <div style="padding:7px 12px;font-size:12.5px;display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
        <div style="flex:1;min-width:0;">
          <div style="color:#333;white-space:pre-wrap;line-height:1.5;">${_esc(msg.text||'')}</div>
          ${needsReply ? `
            <div style="display:flex;gap:6px;margin-top:7px;">
              <input id="bannerReply_${id}" type="text" placeholder="כתוב תגובה..."
                style="flex:1;padding:5px 10px;border:1.5px solid #ddd;border-radius:7px;font-size:12px;direction:rtl;">
              <button onclick="_sendMsgReply('${id}')"
                style="padding:5px 10px;background:var(--primary);color:white;border:none;border-radius:7px;cursor:pointer;font-size:12px;width:auto;">שלח</button>
            </div>` : ''}
        </div>
        <button onclick="_markMsgRead('${id}')" title="סמן כנקרא"
          style="flex-shrink:0;padding:3px 10px;background:#eafaf1;border:1.5px solid #27ae60;color:#1a7a42;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;width:auto;white-space:nowrap;">✓ קראתי</button>
      </div>
    </div>`;
  }).join('');
}


// Load milestone pass map from Firebase into window._milestonePassMap
async function _loadMilestonePassMap() {
    window._milestonePassMap = {};
    // Firebase first
    if (window._fbDb) {
        try {
            const snap = await window._fbDb.ref('settings/milestones').once('value');
            if (snap.exists()) {
                const val = snap.val();
                Object.keys(val).forEach(tid => {
                    window._milestonePassMap[tid] = {};
                    if (typeof val[tid] === 'object') {
                        // 2026-09-09, לפי בקשת לביא: chinuch-ms הוסר. גם תוקן פה תוך כדי —
                        // testOrbus מעולם לא נטען בחזרה למפה הזו (רק test10/30/50/chinuch-ms
                        // היו ברשימה), למרות שסימון ידני ע"י בוחן כן נשמר ל-Firebase תחת
                        // המפתח הזה — כך שהסימון "אבד" בפועל בכל טעינת עמוד מחדש.
                        ['test10','test30','test50','testOrbus'].forEach(k => {
                            if (val[tid][k] === true) window._milestonePassMap[tid][k] = true;
                        });
                    }
                });
            }
        } catch(e) { console.warn('_loadMilestonePassMap:', e); }
    }
    // localStorage fallback/merge
    const _localOnly = []; // {fbKey, key} — קיים מקומית אך לא אושר שהגיע ל-Firebase
    try {
        const raw = localStorage.getItem('v100_milestones');
        if (raw) {
            const ls = JSON.parse(raw);
            // 2026-10-06, #259: מפתחות ישנים ב-localStorage (מלפני התיקון) עלולים
            // עדיין להיות במבנה ה-id הלא-מסונן (עם נקודה) — ממפים דרך _fbKey
            // כדי שימשיכו להצטרף לאותה "דלי" כמו שדשבורד/תיק חניך קוראים ממנה.
            const _fk = (typeof TraineeSystem !== 'undefined' && TraineeSystem._fbKey) ? TraineeSystem._fbKey : (s => String(s).replace(/[.#$/\[\]]/g, '_'));
            Object.keys(ls).forEach(tid => {
                const k = _fk(tid);
                const fromFirebase = window._milestonePassMap[k] || {};
                Object.keys(ls[tid] || {}).forEach(key => {
                    if (ls[tid][key] === true && fromFirebase[key] !== true) _localOnly.push({ fbKey: k, key });
                });
                if (!window._milestonePassMap[k]) window._milestonePassMap[k] = {};
                Object.assign(window._milestonePassMap[k], ls[tid]);
            });
        }
    } catch(e) {}
    // 2026-10-06, #259: ריפוי-עצמי חד-פעמי — סימונים שהיו "תקועים" רק מקומית
    // (בדיוק באג #259: id עם נקודה גרם לכשלון שקט בכתיבה ל-Firebase) מועלים
    // כעת ברקע, בלי לחכות שלביא ילחץ שוב ידנית על כל אחד מהם בנפרד.
    if (_localOnly.length && window._fbDb) {
        let pushed = 0;
        for (const { fbKey, key } of _localOnly) {
            try {
                await window._fbDb.ref('settings/milestones/' + fbKey + '/' + key).set(true);
                pushed++;
            } catch(e) { console.warn('_loadMilestonePassMap self-heal push failed:', fbKey, key, e); }
        }
        if (pushed && typeof showToast === 'function') {
            showToast(`🔄 ${pushed} סימוני טסט שהיו תקועים מקומית הועלו עכשיו ל-Firebase`, 'info');
        }
    }
}

// Get milestone mode for a key (from TraineeSystem settings)
// 2026-09-09, לפי בקשת לביא: מצב 'block' הוסר לחלוטין מהמערכת (היה מיושם
// רק בפאנל השיעור הידני ולא בטופס סיכום יום — חוסר-אחידות מסוכן, ר' דיון
// עם לביא). כל ערך 'block' ישן (שנשאר ב-Firebase לפני המיגרציה בטעינה)
// מטופל כאן כ-'warn' באופן מגונן, כדי שאף קריאה במערכת לא תחסום בפועל.
function _getMilestoneMode(key) {
    const ms = (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings?.milestones) || {};
    const mode = ms[key] || 'warn';
    return mode === 'block' ? 'warn' : mode;
}

// Check if trainee has passed a milestone (manual override OR lesson count)
// Task 4: helper to read configured milestone threshold (falls back to default)
function _getMilestoneThreshold(key, fallback) {
    if (typeof TraineeSystem !== 'undefined' && TraineeSystem.settings && TraineeSystem.settings.milestoneThresholds) {
        const v = TraineeSystem.settings.milestoneThresholds[key];
        if (typeof v === 'number' && v > 0) return v;
    }
    return fallback;
}

