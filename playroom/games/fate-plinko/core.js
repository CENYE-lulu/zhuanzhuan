const LAYERS = 8;
const SLOT_COUNT = 9;
const BINOMIAL_WEIGHTS = Object.freeze([1,8,28,56,70,56,28,8,1]);
const PROBABILITIES = Object.freeze(BINOMIAL_WEIGHTS.map(n => Object.freeze({numerator:n, denominator:256})));

function randInt(max){
  if(!Number.isInteger(max) || max <= 0) throw new RangeError('max 必须是正整数');
  const arr = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value;
  do{
    crypto.getRandomValues(arr);
    value = arr[0];
  }while(value >= limit);
  return value % max;
}

function generatePath(rng=randInt){
  return Array.from({length:LAYERS}, () => rng(2) === 0 ? 'L' : 'R');
}

function slotIndexFromPath(path){
  if(!Array.isArray(path) || path.length !== LAYERS) throw new Error('路径必须正好包含 8 步');
  let rightCount = 0;
  for(const step of path){
    if(step !== 'L' && step !== 'R') throw new Error('路径只能包含 L/R');
    if(step === 'R') rightCount += 1;
  }
  return rightCount;
}

function prepareDrop(rng=randInt){
  const path = generatePath(rng);
  const slotIndex = slotIndexFromPath(path);
  return {path, slotIndex, rightCount:slotIndex};
}

const CURRENT_KEY = 'xingye-playroom-preview:plinko:current:v1';
const PRESETS_KEY = 'xingye-playroom-preview:plinko:presets:v1';
const TEMPLATES = Object.freeze({
  reward: Object.freeze({
    id:'reward',
    name:'奖励倍率',
    slots:Object.freeze(['×10','×3','×1.5','×1.2','×1','×1.2','×1.5','×3','×10'])
  }),
  intent: Object.freeze({
    id:'intent',
    name:'意愿刻度',
    slots:Object.freeze(['绝对不想','很不想','有点抗拒','看情况','随缘','有点想','挺想','很想','立刻去做'])
  })
});

function graphemes(value){
  const text = String(value ?? '').trim();
  if(typeof Intl !== 'undefined' && Intl.Segmenter){
    const segmenter = new Intl.Segmenter(undefined,{granularity:'grapheme'});
    return Array.from(segmenter.segment(text), item => item.segment);
  }
  return Array.from(text);
}

function validateSlots(slots){
  if(!Array.isArray(slots) || slots.length !== SLOT_COUNT) throw new Error('槽位必须正好有 9 个');
  return slots.map((value,index) => {
    const text = String(value ?? '').trim();
    if(!text) throw new Error(`第 ${index+1} 个槽位不能为空`);
    if(graphemes(text).length > 24) throw new Error(`第 ${index+1} 个槽位不能超过 24 个字符`);
    return text;
  });
}

function templateSlots(id){
  const template = TEMPLATES[id];
  if(!template) throw new Error('未知模板');
  return template.slots.slice();
}

function validateTemplateId(id){
  if(id !== 'reward' && id !== 'intent') throw new Error('模板 id 无效');
  return id;
}

function serializeCurrent(state){
  const selectedTemplateId = validateTemplateId(state && state.selectedTemplateId);
  const slots = validateSlots(state && state.slots);
  return JSON.stringify({version:1, selectedTemplateId, slots});
}

function parseCurrent(raw){
  let data;
  try{ data = JSON.parse(raw); }
  catch(_){ throw new Error('当前状态读取失败'); }
  if(!data || data.version !== 1) throw new Error('当前状态版本不支持');
  return {
    version:1,
    selectedTemplateId:validateTemplateId(data.selectedTemplateId),
    slots:validateSlots(data.slots)
  };
}

function validatePresetName(name){
  const text = String(name ?? '').trim();
  if(!text) throw new Error('方案名不能为空');
  if(graphemes(text).length > 30) throw new Error('方案名不能超过 30 个字符');
  return text;
}

function makePresetId(rng=randInt){
  return `preset-${Date.now().toString(36)}-${rng(0x1000000).toString(36).padStart(5,'0')}`;
}

function createPreset(name, slots, rng=randInt){
  return {id:makePresetId(rng), name:validatePresetName(name), slots:validateSlots(slots)};
}

function validatePreset(preset){
  if(!preset || typeof preset !== 'object') throw new Error('方案数据无效');
  const id = String(preset.id ?? '').trim();
  if(!id) throw new Error('方案 id 不能为空');
  return {id, name:validatePresetName(preset.name), slots:validateSlots(preset.slots)};
}

function samePlinkoSlots(left,right){
  try{
    const a=validateSlots(left),b=validateSlots(right);
    return a.every((value,index)=>value===b[index]);
  }catch(_){
    return false;
  }
}

function blankPlinkoPlanDraft(){
  return {id:null,name:'',slots:Array(SLOT_COUNT).fill('')};
}

function finalizePlinkoPlanDraft({source=null,name,slots}={},rng=randInt){
  if(source&&source.kind==='custom'&&String(source.id??'').trim()){
    return validatePreset({id:source.id,name,slots});
  }
  return createPreset(name,slots,rng);
}

function buildPlinkoPlanShelf({selectedTemplateId='reward',slots,presets=[],installedPlanKey=null}={}){
  const currentSlots=validateSlots(slots);
  const custom=(Array.isArray(presets)?presets:[]).map(validatePreset);
  const builtins=Object.values(TEMPLATES).map(template=>({
    key:`template:${template.id}`,id:template.id,kind:'builtin',name:template.name,slots:template.slots.slice()
  }));
  const items=[...builtins,...custom.map(preset=>({
    key:`preset:${preset.id}`,id:preset.id,kind:'custom',name:preset.name,slots:preset.slots.slice()
  }))];
  let active=null;
  if(installedPlanKey==='draft:current'){
    active={key:'draft:current',id:null,kind:'draft',name:'当前方案',slots:currentSlots.slice()};
    items.push(active);
  }
  if(!active&&installedPlanKey){
    active=items.find(item=>item.key===installedPlanKey&&samePlinkoSlots(item.slots,currentSlots))||null;
  }
  if(!active)active=items.find(item=>item.kind==='builtin'&&item.id===selectedTemplateId&&samePlinkoSlots(item.slots,currentSlots));
  if(!active)active=items.find(item=>item.kind==='custom'&&samePlinkoSlots(item.slots,currentSlots));
  if(!active)active=items.find(item=>item.kind==='builtin'&&samePlinkoSlots(item.slots,currentSlots));
  if(!active){
    active={key:'draft:current',id:null,kind:'draft',name:'当前方案',slots:currentSlots.slice()};
    items.push(active);
  }
  return {items,activeKey:active.key};
}

function serializePresets(presets){
  if(!Array.isArray(presets)) throw new Error('方案列表无效');
  return JSON.stringify({version:1, presets:presets.map(validatePreset)});
}

function parsePresets(raw){
  let data;
  try{ data = JSON.parse(raw); }
  catch(_){ throw new Error('方案读取失败'); }
  if(!data || data.version !== 1) throw new Error('方案版本不支持');
  if(!Array.isArray(data.presets)) throw new Error('方案列表无效');
  return {version:1, presets:data.presets.map(validatePreset)};
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={LAYERS,SLOT_COUNT,BINOMIAL_WEIGHTS,PROBABILITIES,randInt,generatePath,slotIndexFromPath,prepareDrop,CURRENT_KEY,PRESETS_KEY,TEMPLATES,graphemes,validateSlots,templateSlots,validateTemplateId,serializeCurrent,parseCurrent,validatePresetName,makePresetId,createPreset,validatePreset,samePlinkoSlots,blankPlinkoPlanDraft,finalizePlinkoPlanDraft,buildPlinkoPlanShelf,serializePresets,parsePresets};
}
