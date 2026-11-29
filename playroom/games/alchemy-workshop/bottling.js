'use strict';
// A3 独立装瓶交互的纯逻辑：草稿按 instanceId 分桶，装饰永不调用炼制判定。
const BOTTLING_TABS=Object.freeze([
  {id:'bottle',name:'瓶身'},{id:'tint',name:'药液染色'},{id:'seal',name:'封口'},
  {id:'decorations',name:'装饰'},{id:'tag',name:'挂签'},{id:'scent',name:'调香'}
]);
function bottlingDraftKey(id){
  if(typeof id!=='string'||!id)throw Error('草稿缺少实例 ID');
  return DRAFT_KEY+':'+encodeURIComponent(id);
}
function loadBottlingDraft(storage,id){
  const raw=storage.getItem(bottlingDraftKey(id));
  if(raw===null)return null;
  const data=JSON.parse(raw);
  if(!data||data.version!==1||data.instanceId!==id||!data.appearance||
     typeof data.appearance!=='object'||Array.isArray(data.appearance))throw Error('装瓶草稿格式异常');
  const a=data.appearance;
  if(typeof a.bottleId!=='string'||!Array.isArray(a.decorationIds)||
     a.decorationIds.some(x=>typeof x!=='string')||
     !['tintId','sealId','scentId'].every(key=>a[key]==null||typeof a[key]==='string')||
     (a.label!=null&&typeof a.label!=='string')||
     (a.tag!=null&&(!a.tag||typeof a.tag!=='object'||typeof a.tag.text!=='string'||
       typeof a.tag.styleId!=='string'||typeof a.tag.anchor!=='string'))){
    throw Error('装瓶草稿结构异常，原始草稿保持不变');
  }
  return a;
}
function saveBottlingDraft(storage,id,appearance){
  storage.setItem(bottlingDraftKey(id),JSON.stringify({version:1,instanceId:id,appearance}));
}
function clearBottlingDraft(storage,id){storage.removeItem(bottlingDraftKey(id));}
function tagFitError(tag){
  if(!tag)return '';
  const text=String(tag.text||'').trim();
  if(!text)return '请写一句短句，或者关闭手写挂签。';
  const n=[...text].length,style=tagStyleById(tag.styleId);
  if(!style)return '请先选择有效的挂牌样式。';
  if(!TAG_ANCHOR_ORDER.includes(tag.anchor))return '请选择挂牌的挂点。';
  const max=Math.min(TAG_TEXT_MAX,XingyeBottleSvg.tagCapacity(style,'full').max);
  return n>max?`这张${style.name}最多能写 ${max} 个字（目前 ${n} 个）。请缩短文字或换更大的挂牌。`:'';
}
function bottlingAppearanceError(value,progress){
  if(!value||!availableBottleIds(progress).includes(value.bottleId))return '请选择已解锁的瓶型。';
  if(value.tintId!=null&&!tintById(value.tintId))return '药液染色选项无效。';
  if(value.scentId!=null&&!scentById(value.scentId))return '调香选项无效。';
  if(value.sealId!=null&&(!availableDecorationIds(progress).includes(value.sealId)||
     decorationById(value.sealId)?.kind!=='seal'))return '封口选项无效。';
  if(!Array.isArray(value.decorationIds)||value.decorationIds.some(id=>
     !availableDecorationIds(progress).includes(id)||decorationById(id)?.kind==='seal'))return '存在未解锁的装饰。';
  const ornaments=value.decorationIds.map(decorationById).filter(d=>d?.kind==='charm');
  if(ornaments.length+(value.tag?1:0)>4)return '挂点最多四处，请先取下一枚吊坠或手写挂签。';
  if([...String(value.label||'')].length>LABEL_MAX)return '瓶签过长，请缩短。';
  return tagFitError(value.tag);
}
function bottleSpecFor(instance,appearance,size='lg'){
  const bottle=bottleById(appearance.bottleId)||BASE_BOTTLES[0];
  const decorations=(appearance.decorationIds||[]).map(decorationById).filter(Boolean);
  return {bottle,glass:glassToneById(bottle.glassId),liquid:resolveLiquidColor(instance.snapshot,appearance),
    seal:decorationById(appearance.sealId),charms:decorations,tag:appearance.tag,
    tagStyle:appearance.tag?tagStyleById(appearance.tag.styleId):null,
    scent:scentById(appearance.scentId),size,label:instance.snapshot.name};
}
