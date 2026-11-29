'use strict';

// A1 · 外观层。
//
// 这一层只管「这瓶药看起来怎么样」，绝不碰炼制快照。
// 三条铁律（都有测试盯着）：
//   1. 外观的任何一次编辑都不得写 snapshot；
//   2. label / tag.text / snapshot.name 是三个独立字段，前两者永远盖不掉 name；
//   3. 外观引用了未解锁 / 已下架的 id → 字段级降级，实例照常可用，不进隔离区。

const TAG_TEXT_MAX=16;          // 码点数，不是 UTF-16 长度
const LABEL_MAX=24;
const TAG_ANCHOR_ORDER=Object.freeze(['neck-right','body-right','neck-left','body-left']);

// 野生药剂没有正典瓶，液色从它的材料基调推。
// 材料 tone 的取值空间比液色表大得多，这里给出显式映射，取不到一律回落藤绿。
// 「显式」很重要：绝不能让某个材料因为改名就静默换一种液色。
const INGREDIENT_TONE_TO_LIQUID=Object.freeze({
  rose:'rose',cherry:'rose',berry:'rose',peach:'rose',red:'rose',garnet:'rose',chili:'rose',
  purple:'violet',indigo:'violet',lavender:'violet',amethyst:'violet',fig:'violet',fluorite:'violet',
  mint:'mint',aqua:'mint',dew:'mint',clover:'mint',pear:'mint',
  gold:'gold',citrine:'gold',honey:'gold',lemon:'gold',orange:'gold',
  amber:'amber',wax:'amber',agate:'amber',ginger:'amber',
  brown:'brown',cocoa:'brown',umber:'brown',cinnamon:'brown',
  black:'smoke',ink:'smoke',
  cream:'cream',ivory:'cream',pearl:'cream',sugar:'cream',feather:'cream',shell:'cream',
  clear:'clear',salt:'clear',ice:'clear',rain:'clear',moon:'clear',comet:'clear',
  green:'green',sage:'green',vine:'green',moss:'green',rosemary:'green',mugwort:'green',
  // 星月 / 奇物系
  aurora:'mint',brass:'gold',cloud:'cream',dream:'violet',firefly:'gold',
  mist:'smoke',night:'violet',paper:'cream',silk:'cream',spark:'gold',
  star:'gold',sun:'gold',twilight:'violet',violet:'violet'
});
const FALLBACK_LIQUID_TONE_ID='green';

function codePoints(text){return [...String(text==null?'':text)];}

function clampText(text,max){
  const points=codePoints(text);
  return points.length<=max?points.join(''):points.slice(0,max).join('');
}

// 空串等价于「没写」—— 不渲染空签。
function normalizeTagText(text){
  return clampText(text,TAG_TEXT_MAX).trim();
}

function makeEmptyAppearance(){
  return {bottleId:null,tintId:null,sealId:null,decorationIds:[],tag:null,scentId:null,label:''};
}

/**
 * 「按岑野原配」的五分类版本。
 * 包在 makePackagingSelection 外面 —— 那个函数的名字与行为 runtime adapter 在用，一个字不改。
 */
function makeAppearanceDefaults(snapshot,progress){
  const selection=makePackagingSelection(snapshotToPackagingShape(snapshot),progress);
  return {
    bottleId:selection.bottleId,
    tintId:null,                                   // null = 保持这一瓶的默认液色
    sealId:firstSealId(selection.decorationIds,progress),
    decorationIds:selection.decorationIds.filter(id=>{
      const deco=decorationById(id);
      return deco&&deco.kind!=='seal';
    }),
    tag:null,
    scentId:null,
    label:''
  };
}

// makePackagingSelection 认的是 potion 形状（canonicalBottleId / canonicalDecorationIds），
// 而库存里存的是 snapshot。这里只做形状转接，不改那个函数。
function snapshotToPackagingShape(snapshot){
  if(!snapshot) return null;
  return {
    canonicalBottleId:snapshot.canonicalBottleId||null,
    canonicalDecorationIds:snapshot.canonicalDecorationIds||[]
  };
}

function firstSealId(decorationIds,progress){
  const allowed=availableDecorationIds(progress);
  for(const id of decorationIds||[]){
    const deco=decorationById(id);
    if(deco&&deco.kind==='seal'&&allowed.includes(id)) return id;
  }
  return null;
}

/**
 * 字段级降级。引用不存在 / 未解锁的 id 时回退默认，并如实报告降级了什么。
 * 这里【绝不抛错】—— 降级是正常路径，不是异常，不得触发隔离。
 * @returns {{appearance:object, degraded:Array<{field:string,from:*,reason:string}>}}
 */
function validateAppearance(appearance,progress){
  const degraded=[];
  const src=appearance&&typeof appearance==='object'?appearance:{};
  const bottles=availableBottleIds(progress);
  const decos=availableDecorationIds(progress);
  const next=makeEmptyAppearance();

  if(bottles.includes(src.bottleId)) next.bottleId=src.bottleId;
  else{
    next.bottleId=bottles[0]||null;
    if(src.bottleId!=null) degraded.push({field:'bottleId',from:src.bottleId,reason:'瓶型不在架上'});
  }

  if(src.tintId==null) next.tintId=null;
  else if(tintById(src.tintId)) next.tintId=src.tintId;
  else degraded.push({field:'tintId',from:src.tintId,reason:'染色不在架上'});

  if(src.sealId==null) next.sealId=null;
  else{
    const seal=decorationById(src.sealId);
    if(seal&&seal.kind==='seal'&&decos.includes(src.sealId)) next.sealId=src.sealId;
    else degraded.push({field:'sealId',from:src.sealId,reason:'封口不在架上'});
  }

  const rawDecos=Array.isArray(src.decorationIds)?src.decorationIds:[];
  const seen=new Set();
  for(const id of rawDecos){
    const deco=decorationById(id);
    if(deco&&deco.kind!=='seal'&&decos.includes(id)&&!seen.has(id)){seen.add(id);next.decorationIds.push(id);}
    else degraded.push({field:'decorationIds',from:id,reason:'装饰不在架上'});
  }

  if(src.scentId==null) next.scentId=null;
  else if(scentById(src.scentId)) next.scentId=src.scentId;
  else degraded.push({field:'scentId',from:src.scentId,reason:'调香不在架上'});

  next.tag=normalizeTag(src.tag,degraded);
  next.label=clampText(src.label==null?'':src.label,LABEL_MAX);

  return {appearance:next,degraded};
}

function normalizeTag(tag,degraded){
  if(tag==null) return null;
  if(typeof tag!=='object'){degraded.push({field:'tag',from:tag,reason:'挂签结构非法'});return null;}
  const style=tagStyleById(tag.styleId);
  if(!style){degraded.push({field:'tag.styleId',from:tag.styleId,reason:'挂牌样式不在架上'});return null;}
  const text=normalizeTagText(tag.text);
  if(!text) return null;                                     // 空签不渲染
  let anchor=tag.anchor;
  if(!TAG_ANCHOR_ORDER.includes(anchor)){
    if(anchor!=null) degraded.push({field:'tag.anchor',from:anchor,reason:'挂点非法'});
    anchor='neck-right';
  }
  return {styleId:style.id,text,anchor};
}

/**
 * 求值这一瓶药液到底是什么颜色。
 * tintId === null 不是「无色」，而是「保持这一瓶的默认液色」（设计 §2.4.3）。
 */
function resolveLiquidColor(snapshot,appearance){
  const tint=appearance&&appearance.tintId!=null?tintById(appearance.tintId):null;
  if(tint) return liquidToneById(tint.toneId)||LIQUID_TONES[FALLBACK_LIQUID_TONE_ID];
  return liquidToneById(defaultLiquidToneId(snapshot))||LIQUID_TONES[FALLBACK_LIQUID_TONE_ID];
}

function defaultLiquidToneId(snapshot){
  if(!snapshot) return FALLBACK_LIQUID_TONE_ID;
  if(snapshot.kind==='canonical'){
    const bottle=bottleById(snapshot.canonicalBottleId);
    return bottle?bottle.defaultLiquidToneId:FALLBACK_LIQUID_TONE_ID;
  }
  const tones=snapshot.profile&&Array.isArray(snapshot.profile.tones)?snapshot.profile.tones:[];
  const top=tones[0];
  return INGREDIENT_TONE_TO_LIQUID[top]||FALLBACK_LIQUID_TONE_ID;
}

// 挂签与吊坠争同一个挂点时的让位顺序（设计 §3.1.1）。
// 不静默顶掉别人：挂不下就返回 null，由交互层提示。
function assignAnchor(preferred,takenAnchors){
  const taken=new Set(takenAnchors||[]);
  if(TAG_ANCHOR_ORDER.includes(preferred)&&!taken.has(preferred)) return preferred;
  for(const anchor of TAG_ANCHOR_ORDER) if(!taken.has(anchor)) return anchor;
  return null;
}
