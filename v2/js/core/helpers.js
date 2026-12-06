function _localDateStr(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function _esc(s){if(s==null)return '';return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');}
function _toMin(v){if(v==null)return 0;if(typeof v==='number')return v;if(v instanceof Date)return v.getHours()*60+v.getMinutes();const s=String(v);if(/^\d{1,2}:\d{2}$/.test(s)){const[h,m]=s.split(':').map(Number);return h*60+m;}return 0;}

// ══════════════════════════════════════════════════
// 2026-08-31, לפי בקשת לביא: "ⓘ" קטן ליד שם מיומנות (טופס סיכום יום, תיק
// חניך — תיבות דירוג ורשימת היסטוריה) שמציג את ההסבר שהוגדר לה בהגדרות
// (settings.skills[].desc). ריחוף פותח/סוגר במחשב; לחיצה נועלת פתוח עד
// לחיצה חוזרת/לחיצה מחוץ לחלון — כדי שיעבוד גם במסך מגע. לא מוצג כלל אם
// אין desc למיומנות הזו (כדי לא לבלבל לפני שלביא ימלא הסברים).
// ══════════════════════════════════════════════════
function _skillHelpIcon(name, desc) {
    if (!desc) return '';
    return `<span class="skill-help-btn" data-shp-name="${_esc(name)}" data-shp-desc="${_esc(desc)}"
                onclick="event.stopPropagation();_skillHelpToggle(this)"
                onmouseenter="_skillHelpShow(this)" onmouseleave="_skillHelpHideIfNotPinned(this)"
                title="מה נכלל בדירוג מיומנות זו"
                ><svg viewBox="0 0 20 20" width="9" height="9" style="display:block;"><circle cx="10" cy="4.6" r="2.1" fill="currentColor"/><rect x="7.9" y="8.3" width="4.2" height="10.2" rx="1.6" fill="currentColor"/></svg></span>`;
}
let _skillHelpPopEl = null, _skillHelpPinnedBtn = null;
function _skillHelpClosePopover() { if (_skillHelpPopEl) { _skillHelpPopEl.remove(); _skillHelpPopEl = null; } }
function _skillHelpUnpin() { _skillHelpClosePopover(); _skillHelpPinnedBtn = null; }
function _skillHelpOpen(btn) {
    _skillHelpClosePopover();
    const name = btn.getAttribute('data-shp-name') || '';
    const desc = btn.getAttribute('data-shp-desc') || '';
    if (!desc) return;
    const pop = document.createElement('div');
    pop.className = 'skill-help-popover';
    pop.innerHTML = '<span class="shp-close" onclick="event.stopPropagation();_skillHelpUnpin()">✕</span><b>' + name + '</b><br>' + desc;
    document.body.appendChild(pop);
    const r = btn.getBoundingClientRect();
    let left = r.right - pop.offsetWidth;
    let top = r.bottom + 6;
    if (left < 8) left = 8;
    if (left + pop.offsetWidth > window.innerWidth - 8) left = window.innerWidth - pop.offsetWidth - 8;
    if (top + pop.offsetHeight > window.innerHeight - 8) top = r.top - pop.offsetHeight - 6;
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
    _skillHelpPopEl = pop;
}
function _skillHelpShow(btn) { if (_skillHelpPinnedBtn && _skillHelpPinnedBtn !== btn) return; _skillHelpOpen(btn); }
function _skillHelpHideIfNotPinned(btn) { if (_skillHelpPinnedBtn === btn) return; _skillHelpClosePopover(); }
function _skillHelpToggle(btn) {
    if (_skillHelpPinnedBtn === btn) { _skillHelpUnpin(); return; }
    _skillHelpPinnedBtn = btn;
    _skillHelpOpen(btn);
}
document.addEventListener('click', (e) => {
    if (_skillHelpPinnedBtn && !e.target.closest('.skill-help-popover') && !e.target.closest('.skill-help-btn')) _skillHelpUnpin();
});








// ═══════════════════════════════════════════════════════════
// SCHEMA MIGRATION
// ═══════════════════════════════════════════════════════════
const _LS_SCHEMA_VERSION = 3;
function _migrateLocalStorage(){
  try{
    const ver=parseInt(localStorage.getItem('v100_schema_ver')||'0',10);
    if(ver>=_LS_SCHEMA_VERSION)return;
    // v0→v1: migrate legacy 'sched' key → 'v100_sched_all'
    if(ver<1){try{const s=localStorage.getItem('sched');if(s&&!localStorage.getItem('v100_sched_all'))localStorage.setItem('v100_sched_all',s);}catch(e){}}
    // v1→v2: normalize trips_ arrays → object format
    if(ver<2){try{Object.keys(localStorage).filter(k=>k.startsWith('trips_')).forEach(k=>{try{const r=localStorage.getItem(k);if(r){const p=JSON.parse(r);if(Array.isArray(p)){const o={};p.forEach((t,i)=>{o[t.id||('t'+i)]=t;});localStorage.setItem(k,JSON.stringify(o));}}}catch(e){}});}catch(e){}}
    // v2→v3: normalize instrStatus_ to always be objects
    if(ver<3){try{Object.keys(localStorage).filter(k=>k.startsWith('instrStatus_')).forEach(k=>{try{const r=localStorage.getItem(k);if(r){const p=JSON.parse(r);if(Array.isArray(p)){localStorage.setItem(k,JSON.stringify({}));}}}catch(e){}});}catch(e){}}
    localStorage.setItem('v100_schema_ver',String(_LS_SCHEMA_VERSION));
    console.log('[V100] localStorage migrated to schema v'+_LS_SCHEMA_VERSION);
  }catch(e){console.warn('[V100] migration error:',e);}
}

// ═══════════════════════════════════════════════════════════
// EVENT BUS — decoupled render coordination
// Usage: _bus.emit('trips_changed') triggers all registered renders
// Register: _bus.on('trips_changed', renderLog)
// ═══════════════════════════════════════════════════════════
const _bus={
  _h:{},
  on(e,fn){(this._h[e]=this._h[e]||[]).push(fn);},
  off(e,fn){if(this._h[e])this._h[e]=this._h[e].filter(f=>f!==fn);},
  emit(e,d){(this._h[e]||[]).forEach(fn=>{try{fn(d);}catch(err){console.warn('[bus]',e,err);}});}
};
// ─── Event constants ────────────────────────────────────────
const EV_TRIPS   ='trips_changed';   // trips array mutated
const EV_SCHED   ='sched_changed';   // schedData mutated
const EV_INSTRS  ='instrs_changed';  // _instrNames mutated

