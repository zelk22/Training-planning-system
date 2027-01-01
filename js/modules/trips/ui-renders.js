// ╔══════════════════════════════════════════════════════════╗
// ║  MODULE: ui-renders  (log, timeline, calendar, gantt)    ║
// ╚══════════════════════════════════════════════════════════╝

function renderLog(){

  const b=document.getElementById('logBody');

  if(trips.length===0){b.innerHTML='<tr><td colspan="8" style="color:#aaa;padding:18px;text-align:center;">אין נסיעות רשומות</td></tr>';renderTimeline();return;}

  // Sort (manager only)
  const _sortByStart=(arr)=>arr.sort((a,b)=>{
    const aM=(a.timeline&&a.timeline[0])?(a.timeline[0].startMin??a.timeline[0].start??999):999;
    const bM=(b.timeline&&b.timeline[0])?(b.timeline[0].startMin??b.timeline[0].start??999):999;
    return aM-bM;
  });
  let _renderTrips=currentRole==='instructor'
    ?_sortByStart([...trips].filter(t=>t.name===currentUserName))
    :_sortByStart([...trips]);
  // For instructor: pre-compute myTrips for status button index
  const _myTripsForBtn=trips.filter(t=>t.name===currentUserName)
    .sort((a,b)=>(a.timeline[0]?.startMin||0)-(b.timeline[0]?.startMin||0));
  if(currentRole==='admin'){
    const _sortBy=(document.getElementById('logSortBy')?.value)||'default';
    const _toM=str=>{const[h,m]=(str||'00:00').split(':');return+h*60+ +m;};
    const _endM=t=>t.timeline?.length?t.timeline[t.timeline.length-1].endMin:9999;
    if(_sortBy==='name') _renderTrips.sort((a,b)=>(a.name||'').localeCompare(b.name||'','he'));
    else if(_sortBy==='start') _renderTrips.sort((a,b)=>_toM(a.startStr)-_toM(b.startStr));
    else if(_sortBy==='end') _renderTrips.sort((a,b)=>_endM(a)-_endM(b));
    else if(_sortBy==='next') _renderTrips.sort((a,b)=>(_endM(a)+75)-(_endM(b)+75));
  }

  b.innerHTML=_renderTrips.map(t=>{

    if(!t.timeline||!t.timeline.length){

      return`<tr id="row-${t.id}">

        <td data-label="מדריך"><b>${t.name||'?'}</b></td>

        <td colspan="7" style="color:#aaa;font-size:12px;">נסיעה ללא נתוני מסלול</td>

        <td><button class="btn-sm del" onclick="delTrip('${t.id}')" title="מחק נסיעה">🗑️</button></td>

      </tr>`;

    }

    const last=t.timeline[t.timeline.length-1];

    const endMin=last.endMin||0;

    // Fix (2026-08-23, per Lavi): 'DEPOT' עצמו מכיל את האות 'O' — הבדיקה הישנה
    // הייתה תופסת אותה בטעות כ"הדסה" (includes('O')) לפני שהגיעה לברירת המחדל
    // "דיפו". בודקים isDepotLesson במפורש קודם כל.
    const loc=t.isDepotLesson?'דיפו':(last.id.includes('N')?'נווה יעקב':last.id.includes('O')?'הדסה':'דיפו');

    const routeStr=_routeLabel(t);

    // 2026-08-27: משתמש ב-_tripLessonStats המשותף (כולל override ידני אם קיים)
    // במקום הנוסחה הידנית — ראה הערה ליד ההגדרה.
    const lessons=_tripLessonStats(t).lessons.toFixed(1);

    const delayTag=t.delayMin>0?`<span style="color:var(--warning);font-size:11px;"> (+${t.delayMin} דק')</span>`:'';

    const _myKey2=(currentUserName||'').replace(/[.#$[\]/]/g,'_');
    const _mySt2=instrStatuses?.[_myKey2]||{status:'pending',tripIdx:-1};
    const tIdx=currentRole==='instructor'?_myTripsForBtn.indexOf(t):_renderTrips.indexOf(t);
    const _nowMin=new Date().getHours()*60+new Date().getMinutes();
    const isOnThisTrip=_mySt2.status==='on-trip'&&_mySt2.tripIdx===tIdx;
    const isOnAnyTrip=_mySt2.status==='on-trip';

    // Manager status badge
    const _instrKey=(t.name||'').replace(/[.#$[\]/]/g,'_');
    const _instrSt=(instrStatuses&&instrStatuses[_instrKey])||{};
    const _instrTrips=_renderTrips.filter(x=>x.name===t.name);
    const _instrTripAtIdx=_instrTrips[_instrSt.tripIdx];
    const _confirmedSet=(_instrSt.confirmedTrips)||{};
    const _instrTripIdx2=_instrTrips.findIndex(x=>x.id===t.id);
    const _isThisTrip=_instrTripIdx2>=0&&(!!_confirmedSet[_instrTripIdx2]||(_instrTripAtIdx&&_instrTripAtIdx.id===t.id));
    const _mgrStl='width:82px;padding:4px 0;border:none;border-radius:7px;cursor:pointer;font-size:11px;font-weight:bold;';
    const _nowM2=new Date().getHours()*60+new Date().getMinutes();
    const _startMin2=timeToMin(t.startStr||'00:00');
    const _endMin2=t.timeline?.length?t.timeline[t.timeline.length-1].endMin||0:0;
    const _mgrTripStarted=currentDate===_localDateStr(new Date())&&_startMin2<=_nowM2;
    const _mgrTripPast=currentDate===_localDateStr(new Date())&&_endMin2<_nowM2;

    const _isToday = currentDate===_localDateStr(new Date());
    const _isPastDate = currentDate<_localDateStr(new Date());
    // Trip is truly done only if end time has passed (prevents future trips showing בוצע)
    const _tripTrulyEnded = _isPastDate || (_isToday && _endMin2>0 && _endMin2<=_nowM2);
    // "בנסיעה" only valid for today's live view
    const _canBeOnTrip = _isToday;

    let _mgr_statusBadge='';
    if(_instrSt.status==='returned'&&_isThisTrip&&_tripTrulyEnded){
      // Completed AND trip time has passed
      _mgr_statusBadge='<span style="font-size:12px;color:#27ae60;font-weight:bold;">✓ בוצע</span>';
    } else if(_instrSt.status==='on-trip'&&_isThisTrip&&_canBeOnTrip&&!_mgrTripPast){
      // Instructor pressed יצאתי and trip is still running → show live status
      _mgr_statusBadge='<span style="font-size:12px;color:#e74c3c;font-weight:bold;">🚇 בנסיעה</span>';
    } else if(_isToday&&_mgrTripPast&&!(_instrSt.status==='returned'&&_isThisTrip)){
      // Trip ended without confirmation (includes: on-trip+ended, or never confirmed)
      // Today: past trip not yet confirmed
      _mgr_statusBadge='<button onclick="_mgrConfirmTrip(\''+t.id+'\',\''+t.name+'\')" style="'+_mgrStl+'background:#e74c3c;color:white;">⚠️ אשר נסיעה</button>';
    } else if(_isToday&&_mgrTripStarted&&!_isThisTrip){
      // Today: trip started, awaiting instructor
      _mgr_statusBadge='<span style="font-size:11px;color:#888;">ממתין...</span>';
    } else if(_isPastDate&&_isThisTrip){
      // Past date: confirmed trips show בוצע regardless of instrStatuses currency
      _mgr_statusBadge='<span style="font-size:12px;color:#27ae60;font-weight:bold;">✓ בוצע</span>';
    } else if(_isPastDate&&!_isThisTrip){
      // Past date: unconfirmed trip
      _mgr_statusBadge='<span style="font-size:11px;color:#aaa;">—</span>';
    }
    const isPast=currentDate===_localDateStr(new Date())&&(t.timeline?.length?(t.timeline[t.timeline.length-1]?.endMin||0)<_nowMin:false);

    // Pre-compute trip buttons (avoid nested template literals)
    // יצאתי button: shown in departure time cell
    // Single status button for instructor
    let _tripStatusBtn='';
    if(currentRole==='instructor'){
      if(isOnThisTrip){
        // Currently on this trip — show חזרתי
        _tripStatusBtn='<button onclick="_doChazarti('+tIdx+')" style="width:80px;padding:5px 0;background:#e74c3c;color:white;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;">🏁 חזרתי</button>';
      } else if(!isOnAnyTrip){
        // Not on any trip — show יצאתי for this trip
        _tripStatusBtn='<button onclick="_trySetOnTrip('+tIdx+')" style="width:80px;padding:5px 0;background:#27ae60;color:white;border:none;border-radius:6px;cursor:pointer;font-size:12px;font-weight:bold;">✅ יצאתי</button>';
      } else {
        // On a DIFFERENT trip — show grayed out status
        _tripStatusBtn='<span style="font-size:11px;color:#aaa;">בנסיעה אחרת</span>';
      }
    }


    return`<tr id="row-${t.id}">

      <td data-label="מדריך"><b>${_esc(t.name)}</b></td>

      <td data-label="מסלול">${t.isDepotLesson
        ? `<small style="cursor:pointer;color:#16a085;text-decoration:underline dotted;" onclick="toggleDepotChecklist('${t.id}','admin')" title="לחץ לסימון שיעורי דיפו">${_esc(routeStr)}</small>`
        : `<small title="${_esc(routeStr)}">${_esc(routeStr.length>22?routeStr.slice(0,22)+'…':routeStr)}</small>`}</td>

      <td data-label="יציאה">${t.startStr}${delayTag}</td>

      <td data-label="סיום">${toHHMM(endMin)}</td>

      <td style="color:var(--danger);font-weight:bold;">${toHHMM(endMin+75)}</td>

      <td data-label="שיעורים" style="font-weight:bold;color:var(--primary);">${lessons}</td>

      <td data-label="מיקום">${loc}</td>

      <td id="delayCell_${t.id}" style="display:none;text-align:center;font-size:11px;" data-delay="${t.delayMin||0}" data-reason="${_esc(t.delayNote||t.routeVariant&&t.routeVariant>0?'שינוי מסלול: '+(t.delayNote||''):'')}" data-route-change="${t.routeVariant&&t.routeVariant>0?1:0}"></td>
      <td style="text-align:center;padding:4px;">${_mgr_statusBadge}</td>

      <td style="white-space:nowrap;">
          <button class="btn-sm edit" onclick="openTripEditModal('${t.id}')" title="ערוך נסיעה">✏️</button>

          <button class="btn-sm delay" onclick="openDelayModal('${t.id}')" title="הוסף עיכוב">⏱️</button>

          <button class="btn-sm del" onclick="delTrip('${t.id}')" title="מחק נסיעה">🗑️</button>
          <button class="btn-sm tsd-add-trip" onclick="openTraineeAssign('${t.id}')" title="שיוך חניך לנסיעה">➕ חניך</button>${!t.isDepotLesson?`<button class="btn-sm" onclick="_manualConvertToDepot('${t.id}')" title="המר לשיעור דיפו" style="background:#16a085;color:white;border-color:#16a085;">🏭</button>`:''}</td>

    </tr>${t.isDepotLesson ? `<tr id="depotChecklist_admin_${t.id}" style="display:none;background:#f4fdf9;">
      <td colspan="10" style="padding:10px 16px;">
        <div style="font-size:12px;color:#16a085;font-weight:bold;margin-bottom:6px;">🏭 שיעורי דיפו — סמן שיעורים שבוצעו בפועל (ללא שעות קבועות):</div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          ${Array.from({length:6}, (_,i)=>{
              const item=(t.depotChecklist&&t.depotChecklist[i])||{done:false};
              return `<label style="display:flex;align-items:center;gap:5px;font-size:12px;background:${item.done?'#d4f7e8':'white'};border:1px solid ${item.done?'#27ae60':'#ddd'};border-radius:7px;padding:5px 10px;cursor:pointer;">
                <input type="checkbox" ${item.done?'checked':''} onchange="toggleDepotItem('${t.id}',${i})" style="width:14px;height:14px;margin:0;accent-color:#27ae60;">
                שיעור ${i+1}
              </label>`;
            }).join('')}
        </div>
      </td>
    </tr>` : ''}`;

  }).join('');

  renderTimeline();

  renderDashboard();

}

// ═══════════════════════════════════════════════════════════

// TIMELINE

// ═══════════════════════════════════════════════════════════

let _nowTimer=null;

function startNowLineTimer(){if(_nowTimer)clearInterval(_nowTimer);_nowTimer=setInterval(renderTimeline,30000);}

function renderTimeline(){

  const grid=document.getElementById('ganttGrid');

  // Skip render if the admin timeline section is collapsed — will render on open
  const adminDetails=document.getElementById('timelineSectionAdmin');
  if(adminDetails&&adminDetails.contains(grid)&&!adminDetails.open){
    if(trips.length===0){grid.innerHTML='<div class="gantt-empty">אין נסיעות להצגה</div>';}
    return;
  }

  if(trips.length===0){grid.innerHTML='<div class="gantt-empty">אין נסיעות להצגה</div>';return;}

  let minM=Infinity,maxM=-Infinity;

  trips.forEach(t=>{

    if(!t.timeline||!t.timeline.length)return;

    minM=Math.min(minM,t.timeline[0].startMin);

    maxM=Math.max(maxM,t.timeline[t.timeline.length-1].endMin);

  });

  if(minM===Infinity){grid.innerHTML='<div class="gantt-empty">אין נסיעות להצגה</div>';return;}

  minM=Math.max(0,minM-15); maxM=Math.min(24*60,maxM+15);

  const span=maxM-minM||1;

  const gap=parseInt(document.getElementById('gapV').value)||40;

  const segMap={};

  trips.forEach(t=>t.timeline.forEach(seg=>{

    if(!segMap[seg.id])segMap[seg.id]=[];

    segMap[seg.id].push({startMin:seg.startMin,tripId:t.id});

  }));

  function isConflict(segId,startMin,myId){

    return (segMap[segId]||[]).some(o=>o.tripId!==myId&&Math.abs(o.startMin-startMin)<gap);

  }

  // Show tick every 30 min (not every 15) to avoid label clutter
  const tickInterval = span > 360 ? 60 : span > 180 ? 30 : 15;
  const ticks=[];

  for(let m=Math.ceil(minM/tickInterval)*tickInterval;m<=maxM;m+=tickInterval)ticks.push(m);

  const nowM=new Date().getHours()*60+new Date().getMinutes();

  const nowPct=((nowM-minM)/span)*100;

  const showNow=nowM>=minM&&nowM<=maxM;

  const tickLabelHtml=ticks.map(m=>{

    const pct=((m-minM)/span)*100;

    return `<div style="position:absolute;left:${pct}%;transform:translateX(-50%);font-size:11px;color:#555;white-space:nowrap;font-weight:600;background:rgba(255,255,255,.85);padding:0 2px;border-radius:3px;">${toHHMM(m)}</div>`;

  }).join('');

  const tickLineHtml=ticks.map(m=>{

    const pct=((m-minM)/span)*100;

    return `<div style="position:absolute;top:0;bottom:0;left:${pct}%;width:1px;background:#e8e8e8;pointer-events:none;z-index:0;"></div>`;

  }).join('');

  const nowLineHtml=showNow?`<div style="position:absolute;top:-2px;bottom:-2px;left:${nowPct}%;width:2px;background:rgba(231,76,60,.6);z-index:4;pointer-events:none;"><div style="position:absolute;top:-16px;left:50%;transform:translateX(-50%);font-size:9px;color:#e74c3c;white-space:nowrap;font-weight:bold;">עכשיו</div></div>`:'';

  const rowsHtml=trips.map(t=>{

    const blocks=t.timeline.map(seg=>{

      const l=((seg.startMin-minM)/span)*100;

      const w=((seg.endMin-seg.startMin)/span)*100;

      const type=seg.id.replace(/\d/g,'');

      const cf=isConflict(seg.id,seg.startMin,t.id);

      const colorMap={N:'#2980b9',L:'#27ae60',O:'#e67e22',D:'#7f8c8d'};

      const bg=colorMap[type]||'#95a5a6';

      const cfStyle=cf?'outline:2px solid #c0392b;outline-offset:-2px;':'';

      const lbl=w>5?seg.id:'';

      return `<div style="position:absolute;left:${l}%;width:${Math.max(w,1)}%;height:100%;background:${bg};border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:bold;color:white;overflow:hidden;z-index:2;${cfStyle}" title="${seg.id}: ${toHHMM(seg.startMin)}–${toHHMM(seg.endMin)}">${lbl}</div>`;

    }).join('');

    const turnBlocks=[];

    let ptr2=t.timeline.length>0?t.timeline[0].startMin:0;

    t.route.forEach(s=>{

      if(s.id==='TURN'||s.id==='TURN_ORA'){

        const l=((ptr2-minM)/span)*100;const w=(s.t/span)*100;

        turnBlocks.push(`<div style="position:absolute;left:${l}%;width:${Math.max(w,0.8)}%;height:100%;background:#c0392b;opacity:.75;border-radius:3px;z-index:2;" title="${_esc(s.label)}"></div>`);

      }

      ptr2+=s.t;

    });

    return `<div class="gantt-row">

      <div class="gantt-name" title="${_esc(t.name)}">${_esc(t.name)||'?'}</div>

      <div class="gantt-track">${tickLineHtml}${nowLineHtml}${blocks}${turnBlocks.join('')}</div>

    </div>`;

  }).join('');

  grid.innerHTML=`

    <div class="gantt-header-row">

      <div class="gantt-header-spacer"></div>

      <div class="gantt-header-ticks" style="position:relative;height:16px;">${tickLabelHtml}</div>

    </div>

    ${rowsHtml}`;

  if(currentRole==='instructor') renderGanttInto('ganttGridInstr');

}

// ═══════════════════════════════════════════════════════════

// DAY PLANNER

// ═══════════════════════════════════════════════════════════

function segSelectHtml(selectedVal,includeAny=false){

  const anyOpt=includeAny?`<option value="any" ${selectedVal==='any'?'selected':''}>כל מקום</option>`:'';

  return anyOpt+SEG_OPTIONS.map(s=>`<option value="${s}" ${selectedVal===s?'selected':''}>${s}</option>`).join('');

}

function addPlannerRow(){

  const defStart=7*60;

  const shiftLen=_settings.shiftLen||510;

  const minBreak=_settings.minBreak||75;

  const id=++plannerRowId;

  plannerRows.push({id,name:'',startMin:defStart,endMin:defStart+shiftLen,startSeg:'D3',endSeg:'any',breakMin:minBreak,status:'pending',_tripCount:0});

  renderPlannerTable();

}

function removePlannerRow(id){

  plannerRows=plannerRows.filter(r=>r.id!==id);

  renderPlannerTable();hidePlannerPreview();

}

function onShiftStartChange(id,val){

  const row=plannerRows.find(r=>r.id===id);if(!row)return;

  const startMin=timeToMin(val);

  row.startMin=startMin;

  row.endMin=startMin+(_settings.shiftLen||510);

  const endEl=document.getElementById(`pe_${id}`);

  if(endEl)endEl.value=toHHMM(row.endMin);

}

function onShiftEndChange(id,val){

  const row=plannerRows.find(r=>r.id===id);if(!row)return;

  let endMin=timeToMin(val);

  if(endMin<=row.startMin)endMin+=24*60;

  row.endMin=endMin;

}

function onPlannerField(id,field,val){

  const row=plannerRows.find(r=>r.id===id);if(row)row[field]=val;

}

function onPlannerName(id,val){

  const row=plannerRows.find(r=>r.id===id);if(!row)return;

  row.name=val;

  if(val.trim()&&trips.length>0){

    const last=[...trips].filter(t=>t.name===val.trim()).sort((a,b)=>b.id-a.id)[0];

    if(last&&last.timeline.length>0){

      const lastSeg=last.isDepotLesson?'D3':last.timeline[last.timeline.length-1].id;

      row.startSeg=lastSeg;

      const el=document.getElementById(`pss_${id}`);if(el)el.value=lastSeg;

    }

  }

}

function renderPlannerTable(){

  const tbody=document.getElementById('plannerBody');if(!tbody)return;

  if(plannerRows.length===0){

    tbody.innerHTML='<tr><td colspan="9" style="text-align:center;padding:24px;color:#aaa;font-size:13px;">לחץ <b>"+ הוסף מדריך"</b> כדי להתחיל בתכנון היום</td></tr>';

    return;

  }

  tbody.innerHTML=plannerRows.map((row,idx)=>{

    const color=instrColor(idx);

    let statusHtml='';

    if(row.status==='done') statusHtml=`<span class="p-status" style="color:var(--success);">✅ ${row._tripCount} נסיעות</span>`;

    else if(row.status==='conflict') statusHtml=`<span class="p-status" style="color:var(--warning);">⚠️ עם הגבלות</span>`;

    else if(row.status==='failed') statusHtml=`<span class="p-status" style="color:var(--danger);">❌ לא תוכנן</span>`;

    // Fixed route indicator
    const hasFixedRoute=!!(row._fixedRoute&&row._fixedRoute.length);

    const fixedSegs=hasFixedRoute?row._fixedRoute.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').map(s=>s.id).join('→'):'';

    const routeBtnHtml=hasFixedRoute

      ?`<div style="display:flex;flex-direction:column;gap:3px;align-items:center;">
          <span style="font-size:10px;color:var(--secondary);font-weight:bold;white-space:nowrap;max-width:85px;overflow:hidden;text-overflow:ellipsis;" title="${fixedSegs}">${fixedSegs}</span>
          <button onclick="clearPlannerFixedRoute(${row.id})" style="font-size:10px;color:#e74c3c;background:none;border:none;cursor:pointer;padding:0;">✕ הסר</button>
        </div>`

      :`<button onclick="pickRouteForRow(${row.id})" style="padding:4px 8px;background:#f0e6ff;color:#7d3c98;border:1.5px solid #c39bd3;border-radius:6px;cursor:pointer;font-size:11px;font-weight:bold;white-space:nowrap;">⭐ מסלול</button>`;

    return`<tr class="planner-row" id="prow_${row.id}" style="${hasFixedRoute?'background:#f8f0ff;':''}">

      <td style="border-right:4px solid ${color};">

        <select class="p-input" onchange="onPlannerName(${row.id},this.value)">

          <option value="">— בחר מדריך —</option>

          ${_instrNames.filter(n=>n===row.name||!(_hiddenInstrs&&_hiddenInstrs.has(n))).map(n=>`<option value="${n}" ${n===row.name?'selected':''}>${n}</option>`).join('')}

        </select>

      </td>

      <td>

        <input class="p-input" type="time" value="${toHHMM(row.startMin)}"

          onchange="onShiftStartChange(${row.id},this.value)">

      </td>

      <td>

        <input class="p-input" type="time" id="pe_${row.id}" value="${toHHMM(row.endMin)}"

          onchange="onShiftEndChange(${row.id},this.value)">

      </td>

      <td>

        <select class="p-input" id="pss_${row.id}" onchange="onPlannerField(${row.id},'startSeg',this.value)">

          ${segSelectHtml(row.startSeg)}

        </select>

      </td>

      <td>

        <select class="p-input" onchange="onPlannerField(${row.id},'endSeg',this.value)">

          ${segSelectHtml(row.endSeg,true)}

        </select>

      </td>

      <td>

        <input class="p-input" type="number" value="${row.breakMin}" min="75" step="5" style="width:70px;"

          onchange="onPlannerField(${row.id},'breakMin',Math.max(75,parseInt(this.value)||75))">

      </td>

      <td>${statusHtml}</td>

      <td style="text-align:center;">${routeBtnHtml}</td>

      <td><button class="btn-remove-row" onclick="removePlannerRow(${row.id})">×</button></td>

    </tr>`;

  }).join('');

}

// ═══════════════════════════════════════════════════════════

// MULTI-INSTRUCTOR SCHEDULING ALGORITHM (used by planner and auto-generate)

// ═══════════════════════════════════════════════════════════

function buildInstructorTrips(row,existingTls,gap){

  const result=[];

  // Fix (2026-08-23, per Lavi): הנסיעה הראשונה בכל משמרת מתחילה כעת חצי שעה
  // אחרי שעת ההתייצבות, לא באותה שנייה — כדי לשקף זמן התארגנות של המדריך
  // (הכנה, קבלת רכבת וכו'). חל בכל כלי יצירת הנסיעות (תכנון יום הדרכה ותכנון
  // אוטומטי מהשיבוצים כאחד, ששניהם קוראים לפונקציה הזו). ניתן להגדרה תחת
  // הגדרות ← ברירות מחדל תפעוליות ← "זמן התארגנות לפני נסיעה ראשונה".
  const CHECK_IN_BUFFER_MIN = (typeof _settings!=='undefined' && _settings && _settings.checkInBuffer!=null) ? _settings.checkInBuffer : 30;
  let cursor=Math.min(row.startMin+CHECK_IN_BUFFER_MIN,row.endMin),currentSeg=row.startSeg;

  const wantEnd=row.endSeg&&row.endSeg!=='any';

  const maxPerSeg=parseInt(_settings?.maxPerSeg)||0;

  while(result.length<10){

    let currentSegForRoute=currentSeg;

    if(currentSegForRoute==='D4'&&isD4Restricted(cursor)){

      if(SUGGESTED_FROM['D3']) currentSegForRoute='D3';

      else break;

    }

    const segIds=SUGGESTED_FROM[currentSegForRoute];

    if(!segIds||!segIds.length)break;

    const route=segsToRoute(segIds);

    if(!route.length)break;

    const dur=route.reduce((s,r)=>s+r.t,0);

    if(cursor+dur>row.endMin)break;

    const startMin=findNonConflictingStart(route,cursor,row.endMin,existingTls,gap);

    if(startMin===null)break;

    const timeline=buildTimelineFromMin(startMin,route);

    result.push({startMin,endMin:startMin+dur,tripMin:dur,route:route.slice(),timeline,endWarning:null,_conflicts:[]});

    existingTls.push({name:row.name,timeline});

    cursor=startMin+dur+row.breakMin;

    currentSeg=getLastRealSeg(route)||currentSeg;

  }

  if(wantEnd&&result.length>0){

    const li=result.length-1;

    const prevSeg=li>0?getLastRealSeg(result[li-1].route):row.startSeg;

    const path=findBestPathTo(prevSeg,row.endSeg);

    if(path&&path.length>1){

      const route=segsToRoute(path);

      const dur=route.reduce((s,r)=>s+r.t,0);

      const lastStart=result[li].startMin;

      if(lastStart+dur<=row.endMin){

        const timeline=buildTimelineFromMin(lastStart,route);

        result[li]={startMin:lastStart,endMin:lastStart+dur,tripMin:dur,route,timeline,endWarning:null,_conflicts:[]};

      } else result[li].endWarning=row.endSeg;

    } else if(!path||path.length<=1) result[li].endWarning=row.endSeg;

  }

  return result;

}

function findNonConflictingStart(route,afterMin,shiftEndMin,existingTls,gap){

  const dur=route.reduce((s,r)=>s+r.t,0);

  let tryStart=afterMin;

  for(let iter=0;iter<300&&tryStart+dur<=shiftEndMin;iter++){

    const tl=buildTimelineFromMin(tryStart,route);

    const{hasConflict,maxJump}=checkConflicts(tl,existingTls,gap);

    if(!hasConflict)return tryStart;

    tryStart+=Math.max(1,maxJump);

  }

  return null;

}

function checkConflicts(candidateTl,existingTls,gap){

  let maxJump=0,hasConflict=false;

  for(const ex of existingTls){

    for(const old of ex.timeline){

      for(const cand of candidateTl){

        if(old.id===cand.id){

          const diff=Math.abs(cand.startMin-old.startMin);

          if(diff<gap){

            hasConflict=true;

            const jump=(old.startMin+gap)-cand.startMin;

            if(jump>maxJump)maxJump=jump;

          }

        }

      }

    }

  }

  return{hasConflict,maxJump};

}

function findBestPathTo(startSeg,endSeg){

  if(startSeg===endSeg)return[startSeg];

  let bestPath=null,bestTime=-1;

  function dfs(cur,path,visited){

    for(const next of(MATRIX[cur]||[])){

      if(visited.has(next))continue;

      const p=path.concat(next);

      if(next===endSeg){const t=segsToRoute(p).reduce((s,r)=>s+r.t,0);if(t>bestTime){bestTime=t;bestPath=p;}continue;}

      visited.add(next);dfs(next,p,visited);visited.delete(next);

    }

  }

  dfs(startSeg,[startSeg],new Set([startSeg]));

  return bestPath;

}

// ═══════════════════════════════════════════════════════════

// GENERATE ALL PLANNED

// ═══════════════════════════════════════════════════════════

// Pick a favorite route for a specific planner row

let _pickRouteForRowId=null;

function pickRouteForRow(rowId){

  _pickRouteForRowId=rowId;

  loadFavoriteRoutes();

  const list=document.getElementById('favoriteRoutePickerList');

  if(!list)return;

  if(!_favoriteRoutes.length){

    list.innerHTML='<div style="padding:20px;text-align:center;color:#aaa;font-size:13px;">אין מסלולים שמורים.<br>צור מסלול בעורך ולחץ "⭐ שמור מסלול".</div>';

  }else{

    list.innerHTML=_favoriteRoutes.map((r,i)=>{

      const segs=r.route.filter(s=>s.id!=='TURN'&&s.id!=='TURN_ORA').map(s=>s.id).join(' → ');

      const totalMin=r.route.reduce((a,s)=>a+(s.t||0),0);

      return`<div style="display:flex;align-items:center;gap:10px;padding:12px;border-bottom:1px solid #f0f4f8;">

        <div style="flex:1;">

          <div style="font-weight:bold;font-size:14px;color:var(--primary);">${_esc(r.name)}</div>

          <div style="font-size:12px;color:#888;margin-top:3px;">${segs} · ${totalMin} דק'</div>

        </div>

        <button style="padding:7px 14px;background:var(--secondary);color:white;border:none;border-radius:7px;cursor:pointer;font-size:13px;font-weight:bold;flex-shrink:0;" onclick="applyRouteToRow(${i})">בחר ←</button>

      </div>`;

    }).join('');

  }

  document.getElementById('favoriteRouteModal').classList.add('open');

}

function applyRouteToRow(routeIdx){

  const r=_favoriteRoutes[routeIdx];

  if(!r||_pickRouteForRowId===null)return;

  const row=plannerRows.find(pr=>pr.id===_pickRouteForRowId);

  if(!row){closeFavoriteRoutePicker();return;}

  row._fixedRoute=JSON.parse(JSON.stringify(r.route));

  row._fixedRouteName=r.name;

  closeFavoriteRoutePicker();

  renderPlannerTable();

  showToast(`⭐ המסלול "${r.name}" הוגדר למדריך "${row.name||'ללא שם'}"`, 'success');

  _pickRouteForRowId=null;

}

function clearPlannerFixedRoute(rowId){

  const row=plannerRows.find(r=>r.id===rowId);

  if(!row)return;

  const name=row._fixedRouteName||'';

  row._fixedRoute=null;

  row._fixedRouteName=null;

  renderPlannerTable();

  showToast(`מסלול${name?' "'+name+'"':''} הוסר — יחושב אוטומטי`, 'success');

}

function generateAllPlanned(){

  if(plannerRows.length===0){alert('יש להוסיף לפחות מדריך אחד.');return;}

  const gap=parseInt(document.getElementById('gapV').value)||40;

  plannerRows.forEach(r=>{r.status='pending';r._tripCount=0;});

  const existingTls=trips.map(t=>({name:t.name,timeline:t.timeline}));

  const sorted=[...plannerRows].sort((a,b)=>a.startMin-b.startMin);

  plannerResults=[];

  sorted.forEach((row,sortIdx)=>{

    let instrTrips=[];

    if(row._fixedRoute&&row._fixedRoute.length){

      // Use the fixed route instead of auto-routing
      instrTrips=buildTripsFromFixedRoute(row,existingTls,gap);

    } else {

      instrTrips=buildInstructorTrips(row,[...existingTls],gap);

    }

    row.status=instrTrips.length===0?'failed':(instrTrips.some(t=>t.endWarning)?'conflict':'done');

    row._tripCount=instrTrips.length;

    const colorIdx=plannerRows.indexOf(row);

    plannerResults.push({row,instrTrips,color:instrColor(colorIdx<0?sortIdx:colorIdx)});

    instrTrips.forEach(t=>existingTls.push({name:row.name,timeline:t.timeline}));

  });

  renderPlannerTable();

  renderPlannerPreview();

}

// Build trips using a fixed (saved) route — schedules the same route repeatedly with breaks

function buildTripsFromFixedRoute(row,existingTls,gap){

  const route=row._fixedRoute;

  if(!route||!route.length)return[];

  const routeTotalMin=route.reduce((a,s)=>a+(s.t||0),0);

  if(routeTotalMin<=0)return[];

  const results=[];

  const endMin=row.endMin+(row.endMin<row.startMin?24*60:0);

  // Fix (2026-08-23, per Lavi): אותו באפר לאחר ההתייצבות, גם כשמשתמשים
  // במסלול קבוע/מועדף — לא רק בבנייה האלגוריתמית. ניתן להגדרה תחת הגדרות ←
  // ברירות מחדל תפעוליות.
  const CHECK_IN_BUFFER_MIN = (typeof _settings!=='undefined' && _settings && _settings.checkInBuffer!=null) ? _settings.checkInBuffer : 30;
  let currentMin=Math.min(row.startMin+CHECK_IN_BUFFER_MIN,endMin);

  let tripCount=0;

  while(currentMin+routeTotalMin<=endMin&&tripCount<20){

    // Check for conflicts at this start time
    const startOk=findNonConflictingStart(route,currentMin,endMin,[...existingTls,...results.map(t=>({name:row.name,timeline:t.timeline}))],gap);

    if(startOk===null)break;

    const timeline=buildTimelineFromMin(startOk,route);

    if(!timeline||!timeline.length)break;

    const tripEnd=timeline[timeline.length-1].endMin;

    results.push({route,timeline,startMin:startOk,endMin:tripEnd,tripMin:tripEnd-startOk,endWarning:null});

    currentMin=tripEnd+row.breakMin;

    tripCount++;

  }

  return results;

}



// ═══════════════════════════════════════════════════════════

// RENDER PREVIEW

// ═══════════════════════════════════════════════════════════

function renderPlannerPreview(){

  const preview=document.getElementById('plannerPreview');if(!preview)return;

  if(plannerResults.length===0){preview.style.display='none';return;}

  const totalTrips=plannerResults.reduce((s,r)=>s+r.instrTrips.length,0);

  const totalMin=plannerResults.reduce((s,r)=>s+r.instrTrips.reduce((ss,t)=>ss+t.tripMin,0),0);

  const hasAnyFailed=plannerResults.some(r=>r.row.status==='failed');

  const hasConflict=plannerResults.some(r=>r.row.status==='conflict');

  const statsHtml=`<div class="planner-stats-bar">

    <span>🚋 <b>${totalTrips}</b> נסיעות</span>

    <span>📚 <b>${(totalMin/45).toFixed(1)}</b> שיעורים</span>

    <span>👥 <b>${plannerResults.filter(r=>r.instrTrips.length>0).length}</b> מדריכים פעילים</span>

    ${hasAnyFailed?'<span style="color:var(--danger)">❌ מדריך אחד או יותר לא תוכנן</span>':''}

    ${hasConflict&&!hasAnyFailed?'<span style="color:var(--warning)">⚠️ חלק מהמסלולים הוגבלו</span>':''}

  </div>`;

  const ganttHtml=buildCombinedGanttHTML();

  const cardsHtml=plannerResults.map(({row,instrTrips,color})=>{

    if(instrTrips.length===0){

      return`<div class="instr-result-card" style="border-color:${color};">

        <div class="instr-result-header" style="background:${color}18;">

          <span class="instr-dot" style="background:${color};"></span>

          <span class="instr-name-h">${_esc(row.name)||'?'}</span>

          <span class="instr-badge bad">❌ לא ניתן לתכנן</span>

        </div>

        <div style="padding:10px 14px;font-size:12px;color:#888;">טווח הזמן קצר מדי או כל המסלולים תפוסים בפער הנדרש.</div>

      </div>`;

    }

    const instrTotal=instrTrips.reduce((s,t)=>s+t.tripMin,0);

    const shiftDur=row.endMin-row.startMin;

    const utilPct=Math.round((instrTotal/shiftDur)*100);

    const utilColor=utilPct>=55?'var(--success)':utilPct>=35?'var(--warning)':'var(--danger)';

    const tripCardsHtml=instrTrips.map((t,i)=>{

      const isLast=i===instrTrips.length-1;

      const lessons=(t.tripMin/45).toFixed(1);

      const segs=t.timeline.map(s=>s.id);

      const segPills=segs.map(sid=>{

        const type=sid.replace(/\d/g,'');

        const bgMap={N:'#2980b9',L:'#27ae60',O:'#e67e22',D:'#7f8c8d'};

        const bg=bgMap[type]||'#95a5a6';

        return`<span style="background:${bg};color:white;font-size:10px;padding:2px 6px;border-radius:4px;font-weight:bold;">${sid}</span>`;

      }).join(' ');

      const breakInfo=!isLast

        ?`<div style="font-size:11px;color:var(--warning);margin-top:4px;">☕ הפסקה: ${toHHMM(t.endMin)} – ${toHHMM(t.endMin+row.breakMin)} (${row.breakMin} דק')</div>`

        :'<div style="font-size:11px;color:var(--success);margin-top:4px;">🏁 סיום משמרת</div>';

      return`<div class="trip-mini-card">

        <span class="trip-mini-num" style="background:${color};">${i+1}</span>

        <span class="trip-mini-time">${toHHMM(t.startMin)} → ${toHHMM(t.endMin)}</span>

        <span class="trip-mini-dur">${t.tripMin} דק'</span>

        <span style="font-size:12px;font-weight:bold;color:${color};">${lessons} שיעורים</span>

        <div class="trip-mini-route">

          <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:4px;">${segPills}</div>

          ${breakInfo}

          ${t.endWarning?`<div style="color:var(--warning);font-size:11px;margin-top:3px;">⚠️ לא ניתן להגיע ל-${t.endWarning}</div>`:''}

        </div>

      </div>`;

    }).join('');

    const utilBar=`<div style="margin:0 16px 12px;background:#f0f4f8;border-radius:6px;height:8px;overflow:hidden;">

      <div style="height:100%;width:${utilPct}%;background:${utilColor};border-radius:6px;transition:width .4s;"></div>

    </div>

    <div style="display:flex;justify-content:space-between;padding:0 16px 10px;font-size:11px;color:#888;">

      <span>ניצול משמרת: <b style="color:${utilColor};">${utilPct}%</b></span>

      <span>${instrTotal} דק' הדרכה מתוך ${shiftDur} דק' משמרת</span>

    </div>`;

    return`<div class="instr-result-card" style="border-color:${color};">

      <div class="instr-result-header" style="background:${color}18;">

        <span class="instr-dot" style="background:${color};width:13px;height:13px;border-radius:50%;flex-shrink:0;"></span>

        <span class="instr-name-h" style="font-size:15px;">${_esc(row.name)}</span>

        <span class="instr-meta">⏱️ ${toHHMM(row.startMin)} – ${toHHMM(row.endMin)}</span>

        <span class="instr-badge" style="font-size:13px;padding:4px 12px;">🚋 ${instrTrips.length} נסיעות &nbsp;|&nbsp; 📚 ${(instrTotal/45).toFixed(1)} שיעורים</span>

        ${row.status==='conflict'?'<span class="instr-badge warn">⚠️ הגבלות</span>':''}

      </div>

      ${utilBar}

      <div class="instr-trips-list">${tripCardsHtml}</div>

    </div>`;

  }).join('');

  const commitStyle=hasAnyFailed?'background:var(--warning);':'';

  const commitLabel=hasAnyFailed?`⚠️ הוסף ליומן (${totalTrips} נסיעות)`:`✅ הוסף הכל ליומן (${totalTrips} נסיעות)`;

  preview.innerHTML=`

    ${statsHtml}

    ${ganttHtml}

    <div class="instr-results-wrap">${cardsHtml}</div>

    <div class="planner-commit-row">

      <button class="btn-commit-all" style="${commitStyle}" onclick="commitAllPlanned()">${commitLabel}</button>

      <button class="btn-cancel-preview" onclick="hidePlannerPreview()">↩ ערוך שוב</button>

    </div>`;

  preview.style.display='block';

}

function buildCombinedGanttHTML(){

  if(!plannerResults.length)return'';

  let minM=Infinity,maxM=-Infinity;

  plannerResults.forEach(({row,instrTrips})=>{

    minM=Math.min(minM,row.startMin);maxM=Math.max(maxM,row.endMin);

  });

  trips.forEach(t=>{if(t.timeline.length){minM=Math.min(minM,t.timeline[0].startMin);maxM=Math.max(maxM,t.timeline[t.timeline.length-1].endMin);}});

  if(minM===Infinity)return'';

  minM=Math.max(0,minM-10);maxM=Math.min(24*60,maxM+10);

  const span=maxM-minM||1;

  const ticks=[];for(let m=Math.ceil(minM/30)*30;m<=maxM;m+=30)ticks.push(m);

  const tickLines=ticks.map(m=>`<div style="position:absolute;top:0;bottom:0;left:${((m-minM)/span)*100}%;width:1px;background:#dde4f0;pointer-events:none;"></div>`).join('');

  const tickLabels=`<div style="position:relative;height:16px;">${ticks.map(m=>`<div style="position:absolute;left:${((m-minM)/span)*100}%;transform:translateX(-50%);font-size:9px;color:#aaa;">${toHHMM(m)}</div>`).join('')}</div>`;

  let existingRows='';

  const byName={};

  trips.forEach(t=>{if(!byName[t.name])byName[t.name]=[];byName[t.name].push(t);});

  Object.entries(byName).forEach(([name,ts])=>{

    const blocks=ts.flatMap(t=>t.timeline.map(seg=>{

      const l=((seg.startMin-minM)/span)*100;

      const w=((seg.endMin-seg.startMin)/span)*100;

      return`<div style="position:absolute;left:${l}%;width:${Math.max(w,0.4)}%;height:100%;background:#b0bec5;border-radius:2px;opacity:.6;" title="${name} (קיים)"></div>`;

    })).join('');

    existingRows+=`<div class="gantt-instructor-row">

      <div class="gantt-instr-label" style="color:#999;font-weight:400;" title="${name}">↩ ${name}</div>

      <div class="gantt-instr-track" style="background:#f0f2f5;">${tickLines}${blocks}</div>

    </div>`;

  });

  const planRows=plannerResults.map(({row,instrTrips,color})=>{

    const shiftL=((row.startMin-minM)/span)*100;

    const shiftW=((row.endMin-row.startMin)/span)*100;

    const shiftBg=`<div style="position:absolute;left:${shiftL}%;width:${shiftW}%;height:100%;background:${color}12;border:1px solid ${color}30;border-radius:3px;"></div>`;

    const blocks=instrTrips.map((t,i)=>{

      const l=((t.startMin-minM)/span)*100;

      const w=(t.tripMin/span)*100;

      return`<div style="position:absolute;left:${l}%;width:${Math.max(w,0.8)}%;height:100%;background:${color};border-radius:3px;display:flex;align-items:center;justify-content:center;font-size:9px;color:white;font-weight:bold;overflow:hidden;" title="${_esc(row.name)} נסיעה ${i+1}: ${toHHMM(t.startMin)}–${toHHMM(t.endMin)}">${w>7?toHHMM(t.startMin):''}</div>`;

    }).join('');

    const breakBlocks=instrTrips.slice(0,-1).map(t=>{

      const l=((t.endMin-minM)/span)*100;

      const w=(row.breakMin/span)*100;

      return`<div style="position:absolute;left:${l}%;width:${Math.max(w,0.3)}%;height:100%;background:${color}30;border-radius:2px;" title="הפסקה"></div>`;

    }).join('');

    return`<div class="gantt-instructor-row">

      <div class="gantt-instr-label" style="color:${color};" title="${_esc(row.name)}">${_esc(row.name)||'?'}</div>

      <div class="gantt-instr-track">${tickLines}${shiftBg}${breakBlocks}${blocks}</div>

    </div>`;

  }).join('');

  const legend=plannerResults.map(({row,color})=>

    `<span><span style="display:inline-block;width:10px;height:10px;background:${color};border-radius:2px;margin-left:4px;vertical-align:middle;"></span>${_esc(row.name)}</span>`

  ).join('');

  return`<div class="combined-gantt-wrap">

    <div class="combined-gantt-title">📊 ציר זמן משולב — כל המדריכים</div>

    ${tickLabels}

    ${existingRows}

    ${planRows}

    <div class="gantt-legend-row">${legend}${Object.keys(byName).length?`<span style="color:#999;"><span style="display:inline-block;width:10px;height:10px;background:#b0bec5;border-radius:2px;margin-left:4px;vertical-align:middle;"></span>קיים ביומן</span>`:''}</div>

  </div>`;

}

function commitAllPlanned(){

  let count=0;

  plannerResults.forEach(({row,instrTrips})=>{

    if(row.name)saveInstructor(row.name);

    instrTrips.forEach((t,i)=>{

      const startStr=toHHMM(t.startMin);

      trips.push({id:Date.now()+count++,name:row.name,route:t.route.slice(),timeline:t.timeline.slice(),startStr,delayMin:0});

    });

  });

  saveToStorage();renderLog();renderCalendar();
  if(typeof tsdLinkCurrent==='function')tsdLinkCurrent(trips.slice(trips.length-count).map(t=>t.id)); // #306

  const preview=document.getElementById('plannerPreview');

  preview.innerHTML=`<div style="text-align:center;padding:32px 20px;background:#eafaf1;border-radius:12px;margin-top:8px;">

    <div style="font-size:44px;">✅</div>

    <h4 style="color:var(--primary);margin:10px 0 6px;">תכנון הושלם בהצלחה!</h4>

    <p style="color:#666;font-size:13px;margin:0 0 18px;">${count} נסיעות נוספו ליומן</p>

    <button onclick="resetPlanner()" style="padding:10px 22px;background:var(--secondary);color:white;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:bold;margin:0;">➕ תכנון חדש</button>

  </div>`;

  plannerResults=[];

}

function hidePlannerPreview(){

  const p=document.getElementById('plannerPreview');if(p)p.style.display='none';

  plannerResults=[];

  plannerRows.forEach(r=>{r.status='pending';r._tripCount=0;});

  renderPlannerTable();

}

function resetPlanner(){

  plannerRows=[];plannerResults=[];

  renderPlannerTable();

  const p=document.getElementById('plannerPreview');if(p)p.style.display='none';

}

// ═══════════════════════════════════════════════════════════

// SETTINGS

// ═══════════════════════════════════════════════════════════

const DEFAULTS={

  N1:22,N2:22,L1:40,L2:40,O1:6,O2:6,D3:10,D4:10,

  TURN:7,TURN_ORA:10,TURN_HADAS:7,

  defaultGap:40,shiftLen:510,minBreak:75,maxPerSeg:0,checkInBuffer:30,formTrackingInstructors:[],
  // 2026-09-01, לפי בקשת לביא: אפשרות "לא נדרש דוח" ידנית ליום ספציפי של מדריך —
  // מפתח `${dateStr}__${name}` (מקודד דרך _msgKey כמו hiddenInstrs) → true.
  missingReportExclusions:{},

  d4Start:'06:00',d4End:'19:00'

};

const settingsPath=()=>'settings';

let _settings={...DEFAULTS};

