function applyPlinkoOptimistic(config,item){
  const next=structuredClone(config),payload=item.payload||{};
  if(item.operation==='set_template')return{...next,selectedTemplateId:payload.templateId,slots:templateSlots(payload.templateId)};
  if(item.operation==='set_slots')return{...next,slots:structuredClone(payload.slots)};
  if(item.operation==='save_preset'){
    if(!payload.preset)return next;
    return{...next,presets:[...(next.presets||[]).filter(preset=>preset.id!==payload.preset.id),structuredClone(payload.preset)]};
  }
  if(item.operation==='load_preset'){
    const preset=(next.presets||[]).find(entry=>entry.id===payload.presetId);
    return preset?{...next,slots:structuredClone(preset.slots)}:next;
  }
  if(item.operation==='delete_preset')return{...next,presets:(next.presets||[]).filter(preset=>preset.id!==payload.presetId)};
  return next;
}
function plinkoConfigEditorActive(active,editor){return Boolean(active&&editor&&editor.contains(active))}
function createPlinkoSharedClient(api,handlers){return api.create({gameId:'fate-plinko',...handlers,applyOptimistic:applyPlinkoOptimistic})}
function copyPlinkoPreset(preset){return{id:preset.id,name:preset.name,slots:preset.slots.slice()}}
function plinkoStateFromConfig(config={}){
  return{
    selectedTemplateId:validateTemplateId(config.selectedTemplateId),
    slots:validateSlots(config.slots),
    presets:(Array.isArray(config.presets)?config.presets:[]).map(validatePreset)
  };
}
function plinkoSlotsAction(slots){return{operation:'set_slots',payload:{slots:validateSlots(slots)}}}
function plinkoSlotAction(slotIndex,value){return{operation:'set_slot',payload:{slotIndex:Number(slotIndex),value}}}
function plinkoSavePresetAction(preset){return{operation:'save_preset',payload:{preset:validatePreset(preset)}}}
function plinkoLoadPresetAction(presetId){return{operation:'load_preset',payload:{presetId:String(presetId)}}}
function plinkoDeletePresetAction(presetId){return{operation:'delete_preset',payload:{presetId:String(presetId)}}}
function preparePlinkoMigration({localCurrent=null,localPresets=[],config={},isDefault=false,helpers}){
  const server=plinkoStateFromConfig(config);
  const candidates=(Array.isArray(localPresets)?localPresets:[]).map(validatePreset);
  const actions=[];
  if(isDefault&&localCurrent)actions.push(plinkoSlotsAction(localCurrent.slots));
  if(!isDefault&&localCurrent){
    const localSlots=validateSlots(localCurrent.slots);
    if(JSON.stringify(localSlots)!==JSON.stringify(server.slots)){
      const base={name:'手机九格（手机导入）',slots:localSlots};
      candidates.push({id:helpers.stableImportId('phone-current',base),...base});
    }
  }
  const merged=helpers.mergeNamedItems(server.presets,candidates);
  const serverJson=new Set(server.presets.map(preset=>JSON.stringify(preset)));
  for(const preset of merged)if(!serverJson.has(JSON.stringify(preset)))actions.push(plinkoSavePresetAction(preset));
  return{actions};
}
function createPlinkoSlotsDebouncer(send,{schedule=setTimeout,cancel=clearTimeout,delay=350,onError=()=>{},onDraft=()=>{}}={}){
  let timer=null;
  return value=>{
    if(timer!==null)cancel(timer);
    const snapshot=Array.isArray(value)?value.slice():value;
    onDraft({operation:'set_slots',payload:{slots:Array.isArray(snapshot)?snapshot.slice():snapshot}});
    timer=schedule(()=>{
      timer=null;
      try{send(plinkoSlotsAction(snapshot));}catch(error){onError(error);}
    },delay);
  };
}

if(typeof document !== 'undefined'){
  const el = {
    app:document.querySelector('main.app'),
    plinkoSvg:document.getElementById('plinkoSvg'),
    pegLayer:document.getElementById('pegLayer'),
    ball:document.getElementById('ball'),
    slotLayer:document.getElementById('slotLayer'),
    slotLabels:document.getElementById('slotLabels'),
    dropBtn:document.getElementById('dropBtn'),
    resultOverlay:document.getElementById('plinkoResultOverlay'),
    resultBody:document.getElementById('plinkoResultBody'),
    resultClose:document.getElementById('plinkoResultClose'),
    resultDone:document.getElementById('plinkoResultDone'),
    localMessage:document.getElementById('localMessage'),
    activePlanInfo:document.getElementById('activePlanInfo'),
    planShelf:document.getElementById('planShelf'),
    planEditorOverlay:document.getElementById('planEditorOverlay'),
    planEditorDialog:document.getElementById('planEditorDialog'),
    planEditorClose:document.getElementById('planEditorClose'),
    planEditorTitle:document.getElementById('planEditorTitle'),
    planName:document.getElementById('planName'),
    planSlotEditor:document.getElementById('planSlotEditor'),
    planEditorError:document.getElementById('planEditorError'),
    planSave:document.getElementById('planSave'),
    planDelete:document.getElementById('planDelete')
  };

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const BOARD = Object.freeze({centerX:450,startX:450,startY:92,pegY:122,rowGap:58,xGap:78,slotY:610,slotW:82,slotH:62});
  const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 弹珠机不再有系统模板；这里固定一个合法 id 只为让 core 的当前状态序列化通过。
  let selectedTemplateId = 'reward';
  const DEFAULT_SLOTS = Object.freeze(['绝对不行','再想想','随缘','可以试试','好像不错','很可以','好耶','冲！','立刻去做']);
  let slots = DEFAULT_SLOTS.slice();
  let presets = [];
  let busy = false;
  let installedPlanKey=null;
  let editingPlanKey=null;
  let editingPlanSnapshot=null;
  let planEditorOpener=null;
  let deleteArmed=false;
  let sharedConfig=null;
  let syncStatus='';
  let deferredHydrationRender=false;
  let legacyCurrent=null;
  let legacyPresets=[];
  let currentStorageValid=true;
  let presetsStorageValid=true;
  const legacyWriteEnabled=true;

  function esc(value){
    return String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function probabilityPercent(index){
    const p=PROBABILITIES[index];
    return `${(p.numerator/p.denominator*100).toFixed(2)}%`;
  }
  function sleep(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
  function setSyncStatus(status){
    syncStatus=status;
    if(['queued','offline','conflict'].includes(status))el.localMessage.textContent='设置已留在本机，联网后会继续同步。';
  }
  function queueShared(action){
    if(!sharedConfig)return;
    sharedConfig.act(action.operation,action.payload).catch(error=>{if(error.queued)setSyncStatus('queued');else{setSyncStatus('invalid-local');el.localMessage.textContent=error.message;}});
  }
  const queueSlots=createPlinkoSlotsDebouncer(queueShared,{onError:error=>{el.localMessage.textContent=error.message;},onDraft:action=>sharedConfig?.draft(action.operation,action.payload)});
  function applySharedConfig(config){
    try{
      const next=plinkoStateFromConfig(config);
      selectedTemplateId=next.selectedTemplateId;slots=next.slots.slice();presets=next.presets.map(copyPlinkoPreset);
      if(plinkoConfigEditorActive(document.activeElement,el.planEditorDialog))deferredHydrationRender=true;
      else{deferredHydrationRender=false;renderAll();}
    }catch(error){el.localMessage.textContent=error.message;}
  }

  function safeReadCurrent(){
    const raw=localStorage.getItem(CURRENT_KEY);
    if(raw==null){legacyCurrent=null;return;}
    try{
      const state=parseCurrent(raw);
      legacyCurrent={selectedTemplateId:state.selectedTemplateId,slots:state.slots.slice()};
      selectedTemplateId=state.selectedTemplateId;
      slots=state.slots.slice();
    }catch(error){
      currentStorageValid=false;legacyCurrent=null;
      slots=DEFAULT_SLOTS.slice();
      el.localMessage.textContent='本地九格读取失败，已暂时使用默认；原始数据没有被静默覆盖。';
    }
  }

  function safeReadPresets(){
    const raw=localStorage.getItem(PRESETS_KEY);
    if(raw==null){legacyPresets=[];return;}
    try{
      presets=parsePresets(raw).presets;
      legacyPresets=presets.map(copyPlinkoPreset);
    }catch(error){
      presetsStorageValid=false;legacyPresets=[];
      presets=[];
      el.localMessage.textContent='本地方案读取失败，已暂时使用空方案库；坏数据没有在初始化时被覆盖。';
    }
  }

  function persistCurrent(){
    try{
      const normalized=validateSlots(slots);
      slots=normalized;
      if(legacyWriteEnabled&&currentStorageValid)localStorage.setItem(CURRENT_KEY,serializeCurrent({selectedTemplateId,slots}));
      return true;
    }catch(error){
      el.localMessage.textContent=error.message;
      return false;
    }
  }

  function persistPresets(){
    try{
      if(legacyWriteEnabled&&presetsStorageValid)localStorage.setItem(PRESETS_KEY,serializePresets(presets));
      return true;
    }catch(error){
      el.localMessage.textContent=error.message;
      return false;
    }
  }

  function updateBusyControls(){
    el.dropBtn.disabled=busy;
    for(const control of el.planShelf.querySelectorAll('button'))control.disabled=busy;
    for(const control of el.planEditorDialog.querySelectorAll('button,input'))control.disabled=busy;
  }

  function buildPegBoard(){
    el.pegLayer.innerHTML='';
    for(let row=0;row<LAYERS;row++){
      const count=row+1;
      const y=BOARD.pegY+row*BOARD.rowGap;
      for(let col=0;col<count;col++){
        const x=BOARD.centerX+(col-(count-1)/2)*BOARD.xGap;
        const circle=document.createElementNS(SVG_NS,'circle');
        circle.setAttribute('class','peg');
        circle.setAttribute('data-row',String(row));
        circle.setAttribute('data-col',String(col));
        circle.setAttribute('cx',String(x));
        circle.setAttribute('cy',String(y));
        circle.setAttribute('r','9');
        el.pegLayer.appendChild(circle);
      }
    }
  }

  function slotCenter(index){
    const totalW=BOARD.slotW*SLOT_COUNT;
    const startX=BOARD.centerX-totalW/2;
    return {x:startX+(index+.5)*BOARD.slotW,y:BOARD.slotY+BOARD.slotH*.42};
  }

  function renderBoardLabels(){
    el.slotLayer.innerHTML='';
    el.slotLabels.innerHTML='';
    const totalW=BOARD.slotW*SLOT_COUNT;
    const startX=BOARD.centerX-totalW/2;
    for(let i=0;i<SLOT_COUNT;i++){
      const x=startX+i*BOARD.slotW;
      const rect=document.createElementNS(SVG_NS,'rect');
      rect.setAttribute('class','slot-bin');
      rect.setAttribute('data-slot-index',String(i));
      rect.setAttribute('x',String(x+2));
      rect.setAttribute('y',String(BOARD.slotY));
      rect.setAttribute('width',String(BOARD.slotW-4));
      rect.setAttribute('height',String(BOARD.slotH));
      rect.setAttribute('rx','12');
      el.slotLayer.appendChild(rect);

      const idx=document.createElementNS(SVG_NS,'text');
      idx.setAttribute('class','slot-board-index');
      idx.setAttribute('x',String(x+BOARD.slotW/2));
      idx.setAttribute('y',String(BOARD.slotY+BOARD.slotH-14));
      idx.textContent=String(i+1);
      el.slotLabels.appendChild(idx);

      const label=document.createElementNS(SVG_NS,'text');
      label.setAttribute('class','slot-board-label');
      label.setAttribute('x',String(x+BOARD.slotW/2));
      label.setAttribute('y',String(BOARD.slotY+22));
      const text=String(slots[i]??'').trim();
      label.textContent=text.length>4?`${text.slice(0,3)}…`:text;
      el.slotLabels.appendChild(label);
    }
  }

  const PLAN_COLORS=['#e7a4ae','#e8b184','#dfca70','#aebd6a','#79c184','#6bbfae','#7ba4d4','#a396d6','#cf8ec8'];

  function currentPlanShelf(){
    return buildPlinkoPlanShelf({selectedTemplateId,slots,presets,installedPlanKey});
  }

  function renderPlanShelf(){
    const shelf=currentPlanShelf();
    const active=shelf.items.find(item=>item.key===shelf.activeKey);
    installedPlanKey=shelf.activeKey;
    el.activePlanInfo.innerHTML=`现在装的是「<strong>${esc(active.name)}</strong>」 · 9 格`;
    el.planShelf.innerHTML=shelf.items.map((item,index)=>`<button class="plan-card ${item.key===shelf.activeKey?'active':''}" type="button"
      data-plan-key="${esc(item.key)}" aria-pressed="${item.key===shelf.activeKey?'true':'false'}" style="--plan-hue:${PLAN_COLORS[index%PLAN_COLORS.length]}">
      <span class="plan-marble" aria-hidden="true"></span>
      <span class="plan-card-name">${esc(item.name)}</span><span class="plan-card-count">9 格</span>
      <span class="plan-card-hint">${item.kind==='builtin'?'点击装入 · 可另存':'点击装入并编辑'}</span>
    </button>`).join('')+`<button class="plan-card plan-card-new" type="button" data-plan-key="new">
      <span class="plan-marble" aria-hidden="true">＋</span><span class="plan-card-name">新建方案</span>
      <span class="plan-card-count">填满 9 格</span><span class="plan-card-hint">打开空白方案</span>
    </button>`;
    for(const button of el.planShelf.querySelectorAll('[data-plan-key]'))button.addEventListener('click',()=>choosePlan(button.dataset.planKey,button));
    updateBusyControls();
  }

  function renderPlanSlotInputs(values){
    el.planSlotEditor.innerHTML=Array.from({length:SLOT_COUNT},(_,index)=>`<label class="plan-slot-card" style="--slot-color:${PLAN_COLORS[index]}">
      <span>${index+1}</span><input data-plan-slot="${index}" maxlength="48" required value="${esc(values[index]??'')}" placeholder="第 ${index+1} 格" aria-label="第 ${index+1} 格结果">
    </label>`).join('');
  }

  function planItem(key){
    return currentPlanShelf().items.find(item=>item.key===key)||null;
  }

  function installPlan(item){
    installedPlanKey=item.key;
    if(item.kind==='builtin'){
      selectedTemplateId=item.id;slots=item.slots.slice();
      if(persistCurrent())queueShared({operation:'set_template',payload:{templateId:item.id}});
    }else if(item.kind==='custom'){
      slots=item.slots.slice();
      if(persistCurrent())queueShared(plinkoLoadPresetAction(item.id));
    }else{
      slots=item.slots.slice();persistCurrent();
    }
    renderBoardLabels();renderPlanShelf();
  }

  function choosePlan(key,opener=null){
    if(busy)return;
    if(key==='new'){openPlanEditor('new',opener);return;}
    const item=planItem(key);if(!item)return;
    installPlan(item);
    el.localMessage.textContent=`已装入方案「${item.name}」。`;
    openPlanEditor(key,opener);
  }

  function openPlanEditor(key,opener=null){
    const item=key==='new'?{key:'new',kind:'new',...blankPlinkoPlanDraft()}:planItem(key);
    if(!item)return;
    editingPlanKey=key;
    editingPlanSnapshot={key:item.key,kind:item.kind,id:item.id??null,name:item.name,slots:item.slots.slice()};
    planEditorOpener=opener||document.activeElement;deleteArmed=false;
    el.planEditorTitle.textContent=item.kind==='custom'?'编辑方案':item.kind==='builtin'?'另存内置方案':item.kind==='draft'?'保存当前方案':'新建方案';
    el.planName.value=item.kind==='custom'?item.name:item.kind==='builtin'?`${item.name}（我的）`:'';
    el.planName.placeholder=item.kind==='draft'?'给当前九格起个名字':'给这套九格起个名字';
    renderPlanSlotInputs(item.slots);
    el.planEditorError.textContent='';
    el.planSave.textContent=item.kind==='custom'?'保存方案':'保存为我的方案';
    el.planDelete.hidden=item.kind!=='custom';el.planDelete.textContent='删除方案';
    el.app.inert=true;
    el.planEditorOverlay.hidden=false;
    requestAnimationFrame(()=>el.planName.focus());
  }

  function closePlanEditor(){
    if(el.planEditorOverlay.hidden)return;
    const opener=planEditorOpener;
    el.planEditorOverlay.hidden=true;el.app.inert=false;
    editingPlanKey=null;editingPlanSnapshot=null;planEditorOpener=null;deleteArmed=false;
    if(deferredHydrationRender){deferredHydrationRender=false;renderAll();}
    requestAnimationFrame(()=>{
      const target=opener&&opener.isConnected?opener:el.planShelf.querySelector('.plan-card.active, .plan-card-new');
      if(target&&typeof target.focus==='function')target.focus();
    });
  }

  function trapPlanEditorFocus(event){
    if(event.key!=='Tab'||el.planEditorOverlay.hidden)return false;
    const controls=[...el.planEditorDialog.querySelectorAll('button:not([disabled]):not([hidden]),input:not([disabled])')]
      .filter(control=>control.getClientRects().length>0);
    if(!controls.length)return false;
    const first=controls[0],last=controls[controls.length-1],active=document.activeElement;
    if(event.shiftKey&&(active===first||!el.planEditorDialog.contains(active))){event.preventDefault();last.focus();return true;}
    if(!event.shiftKey&&(active===last||!el.planEditorDialog.contains(active))){event.preventDefault();first.focus();return true;}
    return false;
  }

  function savePlanEditor(){
    if(busy||!editingPlanKey)return;
    try{
      const normalized=validateSlots([...el.planSlotEditor.querySelectorAll('[data-plan-slot]')].map(input=>input.value));
      const saved=finalizePlinkoPlanDraft({source:editingPlanSnapshot,name:el.planName.value,slots:normalized});
      presets=[...presets.filter(item=>item.id!==saved.id),saved];
      if(!persistPresets())return;
      installedPlanKey=`preset:${saved.id}`;slots=saved.slots.slice();persistCurrent();
      queueShared(plinkoSavePresetAction(saved));queueShared(plinkoSlotsAction(saved.slots));
      closePlanEditor();renderAll();
      el.localMessage.textContent=`已保存并装入方案「${saved.name}」。`;
    }catch(error){
      el.planEditorError.textContent=error.message;
    }
  }

  function deletePlanEditor(){
    if(busy||!editingPlanKey)return;
    const item=editingPlanSnapshot;if(!item||item.kind!=='custom')return;
    if(!deleteArmed){deleteArmed=true;el.planDelete.textContent='确定删除';return;}
    if(!presets.some(preset=>preset.id===item.id)){
      closePlanEditor();renderAll();el.localMessage.textContent='这张方案已在另一处被删除。';return;
    }
    presets=presets.filter(preset=>preset.id!==item.id);
    if(!persistPresets())return;
    if(installedPlanKey===item.key)installedPlanKey='draft:current';
    queueShared(plinkoDeletePresetAction(item.id));closePlanEditor();renderAll();
    el.localMessage.textContent=`已删除方案「${item.name}」，当前九格仍然保留。`;
  }

  function renderAll(){
    renderBoardLabels();renderPlanShelf();
  }

  function pegPoint(row,rightBefore){
    const count=row+1;
    return {
      x:BOARD.centerX+(rightBefore-(count-1)/2)*BOARD.xGap,
      y:BOARD.pegY+row*BOARD.rowGap
    };
  }

  function pathPoints(path){
    const clean=Array.isArray(path)?path:[];
    const points=[{x:BOARD.startX,y:BOARD.startY,type:'start'}];
    let rights=0;
    for(let row=0;row<clean.length;row++){
      points.push({...pegPoint(row,rights),type:'peg',row,col:rights});
      if(clean[row]==='R')rights+=1;
    }
    points.push({...slotCenter(rights),type:'slot',slotIndex:rights});
    return points;
  }

  function setBall(point){
    el.ball.setAttribute('cx',point.x.toFixed(2));
    el.ball.setAttribute('cy',point.y.toFixed(2));
  }

  function animateSegment(from,to,duration){
    if(reducedMotion||duration<=0){setBall(to);return Promise.resolve();}
    return new Promise(resolve=>{
      const started=performance.now();
      function frame(now){
        const t=Math.min(1,(now-started)/duration);
        const eased=1-Math.pow(1-t,2.25);
        setBall({x:from.x+(to.x-from.x)*eased,y:from.y+(to.y-from.y)*eased});
        if(t<1)requestAnimationFrame(frame);else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  function pulsePeg(point){
    if(point.type!=='peg')return;
    const peg=el.pegLayer.querySelector(`[data-row="${point.row}"][data-col="${point.col}"]`);
    if(!peg)return;
    peg.classList.remove('hit');
    void peg.getBoundingClientRect();
    peg.classList.add('hit');
  }

  function clearSlotHighlight(){
    for(const node of el.slotLayer.querySelectorAll('.slot-bin'))node.classList.remove('active');
  }

  async function playDrop(prepared){
    const points=pathPoints(prepared.path);
    clearSlotHighlight();
    el.ball.classList.remove('landed');
    setBall(points[0]);
    const duration=reducedMotion?0:145;
    for(let i=1;i<points.length;i++){
      await animateSegment(points[i-1],points[i],duration);
      pulsePeg(points[i]);
      if(!reducedMotion&&points[i].type==='peg')await sleep(28);
    }
    const winningSlot=el.slotLayer.querySelector(`[data-slot-index="${prepared.slotIndex}"]`);
    if(winningSlot)winningSlot.classList.add('active');
    el.ball.classList.add('landed');
  }

  function renderResult(prepared,label,saved){
    const index=prepared.slotIndex;
    el.resultBody.innerHTML=`<div class="plinko-result-ball" aria-hidden="true">●</div>
      <div class="plinko-result-number">落进第 ${index+1} 格</div>
      <div class="plinko-result-win">${esc(label)}</div>`;
    if(saved===false){
      el.resultBody.insertAdjacentHTML('beforeend',
        '<p class="plinko-result-warning" role="alert">⚠ 本次记录未保存，请暂时不要清理浏览器数据。</p>');
    }
    el.resultOverlay.hidden=false;
    el.resultClose.focus();
  }
  function closeResult(){
    if(el.resultOverlay.hidden)return;
    el.resultOverlay.hidden=true;
    el.dropBtn.focus();
  }

  async function dropBall(){
    if(busy)return;
    try{
      slots=validateSlots(slots);
      persistCurrent();
      const prepared=prepareDrop();
      busy=true;
      updateBusyControls();
      el.localMessage.textContent='';
      const winningLabel=slots[prepared.slotIndex];
      await playDrop(prepared);
      // The ball and highlighted slot appear first; show the card only after landing.
      if(!reducedMotion)await sleep(320);
      const saved=globalThis.PlayHistory?.record(`命运弹珠：落入第 ${prepared.slotIndex+1} 格 → ${winningLabel}`);
      renderResult(prepared,winningLabel,saved);
    }catch(error){
      el.localMessage.textContent=error.message;
    }finally{
      busy=false;
      updateBusyControls();
    }
  }

  el.planEditorClose.addEventListener('click',closePlanEditor);
  el.planSave.addEventListener('click',savePlanEditor);
  el.planDelete.addEventListener('click',deletePlanEditor);
  el.planEditorOverlay.addEventListener('click',event=>{if(event.target===el.planEditorOverlay)closePlanEditor();});
  el.dropBtn.addEventListener('click',dropBall);
  el.resultClose.addEventListener('click',closeResult);
  el.resultDone.addEventListener('click',closeResult);
  el.resultOverlay.addEventListener('click',event=>{if(event.target===el.resultOverlay)closeResult();});
  document.addEventListener('keydown',event=>{
    if(trapPlanEditorFocus(event))return;
    if(event.key==='Escape'&&!el.resultOverlay.hidden)closeResult();
    else if(event.key==='Escape'&&!el.planEditorOverlay.hidden)closePlanEditor();
  });
  document.addEventListener('focusout',()=>setTimeout(()=>{
    if(deferredHydrationRender&&!plinkoConfigEditorActive(document.activeElement,el.planEditorDialog)){
      deferredHydrationRender=false;renderAll();
    }
  },0));

  safeReadCurrent();
  safeReadPresets();
  buildPegBoard();
  renderAll();
  if(globalThis.SharedGameConfig){
    sharedConfig=createPlinkoSharedClient(globalThis.SharedGameConfig,{onConfig:applySharedConfig,onStatus:setSyncStatus});
    sharedConfig.start({migrate:async({config,isDefault,act,helpers})=>{
      const plan=preparePlinkoMigration({localCurrent:currentStorageValid?legacyCurrent:null,localPresets:presetsStorageValid?legacyPresets:[],config,isDefault,helpers});
      for(const action of plan.actions)await act(action.operation,action.payload);
    }}).then(()=>{legacyWriteEnabled=true;if(currentStorageValid)persistCurrent();if(presetsStorageValid)persistPresets();}).catch(()=>setSyncStatus('offline'));
  }
}
