function applyRaceOptimistic(config,item){
  if(item.operation==='set_racers')return{...config,racers:structuredClone(item.payload.racers)};
  if(item.operation==='set_laps')return{...config,laps:item.payload.laps};
  return config;
}
function raceConfigEditorActive(active,editor,lapsInput){return active===lapsInput||Boolean(active&&editor&&editor.contains(active))}
function createRaceSharedClient(api,handlers){return api.create({gameId:'tiny-race-meet',...handlers,applyOptimistic:applyRaceOptimistic})}
function raceStateFromConfig(config={}){
  const racers=normalizeRacers(config.racers||[]).map(({name,emoji})=>({name,emoji}));
  const laps=Number(config.laps);validateRaceConfig(racers,laps);
  return{racers,laps};
}
function raceRacersAction(racers){
  const normalized=normalizeRacers(racers).map(({name,emoji})=>({name,emoji}));
  validateRaceConfig(normalized,1);
  return{operation:'set_racers',payload:{racers:normalized}};
}
function raceLapsAction(laps){
  const value=Number(laps);if(!Number.isInteger(value)||value<1||value>10)throw new Error('圈数必须在 1～10 圈');
  return{operation:'set_laps',payload:{laps:value}};
}
function raceCreateRacerAction(name,emoji){return{operation:'create_racer',payload:{name,emoji}}}
function raceUpdateRacerAction(racerId,patch={}){
  const fields=Object.fromEntries(Object.entries({name:patch.name,emoji:patch.emoji}).filter(([,value])=>value!==undefined));
  return{operation:'update_racer',payload:{racerId,...fields}};
}
function raceDeleteRacerAction(racerId){return{operation:'delete_racer',payload:{racerId}}}
function createRaceConfigDebouncer(send,{schedule=setTimeout,cancel=clearTimeout,delay=350,onError=()=>{},onDraft=()=>{}}={}){
  let racersTimer=null,lapsTimer=null;
  function later(kind,value){
    if(kind==='racers'&&racersTimer!==null)cancel(racersTimer);
    if(kind==='laps'&&lapsTimer!==null)cancel(lapsTimer);
    onDraft(kind==='racers'?{operation:'set_racers',payload:{racers:value.map(item=>({...item}))}}:{operation:'set_laps',payload:{laps:value}});
    const run=()=>{
      try{send(kind==='racers'?raceRacersAction(value):raceLapsAction(value));}
      catch(error){onError(error);}
      if(kind==='racers')racersTimer=null;else lapsTimer=null;
    };
    const timer=schedule(run,delay);
    if(kind==='racers')racersTimer=timer;else lapsTimer=timer;
  }
  return Object.freeze({
    racers(value){later('racers',value.map(item=>({...item})));},
    laps(value){later('laps',value);}
  });
}

if(typeof document!=='undefined'){
  const el={
    editor:document.getElementById('racerEditor'),laps:document.getElementById('lapsInput'),add:document.getElementById('addRacerBtn'),start:document.getElementById('startRaceBtn'),
    lapsMinus:document.getElementById('lapsMinus'),lapsPlus:document.getElementById('lapsPlus'),
    formMessage:document.getElementById('formMessage'),svg:document.getElementById('raceSvg'),markerLayer:document.getElementById('markerLayer'),scoreboard:document.getElementById('scoreboard'),
    commentary:document.getElementById('commentary'),raceStatus:document.getElementById('raceStatus'),
    raceControls:document.querySelector('.race-controls'),
    resultOverlay:document.getElementById('raceResultOverlay'),resultPanel:document.getElementById('resultPanel'),
    resultContent:document.getElementById('resultContent'),rerun:document.getElementById('rerunBtn'),
    resultClose:document.getElementById('closeRaceResult'),resultDone:document.getElementById('doneRaceResult')
  };
  let racers=[
    {name:'火锅羊羊',emoji:'🐑'},
    {name:'烧烤猫猫',emoji:'🐈'},
    {name:'炒面鸭鸭',emoji:'🦆'}
  ];
  let locked=false;
  let lastRaceConfig=null;
  let displayState=new Map();
  let activeTimeline=null;
  let sharedConfig=null;
  let syncStatus='';
  let deferredHydrationRender=false;
  let deferredLapsValue=null;
  const reducedMotion=typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const laneGeometry=[
    {cx:450,cy:280,rx:360,ry:210},
    {cx:450,cy:280,rx:332,ry:182},
    {cx:450,cy:280,rx:304,ry:154},
    {cx:450,cy:280,rx:276,ry:126},
    {cx:450,cy:280,rx:248,ry:98}
  ];
  const statusCopy={normal:'正常跑',sprint:'爆冲',sleep:'睡着',reverse:'跑反',wobble:'跑歪',dnf:'出圈 · DNF',waiting:'等待'};
  // The race still runs at its original speed. Commentary holds for ~1.2s so
  // fast ticks cannot replace a two-line page before it can be read.
  const LED_HOLD_MS=1200;
  let ledPageEl=el.commentary.querySelector('.led-page');
  let ledLastChange=0;
  let ledPending=null;
  let ledTimer=null;
  function buildLedLines(messages,fallback='准备发车'){
    const texts=(Array.isArray(messages)?messages:[messages]).map(x=>String(x??'').trim()).filter(Boolean).slice(0,5);
    if(!texts.length)return [fallback];
    if(texts.length===1)return texts;
    // Prioritized events first; the remaining racers share the second row.
    const split=texts.length<=3?1:Math.floor(texts.length/2);
    return [texts.slice(0,split).join(' · '),texts.slice(split).join(' · ')];
  }
  function renderLedPage(messages){
    const page=document.createElement('div');
    page.className='led-page';
    for(const text of buildLedLines(messages)){
      const line=document.createElement('div');
      line.className='led-line';
      line.textContent=text;
      line.title=text; // full text is accessible even when a very long custom name is clipped
      page.appendChild(line);
    }
    return page;
  }
  function setLedNow(messages){
    const page=renderLedPage(messages);
    // Clear any stale outgoing pages before stacking a new pair.
    for(const old of el.commentary.querySelectorAll('.led-page.leave'))old.remove();
    const prev=ledPageEl;
    if(reducedMotion){
      el.commentary.replaceChildren(page);
    }else{
      page.classList.add('enter');
      if(prev){
        prev.classList.remove('enter');
        prev.classList.add('leave');
      }
      el.commentary.appendChild(page);
      if(prev)setTimeout(()=>prev.remove(),320);
    }
    ledPageEl=page;
    ledLastChange=Date.now();
  }
  function announceLed(messages,{immediate=false}={}){
    if(ledTimer!==null){clearTimeout(ledTimer);ledTimer=null;}
    ledPending=messages;
    const wait=LED_HOLD_MS-(Date.now()-ledLastChange);
    if(immediate||wait<=0){
      const latest=ledPending;
      ledPending=null;
      setLedNow(latest);
      return;
    }
    ledTimer=setTimeout(()=>{
      ledTimer=null;
      const latest=ledPending;
      ledPending=null;
      if(latest!==null)setLedNow(latest);
    },wait);
  }


  function esc(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
  function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
  function setSyncStatus(status){
    syncStatus=status;
    if(['queued','offline','conflict'].includes(status))el.formMessage.textContent='设置已留在本机，联网后会继续同步。';
  }
  function queueShared(action){
    if(!sharedConfig)return;
    sharedConfig.act(action.operation,action.payload).catch(error=>{if(error.queued)setSyncStatus('queued');else{setSyncStatus('invalid-local');el.formMessage.textContent=error.message;}});
  }
  const configDebouncer=createRaceConfigDebouncer(queueShared,{onError:error=>{el.formMessage.textContent=error.message;},onDraft:action=>sharedConfig?.draft(action.operation,action.payload)});
  function applySharedConfig(config){
    try{
      const next=raceStateFromConfig(config),active=document.activeElement;
      racers=next.racers;
      if(active===el.laps)deferredLapsValue=String(next.laps);
      else{el.laps.value=String(next.laps);deferredLapsValue=null;}
      if(!locked&&raceConfigEditorActive(active,el.editor,el.laps)){
        deferredHydrationRender=true;renderTrackAndScore();
      }else if(!locked){deferredHydrationRender=false;renderAll();}
    }catch(error){el.formMessage.textContent=error.message;}
  }
  function lanePoint(laneIndex,distance){
    const lane=laneGeometry[laneIndex];
    const fraction=((Number(distance)||0)%1+1)%1;
    const angle=2*Math.PI*fraction-Math.PI/2;
    return {x:lane.cx+lane.rx*Math.cos(angle),y:lane.cy+lane.ry*Math.sin(angle)};
  }
  function racerIndexFromId(racerId){return Math.max(0,Number(String(racerId).split('-').pop())-1);}
  function racerInfo(racerId,timeline=activeTimeline){return timeline&&timeline.racers.find(r=>r.id===racerId);}

  function renderEditor(){
    el.editor.innerHTML=racers.map((racer,index)=>`<div class="racer-row" data-index="${index}">
      <button class="del-btn" data-action="delete" type="button" aria-label="删除选手" ${locked||racers.length<=2?'disabled':''}>🗑</button>
      <input class="emoji-input" data-field="emoji" aria-label="第 ${index+1} 名选手 Emoji" maxlength="4" value="${esc(racer.emoji)}" ${locked?'disabled':''}>
      <input class="name-input" data-field="name" aria-label="第 ${index+1} 名选手名字" maxlength="40" value="${esc(racer.name)}" ${locked?'disabled':''}>
    </div>`).join('');
    for(const row of el.editor.querySelectorAll('.racer-row')){
      const index=Number(row.dataset.index);
      for(const input of row.querySelectorAll('input[data-field]')) input.addEventListener('input',()=>{racers[index]={...racers[index],[input.dataset.field]:input.value};renderTrackAndScore();configDebouncer.racers(racers);});
      const del=row.querySelector('[data-action="delete"]');
      del.addEventListener('click',()=>{if(locked||racers.length<=2)return;racers.splice(index,1);renderAll();configDebouncer.racers(racers);});
    }
    el.add.disabled=locked||racers.length>=5;
    el.start.disabled=locked;
    el.start.hidden=locked;
    el.raceStatus.hidden=!locked;
    el.raceControls.classList.toggle('is-running',locked);
    el.laps.disabled=locked;
    if(el.lapsMinus)el.lapsMinus.disabled=locked;
    if(el.lapsPlus)el.lapsPlus.disabled=locked;
  }

  function resetDisplayState(){
    displayState=new Map(racers.map((racer,index)=>[`racer-${index+1}`,{distance:0,dnf:false,status:'waiting',statusLabel:'等待'}]));
  }
  function renderTrackAndScore(){
    resetDisplayState();activeTimeline=null;
    for(let i=0;i<5;i++){
      const lane=document.getElementById(`lane-${i+1}`);
      if(lane)lane.classList.toggle('inactive',i>=racers.length);
    }
    el.markerLayer.innerHTML=racers.map((racer,index)=>{
      const p=lanePoint(index,0);
      return `<g class="racer-marker" data-racer-id="racer-${index+1}" transform="translate(${p.x} ${p.y})">
        <rect class="marker-bubble" x="-28" y="-50" width="56" height="23" rx="11"></rect>
        <text class="marker-status" x="0" y="-34">待命</text>
        <text class="marker-emoji" x="0" y="0">${esc(racer.emoji||'❔')}</text>
      </g>`;
    }).join('');
    renderScoreboard();
  }
  function renderScoreboard(){
    const rows=racers.map((racer,index)=>{
      const id=`racer-${index+1}`;const state=displayState.get(id)||{distance:0,dnf:false,status:'waiting',statusLabel:'等待'};
      return {id,racer,index,state};
    }).sort((a,b)=>{
      if(a.state.dnf!==b.state.dnf)return a.state.dnf?1:-1;
      if(b.state.distance!==a.state.distance)return b.state.distance-a.state.distance;
      return a.index-b.index;
    });
    el.scoreboard.innerHTML=rows.map((row,rank)=>`<div class="score-row ${row.state.dnf?'score-dnf':''}">
      <div class="score-rank">${row.state.dnf?'×':rank+1}</div>
      <div class="score-name">${esc(row.racer.emoji||'❔')} ${esc(row.racer.name||`选手 ${row.index+1}`)}</div>
      <div class="score-meta">${row.state.dnf?'出圈 · DNF':`${row.state.distance.toFixed(2)} / ${esc(el.laps.value||3)} 圈 · ${esc(row.state.statusLabel||statusCopy[row.state.status]||'跑着呢')}`}</div>
    </div>`).join('');
  }
  function renderAll(){renderEditor();renderTrackAndScore();}
  function lockEditor(value){locked=Boolean(value);renderEditor();}
  function closeRaceResult(){
    if(el.resultOverlay.hidden)return;
    el.resultOverlay.hidden=true;
    el.start.focus();
  }
  function openRaceResult(){
    el.resultOverlay.hidden=false;
    el.resultClose.focus();
  }

  function markerNode(racerId){return el.markerLayer.querySelector(`[data-racer-id="${racerId}"]`);}
  function setMarkerStatus(row){
    const node=markerNode(row.racerId);if(!node)return;
    node.classList.remove('status-normal','status-sprint','status-sleep','status-reverse','status-wobble','status-dnf','dnf','winner');
    node.classList.add(`status-${row.status}`);
    const text=node.querySelector('.marker-status');if(text)text.textContent=statusCopy[row.status]||row.statusLabel||'跑着呢';
  }
  function placeMarker(racerId,distance){
    const node=markerNode(racerId);if(!node)return;
    const p=lanePoint(racerIndexFromId(racerId),distance);
    node.setAttribute('transform',`translate(${p.x.toFixed(2)} ${p.y.toFixed(2)})`);
  }
  function animateMarker(row,duration){
    if(row.dnf||duration<=0||reducedMotion){placeMarker(row.racerId,row.to);return Promise.resolve();}
    return new Promise(resolve=>{
      const started=performance.now();
      function frame(now){
        const t=Math.min(1,(now-started)/duration);
        const eased=1-Math.pow(1-t,3);
        placeMarker(row.racerId,row.from+(row.to-row.from)*eased);
        if(t<1)requestAnimationFrame(frame);else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  function commentaryForTick(tick,timeline){
    const items=[];
    for(const row of tick.racers){
      const info=racerInfo(row.racerId,timeline);if(!info)continue;
      const who=`${info.emoji} ${info.name}`;
      // Compact announcements allow the whole 2–5-racer tick to occupy two rows.
      if(row.dnf)items.push({priority:100,text:`${who}·出圈 DNF`});
      else if(row.from<timeline.laps&&row.to>=timeline.laps)items.push({priority:95,text:`${who}·冲线！`});
      else if(row.status==='sprint')items.push({priority:80,text:`${who}·爆冲`});
      else if(row.status==='reverse')items.push({priority:70,text:`${who}·跑反`});
      else if(row.status==='wobble')items.push({priority:60,text:`${who}·跑歪`});
      else if(row.status==='sleep')items.push({priority:50,text:`${who}·睡着`});
      else items.push({priority:0,text:`${who}·正常跑`});
    }
    items.sort((a,b)=>b.priority-a.priority);
    return items.slice(0,5).map(item=>item.text);
  }

  async function renderTick(tick,timeline,duration){
    for(const row of tick.racers)setMarkerStatus(row);
    await Promise.all(tick.racers.map(row=>animateMarker(row,duration)));
    for(const row of tick.racers){
      displayState.set(row.racerId,{distance:row.to,dnf:row.dnf,status:row.status,statusLabel:row.statusLabel});
      if(row.dnf){const node=markerNode(row.racerId);if(node)node.classList.add('dnf');}
    }
    renderScoreboard();
    const lines=commentaryForTick(tick,timeline);
    announceLed(lines.length?lines:[`第 ${tick.index+1} 拍 · 比赛进行中`]);
    el.raceStatus.textContent=`比赛中 · 第 ${tick.index+1} 拍 / ${timeline.ticks.length}`;
    if(!reducedMotion)await sleep(70);
  }

  async function playTimeline(timeline){
    activeTimeline=timeline;
    el.resultOverlay.hidden=true;
    announceLed(['🏁 发车！'],{immediate:true});
    const duration=reducedMotion?0:420;
    for(const tick of timeline.ticks)await renderTick(tick,timeline,duration);
  }

  function renderFinalResult(timeline,saved){
    const result=timeline.result;
    if(result.allDnf){
      el.resultContent.innerHTML='<h2>💫 本场无人生还</h2><p>全员出圈，没有冠军。</p>';
      el.raceStatus.textContent='全员 DNF';
      announceLed(['💫 全员出圈','本场无冠军'],{immediate:true});
    }else if(result.timeout){
      el.resultContent.innerHTML='<h2>🛠️ 本场作废</h2><p>达到比赛时长上限，未产生冠军。</p>';
      el.raceStatus.textContent='本场作废';
      announceLed(['🛠️ 比赛已结束','本场无冠军'],{immediate:true});
    }else{
      const winner=racerInfo(result.winnerId,timeline);
      const winnerNode=markerNode(result.winnerId);if(winnerNode)winnerNode.classList.add('winner');
      const order=result.fieldOrder.map((item,index)=>{
        const info=racerInfo(item.racerId,timeline);
        return `<span class="result-chip">${item.dnf?'DNF':`场上 ${index+1}`} · ${esc(info?info.emoji:'')} ${esc(info?info.name:item.racerId)} · ${item.distance.toFixed(2)} 圈</span>`;
      }).join('');
      el.resultContent.innerHTML=`<div class="winner-kicker">WINNER</div><h2>${esc(winner?winner.emoji:'🏁')} ${esc(winner?winner.name:result.winnerId)} 胜出！</h2><div class="result-order">${order}</div>`;
      el.raceStatus.textContent='冠军已撞线';
      announceLed([`🏆 ${winner?.name||'冠军'} 冲线！`],{immediate:true});
    }
    if(saved===false)el.resultContent.insertAdjacentHTML('beforeend',
      '<p class="race-save-warning" role="alert">⚠️ 本次记录未能保存，请暂时不要清理浏览器数据。</p>');
    openRaceResult();
  }

  async function runRace(configOverride=null){
    if(locked)return;
    try{
      const rawRacers=(configOverride?configOverride.racers:racers).map(r=>({...r}));
      const laps=Number(configOverride?configOverride.laps:el.laps.value);
      validateRaceConfig(rawRacers,laps);
      const timeline=generateRaceTimeline(rawRacers,laps);
      lastRaceConfig={racers:rawRacers.map(r=>({...r})),laps};
      racers=timeline.racers.map(r=>({name:r.name,emoji:r.emoji}));el.laps.value=String(laps);
      renderTrackAndScore();
      el.formMessage.textContent='';
      lockEditor(true);
      await playTimeline(timeline);
      const saved=globalThis.PlayHistory?.record(timeline.result.allDnf?'小东西赛跑：全员 DNF':timeline.result.timeout?'小东西赛跑：比赛超时作废':`小东西赛跑：${racerInfo(timeline.result.winnerId,timeline)?.name||'未知选手'} 胜出 · ${laps} 圈`);
      lockEditor(false);
      renderFinalResult(timeline,saved);
    }catch(error){
      el.formMessage.textContent=error.message;
      lockEditor(false);
    }
  }

  el.add.addEventListener('click',()=>{
    if(locked||racers.length>=5)return;
    const defaults=[['乌龟选手','🐢'],['蜗牛选手','🐌'],['兔兔选手','🐇'],['猎豹选手','🐆'],['砖头选手','🧱']];
    const [name,emoji]=defaults[racers.length%defaults.length];
    racers.push({name,emoji});renderAll();
    configDebouncer.racers(racers);
    el.add.scrollIntoView?.({block:'nearest',inline:'end',behavior:'smooth'});
  });
  el.laps.addEventListener('input',()=>{if(!locked){renderTrackAndScore();configDebouncer.laps(el.laps.value);}});
  function setLaps(v){const n=Math.max(1,Math.min(10,Number(v)||1));el.laps.value=String(n);if(!locked){renderTrackAndScore();configDebouncer.laps(n);}}
  if(el.lapsMinus)el.lapsMinus.addEventListener('click',()=>{if(!locked)setLaps(Number(el.laps.value)-1);});
  if(el.lapsPlus)el.lapsPlus.addEventListener('click',()=>{if(!locked)setLaps(Number(el.laps.value)+1);});
  el.start.addEventListener('click',()=>runRace());
  el.rerun.addEventListener('click',()=>{if(!lastRaceConfig)return;closeRaceResult();runRace(lastRaceConfig);});
  el.resultClose.addEventListener('click',closeRaceResult);
  el.resultDone.addEventListener('click',closeRaceResult);
  el.resultOverlay.addEventListener('click',event=>{if(event.target===el.resultOverlay)closeRaceResult();});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!el.resultOverlay.hidden)closeRaceResult();});
  document.addEventListener('focusout',()=>setTimeout(()=>{
    if(deferredHydrationRender&&!locked&&!raceConfigEditorActive(document.activeElement,el.editor,el.laps)){
      if(deferredLapsValue!==null){
        const snapshot=sharedConfig?.snapshot();
        const pending=[...(snapshot?.outbox||[]),...(snapshot?.drafts||[])].filter(item=>item.operation==='set_laps').at(-1);
        el.laps.value=String(pending?pending.payload.laps:deferredLapsValue);
        deferredLapsValue=null;
      }
      deferredHydrationRender=false;renderAll();
    }
  },0));

  renderAll();
  if(globalThis.SharedGameConfig){
    sharedConfig=createRaceSharedClient(globalThis.SharedGameConfig,{onConfig:applySharedConfig,onStatus:setSyncStatus});
    sharedConfig.start().catch(()=>setSyncStatus('offline'));
  }
}
