'use strict';

// A1 · 药剂库存。
//
// 设计要点（docs/design/alchemy-workshop-v2.md §3 / §5）：
//   · 炼制快照、外观、实例身份三者分离，永不互相写。
//   · 库存走独立 key + 独立版本号 + 独立 parse，【不迁移 progress】——
//     把 progress 的 version 改成 2 会让 parseProgress 抛错，进而让存档永久只读。
//   · 异常实例的原始片段靠【原文字节切片】保留，不经过 parse→stringify 往返。
//   · 用户确认之前，唯一的原始存档 INVENTORY_KEY 一个字节都不写。

const INVENTORY_KEY='xingye-playroom-preview:alchemy:inventory:v1';
const RECOVERED_KEY='xingye-playroom-preview:alchemy:inventory-recovered:v1';
const QUARANTINE_KEY='xingye-playroom-preview:alchemy:inventory-quarantine:v1';
const QUARANTINE_ARCHIVED_KEY='xingye-playroom-preview:alchemy:inventory-quarantine-archived:v1';
const DRAFT_KEY='xingye-playroom-preview:alchemy:bottling-draft:v1';
const INVENTORY_VERSION=1;

const SOFT_LIMIT=20;   // 只软提醒，任何路径都不得因为超过它而拒绝炼制

function nowIso(){return new Date().toISOString();}

function randomInstanceId(){
  const c=typeof crypto!=='undefined'?crypto:null;
  if(c&&typeof c.randomUUID==='function') return c.randomUUID();
  if(c&&typeof c.getRandomValues==='function'){
    const b=c.getRandomValues(new Uint8Array(16));
    b[6]=(b[6]&0x0f)|0x40;b[8]=(b[8]&0x3f)|0x80;
    const hex=[...b].map(x=>x.toString(16).padStart(2,'0')).join('');
    return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
  }
  throw new Error('没有可用的随机源，拒绝生成可预测的实例 id');
}

function makeEmptyInventory(){return {version:INVENTORY_VERSION,instances:[]};}

// ---------------------------------------------------------------- 快照

/**
 * 从 resolveBrew 的结果冻出一份炼制快照。
 * 【值拷贝】：绝不持有 CANONICAL_RECIPES 元素的引用，否则改外观就会改到正典表。
 * canonicalBottleId / canonicalDecorationIds 一并拷进来 —— 这样「按岑野原配」
 * 在配方日后下架时依然复原得出来，不必回头去查正典表。
 */
function makeSnapshot(outcome){
  if(!outcome||!outcome.potion) throw new Error('makeSnapshot 需要 resolveBrew 的结果');
  const p=outcome.potion;
  const kind=outcome.kind==='canonical'?'canonical':'wild';
  return {
    kind,
    recipeId:kind==='canonical'?String(p.id):null,
    potionTypeId:String(p.id),
    name:String(p.name||''),
    effect:String(p.effect||''),
    sideEffect:String(p.sideEffect||''),
    description:String(p.description||''),
    note:String(p.note||''),
    basket:(outcome.basket||[]).map(entry=>({ingredientId:entry.ingredientId,count:entry.count})),
    canonicalBottleId:p.canonicalBottleId||null,
    canonicalDecorationIds:[...(p.canonicalDecorationIds||[])],
    profile:kind==='wild'&&p.profile?clonePlain(p.profile):null
  };
}

function clonePlain(value){
  if(Array.isArray(value)) return value.map(clonePlain);
  if(value&&typeof value==='object'){
    const out={};
    for(const key of Object.keys(value)) out[key]=clonePlain(value[key]);
    return out;
  }
  return value;
}

// ---------------------------------------------------------------- 实例

/**
 * 炼出来那一刻立刻建实例。同一配方连炼两瓶 → 两个不同 instanceId。
 * @param {object} outcome resolveBrew 的返回值
 * @param {object} progress 图鉴进度（决定默认外观里哪些瓶子/装饰在架上）
 * @param {object} [options] {makeInstanceId, now} 可注入，测试用
 */
function createInstance(outcome,progress,options={}){
  const makeId=typeof options.makeInstanceId==='function'?options.makeInstanceId:randomInstanceId;
  const now=typeof options.now==='function'?options.now():nowIso();
  const snapshot=makeSnapshot(outcome);
  return {
    instanceId:makeId(),
    status:'unbottled',
    snapshot,
    appearance:null,
    brewedAt:now,
    bottledAt:null,
    deletedAt:null,
    rev:0,
    updatedAt:now,
    revisions:0
  };
}

function cloneInventory(inventory){
  return {version:INVENTORY_VERSION,instances:inventory.instances.map(cloneInstance)};
}

function cloneInstance(instance){
  return {
    instanceId:instance.instanceId,
    status:instance.status,
    snapshot:clonePlain(instance.snapshot),
    appearance:instance.appearance?clonePlain(instance.appearance):null,
    brewedAt:instance.brewedAt,
    bottledAt:instance.bottledAt,
    deletedAt:instance.deletedAt||null,
    rev:instance.rev,
    updatedAt:instance.updatedAt,
    revisions:instance.revisions
  };
}

function findInstance(inventory,instanceId){
  return inventory.instances.find(item=>item.instanceId===instanceId)||null;
}

function appendInstance(inventory,instance){
  if(findInstance(inventory,instance.instanceId)) throw new Error('实例 id 重复');
  const next=cloneInventory(inventory);
  next.instances.push(cloneInstance(instance));
  return next;
}

function mutateInstance(inventory,instanceId,fn,options={}){
  const next=cloneInventory(inventory);
  const target=next.instances.find(item=>item.instanceId===instanceId);
  if(!target) throw new Error('库存里没有这瓶药');
  const before=JSON.stringify(target.snapshot);
  fn(target);
  // 任何一条改外观的路径都不许碰到 snapshot —— 这里当场兜住，不等测试发现
  if(JSON.stringify(target.snapshot)!==before) throw new Error('炼制快照不可写');
  target.rev+=1;
  target.updatedAt=typeof options.now==='function'?options.now():nowIso();
  return next;
}

/** 改外观。不产生新实例、不重置炼制信息、revisions +1。 */
function updateAppearance(inventory,instanceId,appearance,progress,options={}){
  const {appearance:clean,degraded}=validateAppearance(appearance,progress);
  const next=mutateInstance(inventory,instanceId,target=>{
    target.appearance=clean;
    target.revisions+=1;
  },options);
  return {inventory:next,degraded};
}

/** 封瓶。同一实例连封两次 → 库存长度不变、bottledAt 不变。 */
function bottleInstance(inventory,instanceId,appearance,progress,options={}){
  const current=findInstance(inventory,instanceId);
  if(!current) throw new Error('库存里没有这瓶药');
  if(current.status==='bottled'){
    // 已封瓶的再封一次 = 重新装饰，bottledAt 不动
    return updateAppearance(inventory,instanceId,appearance,progress,options);
  }
  const {appearance:clean,degraded}=validateAppearance(appearance,progress);
  const at=typeof options.now==='function'?options.now():nowIso();
  const next=mutateInstance(inventory,instanceId,target=>{
    target.appearance=clean;
    target.status='bottled';
    target.bottledAt=at;
  },{now:()=>at});
  return {inventory:next,degraded};
}

/** 软删除。不真的从数组里拿掉 —— 否则旧设备会把它当新药瓶再同步回来。 */
function removeInstance(inventory,instanceId,options={}){
  return mutateInstance(inventory,instanceId,target=>{
    target.deletedAt=typeof options.now==='function'?options.now():nowIso();
  },options);
}

function liveInstances(inventory){
  return inventory.instances.filter(item=>!item.deletedAt);
}

function unbottledInstances(inventory){
  return liveInstances(inventory).filter(item=>item.status==='unbottled');
}

/** 软提醒，不是上限。返回 null 表示没什么要提醒的。 */
function shelfNotice(inventory){
  const count=unbottledInstances(inventory).length;
  if(count<=SOFT_LIMIT) return null;
  return `待装瓶药剂架上已经有 ${count} 瓶啦，要不要先装几瓶？（不影响继续炼制）`;
}

// ---------------------------------------------------------------- 序列化

function serializeInventory(inventory){
  return JSON.stringify({version:INVENTORY_VERSION,instances:inventory.instances.map(cloneInstance)});
}

/**
 * 扫描原文里 instances 数组每个元素的 [start,end) 区间。
 * 括号配对 + 字符串状态机，不做完整词法分析 —— 目的只是切出原文子串。
 * 配不上括号就返回 null，交给整份隔离。
 */
function scanInstanceSpans(raw){
  const m=/"instances"\s*:\s*\[/.exec(raw);
  if(!m) return null;
  const spans=[];
  let depth=0,inStr=false,esc=false,start=-1;
  for(let i=m.index+m[0].length;i<raw.length;i+=1){
    const ch=raw[i];
    if(inStr){
      if(esc) esc=false;
      else if(ch==='\\') esc=true;
      else if(ch==='"') inStr=false;
      continue;
    }
    if(ch==='"'){if(depth===0&&start<0) start=i;inStr=true;continue;}
    if(ch==='['||ch==='{'){if(depth===0&&start<0) start=i;depth+=1;continue;}
    if(ch===']'||ch==='}'){
      if(depth===0){                                  // instances 数组收尾
        if(start>=0) spans.push(trimSpan(raw,start,i));
        return spans;
      }
      depth-=1;
      if(depth===0&&start>=0){spans.push([start,i+1]);start=-1;}
      continue;
    }
    if(ch===','&&depth===0){
      if(start>=0){spans.push(trimSpan(raw,start,i));start=-1;}
      continue;
    }
    if(depth===0&&start<0&&!/\s/.test(ch)) start=i;   // 裸值：数字 / true / null
  }
  return null;                                        // 扫到头都没收尾
}

function trimSpan(raw,start,end){
  let e=end;
  while(e>start&&/\s/.test(raw[e-1])) e-=1;
  return [start,e];
}

function isIsoLike(value){
  return typeof value==='string'&&!Number.isNaN(Date.parse(value));
}

function validateInstanceShape(item){
  if(!item||typeof item!=='object'||Array.isArray(item)) return '不是一个对象';
  if(typeof item.instanceId!=='string'||!item.instanceId) return '缺少 instanceId';
  if(item.status!=='unbottled'&&item.status!=='bottled') return 'status 非法';
  if(!Number.isInteger(item.rev)||item.rev<0) return 'rev 非法';
  if(!Number.isInteger(item.revisions)||item.revisions<0) return 'revisions 非法';
  if(!isIsoLike(item.brewedAt)) return 'brewedAt 非法';
  if(item.bottledAt!=null&&!isIsoLike(item.bottledAt)) return 'bottledAt 非法';
  if(item.deletedAt!=null&&!isIsoLike(item.deletedAt)) return 'deletedAt 非法';
  const s=item.snapshot;
  if(!s||typeof s!=='object'||Array.isArray(s)) return '缺少炼制快照';
  if(s.kind!=='canonical'&&s.kind!=='wild') return '快照 kind 非法';
  if(typeof s.name!=='string'||!s.name) return '快照缺少药剂名';
  // recipeId 只校验类型，【不校验是否还在正典表里】——
  // 快照是值拷贝，名字/效果/描述都自带，配方日后下架也读得懂这瓶药。
  if(s.recipeId!=null&&typeof s.recipeId!=='string') return '快照 recipeId 非法';
  if(!Array.isArray(s.basket)) return '快照缺少材料篮';
  for(const entry of s.basket){
    if(!entry||typeof entry.ingredientId!=='string') return '材料篮条目非法';
    if(!Number.isInteger(entry.count)||entry.count<1) return '材料份数非法';
  }
  return null;
}

/**
 * @returns {{instances:Array, quarantined:Array<{index,reason,raw}>, whole:boolean, notice:string|null}}
 *   whole=true 表示整份读不懂，此时 instances 为空，调用方必须走整份隔离。
 */
function parseInventory(raw){
  const fail=reason=>({instances:[],quarantined:[],whole:true,notice:reason});
  if(typeof raw!=='string'||!raw) return fail('库存存档是空的');
  let parsed;
  try{parsed=JSON.parse(raw);}catch(_){return fail('库存存档不是合法 JSON');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed)) return fail('库存存档结构不对');
  if(parsed.version!==INVENTORY_VERSION) return fail('不支持的库存版本');
  if(!Array.isArray(parsed.instances)) return fail('库存存档缺少 instances');

  const spans=scanInstanceSpans(raw);
  if(!spans) return fail('库存存档括号配不上');
  // 扫描器与解析器数不到一起 → 说明我的扫描漏了情况，宁可整份隔离也不切错字节
  if(spans.length!==parsed.instances.length) return fail('库存存档扫描结果与解析结果不一致');

  const instances=[],quarantined=[];
  const seenIds=new Set();
  parsed.instances.forEach((item,index)=>{
    let reason=validateInstanceShape(item);
    if(!reason&&seenIds.has(item.instanceId)) reason='instanceId 重复';
    if(reason){
      quarantined.push({index,reason,raw:raw.slice(spans[index][0],spans[index][1])});
      return;
    }
    seenIds.add(item.instanceId);
    instances.push(normalizeLoadedInstance(item));
  });

  return {
    instances,
    quarantined,
    whole:false,
    notice:quarantined.length?`有 ${quarantined.length} 瓶库存读不懂，已原样保留`:null
  };
}

// 外观留到 validateAppearance 那一步再降级 —— 这里只规整结构，不丢数据。
function normalizeLoadedInstance(item){
  return {
    instanceId:item.instanceId,
    status:item.status,
    snapshot:clonePlain(item.snapshot),
    appearance:item.appearance&&typeof item.appearance==='object'?clonePlain(item.appearance):null,
    brewedAt:item.brewedAt,
    bottledAt:item.bottledAt==null?null:item.bottledAt,
    deletedAt:item.deletedAt==null?null:item.deletedAt,
    rev:item.rev,
    updatedAt:isIsoLike(item.updatedAt)?item.updatedAt:item.brewedAt,
    revisions:item.revisions
  };
}

// ---------------------------------------------------------------- 存储层
//
// storage 是注入的（浏览器给 localStorage，测试给假对象）。
// 启动读取优先级固定，【只看 key 在不在，不看时间戳】—— 设备时钟不可靠。

function readKey(storage,key){
  try{return storage.getItem(key);}catch(_){return null;}
}

/**
 * @returns {{inventory, mode:'clean'|'quarantined', quarantined:Array, notice:string|null, source:string}}
 */
function loadInventory(storage){
  const quarantineRaw=readKey(storage,QUARANTINE_KEY);

  if(quarantineRaw!==null){
    // 已在隔离中。recovered 优先于原档 —— 否则隔离期间新炼的药会全部丢失。
    const recovered=readKey(storage,RECOVERED_KEY);
    if(recovered!==null){
      const parsed=parseInventory(recovered);
      if(!parsed.whole){
        return {inventory:{version:INVENTORY_VERSION,instances:parsed.instances},
          mode:'quarantined',quarantined:parsed.quarantined,
          notice:quarantineNotice(quarantineRaw),source:'recovered'};
      }
      // 恢复稿自己也坏了：退回原档重解，但【绝不重写 quarantine 备份】
    }
    const parsed=parseInventory(readKey(storage,INVENTORY_KEY));
    return {inventory:{version:INVENTORY_VERSION,instances:parsed.whole?[]:parsed.instances},
      mode:'quarantined',quarantined:parsed.quarantined,
      notice:quarantineNotice(quarantineRaw),source:'original'};
  }

  const raw=readKey(storage,INVENTORY_KEY);
  if(raw===null) return {inventory:makeEmptyInventory(),mode:'clean',quarantined:[],notice:null,source:'empty'};

  const parsed=parseInventory(raw);
  if(!parsed.whole&&parsed.quarantined.length===0){
    return {inventory:{version:INVENTORY_VERSION,instances:parsed.instances},
      mode:'clean',quarantined:[],notice:null,source:'original'};
  }

  // 首次发现异常：写一次隔离备份，原档一个字节都不动。
  writeQuarantineBackup(storage,raw);
  return {inventory:{version:INVENTORY_VERSION,instances:parsed.whole?[]:parsed.instances},
    mode:'quarantined',quarantined:parsed.quarantined,
    notice:parsed.notice||'库存存档读不懂，已原样保留',source:'original'};
}

function quarantineNotice(quarantineRaw){
  try{
    const meta=JSON.parse(quarantineRaw);
    if(meta&&typeof meta.at==='string') return `有库存读不懂，原始存档已于 ${meta.at} 原样备份`;
  }catch(_){/* 备份本身读不出元信息也不影响隔离态 */}
  return '有库存读不懂，原始存档已原样保留';
}

// 只在第一次发现异常时写。已存在就【一个字节都不改】——
// 否则每刷新一次就覆盖一份上一轮的原始备份。
function writeQuarantineBackup(storage,raw){
  if(readKey(storage,QUARANTINE_KEY)!==null) return false;
  // JSON 字符串值往返是精确的，取回来的 raw 与原文逐字节相同
  storage.setItem(QUARANTINE_KEY,JSON.stringify({at:nowIso(),raw}));
  return true;
}

/** 隔离中写 recovered，原档不动；未隔离才写 INVENTORY_KEY。 */
function persistInventory(storage,inventory,mode){
  const text=serializeInventory(inventory);
  storage.setItem(mode==='quarantined'?RECOVERED_KEY:INVENTORY_KEY,text);
  // 发事件前必须完成本地持久化；同步失败绝不影响这一份已保存的本机库存。
  if(typeof window!=='undefined'&&typeof window.dispatchEvent==='function'){
    try{
      // 同步创建 CAS 操作，防止另一台设备的 GET 恰好夹在本地写入与排队之间。
      window.AlchemySync?.markLocalWrite?.();
      window.dispatchEvent(new Event('alchemy:local-write'));
    }catch(_){/* 本地保存已成功；同步队列下次启动仍能通过对照差异恢复 */ }
  }
  return text;
}

/** 取回隔离备份里的原始字节，供「导出原始数据」用。 */
function readQuarantineBackup(storage){
  const raw=readKey(storage,QUARANTINE_KEY)??readKey(storage,QUARANTINE_ARCHIVED_KEY);
  if(raw===null) return null;
  try{
    const meta=JSON.parse(raw);
    return meta&&typeof meta.raw==='string'?{at:meta.at||null,raw:meta.raw}:null;
  }catch(_){return null;}
}

/**
 * 用户点「我确认放弃这 N 瓶」。
 * recovered 提升为正式 key；quarantine 改名归档（不删除，原始字节留最后一份）；
 * 归档后 loadInventory 不再认它，所以下次启动不会再进隔离态。
 */
function closeQuarantine(storage,fallbackInventory){
  const recovered=readKey(storage,RECOVERED_KEY);
  const text=recovered!==null?recovered:serializeInventory(fallbackInventory||makeEmptyInventory());
  storage.setItem(INVENTORY_KEY,text);
  storage.removeItem(RECOVERED_KEY);
  const backup=readKey(storage,QUARANTINE_KEY);
  if(backup!==null){
    storage.setItem(QUARANTINE_ARCHIVED_KEY,backup);
    storage.removeItem(QUARANTINE_KEY);
  }
  return text;
}

// ---------------------------------------------------------------- 装瓶草稿

function saveDraft(storage,draft){
  storage.setItem(DRAFT_KEY,JSON.stringify({version:INVENTORY_VERSION,...draft}));
}

function loadDraft(storage,progress){
  const raw=readKey(storage,DRAFT_KEY);
  if(raw===null) return null;
  let parsed;
  try{parsed=JSON.parse(raw);}catch(_){return null;}
  if(!parsed||parsed.version!==INVENTORY_VERSION||typeof parsed.instanceId!=='string') return null;
  const {appearance}=validateAppearance(parsed.appearance,progress);
  return {instanceId:parsed.instanceId,appearance};
}

function clearDraft(storage){storage.removeItem(DRAFT_KEY);}
