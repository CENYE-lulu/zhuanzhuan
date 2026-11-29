'use strict';

function resolveBrew(basket,progress,generatorOptions={}){
  const normalized=normalizeBasket(basket);
  const canonical=findCanonicalMatch(normalized);
  if(canonical){
    return {kind:'canonical',potion:canonical,basket:normalized,progress:discoverRecipe(progress,canonical)};
  }
  return {kind:'wild',potion:generateWildPotion(normalized,generatorOptions),basket:normalized,progress:recordTrackedFailure(progress)};
}

function makePackagingSelection(potion,progress){
  if(potion&&potion.canonicalBottleId){
    return {bottleId:potion.canonicalBottleId,decorationIds:[...(potion.canonicalDecorationIds||[])]};
  }
  return {bottleId:availableBottleIds(progress)[0]||null,decorationIds:[]};
}

function sameIds(a,b){
  if(a.length!==b.length) return false;
  const aa=[...a].sort(),bb=[...b].sort();
  return aa.every((id,i)=>id===bb[i]);
}

function formatPackagingCaption(potion,selection){
  if(!potion||!selection) return '先炼出一瓶药剂。';
  if(potion.canonicalBottleId&&selection.bottleId===potion.canonicalBottleId&&sameIds(selection.decorationIds,potion.canonicalDecorationIds||[])){
    return '岑野原配：瓶型、封口和挂饰都照正典来。';
  }
  const bottle=bottleById(selection.bottleId);
  const decorations=selection.decorationIds.map(decorationById).filter(Boolean);
  return `${bottle?bottle.name:'这只瓶子'}${decorations.length?`，挂着${decorations.map(x=>x.name).join('、')}`:'，什么也没挂'}。这一瓶是你的改良版。`;
}


/* A2: 槽位与溢出信息只由数量篮派生，永远不是第二套业务状态。 */
const ORBIT_SLOTS=Object.freeze([[14,17],[28,9],[43,6],[57,6],[72,9],[86,17],[95,43],[89,76],[11,76],[5,43]]);
const BASKET_DRAFT_KEY='xingye-playroom-preview:alchemy:basket-draft:v1';
function projectOrbit(basket,limit=ORBIT_SLOTS.length){
  const units=[],overflow=[];let total=0;
  for(const [id,count] of basket){
    total+=count;
    const visible=Math.min(count,Math.max(0,limit-units.length));
    for(let index=0;index<visible;index++)units.push({id,index,slot:ORBIT_SLOTS[units.length]});
    if(count>visible)overflow.push({id,count:count-visible});
  }
  return {units,overflow,total};
}
function parseBasketDraft(raw){
  const data=JSON.parse(raw);
  if(!data||data.version!==1||!Array.isArray(data.items)||data.items.length>INGREDIENTS.length)throw Error('投料草稿格式异常');
  const result=new Map();
  for(const entry of data.items){
    if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||
       !INGREDIENTS.some(i=>i.id===entry[0])||!Number.isInteger(entry[1])||
       entry[1]<1||entry[1]>9||result.has(entry[0]))throw Error('投料草稿材料异常');
    result.set(entry[0],entry[1]);
  }
  return result;
}
function serializeBasketDraft(basket){
  return JSON.stringify({version:1,items:Array.from(basket,([id,count])=>[id,count])});
}

if(typeof document!=='undefined'){
  const $=(id)=>document.getElementById(id);
  const els={
    categories:$('ingredient-categories'),shelf:$('ingredient-shelf'),basket:$('basket-list'),overflow:$('orbit-overflow'),basketCount:$('basket-count'),cauldron:$('cauldron'),brew:$('brew-button'),clear:$('clear-basket-button'),
    clue:$('recipe-clue'),hint:$('next-hint-button'),openCodex:$('open-codex-button'),openCodex2:$('open-codex-secondary'),count:$('codex-count'),
    packaging:$('packaging-station'),canonicalPackage:$('canonical-package-button'),
    bottlingName:$('bottling-potion-name'),bottlingPreview:$('bottling-preview-svg'),bottlingCaption:$('bottling-preview-caption'),
    bottlingTabs:$('bottling-tabs'),bottlingOptions:$('bottling-options'),bottlingEditor:$('bottling-tag-editor'),
    tagDialogTitle:$('bottling-tag-dialog-title'),tagDialogPreview:$('bottling-tag-dialog-preview'),
    tagForm:$('bottling-tag-form'),tagApply:$('bottling-tag-apply'),tagRemove:$('bottling-tag-remove'),
    bottlingTagAnchor:$('bottling-tag-anchor'),bottlingTagText:$('bottling-tag-text'),
    bottlingTagWarning:$('bottling-tag-warning'),bottlingLabel:$('bottling-label'),
    bottlingStatus:$('bottling-save-status'),bottlingFinish:$('bottling-finish'),
    finishedShelf:$('finished-shelf'),finishedCount:$('finished-count'),
    cabinetRoom:$('cabinet-room'),pendingCabinet:$('pending-cabinet'),finishedCabinet:$('finished-shelf-section'),
    cabinetTitle:$('cabinet-room-title'),cabinetCount:$('cabinet-room-count'),cabinetNotice:$('cabinet-notice'),
    pendingEntrance:$('open-pending-cabinet'),finishedEntrance:$('open-finished-cabinet'),
    pendingEntranceCount:$('pending-entrance-count'),finishedEntranceCount:$('finished-entrance-count'),
    cabinetDetail:$('cabinet-detail'),detailBottle:$('cabinet-detail-bottle'),
    detailTitle:$('cabinet-detail-title'),detailLabel:$('cabinet-detail-label'),detailTag:$('cabinet-detail-tag'),
    detailEffect:$('cabinet-detail-effect'),detailSide:$('cabinet-detail-side'),detailDate:$('cabinet-detail-date'),
    detailDescription:$('cabinet-detail-description'),detailNote:$('cabinet-detail-note'),
    detailMaterials:$('cabinet-detail-materials'),detailError:$('cabinet-detail-error'),
    detailBottleName:$('cabinet-detail-bottle-name'),detailTint:$('cabinet-detail-tint'),
    detailSeal:$('cabinet-detail-seal'),detailDecorations:$('cabinet-detail-decorations'),
    detailScent:$('cabinet-detail-scent'),detailCustomLabel:$('cabinet-detail-custom-label'),
    detailHandwrittenTag:$('cabinet-detail-handwritten-tag'),
    detailBack:$('cabinet-detail-back'),detailDelete:$('cabinet-detail-delete'),
    detailConfirm:$('cabinet-delete-confirm'),detailQuestion:$('cabinet-delete-question'),
    detailApprove:$('cabinet-delete-approve'),detailCancel:$('cabinet-delete-cancel'),
    detailEdit:$('cabinet-detail-edit'),
    result:$('result-card'),resultType:$('result-type'),resultName:$('result-name'),resultDescription:$('result-description'),resultEffect:$('result-effect'),resultSide:$('result-side-effect'),resultNote:$('result-note'),resultBottle:$('result-bottle'),resultCaption:$('result-packaging-caption'),
    codex:$('codex-grid'),codexSection:$('codex-section'),live:$('live-status'),pending:$('pending-shelf'),pendingCount:$('pending-count'),pendingNotice:$('pending-notice'),recipeDetails:$('recipe-details'),recipeClose:$('close-recipe-button'),resultClose:$('close-result-button'),resultContinue:$('result-continue-button'),resultBottling:$('result-bottling-button')
  };
  const state={categoryId:INGREDIENT_CATEGORIES[0].id,basket:new Map(),progress:null,currentOutcome:null,packaging:null,storageWritable:true,brewing:false,inventory:null,inventoryMode:'clean',activeInstanceId:null,selectedOrbit:null,draftWritable:true,activeTab:"bottle",bottlingBusy:false,bottlingError:"",cabinetKind:null,cabinetReturn:"brewing",cabinetDetailId:null,tagEditDraft:null,tagDialogOrigin:null};

  function announce(text){els.live.textContent='';requestAnimationFrame(()=>{els.live.textContent=text;});}

  function loadProgress(){
    const raw=localStorage.getItem(PROGRESS_KEY);
    if(!raw) return makeInitialProgress();
    try{return parseProgress(raw);}catch(error){
      state.storageWritable=false;
      showStorageWarning(error);
      return makeInitialProgress();
    }
  }

  function showStorageWarning(error){
    const note=document.createElement('div');
    note.className='storage-warning';
    note.innerHTML='<strong>旧图鉴存档读不动了。</strong><span>我先不覆盖它，当前用临时进度。确认不要旧档后再重置。</span>';
    const button=document.createElement('button');button.type='button';button.textContent='重置损坏存档';
    button.addEventListener('click',()=>{
      localStorage.setItem(PROGRESS_KEY,serializeProgress(state.progress));
      state.storageWritable=true;note.remove();announce('损坏存档已重置，之后的图鉴进度会正常保存。');
    });
    note.append(button);document.body.prepend(note);
    console.warn('alchemy progress parse failed',error);
  }

  function saveProgress(){
    if(!state.storageWritable) return;
    localStorage.setItem(PROGRESS_KEY,serializeProgress(state.progress));
  }

  function basketArray(){return Array.from(state.basket,([ingredientId,count])=>({ingredientId,count}));}
  function loadBasketDraft(){
    try{
      const raw=localStorage.getItem(BASKET_DRAFT_KEY);
      if(raw!==null)state.basket=parseBasketDraft(raw);
    }catch(error){
      state.draftWritable=false; // 异常草稿原文不覆盖，独立药剂库存不受影响。
      const note=document.createElement('div');note.className='storage-warning';
      note.textContent='投料草稿无法恢复，原文已保留；本次投料仅在当前页面有效。';
      document.body.prepend(note);console.warn('alchemy basket draft read failed',error);
    }
  }
  function saveBasketDraft(){
    if(!state.draftWritable)return;
    try{localStorage.setItem(BASKET_DRAFT_KEY,serializeBasketDraft(state.basket));}
    catch(error){console.warn('alchemy basket draft write failed',error);announce('投料草稿暂时不能保存，药剂库存不受影响。');}
  }

  // A2 库存初始化：原图鉴与新库存分开保存。
  function initPotionInventory(){
    const loaded=loadInventory(localStorage);
    state.inventory=loaded.inventory;
    state.inventoryMode=loaded.mode;
    if(loaded.mode==='quarantined'){
      const note=document.createElement('div');note.className='storage-warning alchemy-inventory-warning';
      const copy=document.createElement('span');copy.textContent=loaded.notice||'药剂库存有异常，原始记录已保留。';
      const button=document.createElement('button');button.type='button';button.textContent='导出原始库存';
      button.addEventListener('click',()=>{
        const backup=readQuarantineBackup(localStorage);
        if(!backup){announce('备份读取失败，请不要清理浏览器数据。');return;}
        const blob=new Blob([backup.raw],{type:'application/json;charset=utf-8'});
        const url=URL.createObjectURL(blob),a=document.createElement('a');
        a.href=url;a.download='alchemy-original-inventory.json';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),3000);
      });
      note.append(copy,button);document.body.prepend(note);
    }
    renderPendingShelf();renderFinishedShelf();
  }

  function cabinetCell(item,appearance,kind){
    const button=document.createElement('button');button.type='button';
    button.className='cabinet-item';button.dataset.instanceId=item.instanceId;
    button.setAttribute('aria-label','查看 '+item.snapshot.name+' 的药剂属性');
    const icon=document.createElement('span');icon.className='cabinet-item-bottle';
    icon.innerHTML=paintBottle(item,appearance,'sm');
    const name=document.createElement('span');name.className='cabinet-item-name';
    name.textContent=appearance.label||item.snapshot.name;
    button.append(icon,name);
    button.addEventListener('click',()=>openCabinetDetail(item.instanceId));
    return button;
  }
  function renderPendingShelf(){
    if(!state.inventory)return;
    const items=unbottledInstances(state.inventory);
    els.pendingCount.textContent=String(items.length);
    els.pendingEntranceCount.textContent=items.length+' 瓶';
    els.pendingNotice.textContent=shelfNotice(state.inventory)||'';
    els.pending.replaceChildren();
    if(!items.length){
      const p=document.createElement('p');p.className='cabinet-empty';
      p.textContent='柜子里还没有药液。去炼制台煮一瓶吧。';
      els.pending.append(p);return;
    }
    for(const item of [...items].reverse()){
      // 未封瓶药液沿用 A0 默认瓶型；不在柜内修改实例或炼制快照。
      const appearance=makeAppearanceDefaults(item.snapshot,state.progress);
      els.pending.append(cabinetCell(item,appearance,'pending'));
    }
  }

  function saveNewPotion(outcome){
    const instance=createInstance(outcome,outcome.progress);
    const next=appendInstance(state.inventory,instance);
    // 先成功落盘，才允许展示结果；存储异常时不产生假成功。
    persistInventory(localStorage,next,state.inventoryMode);
    state.inventory=next;
    state.activeInstanceId=instance.instanceId;
    return instance;
  }

  function closeResultDialog(){
    els.result.hidden=true;
    document.body.classList.remove('alchemy-result-open');
    els.brew.focus({preventScroll:true});
  }


  function addIngredient(id){
    if(state.brewing)return;
    const current=state.basket.get(id)||0;
    if(current>=9){announce('这种材料最多放 9 份。');return;}
    state.basket.set(id,current+1);
    state.selectedOrbit=null;saveBasketDraft();renderBasket();
  }
  function changeIngredient(id,delta){
    if(state.brewing)return;
    const next=(state.basket.get(id)||0)+delta;
    if(next<=0)state.basket.delete(id);else state.basket.set(id,Math.min(9,next));
    state.selectedOrbit=null;saveBasketDraft();renderBasket();
  }

  function renderCategories(){
    els.categories.innerHTML='';
    for(const category of INGREDIENT_CATEGORIES){
      const button=document.createElement('button');button.type='button';button.className='category-tab';button.role='tab';
      button.setAttribute('aria-selected',String(category.id===state.categoryId));button.textContent=`${category.icon} ${category.name}`;
      button.addEventListener('click',()=>{state.categoryId=category.id;renderCategories();renderShelf();});els.categories.append(button);
    }
  }

  function renderShelf(){
    els.shelf.innerHTML='';
    for(const item of INGREDIENTS.filter(x=>x.categoryId===state.categoryId)){
      const button=document.createElement('button');button.type='button';button.className='ingredient-card';button.title=`加入 ${item.name}`;
      button.innerHTML=`<span class="icon" aria-hidden="true">${ingredientArtwork(item)}</span><span class="name">${item.name}</span><span class="add">＋ 入锅</span>`;
      button.addEventListener('click',()=>addIngredient(item.id));els.shelf.append(button);
    }
  }

  function makeOrbitControl(id,key,count,slot){
    const item=ingredientById(id),wrapper=document.createElement('div'),inRing=!!slot;
    wrapper.className=inRing?'orbit-unit':'orbit-extra-item';
    if(inRing){
      wrapper.style.setProperty('--slot-x',String(slot[0])+'%');
      wrapper.style.setProperty('--slot-y',String(slot[1])+'%');
    }
    const selected=state.selectedOrbit===key;
    wrapper.classList.toggle('selected',selected);
    const pick=document.createElement('button');
    pick.type='button';pick.className='orbit-pick';
    pick.setAttribute('aria-label',item.name+(count>1?'，其余 '+count+' 份':'，1 份')+'；点选后可删除');
    pick.setAttribute('aria-pressed',String(selected));pick.innerHTML=ingredientArtwork(item);
    if(!inRing){const caption=document.createElement('span');caption.textContent=item.name+' ×'+count;pick.append(caption);}
    pick.addEventListener('click',()=>{if(state.brewing)return;state.selectedOrbit=selected?null:key;renderBasket();});
    const remove=document.createElement('button');remove.type='button';remove.className='orbit-remove';remove.textContent='×';
    remove.hidden=!selected||state.brewing;remove.setAttribute('aria-label','删除一份'+item.name);
    remove.addEventListener('click',()=>changeIngredient(id,-1));
    wrapper.append(pick,remove);return wrapper;
  }
  function renderBasket(){
    const view=projectOrbit(state.basket);
    els.basket.replaceChildren();els.overflow.replaceChildren();
    if(view.total===0){
      const empty=document.createElement('p');empty.className='orbit-empty';empty.textContent='从材料柜挑点东西入锅';els.basket.append(empty);
    }
    for(const unit of view.units)els.basket.append(makeOrbitControl(unit.id,unit.id+':'+unit.index,1,unit.slot));
    const extraTotal=view.total-view.units.length;els.overflow.hidden=extraTotal===0;
    if(extraTotal){
      const heading=document.createElement('p');heading.className='orbit-extra-title';
      heading.textContent='环锅已满 · 其余 '+extraTotal+' 份（逐种列出，可点选减一份）';
      els.overflow.append(heading);
      for(const extra of view.overflow)els.overflow.append(makeOrbitControl(extra.id,extra.id+':extra',extra.count,null));
    }
    els.basketCount.textContent=view.total?view.total+' 份 · '+state.basket.size+' 种':'尚未投料';
    els.clear.disabled=view.total===0||state.brewing;
    els.brew.disabled=view.total===0||state.brewing;
    els.brew.querySelector('small').textContent=view.total?view.total+' 份材料 · 开锅不会吃掉材料':'至少放 1 份材料';
    els.shelf.querySelectorAll('.ingredient-card').forEach(button=>{button.disabled=state.brewing;});
  }

  function recipeMeta(recipe){
    const kinds=Object.keys(recipe.requirements).length,total=Object.values(recipe.requirements).reduce((a,b)=>a+b,0);
    const categories=[...new Set(Object.keys(recipe.requirements).map(id=>ingredientById(id).categoryId))].map(id=>INGREDIENT_CATEGORIES.find(c=>c.id===id).name);
    return {kinds,total,categories};
  }

  function renderClue(){
    const id=state.progress.trackedRecipeId;
    if(!id){
      els.clue.innerHTML='<div class="paper-pin" aria-hidden="true">✦</div><p class="paper-number">未追踪残页</p><h3>先从图鉴里挑一张。</h3><p>追踪以后，你的失败次数才会算在那张残页上；每错 5 次，我会再多漏一点口风。</p><div class="paper-actions"><button id="next-hint-button" class="paper-button" type="button" disabled>再翻翻岑野的笔记</button><button id="open-codex-secondary" class="paper-button quiet" type="button">去图鉴挑残页</button></div>';
      els.hint=$('next-hint-button');els.openCodex2=$('open-codex-secondary');els.openCodex2.addEventListener('click',openCodexModal);return;
    }
    const recipe=CANONICAL_RECIPES.find(r=>r.id===id),rp=state.progress.recipes[id],meta=recipeMeta(recipe);
    const hints=recipe.hints.slice(0,rp.revealedHints);
    els.clue.innerHTML=`<div class="paper-pin" aria-hidden="true">✦</div><p class="paper-number">追踪中 · 配方残页 ${String(CANONICAL_RECIPES.indexOf(recipe)+1).padStart(2,'0')}</p><h3>???</h3><div class="clue-meta"><span>${meta.kinds} 种材料</span><span>最低 ${meta.total} 份</span>${meta.categories.map(x=>`<span>${x}</span>`).join('')}</div><p>“${recipe.baseClue}”</p>${hints.length?`<ol class="hint-list">${hints.map(h=>`<li>${h}</li>`).join('')}</ol>`:'<p class="tiny-note">还没翻额外提示。</p>'}<p class="tiny-note">已经试错 ${rp.failedAttempts} 次 · ${5-rp.failedAttempts%5===5?5:5-rp.failedAttempts%5} 次后自动多一条提示</p><div class="paper-actions"><button id="next-hint-button" class="paper-button" type="button" ${rp.revealedHints>=3?'disabled':''}>再翻翻岑野的笔记</button><button id="stop-tracking-button" class="paper-button quiet" type="button">先不追这张</button></div>`;
    els.hint=$('next-hint-button');els.hint.addEventListener('click',()=>{state.progress=revealHint(state.progress,id);saveProgress();renderClue();renderCodex();announce('又翻出一条岑野留下的提示。');});
    $('stop-tracking-button').addEventListener('click',()=>{state.progress={...state.progress,trackedRecipeId:null};saveProgress();renderClue();renderCodex();});
  }

  function closeRecipe(){if(!els.recipeDetails.open)return;els.recipeDetails.open=false;els.recipeDetails.querySelector('summary')?.focus({preventScroll:true});}
  function openCodexModal(){closeRecipe();els.codexSection.classList.add('open');els.codexSection.scrollTop=0;document.body.classList.add('modal-open');}
  function closeCodexModal(){els.codexSection.classList.remove('open');document.body.classList.remove('modal-open');}

  function renderCodex(){
    els.codex.innerHTML='';
    const discovered=CANONICAL_RECIPES.filter(r=>state.progress.recipes[r.id].discovered).length;els.count.textContent=`${discovered} / ${CANONICAL_RECIPES.length}`;
    CANONICAL_RECIPES.forEach((recipe,index)=>{
      const rp=state.progress.recipes[recipe.id],card=document.createElement('article');card.className=`codex-card${rp.discovered?' discovered':''}`;
      if(rp.discovered){
        card.innerHTML=`<span class="index">CANON ${String(index+1).padStart(2,'0')}</span><h3>${recipe.name}</h3><p>${recipe.description}</p><p><strong>岑野：</strong>${recipe.note}</p><div class="codex-actions"></div>`;
      }else{
        const meta=recipeMeta(recipe);card.innerHTML=`<span class="index">RECIPE FRAGMENT ${String(index+1).padStart(2,'0')}</span><div class="locked-mark">???</div><h3>未发现的正典药剂</h3><p>${meta.kinds} 种材料 · 最低 ${meta.total} 份<br>涉及：${meta.categories.join(' / ')}</p><p>“${recipe.baseClue}”</p><div class="codex-actions"></div>`;
        const actions=card.querySelector('.codex-actions'),track=document.createElement('button');track.type='button';track.textContent=state.progress.trackedRecipeId===recipe.id?'正在追踪':'追踪残页';track.className=state.progress.trackedRecipeId===recipe.id?'active':'';
        track.addEventListener('click',()=>{state.progress=trackRecipe(state.progress,recipe.id);saveProgress();renderClue();renderCodex();announce(`开始追踪配方残页 ${index+1}。`);});actions.append(track);
        const hint=document.createElement('button');hint.type='button';hint.textContent=`提示 ${rp.revealedHints}/3`;hint.disabled=rp.revealedHints>=3;hint.addEventListener('click',()=>{state.progress=revealHint(state.progress,recipe.id);saveProgress();renderClue();renderCodex();announce('翻出了一条额外提示。');});actions.append(hint);
      }
      els.codex.append(card);
    });
  }

  // A3：所有交互只修改选中实例的外观草稿，绝不调用 resolveBrew。
  function activePotion(){return findInstance(state.inventory,state.activeInstanceId);}
  function paintBottle(item,appearance,size){
    return XingyeBottleSvg.renderBottle(bottleSpecFor(item,appearance,size));
  }
  function renderFinishedShelf(){
    if(!state.inventory)return;
    const items=liveInstances(state.inventory).filter(item=>item.status==='bottled');
    els.finishedCount.textContent=String(items.length);
    els.finishedEntranceCount.textContent=items.length+' 瓶';
    els.finishedShelf.replaceChildren();
    if(!items.length){
      const empty=document.createElement('p');empty.className='cabinet-empty';
      empty.textContent='还没有成品药瓶。封好一瓶，就能放到这里。';
      els.finishedShelf.append(empty);return;
    }
    for(const item of [...items].reverse()){
      const appearance=item.appearance||makeAppearanceDefaults(item.snapshot,state.progress);
      els.finishedShelf.append(cabinetCell(item,appearance,'finished'));
    }
  }
  function renderCabinetHeader(){
    const pending=state.cabinetKind==='pending';
    els.cabinetTitle.textContent=pending?'待装瓶药剂柜':'成品收藏柜';
    els.cabinetCount.textContent=(pending?els.pendingCount:els.finishedCount).textContent+' 瓶';
    els.cabinetNotice.textContent=pending?els.pendingNotice.textContent:'';
    els.pendingCabinet.hidden=!pending;els.finishedCabinet.hidden=pending;
    els.pendingEntrance.setAttribute('aria-pressed',String(pending));
    els.finishedEntrance.setAttribute('aria-pressed',String(!pending));
  }
  function cancelCabinetDeletion(){
    els.detailConfirm.hidden=true;
    els.detailDelete.disabled=false;
    els.detailEdit.disabled=false;
    els.detailError.hidden=true;
    els.detailError.textContent='';
  }
  function closeCabinetDetail(){
    cancelCabinetDeletion();
    els.cabinetDetail.hidden=true;state.cabinetDetailId=null;
    document.body.classList.remove('cabinet-detail-open');
  }
  // A4 档案只从这一瓶的快照与已保存的外观读取，绝不依赖游玩历史或装瓶草稿。
  function potionAppearanceDetails(item,appearance){
    const bottle=bottleById(appearance.bottleId);
    const tone=resolveLiquidColor(item.snapshot,appearance);
    const selectedTint=appearance.tintId?tintById(appearance.tintId):null;
    const seal=appearance.sealId?decorationById(appearance.sealId):null;
    const decorations=(appearance.decorationIds||[]).map(id=>decorationById(id)?.name||'已下架装饰（'+id+'）');
    const scent=appearance.scentId?scentById(appearance.scentId):null;
    const tag=appearance.tag,style=tag?tagStyleById(tag.styleId):null;
    const anchorNames={'neck-right':'瓶颈右侧','body-right':'瓶身右侧',
      'neck-left':'瓶颈左侧','body-left':'瓶身左侧'};
    return {
      bottle:bottle?.name||'原始药瓶',
      tint:(tone?.name||'原始颜色')+(selectedTint?' · '+selectedTint.name:' · 保留原色'),
      seal:seal?.name||'未加封口',
      decorations:decorations.length?decorations.join('、'):'无额外装饰',
      scent:scent?.name||'无香',
      label:appearance.label||'未填写',
      tag:tag?(style?.name||'手写挂牌')+' · '+(anchorNames[tag.anchor]||'原挂点')+'：'+tag.text:'未挂签'
    };
  }

  function openCabinetDetail(instanceId){
    const item=findInstance(state.inventory,instanceId);
    if(!item||item.deletedAt)return;
    const pending=item.status==='unbottled';
    state.cabinetDetailId=instanceId;
    cancelCabinetDeletion();
    const appearance=item.appearance||makeAppearanceDefaults(item.snapshot,state.progress);
    els.detailBottle.innerHTML=paintBottle(item,appearance,'md');
    els.detailTitle.textContent=item.snapshot.name;
    els.detailDescription.textContent=item.snapshot.description||'';
    els.detailDescription.hidden=!item.snapshot.description;
    els.detailLabel.textContent=appearance.label?'瓶签：'+appearance.label:'';
    els.detailLabel.hidden=!appearance.label;
    els.detailTag.textContent=appearance.tag?'手写挂签：'+appearance.tag.text:'';
    els.detailTag.hidden=!appearance.tag;
    els.detailEffect.textContent=item.snapshot.effect||'未记录';
    els.detailSide.textContent=item.snapshot.sideEffect||'未记录';
    els.detailNote.textContent=item.snapshot.note?'岑野批注：'+item.snapshot.note:'岑野批注：暂无';
    els.detailNote.hidden=false;
    const dossier=potionAppearanceDetails(item,appearance);
    els.detailBottleName.textContent=dossier.bottle;
    els.detailTint.textContent=dossier.tint;
    els.detailSeal.textContent=dossier.seal;
    els.detailDecorations.textContent=dossier.decorations;
    els.detailScent.textContent=dossier.scent;
    els.detailCustomLabel.textContent=dossier.label;
    els.detailHandwrittenTag.textContent=dossier.tag;
    const basket=item.snapshot.basket||[];
    const materialText=basket.map(entry=>{
      const material=ingredientById(entry.ingredientId);
      return (material?.name||entry.ingredientId)+' ×'+entry.count;
    }).join('、');
    els.detailMaterials.textContent=materialText?'炼制材料：'+materialText:'';
    els.detailMaterials.hidden=!materialText;
    els.detailDate.textContent='炼制于 '+new Date(item.brewedAt).toLocaleString('zh-CN')+
      (item.bottledAt?' · 封瓶于 '+new Date(item.bottledAt).toLocaleString('zh-CN'):' · 尚未封瓶');
    els.detailDelete.hidden=!pending;els.detailBack.hidden=pending;
    els.detailEdit.textContent=pending?'开始装饰':'重新装饰';
    els.cabinetDetail.hidden=false;
    document.body.classList.add('cabinet-detail-open');
    $('close-cabinet-detail').focus({preventScroll:true});
  }
  function askCabinetDeletion(){
    const item=findInstance(state.inventory,state.cabinetDetailId);
    if(!item||item.deletedAt||item.status!=='unbottled'||els.cabinetDetail.hidden)return;
    els.detailQuestion.textContent='确认删除「'+item.snapshot.name+'」这份药液？删除后将从柜中移除，不能在游戏中撤销。';
    els.detailConfirm.hidden=false;
    els.detailDelete.disabled=true;els.detailEdit.disabled=true;
    els.detailApprove.focus({preventScroll:true});
  }
  function confirmCabinetDeletion(){
    const id=state.cabinetDetailId,item=findInstance(state.inventory,id);
    if(window.AlchemySync&&!window.AlchemySync.canModify(id)){
      els.detailError.textContent='这瓶药剂在另一台设备上发生了冲突，请先到「药剂云端」选择保留哪一版。';
      els.detailError.hidden=false;return;
    }
    if(!item||item.deletedAt||item.status!=='unbottled'||els.detailConfirm.hidden)return;
    els.detailApprove.disabled=true;els.detailCancel.disabled=true;
    try{
      const next=removeInstance(state.inventory,id);
      // 保留删除墓碑供跨设备同步；先写入完整库存，成功后才改变界面状态。
      persistInventory(localStorage,next,state.inventoryMode);
      state.inventory=next;
    }catch(error){
      console.error('alchemy delete potion write failed',error);
      els.detailError.textContent='删除未保存成功，药液仍在柜中。请检查存储空间后重试。';
      els.detailError.hidden=false;
      els.detailApprove.disabled=false;els.detailCancel.disabled=false;
      return;
    }
    try{clearBottlingDraft(localStorage,id);}
    catch(error){console.warn('alchemy deleted potion draft cleanup failed',error);}
    els.detailApprove.disabled=false;els.detailCancel.disabled=false;
    closeCabinetDetail();
    if(state.activeInstanceId===id){state.activeInstanceId=null;state.packaging=null;}
    renderPendingShelf();renderFinishedShelf();
    if(state.cabinetKind)renderCabinetHeader();
    announce('已从待装瓶柜移除这份药液。');
  }
  function openCabinet(kind){
    if(state.brewing||state.bottlingBusy||!els.result.hidden)return;
    if(kind!=='pending'&&kind!=='finished')return;
    if(!state.cabinetKind)state.cabinetReturn=document.body.classList.contains('bottling-mode')?'bottling':'brewing';
    closeRecipe();closeCodexModal();closeCabinetDetail();
    document.body.classList.remove('bottling-mode');
    state.cabinetKind=kind;renderPendingShelf();renderFinishedShelf();renderCabinetHeader();
    els.cabinetRoom.hidden=false;
    document.body.classList.add('cabinet-mode');
    window.scrollTo(0,0);
  }
  function closeCabinet(restore=true){
    if(!state.cabinetKind)return;
    const lastKind=state.cabinetKind;
    closeCabinetDetail();state.cabinetKind=null;
    els.cabinetRoom.hidden=true;document.body.classList.remove('cabinet-mode');
    els.pendingEntrance.setAttribute('aria-pressed','false');
    els.finishedEntrance.setAttribute('aria-pressed','false');
    if(restore&&state.cabinetReturn==='bottling'&&!els.packaging.hidden){
      document.body.classList.add('bottling-mode');
    }
    state.cabinetReturn='brewing';window.scrollTo(0,0);
    if(restore)(lastKind==='pending'?els.pendingEntrance:els.finishedEntrance).focus({preventScroll:true});
  }
  function openBottling(instanceId){
    if(state.brewing||state.bottlingBusy)return;
    const item=findInstance(state.inventory,instanceId);
    if(!item||item.deletedAt)return;
    closeRecipe();closeCodexModal();
    if(!els.result.hidden)closeResultDialog();
    if(state.cabinetKind)closeCabinet(false);
    if(!els.bottlingEditor.hidden)closeTagDialog(false);
    state.activeInstanceId=instanceId;state.activeTab='bottle';state.bottlingError='';
    let appearance=item.appearance?JSON.parse(JSON.stringify(item.appearance)):makeAppearanceDefaults(item.snapshot,state.progress);
    try{
      const draft=loadBottlingDraft(localStorage,instanceId);
      if(draft){appearance=draft;window.AlchemySync?.noteDraft?.(instanceId);}
    }catch(error){
      state.bottlingError='这瓶的装瓶草稿无法读取，原始草稿未覆盖；为避免丢失，请先检查浏览器存储。';
      console.warn('alchemy bottling draft read failed',error);
    }
    state.packaging=appearance;
    els.packaging.hidden=false;
    document.body.classList.add('bottling-mode');
    els.bottlingName.textContent=item.snapshot.name;
    els.canonicalPackage.hidden=item.snapshot.kind!=='canonical';
    els.bottlingFinish.textContent=item.status==='bottled'?'完成重新装饰':'完成装饰 · 封瓶';
    renderPackaging();
    window.scrollTo(0,0);
  }
  function returnBrewing(){
    if(!els.bottlingEditor.hidden)closeTagDialog(false);
    document.body.classList.remove('bottling-mode');
    els.packaging.hidden=true;state.packaging=null;state.activeInstanceId=null;
    state.bottlingError='';
    window.scrollTo(0,0);
  }
  function changePackaging(patch){
    if(state.bottlingBusy||!state.packaging)return;
    if(state.bottlingError.startsWith('这瓶的装瓶草稿无法读取')){
      els.bottlingStatus.textContent=state.bottlingError;return; // 坏草稿不可覆盖
    }
    state.packaging={...state.packaging,...patch};
    if(!state.bottlingError.startsWith('这瓶的装瓶草稿无法读取'))state.bottlingError='';
    try{
      saveBottlingDraft(localStorage,state.activeInstanceId,state.packaging);
      window.AlchemySync?.noteDraft?.(state.activeInstanceId);
      state.bottlingError='';
    }catch(error){
      console.warn('alchemy bottling draft write failed',error);
      state.bottlingError='草稿保存失败，暂时不要刷新或离开装瓶台；药剂库存未受影响。';
    }
    renderBottlePreview();
  }
  function renderBottlePreview(){
    const item=activePotion(),appearance=state.packaging;
    if(!item||!appearance)return;
    const error=bottlingAppearanceError(appearance,state.progress);
    els.bottlingPreview.innerHTML=paintBottle(item,appearance,'lg');
    const bottle=bottleById(appearance.bottleId);
    els.bottlingCaption.textContent=(bottle?bottle.name:'药瓶')+' · '+item.snapshot.name+(appearance.label?' · 瓶签：'+appearance.label:'');
    els.bottlingFinish.disabled=!!error||state.bottlingBusy||
      state.bottlingError.startsWith('这瓶的装瓶草稿无法读取')||
      state.bottlingError.startsWith('草稿保存失败');
    els.bottlingStatus.textContent=state.bottlingError||error||'本瓶装饰草稿已保存 · 随时可以返回炼制台';
  }
  // 手写挂签弹窗只持有临时编辑副本；点击确认前不写草稿或库存。
  function openTagDialog(styleId){
    if(state.bottlingBusy||!state.packaging||!tagStyleById(styleId))return;
    const old=state.packaging.tag;
    state.tagDialogOrigin=document.activeElement;
    state.tagEditDraft={styleId,anchor:old?.anchor||'neck-right',text:old?.text||''};
    els.bottlingTagAnchor.value=state.tagEditDraft.anchor;
    els.bottlingTagText.value=state.tagEditDraft.text;
    els.tagRemove.hidden=!old;
    els.bottlingEditor.hidden=false;
    document.body.classList.add('tag-dialog-open');
    renderTagDialogPreview();
    els.bottlingTagText.focus({preventScroll:true});
  }
  function renderTagDialogPreview(){
    const tag=state.tagEditDraft,item=activePotion();
    if(!tag||!item||els.bottlingEditor.hidden)return;
    const style=tagStyleById(tag.styleId);
    if(!style)return;
    els.tagDialogTitle.textContent=style.name;
    const error=tagFitError(tag);
    const ornaments=state.packaging.decorationIds.map(decorationById).filter(d=>d?.kind==='charm').length;
    const countError=ornaments>=4?'四个挂点已经挂满；请先取下一枚吊坠。':'';
    const storageError=state.bottlingError.startsWith('这瓶的装瓶草稿无法读取')||
      state.bottlingError.startsWith('草稿保存失败');
    els.bottlingTagWarning.textContent=state.bottlingError&&storageError?state.bottlingError:
      error||countError||'可以直接编辑文字与挂点，确认后才会写入这一瓶的草稿。';
    els.tagApply.disabled=!!error||!!countError||!!storageError||state.bottlingBusy;
    // 超出容量时保持输入框里的原文，预览只画空白挂牌，绝不把截断文本当完整内容。
    const appearance={...state.packaging,tag:{...tag,text:error?'':tag.text}};
    els.tagDialogPreview.innerHTML=paintBottle(item,appearance,'lg');
  }
  function closeTagDialog(restoreFocus=true){
    if(els.bottlingEditor.hidden)return;
    els.bottlingEditor.hidden=true;
    document.body.classList.remove('tag-dialog-open');
    const origin=state.tagDialogOrigin;
    state.tagEditDraft=null;state.tagDialogOrigin=null;
    if(restoreFocus&&origin?.isConnected)origin.focus({preventScroll:true});
    else if(restoreFocus)els.bottlingOptions.querySelector('.choice-card[aria-pressed="true"]')?.focus({preventScroll:true});
  }
  function applyTagDialog(){
    if(els.bottlingEditor.hidden||!state.tagEditDraft||!state.packaging||state.bottlingBusy)return;
    const tag={...state.tagEditDraft},error=tagFitError(tag);
    const ornaments=state.packaging.decorationIds.map(decorationById).filter(d=>d?.kind==='charm').length;
    if(error||ornaments>=4||
       state.bottlingError.startsWith('这瓶的装瓶草稿无法读取')){
      renderTagDialogPreview();return;
    }
    changePackaging({tag});
    if(state.bottlingError.startsWith('草稿保存失败')){renderTagDialogPreview();return;}
    closeTagDialog();
    renderPackaging();
  }
  function removeTagDialog(){
    if(els.bottlingEditor.hidden||!state.packaging?.tag||state.bottlingBusy)return;
    changePackaging({tag:null});
    if(state.bottlingError.startsWith('草稿保存失败')){renderTagDialogPreview();return;}
    closeTagDialog();renderPackaging();
  }

  function optionCard(id,label,selected,preview,onClick){
    const button=document.createElement('button');button.type='button';button.className='choice-card';
    button.setAttribute('aria-pressed',String(!!selected));button.dataset.option=id;
    const mini=document.createElement('span');mini.className='mini';
    mini.innerHTML=preview;
    const caption=document.createElement('span');caption.className='label';caption.textContent=label;
    button.append(mini,caption);button.addEventListener('click',onClick);
    return button;
  }
  function renderPackaging(){
    const item=activePotion(),appearance=state.packaging;if(!item||!appearance)return;
    els.bottlingTabs.replaceChildren();
    for(const tab of BOTTLING_TABS){
      const button=document.createElement('button');button.type='button';
      button.textContent=tab.name;button.setAttribute('aria-selected',String(state.activeTab===tab.id));
      button.addEventListener('click',()=>{state.activeTab=tab.id;renderPackaging();});
      els.bottlingTabs.append(button);
    }
    els.bottlingOptions.replaceChildren();
    const add=(id,label,selected,visual,action)=>els.bottlingOptions.append(optionCard(id,label,selected,visual,()=>{action();renderPackaging();}));
    const current=state.activeTab;
    if(current==='bottle'){
      for(const id of availableBottleIds(state.progress)){
        const bottle=bottleById(id),sample={...appearance,bottleId:id};
        add(id,bottle.name,appearance.bottleId===id,paintBottle(item,sample,'sm'),()=>changePackaging({bottleId:id}));
      }
    }else if(current==='tint'){
      add('natural','保留原色',appearance.tintId===null,'<span class="swatch" style="background:linear-gradient(#a4bb9c,#5a795d)"></span>',()=>changePackaging({tintId:null}));
      for(const tint of BASE_TINTS){
        const tone=liquidToneById(tint.toneId);
        add(tint.id,tint.name,appearance.tintId===tint.id,
          '<span class="swatch" style="background:linear-gradient('+tone.top+','+tone.bottom+')"></span>',
          ()=>changePackaging({tintId:tint.id}));
      }
    }else if(current==='seal'){
      add('no-seal','不加封口',appearance.sealId===null,'<span>○</span>',()=>changePackaging({sealId:null}));
      for(const id of availableDecorationIds(state.progress)){
        const deco=decorationById(id);if(deco?.kind!=='seal')continue;
        const sample={...appearance,sealId:id,decorationIds:[],tag:null};
        add(id,deco.name,appearance.sealId===id,paintBottle(item,sample,'md'),()=>changePackaging({sealId:id}));
      }
    }else if(current==='decorations'){
      for(const id of availableDecorationIds(state.progress)){
        const deco=decorationById(id);if(!deco||deco.kind==='seal')continue;
        const selected=appearance.decorationIds.includes(id);
        const sample={...appearance,sealId:null,decorationIds:[id],tag:null};
        add(id,deco.name,selected,paintBottle(item,sample,'md'),()=>{
          const ids=selected?appearance.decorationIds.filter(x=>x!==id):[...appearance.decorationIds,id];
          const ornaments=ids.map(decorationById).filter(d=>d.kind==='charm').length;
          if(ornaments+(appearance.tag?1:0)>4){
            els.bottlingStatus.textContent='挂点最多四处；先取下一枚吊坠或手写挂签。';return;
          }
          changePackaging({decorationIds:ids});
        });
      }
    }else if(current==='tag'){
      // 独立「挂签」分类：五种实体样式，每种点击后才进入编辑弹窗。
      for(const style of BASE_TAG_STYLES){
        const sample={...appearance,sealId:null,decorationIds:[],
          tag:{styleId:style.id,anchor:'neck-right',text:''}};
        const selected=appearance.tag?.styleId===style.id;
        const capacity=Math.min(TAG_TEXT_MAX,XingyeBottleSvg.tagCapacity(style,'full').max);
        els.bottlingOptions.append(optionCard('tag-'+style.id,style.name+' · '+capacity+'字',
          selected,paintBottle(item,sample,'md'),()=>openTagDialog(style.id)));
      }
    }else if(current==='scent'){
      add('unscented','无香',appearance.scentId===null,'<span>∅</span>',()=>changePackaging({scentId:null}));
      for(const scent of BASE_SCENTS)add(scent.id,scent.name,appearance.scentId===scent.id,
        '<span style="color:'+scent.hue+'">〰</span>',()=>changePackaging({scentId:scent.id}));
    }
    els.bottlingLabel.closest('.bottling-label-field').hidden=current!=='tag';
    els.bottlingLabel.value=appearance.label||'';
    renderBottlePreview();
  }
  function finishBottling(){
    if(state.bottlingBusy||!state.packaging||!state.activeInstanceId)return;
    if(window.AlchemySync&&!window.AlchemySync.canModify(state.activeInstanceId)){
      state.bottlingError='这瓶药剂存在跨设备冲突，请先打开「药剂云端」处理，当前草稿仍保留。';
      renderBottlePreview();return;
    }
    const item=activePotion();
    if(!item||item.deletedAt)return;
    const error=bottlingAppearanceError(state.packaging,state.progress);
    if(error||state.bottlingError.startsWith('这瓶的装瓶草稿无法读取')||
       state.bottlingError.startsWith('草稿保存失败')){
      els.bottlingStatus.textContent=state.bottlingError||error;return;
    }
    const id=item.instanceId;
    state.bottlingBusy=true;els.bottlingFinish.disabled=true;
    try{
      const result=bottleInstance(state.inventory,id,state.packaging,state.progress);
      // 先成功写库存，再更新工作态、清草稿和展示架；写失败不制造假成品。
      persistInventory(localStorage,result.inventory,state.inventoryMode);
      state.inventory=result.inventory;
    }catch(error){
      console.error('alchemy bottle save failed',error);
      state.bottlingError='封瓶保存失败，原药液仍在库存中；请检查存储空间再重试。';
      state.bottlingBusy=false;renderBottlePreview();return;
    }
    try{clearBottlingDraft(localStorage,id);}
    catch(error){console.warn('bottling draft cleanup failed',error);}
    state.bottlingBusy=false;
    try{
      renderPendingShelf();renderFinishedShelf();returnBrewing();
      announce(item.status==='bottled'?'重新装饰已保存。':'已封好一瓶药剂，进入成品展示架。');
    }catch(error){
      console.error('alchemy bottled item saved but render failed',error);
      state.bottlingError='已成功封瓶保存；显示异常，请刷新后从成品架找回。';
    }
  }

  function showResultDialog(instance){
    const potion=instance.snapshot;
    const appearance=makeAppearanceDefaults(potion,state.progress);
    const bottle=bottleById(appearance.bottleId)||BASE_BOTTLES[0];
    state.activeInstanceId=instance.instanceId;
    els.resultType.textContent=potion.kind==='canonical'?'✦ 正典药剂':'野生药剂';
    els.resultName.textContent=potion.name;els.resultDescription.textContent=potion.description;
    els.resultEffect.textContent=potion.effect;els.resultSide.textContent=potion.sideEffect;
    els.resultNote.textContent=potion.note;
    els.resultBottle.className='result-svg-bottle';
    els.resultBottle.innerHTML=XingyeBottleSvg.renderBottle({
      bottle,glass:glassToneById(bottle.glassId),
      liquid:resolveLiquidColor(potion,appearance),size:'md',label:potion.name
    });
    els.resultCaption.textContent='已放进待装瓶药剂架。';
    els.result.hidden=false;
    document.body.classList.add('alchemy-result-open');
    els.resultClose.focus({preventScroll:true});
  }

  function brew(){
    if(state.brewing||state.basket.size===0)return;
    state.brewing=true;renderBasket();
    const stage=document.querySelector('.cauldron-stage');
    stage.classList.add('is-brewing');announce('坩埚开始咕嘟咕嘟。');
    let outcome;
    try{outcome=resolveBrew(basketArray(),state.progress);}
    catch(error){stage.classList.remove('is-brewing');state.brewing=false;renderBasket();announce(error.message);return;}
    const delay=matchMedia('(prefers-reduced-motion: reduce)').matches?0:780;
    setTimeout(()=>{
      stage.classList.remove('is-brewing');
      let instance;
      try{
        // 写失败不得展示成功结果；但写成功后的渲染失败也绝不能说成「药剂未保存」。
        instance=saveNewPotion(outcome);
      }catch(error){
        console.error('alchemy inventory write failed',error);
        announce('药液保存失败，尚未入架。请检查存储空间后再炼制。');
        window.alert('药液未保存成功，请检查浏览器存储空间后重试。');
        state.brewing=false;renderBasket();return;
      }
      state.progress=outcome.progress;
      try{saveProgress();}catch(error){console.warn('alchemy progress save failed',error);}
      try{
        renderClue();renderCodex();renderPendingShelf();showResultDialog(instance);
        announce(`炼成 ${outcome.potion.name}，已放进待装瓶架。`);
      }catch(error){
        console.error('alchemy saved potion render failed',error);
        announce('药液已经保存，界面显示异常；刷新后可从待装瓶架找回。');
      }finally{state.brewing=false;renderBasket();}
      try{
        globalThis.PlayHistory?.record(`炼金工坊：${outcome.kind==='canonical'?'正典发现':'野生药剂'} → ${outcome.potion.name}`);
      }catch(error){console.warn('alchemy play history unavailable',error);}
    },delay);
  }

  els.recipeClose.addEventListener('click',closeRecipe);
  $('recipe-shade').addEventListener('click',closeRecipe);
  els.recipeDetails.addEventListener('toggle',()=>{if(els.recipeDetails.open)els.recipeClose.focus({preventScroll:true});});
  els.resultClose.addEventListener('click',closeResultDialog);
  els.resultContinue.addEventListener('click',closeResultDialog);
  els.resultBottling.addEventListener('click',()=>{
    const item=findInstance(state.inventory,state.activeInstanceId);
    closeResultDialog();
    if(!item)return;
    openBottling(item.instanceId);
  });
  els.pendingEntrance.addEventListener('click',()=>openCabinet('pending'));
  els.finishedEntrance.addEventListener('click',()=>openCabinet('finished'));
  $('close-cabinet').addEventListener('click',()=>closeCabinet());
  $('close-cabinet-detail').addEventListener('click',closeCabinetDetail);
  els.detailBack.addEventListener('click',closeCabinetDetail);
  els.detailDelete.addEventListener('click',askCabinetDeletion);
  els.detailCancel.addEventListener('click',()=>{
    cancelCabinetDeletion();els.detailDelete.focus({preventScroll:true});
  });
  els.detailApprove.addEventListener('click',confirmCabinetDeletion);
  els.detailEdit.addEventListener('click',()=>{
    const id=state.cabinetDetailId;if(!id)return;
    closeCabinetDetail();openBottling(id);
  });
  els.cabinetDetail.addEventListener('click',event=>{if(event.target===els.cabinetDetail)closeCabinetDetail();});
  els.result.addEventListener('click',event=>{if(event.target===els.result)closeResultDialog();});
  els.clear.addEventListener('click',()=>{if(state.brewing)return;state.basket.clear();state.selectedOrbit=null;saveBasketDraft();renderBasket();});
  els.brew.addEventListener('click',brew);
  document.addEventListener('click',event=>{
    if(state.selectedOrbit&&!event.target.closest('.orbit-pick')&&!event.target.closest('.orbit-remove')){
      state.selectedOrbit=null;renderBasket();
    }
  });
  els.openCodex.addEventListener('click',openCodexModal);
  els.openCodex2.addEventListener('click',openCodexModal);
  $('close-codex-button').addEventListener('click',closeCodexModal);
  els.codexSection.addEventListener('click',event=>{if(event.target===els.codexSection)closeCodexModal();});
  document.addEventListener('keydown',event=>{
    if(event.key==='Tab'&&!els.bottlingEditor.hidden){
      const focusable=[...els.bottlingEditor.querySelectorAll('button:not([disabled]):not([hidden]),input:not([disabled]),select:not([disabled])')];
      if(focusable.length){
        const first=focusable[0],last=focusable[focusable.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
      }
      return;
    }
    if(event.key!=='Escape')return;
    if(!els.bottlingEditor.hidden){event.preventDefault();closeTagDialog();return;}
    if(!els.cabinetDetail.hidden){
      if(!els.detailConfirm.hidden){
        cancelCabinetDeletion();els.detailDelete.focus({preventScroll:true});
      }else closeCabinetDetail();
    }
    else if(!els.result.hidden)closeResultDialog();
    else if(state.cabinetKind)closeCabinet();
    else if(els.recipeDetails.open)closeRecipe();
    else closeCodexModal();
  });
  els.canonicalPackage.addEventListener('click',()=>{
    const item=activePotion();if(!item||item.snapshot.kind!=='canonical')return;
    changePackaging(makeAppearanceDefaults(item.snapshot,state.progress));renderPackaging();
    announce('已恢复岑野原配装瓶方案。');
  });
  $('back-to-brewing').addEventListener('click',returnBrewing);
  els.bottlingFinish.addEventListener('click',finishBottling);
  els.tagForm.addEventListener('submit',event=>{event.preventDefault();applyTagDialog();});
  $('bottling-tag-close').addEventListener('click',()=>closeTagDialog());
  $('bottling-tag-cancel').addEventListener('click',()=>closeTagDialog());
  els.tagRemove.addEventListener('click',removeTagDialog);
  els.bottlingEditor.addEventListener('click',event=>{
    if(event.target===els.bottlingEditor)closeTagDialog();
  });
  els.bottlingTagAnchor.addEventListener('change',()=>{
    if(!state.tagEditDraft)return;
    state.tagEditDraft.anchor=els.bottlingTagAnchor.value;
    renderTagDialogPreview();
  });
  els.bottlingTagText.addEventListener('input',()=>{
    if(!state.tagEditDraft)return;
    state.tagEditDraft.text=els.bottlingTagText.value;
    renderTagDialogPreview();
  });
  els.bottlingLabel.addEventListener('input',()=>changePackaging({label:els.bottlingLabel.value}));

  // 云端只回填经过校验、已写入独立库存 key 的实例；保持目前的装瓶草稿和界面。
  window.AlchemyInventoryBridge=Object.freeze({
    activeId:()=>!els.packaging.hidden?state.activeInstanceId:null,
    isEditing:id=>!els.packaging.hidden&&state.activeInstanceId===id,
    isDirty:id=>{
      if(els.packaging.hidden||state.activeInstanceId!==id||!state.packaging)return false;
      const item=findInstance(state.inventory,id);if(!item)return false;
      const initial=item.appearance||makeAppearanceDefaults(item.snapshot,state.progress);
      return JSON.stringify(initial)!==JSON.stringify(state.packaging);
    },
    draftFor:id=>!els.packaging.hidden&&state.activeInstanceId===id&&state.packaging?
      JSON.parse(JSON.stringify(state.packaging)):null
  });
  window.addEventListener('alchemy:inventory-updated',()=>{
    if(state.brewing||state.bottlingBusy)return;
    const loaded=loadInventory(localStorage);
    if(loaded.mode==='quarantined')return;
    const editingId=!els.packaging.hidden?state.activeInstanceId:null;
    const resetEditor=editingId&&!window.AlchemyInventoryBridge.isDirty(editingId);
    state.inventory=loaded.inventory;state.inventoryMode=loaded.mode;
    if(resetEditor){
      const item=findInstance(state.inventory,editingId);
      if(item&&!item.deletedAt){
        state.packaging=item.appearance?
          JSON.parse(JSON.stringify(item.appearance)):makeAppearanceDefaults(item.snapshot,state.progress);
        renderPackaging();
      }
    }
    renderPendingShelf();renderFinishedShelf();
    if(state.cabinetKind)renderCabinetHeader();
    if(state.cabinetDetailId){
      const item=findInstance(state.inventory,state.cabinetDetailId);
      if(!item||item.deletedAt)closeCabinetDetail();
      else openCabinetDetail(item.instanceId);
    }
    // 如果同一瓶正在装饰，草稿仍留在 state.packaging，不在同步时覆盖。
  });
  state.progress=loadProgress();initPotionInventory();loadBasketDraft();renderCategories();renderShelf();renderBasket();renderClue();renderCodex();
}
