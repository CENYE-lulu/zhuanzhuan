function entries(prefix, values){
  return values.map((value,index)=>typeof value==='string'
    ? {id:`${prefix}-${index+1}`,label:value,detail:''}
    : {id:`${prefix}-${index+1}`,label:value.label,detail:entryDetail(value)});
}
const FIRST_PARTY_TAPES = [
  ...[{"id":"hair-length","name":"头发长度","icon":"📏","category":"人物造型","entries":[{"id":"hair-length-1","label":"寸头","detail":""},{"id":"hair-length-2","label":"极短发","detail":""},{"id":"hair-length-3","label":"短发","detail":""},{"id":"hair-length-4","label":"及耳","detail":""},{"id":"hair-length-5","label":"及下颌","detail":""},{"id":"hair-length-6","label":"及肩","detail":""},{"id":"hair-length-7","label":"及锁骨","detail":""},{"id":"hair-length-8","label":"及胸","detail":""},{"id":"hair-length-9","label":"及腰","detail":""},{"id":"hair-length-10","label":"及臀","detail":""}]},{"id":"hair-part","name":"头发分缝","icon":"↔️","category":"人物造型","entries":[{"id":"hair-part-1","label":"中分","detail":""},{"id":"hair-part-2","label":"四六分","detail":""},{"id":"hair-part-3","label":"三七分","detail":""},{"id":"hair-part-4","label":"二八分","detail":""},{"id":"hair-part-5","label":"偏侧分缝","detail":""},{"id":"hair-part-6","label":"无明显分缝","detail":""},{"id":"hair-part-7","label":"不规则分缝","detail":""}]},{"id":"hair-bangs","name":"额前刘海","icon":"✂️","category":"人物造型","entries":[{"id":"hair-bangs-1","label":"齐刘海","detail":""},{"id":"hair-bangs-2","label":"碎刘海","detail":""},{"id":"hair-bangs-3","label":"空气刘海","detail":""},{"id":"hair-bangs-4","label":"八字刘海","detail":""},{"id":"hair-bangs-5","label":"M字刘海","detail":""},{"id":"hair-bangs-6","label":"眉上刘海","detail":""},{"id":"hair-bangs-7","label":"斜刘海","detail":""},{"id":"hair-bangs-8","label":"单侧遮眼","detail":""},{"id":"hair-bangs-9","label":"双侧遮眼","detail":""},{"id":"hair-bangs-10","label":"龙须刘海","detail":""},{"id":"hair-bangs-11","label":"逗号刘海","detail":""},{"id":"hair-bangs-12","label":"心形刘海","detail":""},{"id":"hair-bangs-13","label":"S形刘海","detail":""},{"id":"hair-bangs-14","label":"刘海上夹","detail":""},{"id":"hair-bangs-15","label":"刘海后梳","detail":""},{"id":"hair-bangs-16","label":"全露额","detail":""}]},{"id":"hair-texture","name":"头发质感","icon":"🌀","category":"人物造型","entries":[{"id":"hair-texture-1","label":"柔顺直发","detail":""},{"id":"hair-texture-2","label":"蓬松直发","detail":""},{"id":"hair-texture-3","label":"自然微卷","detail":""},{"id":"hair-texture-4","label":"S形卷","detail":""},{"id":"hair-texture-5","label":"大波浪","detail":""},{"id":"hair-texture-6","label":"水波纹","detail":""},{"id":"hair-texture-7","label":"羊毛卷","detail":""},{"id":"hair-texture-8","label":"泡面卷","detail":""},{"id":"hair-texture-9","label":"螺旋卷","detail":""},{"id":"hair-texture-10","label":"发尾内扣","detail":""},{"id":"hair-texture-11","label":"发尾外翘","detail":""},{"id":"hair-texture-12","label":"湿发","detail":""}]},{"id":"hair-cut","name":"修剪结构","icon":"🪮","category":"人物造型","entries":[{"id":"hair-cut-1","label":"齐整发尾","detail":""},{"id":"hair-cut-2","label":"自然碎发","detail":""},{"id":"hair-cut-3","label":"低层次","detail":""},{"id":"hair-cut-4","label":"高层次","detail":""},{"id":"hair-cut-5","label":"前长后短","detail":""},{"id":"hair-cut-6","label":"前短后长","detail":""},{"id":"hair-cut-7","label":"左右不对称","detail":""},{"id":"hair-cut-8","label":"两侧剃短","detail":""},{"id":"hair-cut-9","label":"后颈剃短","detail":""},{"id":"hair-cut-10","label":"顶部蓬松","detail":""}]},{"id":"hair-tied","name":"束发方式","icon":"🪢","category":"人物造型","entries":[{"id":"hair-tied-1","label":"自然披发","detail":""},{"id":"hair-tied-2","label":"高马尾","detail":""},{"id":"hair-tied-3","label":"中马尾","detail":""},{"id":"hair-tied-4","label":"低马尾","detail":""},{"id":"hair-tied-5","label":"侧马尾","detail":""},{"id":"hair-tied-6","label":"双马尾","detail":""},{"id":"hair-tied-7","label":"高半扎","detail":""},{"id":"hair-tied-8","label":"低半扎","detail":""},{"id":"hair-tied-9","label":"高丸子","detail":""},{"id":"hair-tied-10","label":"低丸子","detail":""},{"id":"hair-tied-11","label":"半丸子","detail":""},{"id":"hair-tied-12","label":"双丸子","detail":""},{"id":"hair-tied-13","label":"单麻花辫","detail":""},{"id":"hair-tied-14","label":"双麻花辫","detail":""},{"id":"hair-tied-15","label":"鱼骨辫","detail":""},{"id":"hair-tied-16","label":"法式编发","detail":""},{"id":"hair-tied-17","label":"侧边编发","detail":""},{"id":"hair-tied-18","label":"环形编发","detail":""},{"id":"hair-tied-19","label":"发簪盘发","detail":""},{"id":"hair-tied-20","label":"鲨鱼夹盘发","detail":""}]},{"id":"hair-accessories","name":"发间装饰","icon":"🎀","category":"人物造型","entries":[{"id":"hair-accessories-1","label":"无额外装饰","detail":""},{"id":"hair-accessories-2","label":"一字夹","detail":""},{"id":"hair-accessories-3","label":"交叉发夹","detail":""},{"id":"hair-accessories-4","label":"彩色小发夹","detail":""},{"id":"hair-accessories-5","label":"星形发夹","detail":""},{"id":"hair-accessories-6","label":"珍珠发夹","detail":""},{"id":"hair-accessories-7","label":"蝴蝶结","detail":""},{"id":"hair-accessories-8","label":"丝带","detail":""},{"id":"hair-accessories-9","label":"发箍","detail":""},{"id":"hair-accessories-10","label":"运动发带","detail":""},{"id":"hair-accessories-11","label":"头巾","detail":""},{"id":"hair-accessories-12","label":"鲨鱼夹","detail":""},{"id":"hair-accessories-13","label":"木质发簪","detail":""},{"id":"hair-accessories-14","label":"金属发簪","detail":""},{"id":"hair-accessories-15","label":"流苏发饰","detail":""},{"id":"hair-accessories-16","label":"鲜花","detail":""}]},{"id":"hair-condition","name":"头发状态","icon":"🍃","category":"人物造型","entries":[{"id":"hair-condition-1","label":"精心打理","detail":""},{"id":"hair-condition-2","label":"自然随意","detail":""},{"id":"hair-condition-3","label":"刚睡醒","detail":""},{"id":"hair-condition-4","label":"被风吹乱","detail":""},{"id":"hair-condition-5","label":"刚洗完头","detail":""},{"id":"hair-condition-6","label":"被雨淋湿","detail":""},{"id":"hair-condition-7","label":"运动后凌乱","detail":""},{"id":"hair-condition-8","label":"静电炸毛","detail":""},{"id":"hair-condition-9","label":"被揉乱","detail":""},{"id":"hair-condition-10","label":"刚摘下帽子","detail":""}]},{"id":"hair-style","name":"成品发型","icon":"💇","category":"人物造型","entries":[{"id":"hair-style-1","label":"寸头","detail":"短发系"},{"id":"hair-style-2","label":"板寸","detail":"短发系"},{"id":"hair-style-3","label":"短碎发","detail":"短发系"},{"id":"hair-style-4","label":"锅盖头","detail":"短发系"},{"id":"hair-style-5","label":"蘑菇头","detail":"短发系"},{"id":"hair-style-6","label":"飞机头","detail":"短发系"},{"id":"hair-style-7","label":"大背头","detail":"短发系"},{"id":"hair-style-8","label":"三七分油头","detail":"短发系"},{"id":"hair-style-9","label":"莫西干","detail":"短发系"},{"id":"hair-style-10","label":"短狼尾","detail":"短发系"},{"id":"hair-style-11","label":"精灵短发","detail":"短发系"},{"id":"hair-style-12","label":"短羊毛卷","detail":"短发系"},{"id":"hair-style-13","label":"波波头","detail":"中发系"},{"id":"hair-style-14","label":"妹妹头","detail":"中发系"},{"id":"hair-style-15","label":"锁骨发","detail":"中发系"},{"id":"hair-style-16","label":"水母头","detail":"中发系"},{"id":"hair-style-17","label":"公主切","detail":"中发系"},{"id":"hair-style-18","label":"狼尾","detail":"中发系"},{"id":"hair-style-19","label":"鲻鱼头","detail":"中发系"},{"id":"hair-style-20","label":"法式短卷发","detail":"中发系"},{"id":"hair-style-21","label":"蛋卷头","detail":"中发系"},{"id":"hair-style-22","label":"复古外翘发","detail":"中发系"},{"id":"hair-style-23","label":"日系层次发","detail":"中发系"},{"id":"hair-style-24","label":"及肩直发","detail":"中发系"},{"id":"hair-style-25","label":"黑长直","detail":"长发系"},{"id":"hair-style-26","label":"大波浪","detail":"长发系"},{"id":"hair-style-27","label":"长羊毛卷","detail":"长发系"},{"id":"hair-style-28","label":"长泡面头","detail":"长发系"},{"id":"hair-style-29","label":"长公主切","detail":"长发系"},{"id":"hair-style-30","label":"长狼尾","detail":"长发系"},{"id":"hair-style-31","label":"长水母头","detail":"长发系"},{"id":"hair-style-32","label":"姬发式","detail":"长发系"},{"id":"hair-style-33","label":"法式长卷发","detail":"长发系"},{"id":"hair-style-34","label":"长发侧分","detail":"长发系"},{"id":"hair-style-35","label":"瀑布长发","detail":"长发系"},{"id":"hair-style-36","label":"螺旋长卷发","detail":"长发系"},{"id":"hair-style-37","label":"高马尾","detail":"扎发系"},{"id":"hair-style-38","label":"低马尾","detail":"扎发系"},{"id":"hair-style-39","label":"双马尾","detail":"扎发系"},{"id":"hair-style-40","label":"侧马尾","detail":"扎发系"},{"id":"hair-style-41","label":"半扎发","detail":"扎发系"},{"id":"hair-style-42","label":"公主头","detail":"扎发系"},{"id":"hair-style-43","label":"丸子头","detail":"扎发系"},{"id":"hair-style-44","label":"双丸子头","detail":"扎发系"},{"id":"hair-style-45","label":"武士头","detail":"扎发系"},{"id":"hair-style-46","label":"小揪揪","detail":"扎发系"},{"id":"hair-style-47","label":"灯笼马尾","detail":"扎发系"},{"id":"hair-style-48","label":"鲨鱼夹盘发","detail":"扎发系"},{"id":"hair-style-49","label":"古风发髻","detail":"扎发系"},{"id":"hair-style-50","label":"单麻花辫","detail":"编发系"},{"id":"hair-style-51","label":"双麻花辫","detail":"编发系"},{"id":"hair-style-52","label":"鱼骨辫","detail":"编发系"},{"id":"hair-style-53","label":"拳击辫","detail":"编发系"},{"id":"hair-style-54","label":"瀑布辫","detail":"编发系"},{"id":"hair-style-55","label":"皇冠编发","detail":"编发系"},{"id":"hair-style-56","label":"侧边小辫","detail":"编发系"},{"id":"hair-style-57","label":"脏辫","detail":"编发系"},{"id":"hair-style-58","label":"编发马尾","detail":"编发系"},{"id":"hair-style-59","label":"编发盘头","detail":"编发系"},{"id":"hair-style-60","label":"爆炸头","detail":"猎奇搞笑系"},{"id":"hair-style-61","label":"冲天辫","detail":"猎奇搞笑系"},{"id":"hair-style-62","label":"鸡冠头","detail":"猎奇搞笑系"},{"id":"hair-style-63","label":"扫把头","detail":"猎奇搞笑系"},{"id":"hair-style-64","label":"海胆头","detail":"猎奇搞笑系"},{"id":"hair-style-65","label":"菠萝头","detail":"猎奇搞笑系"},{"id":"hair-style-66","label":"双钻头卷","detail":"猎奇搞笑系"},{"id":"hair-style-67","label":"超级赛亚人式炸毛","detail":"猎奇搞笑系"},{"id":"hair-style-68","label":"地中海","detail":"猎奇搞笑系"},{"id":"hair-style-69","label":"光头","detail":"猎奇搞笑系"}]}],
  {id:'icecream-decision',name:'雪糕裁决',category:'日常裁决',icon:'🍦',entries:entries('icecream',[{label:'雪糕',detail:'🍦'},{label:'不吃',detail:'❌'},{label:'不吃',detail:'❌'}])},
  {id:'hotpot-decision',name:'火锅裁决',category:'日常裁决',icon:'🔥',entries:entries('hotpot',[{label:'火锅',detail:'🔥'},{label:'不吃',detail:'❌'},{label:'不吃',detail:'❌'}])},
  {id:'outing-decision',name:'出去玩裁决',category:'日常裁决',icon:'🌤️',entries:entries('outing',[{label:'出去玩',detail:'🌤️'},{label:'宅家',detail:'🏠'},{label:'宅家',detail:'🏠'}])}
];

function entryDetail(entry){
  if(!entry)return '';
  if(entry.detail!==undefined&&entry.detail!==null)return String(entry.detail);
  return String(entry.symbol??'');
}
function normalizeDrawCount(value){
  if(value===undefined||value===null)return 1;
  const count=Number(value);
  if(!Number.isInteger(count)||count<1||count>20)throw new RangeError('每轴抽取数必须在 1～20');
  return count;
}
const MIN_AXIS_COUNT=3;
const MAX_AXIS_COUNT=60;
const SPINNER_LAYOUT_VERSION=2;
function axisId(value){
  const id=String(value??'').trim();
  if(!id||id.length>100)throw new Error('轴位 id 无效');
  return id;
}
function makeEmptySlot(id){return {id:axisId(id),enabled:false,tapeRef:null,localTape:null,drawCount:1};}
function makeSlots(count=MIN_AXIS_COUNT){
  if(!Number.isInteger(count)||count<MIN_AXIS_COUNT||count>MAX_AXIS_COUNT)throw new RangeError(`轴位数量必须在 ${MIN_AXIS_COUNT}～${MAX_AXIS_COUNT}`);
  return Array.from({length:count},(_,index)=>makeEmptySlot(`slot-${index+1}`));
}
function isEmptySlot(slot){return Boolean(slot)&&slot.tapeRef==null&&slot.localTape==null;}
function validateSlotList(slots,{legacy=false}={}){
  if(!Array.isArray(slots))throw new Error('轴位读取失败');
  const ids=new Set();
  const normalized=slots.map(slot=>{
    const next=copySlotData(slot);
    if(ids.has(next.id))throw new Error('轴位 id 重复');
    ids.add(next.id);
    return next;
  });
  if(!legacy&&(normalized.length<MIN_AXIS_COUNT||normalized.length>MAX_AXIS_COUNT))throw new Error(`轴位数量必须在 ${MIN_AXIS_COUNT}～${MAX_AXIS_COUNT}`);
  return normalized;
}
function migrateSpinnerSlots(rawSlots,makeAxisId){
  const normalized=validateSlotList(rawSlots,{legacy:true});
  const installed=normalized.filter(slot=>!isEmptySlot(slot));
  if(installed.length>MAX_AXIS_COUNT)throw new Error(`已安装轴位最多 ${MAX_AXIS_COUNT} 个`);
  if(installed.length>=MIN_AXIS_COUNT)return installed;
  if(typeof makeAxisId!=='function')throw new Error('迁移补轴需要轴位 id 生成器');
  const ids=new Set(normalized.map(slot=>slot.id));
  const result=installed.slice();
  while(result.length<MIN_AXIS_COUNT){
    const id=axisId(makeAxisId());
    if(ids.has(id))throw new Error('轴位 id 重复');
    ids.add(id);result.push(makeEmptySlot(id));
  }
  return result;
}
function addAxis(slots,id){
  const normalized=validateSlotList(slots);
  if(normalized.length>=MAX_AXIS_COUNT)throw new Error(`最多 ${MAX_AXIS_COUNT} 个轴`);
  const nextId=axisId(id);
  if(normalized.some(slot=>slot.id===nextId))throw new Error('轴位 id 重复');
  return [...normalized,makeEmptySlot(nextId)];
}
function deleteAxis(slots,id){
  const normalized=validateSlotList(slots);
  const targetId=axisId(id);const target=normalized.find(slot=>slot.id===targetId);
  if(!target)throw new Error('找不到轴位');
  if(!isEmptySlot(target))throw new Error('请先取下卡带');
  if(normalized.length<=MIN_AXIS_COUNT)throw new Error(`至少保留 ${MIN_AXIS_COUNT} 个轴`);
  return normalized.filter(slot=>slot.id!==targetId);
}
function installTape(slots,tapeId,{allowDuplicate=false,newAxisId}={}){
  const normalized=validateSlotList(slots);const reelId=String(tapeId??'').trim();
  if(!reelId)throw new Error('卷轴不能为空');
  if(!allowDuplicate&&normalized.some(slot=>slot.tapeRef===reelId))throw new Error('卡轴已安装本卡带');
  let target=normalized.find(slot=>isEmptySlot(slot));let next=normalized;
  if(!target){
    if(newAxisId===undefined)throw new Error('没有空轴，安装需要新的轴位 id');
    next=addAxis(normalized,newAxisId);target=next[next.length-1];
  }
  return {slots:loadTapeIntoSlot(next,target.id,reelId),axisId:target.id};
}
function ejectTapeEverywhere(slots,tapeId){
  const normalized=validateSlotList(slots);const reelId=String(tapeId??'').trim();
  if(!reelId)throw new Error('卷轴不能为空');
  return normalized.map(slot=>slot.tapeRef===reelId?{...slot,enabled:false,tapeRef:null,localTape:null}:slot);
}
function clearAxes(axisIds){
  if(!Array.isArray(axisIds)||axisIds.length!==MIN_AXIS_COUNT)throw new Error('清空需要正好三个轴位 id');
  const ids=axisIds.map(axisId);
  if(new Set(ids).size!==ids.length)throw new Error('轴位 id 重复');
  return ids.map(makeEmptySlot);
}
function randInt(max){
  if(!Number.isInteger(max)||max<=0) throw new RangeError('max 必须是正整数');
  const arr=new Uint32Array(1);
  const limit=Math.floor(0x100000000/max)*max;
  let value;
  do{crypto.getRandomValues(arr);value=arr[0]}while(value>=limit);
  return value%max;
}
function getTapeForSlot(slot,tapeMap){
  if(!slot) return null;
  if(slot.localTape) return slot.localTape;
  return slot.tapeRef ? (tapeMap.get(slot.tapeRef)||null) : null;
}
function drawEntry(tape,rng=randInt){
  if(!tape||!Array.isArray(tape.entries)||tape.entries.length<1) throw new RangeError('卷轴至少需要 1 个候选');
  return tape.entries[rng(tape.entries.length)];
}
function drawEntries(tape,count,rng=randInt){
  if(!tape||!Array.isArray(tape.entries)||tape.entries.length<1)throw new RangeError('卷轴至少需要 1 个候选');
  const normalizedCount=normalizeDrawCount(count);
  if(normalizedCount>tape.entries.length)throw new RangeError(`卷轴只有 ${tape.entries.length} 个候选，不能抽取 ${normalizedCount} 个`);
  const ids=new Set();
  for(const entry of tape.entries){
    const id=String(entry&&entry.id||'');
    if(!id||ids.has(id))throw new Error('候选 id 无效或重复');
    ids.add(id);
  }
  const pool=tape.entries.slice();
  const selected=[];
  for(let index=0;index<normalizedCount;index++){
    const remaining=pool.length-index;
    const offset=rng(remaining);
    if(!Number.isInteger(offset)||offset<0||offset>=remaining)throw new RangeError('随机结果超出候选范围');
    const pickedIndex=index+offset;
    [pool[index],pool[pickedIndex]]=[pool[pickedIndex],pool[index]];
    selected.push(pool[index]);
  }
  return selected;
}
function prepareCombination(slots,tapeMap,rng=randInt,mode='combo'){
  const active=slots.filter(slot=>slot.enabled);
  const prepared=active.map(slot=>{
    const tape=getTapeForSlot(slot,tapeMap);
    if(!tape) throw new Error(`${slot.id} 是空轴，不能参与随机`);
    const count=mode==='classic'?1:normalizeDrawCount(slot.drawCount);
    if(count>tape.entries.length)throw new RangeError(`${slot.id} 的卷轴只有 ${tape.entries.length} 个候选，不能抽取 ${count} 个`);
    return {slot,tape,count};
  });
  return prepared.map(({slot,tape,count})=>{
    const drawn=drawEntries(tape,count,rng);
    const result={slotId:slot.id,tapeId:tape.id,tapeName:tape.name,entries:drawn};
    if(drawn.length===1)result.entry=drawn[0];
    return result;
  });
}

const TAPES_KEY='xingye-playroom-preview:spinner:custom-tapes:v1';
const PRESETS_KEY='xingye-playroom-preview:spinner:presets:v1';
function makeId(prefix){
  const arr=new Uint32Array(2);crypto.getRandomValues(arr);
  return `${prefix}-${Date.now().toString(36)}-${arr[0].toString(36)}${arr[1].toString(36)}`;
}
function cleanText(value,label){
  const text=String(value??'').trim();
  if(!text) throw new Error(`${label}不能为空`);
  return text;
}
function normalizeRecorder(value){
  const recorder=String(value||'').trim();
  return ['自己','示例','共同','旧版导入'].includes(recorder)?recorder:'旧版导入';
}
function normalizeTapeSource(value){
  return String(value||'').trim()||'shared';
}
function cloneTape(tape,prefix='custom'){
  if(!tape||!Array.isArray(tape.entries)) throw new Error('卷轴无效');
  return {
    id:makeId(prefix),name:String(tape.name||'').trim(),category:String(tape.category||'').trim(),icon:String(tape.icon||'').trim(),
    recorder:normalizeRecorder(tape.recorder),source:normalizeTapeSource(tape.source),
    entries:tape.entries.map(entry=>({id:makeId('entry'),label:String(entry.label||'').trim(),detail:entryDetail(entry)}))
  };
}
function createCustomTape(name,category='',icon='🎞️',recorder='共同',source='browser'){
  return {id:makeId('tape'),name:cleanText(name,'卷轴名'),category:String(category||'').trim()||'自定义',icon:String(icon||'').trim()||'🎞️',
    recorder:normalizeRecorder(recorder),source:normalizeTapeSource(source),entries:[]};
}
function addTapeEntry(tape,label,detail=''){
  const next={...tape,entries:[...tape.entries,{id:makeId('entry'),label:cleanText(label,'候选内容'),detail:String(detail??'')}]};
  return next;
}
function editTapeEntry(tape,entryId,label,detail=''){
  const nextLabel=cleanText(label,'候选内容');
  let found=false;const nextDetail=String(detail??'');
  const next={...tape,entries:tape.entries.map(entry=>{if(entry.id!==entryId)return entry;found=true;return {id:entry.id,label:nextLabel,detail:nextDetail};})};
  if(!found) throw new Error('找不到候选');
  return next;
}
function removeTapeEntry(tape,entryId){
  return {...tape,entries:tape.entries.filter(entry=>entry.id!==entryId)};
}
function updateSlot(slots,slotId,fn){
  let found=false;const next=slots.map(slot=>{if(slot.id!==slotId)return slot;found=true;return fn(slot);});
  if(!found) throw new Error('找不到轴位');return next;
}
function loadTapeIntoSlot(slots,slotId,tapeId){
  if(!tapeId) throw new Error('卷轴不能为空');
  return updateSlot(slots,slotId,slot=>({...slot,enabled:true,tapeRef:tapeId,localTape:null}));
}
function ejectSlot(slots,slotId){return updateSlot(slots,slotId,slot=>({...slot,enabled:false,tapeRef:null,localTape:null}));}
function toggleSlot(slots,slotId,enabled){return updateSlot(slots,slotId,slot=>({...slot,enabled:Boolean(enabled)}));}
function makeSlotLocal(slots,slotId,tapeMap){
  return updateSlot(slots,slotId,slot=>{
    const source=getTapeForSlot(slot,tapeMap);if(!source)throw new Error('空轴不能复制成本轴专用');
    return {...slot,tapeRef:null,localTape:cloneTape(source,'local')};
  });
}
function validateTape(tape){
  if(!tape||typeof tape!=='object') throw new Error('卷轴读取失败');
  const name=String(tape.name||'').trim();if(!name)throw new Error('卷轴名不能为空');
  if(!Array.isArray(tape.entries))throw new Error('卷轴候选读取失败');
  const ids=new Set();
  const normalized=tape.entries.map(entry=>{
    if(!entry||typeof entry!=='object')throw new Error('候选读取失败');
    const label=String(entry.label||'').trim();if(!label)throw new Error('候选内容不能为空');
    const id=String(entry.id||'').trim();if(!id||ids.has(id))throw new Error('候选 id 无效');ids.add(id);
    return {id,label,detail:entryDetail(entry)};
  });
  return {id:String(tape.id||'').trim()||makeId('tape'),name,category:String(tape.category||'').trim()||'自定义',icon:String(tape.icon||'').trim()||'🎞️',
    recorder:normalizeRecorder(tape.recorder),source:normalizeTapeSource(tape.source),entries:normalized};
}
function serializeCustomTapes(tapes){return JSON.stringify({version:1,tapes});}
function parseCustomTapes(text){
  let data;try{data=JSON.parse(text)}catch(_){throw new Error('本地卷轴读取失败');}
  if(!data||data.version!==1)throw new Error('本地卷轴版本不支持');
  if(!Array.isArray(data.tapes))throw new Error('本地卷轴读取失败');
  return {version:1,tapes:data.tapes.map(validateTape)};
}
function saveCustomTapes(tapes){localStorage.setItem(TAPES_KEY,serializeCustomTapes(tapes));}
function loadCustomTapes(){
  const raw=localStorage.getItem(TAPES_KEY);if(!raw)return {ok:true,tapes:[]};
  try{return {ok:true,tapes:parseCustomTapes(raw).tapes};}
  catch(error){return {ok:false,tapes:[],raw,message:'本地卷轴读取失败'};}
}

function comparisonValue(entry){return String((entry&&entry.label)||(entry&&entry.symbol)||'');}
function evaluateHit(entries,rule){
  const values=entries.map(comparisonValue);
  const counts=new Map();for(const value of values)counts.set(value,(counts.get(value)||0)+1);
  let bestValue='',bestCount=0;for(const [value,count] of counts){if(count>bestCount){bestValue=value;bestCount=count;}}
  if(rule.type==='all-same')return {hit:values.length>=2&&bestCount===values.length,value:bestValue,count:bestCount};
  if(rule.type==='at-least')return {hit:bestCount>=rule.n,value:bestValue,count:bestCount};
  if(rule.type==='target'){
    const target=String(rule.target||'').trim();
    const count=entries.filter(entry=>comparisonValue(entry)===target||String(entry&&entry.symbol||'')===target||entryDetail(entry)===target).length;
    return {hit:count>=rule.n,value:target,count};
  }
  throw new Error('未知命中规则');
}
function validateClassicConfig(activeSlots,rule,maxRounds){
  const count=Array.isArray(activeSlots)?activeSlots.length:0;if(count<2)throw new Error('经典命中至少 2 个轴');
  const rounds=Number(maxRounds);if(!Number.isInteger(rounds)||rounds<1||rounds>20)throw new Error('轮数必须在 1～20');
  if(!rule||!['all-same','at-least','target'].includes(rule.type))throw new Error('命中规则无效');
  if(rule.type!=='all-same'){
    const n=Number(rule.n);if(!Number.isInteger(n)||n<2||n>count)throw new Error(`N 必须在 2～${count}`);
    if(rule.type==='target'&&!String(rule.target||'').trim())throw new Error('指定值不能为空');
  }
  return true;
}
function prepareSpin(slots,tapeMap,rng=randInt,mode='combo'){return prepareCombination(slots,tapeMap,rng,mode);}

function copyTapeData(tape){return tape?validateTape(tape):null;}
function copySlotData(slot){
  if(!slot||typeof slot!=='object')throw new Error('轴位读取失败');
  const localTape=copyTapeData(slot.localTape);const tapeRef=localTape?null:(slot.tapeRef?String(slot.tapeRef).trim():null);
  const empty=!localTape&&!tapeRef;
  return {id:axisId(slot.id),enabled:empty?false:Boolean(slot.enabled),tapeRef,localTape,drawCount:normalizeDrawCount(slot.drawCount)};
}
function makePreset(name,state){
  return {id:makeId('preset'),name:cleanText(name,'方案名'),layoutVersion:SPINNER_LAYOUT_VERSION,mode:state.mode==='classic'?'classic':'combo',slots:validateSlotList(state.slots||makeSlots()),classic:{rule:{...(state.classic&&state.classic.rule?state.classic.rule:{type:'all-same'})},maxRounds:Number(state.classic&&state.classic.maxRounds||5)}};
}
function validatePreset(preset,{legacy}={}){
  if(!preset||typeof preset!=='object')throw new Error('方案读取失败');
  const name=String(preset.name||'').trim();if(!name)throw new Error('方案名不能为空');
  const migrate=legacy===undefined?preset.layoutVersion!==SPINNER_LAYOUT_VERSION:Boolean(legacy);
  const slots=migrate?migrateSpinnerSlots(preset.slots,()=>makeId('axis')):validateSlotList(preset.slots);
  const mode=preset.mode==='classic'?'classic':'combo';
  const classic=preset.classic&&typeof preset.classic==='object'?preset.classic:{};
  const rule={...(classic.rule||{type:'all-same'})};
  const legacyTargets={'🍦':'雪糕','🔥':'火锅','🌤️':'出去玩'};
  if(rule.type==='target'&&legacyTargets[rule.target])rule.target=legacyTargets[rule.target];
  return {id:String(preset.id||'').trim()||makeId('preset'),name,layoutVersion:SPINNER_LAYOUT_VERSION,mode,slots,classic:{rule,maxRounds:Number(classic.maxRounds||5)}};
}
function serializePresets(presets){return JSON.stringify({version:2,presets:presets.map(preset=>validatePreset(preset,{legacy:false}))});}
function parsePresets(text){
  let data;try{data=JSON.parse(text)}catch(_){throw new Error('本地方案读取失败');}
  if(!data||![1,2].includes(data.version))throw new Error('本地方案版本不支持');
  if(!Array.isArray(data.presets))throw new Error('本地方案读取失败');
  return {version:2,presets:data.presets.map(preset=>validatePreset(preset,{legacy:data.version===1}))};
}
function applyPreset(preset,tapeMap){
  const normalized=validatePreset(preset);const missingTapeIds=[];
  const slots=normalized.slots.map(slot=>{
    if(slot.localTape)return copySlotData(slot);
    if(slot.tapeRef&&!tapeMap.has(slot.tapeRef)){missingTapeIds.push(slot.tapeRef);return {...slot,enabled:false,tapeRef:null,localTape:null};}
    return copySlotData(slot);
  });
  return {state:{mode:normalized.mode,slots,classic:{rule:{...normalized.classic.rule},maxRounds:normalized.classic.maxRounds}},missingTapeIds};
}
function savePresets(presets){localStorage.setItem(PRESETS_KEY,serializePresets(presets));}
function loadPresets(){const raw=localStorage.getItem(PRESETS_KEY);if(!raw)return {ok:true,presets:[]};try{return {ok:true,presets:parsePresets(raw).presets};}catch(error){return {ok:false,presets:[],raw,message:'本地方案读取失败'};}}
function builtinSlots(tapeId,count){let slots=makeSlots(Math.max(MIN_AXIS_COUNT,count));for(let i=0;i<count;i++)slots=loadTapeIntoSlot(slots,`slot-${i+1}`,tapeId);return slots;}
function comboBuiltinSlots(ids){let slots=makeSlots(Math.max(MIN_AXIS_COUNT,ids.length));ids.forEach((id,index)=>{slots=loadTapeIntoSlot(slots,`slot-${index+1}`,id)});return slots;}
const BUILTIN_PRESETS=[
  {id:'builtin-icecream',name:'🍦 雪糕裁决',mode:'classic',slots:builtinSlots('icecream-decision',3),classic:{rule:{type:'target',target:'雪糕',n:3},maxRounds:5},builtin:true},
  {id:'builtin-hotpot',name:'🔥 火锅裁决',mode:'classic',slots:builtinSlots('hotpot-decision',3),classic:{rule:{type:'target',target:'火锅',n:3},maxRounds:5},builtin:true},
  {id:'builtin-tonight',name:'💇 随机发型',mode:'combo',slots:comboBuiltinSlots(['hair-length','hair-part','hair-bangs']),classic:{rule:{type:'all-same'},maxRounds:5},builtin:true}
];

if(typeof module!=='undefined'&&module.exports){
  module.exports={MIN_AXIS_COUNT,MAX_AXIS_COUNT,SPINNER_LAYOUT_VERSION,entries,FIRST_PARTY_TAPES,entryDetail,normalizeDrawCount,normalizeRecorder,normalizeTapeSource,makeEmptySlot,makeSlots,isEmptySlot,migrateSpinnerSlots,addAxis,deleteAxis,installTape,ejectTapeEverywhere,clearAxes,randInt,getTapeForSlot,drawEntry,drawEntries,prepareCombination,TAPES_KEY,PRESETS_KEY,makeId,cleanText,cloneTape,createCustomTape,addTapeEntry,editTapeEntry,removeTapeEntry,updateSlot,loadTapeIntoSlot,ejectSlot,toggleSlot,makeSlotLocal,validateTape,serializeCustomTapes,parseCustomTapes,comparisonValue,evaluateHit,validateClassicConfig,prepareSpin,copyTapeData,copySlotData,makePreset,validatePreset,serializePresets,parsePresets,applyPreset,builtinSlots,comboBuiltinSlots,BUILTIN_PRESETS};
}
