'use strict';

function randInt(max){
  if(!Number.isInteger(max)||max<=0) throw new Error('randInt 需要正整数');
  const limit=Math.floor(0x100000000/max)*max;
  const buf=new Uint32Array(1);
  do{crypto.getRandomValues(buf);}while(buf[0]>=limit);
  return buf[0]%max;
}

function deriveAlchemyProfile(basket){
  const normalized=normalizeBasket(basket);
  const tags=[],affinities=[],tones=[],names=[];
  let total=0;
  for(const entry of normalized){
    const ingredient=ingredientById(entry.ingredientId);
    total+=entry.count;
    names.push(ingredient.name);
    for(let i=0;i<entry.count;i++){
      tags.push(...ingredient.tags);
      affinities.push(...ingredient.affinities);
      tones.push(ingredient.tone);
    }
  }
  const count=(items)=>Object.entries(items.reduce((acc,x)=>(acc[x]=(acc[x]||0)+1,acc),{})).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).map(([key])=>key);
  return {ingredientNames:names,totalCount:total,tags:count(tags),affinities:count(affinities),tones:count(tones)};
}

const WILD_LEXICON=Object.freeze({
  tagWords:{
    sweet:['蜜','糖霜','软糖','甜雾'],hot:['火花','灼心','热浪','喷火'],cool:['冰雾','凉月','薄霜','清风'],
    bright:['闪光','日晕','亮晶','晨星'],dark:['夜影','墨夜','深井','黑玻璃'],floral:['花信','花冠','花雾','香瓣'],
    green:['青藤','叶影','苔绿','新芽'],fresh:['清露','初醒','新雨','凉枝'],red:['莓火','绯红','红心','赤糖'],
    deep:['沉香','深潮','旧梦','暗酿'],soft:['绒雾','软云','轻眠','棉糖'],sparkle:['星闪','碎光','亮屑','星砂'],
    bitter:['苦月','药草','冷茶','暗叶'],warm:['灯火','暖炉','黄昏','掌心'],clear:['清镜','透光','水晶','薄冰']
  },
  affinityWords:{
    clingy:['贴贴','黏人','抱抱','靠近'],dream:['做梦','梦游','云眠','夜航'],luck:['偷跑','幸运','歪打正着','小概率奇迹'],
    home:['归家','门灯','小窝','晚饭'],memory:['纪念','旧页','回声','收藏'],bold:['壮胆','胡来','冲动','不管了'],
    calm:['静心','放空','慢慢来','安静'],awake:['醒神','睁眼','别赖床','开机'],guard:['守夜','护身','门闩','不许乱跑'],
    secret:['密语','藏起来','暗号','不许偷看'],mischief:['坏心眼','捣蛋','小恶作剧','偷偷来'],love:['偏心','心口','喜欢','不讲理地偏爱']
  },
  forms:['剂','露','糖浆','滴剂','酊','雾','浓缩液','摇摇瓶','小药水','泡泡液'],
  effects:[
    '让{affinity}这件事在接下来一小会儿显得格外合理。','把身上的{tag}气息放大一点，适合拿来给平淡时刻添戏。',
    '据说能把脑袋里的一个小念头推到前排，并附送一点{affinity}倾向。','会让周围看起来多一层{tag}滤镜，持续时间完全看心情。',
    '适合在“要不要呢”卡住时喝一口，然后非常不负责任地更想{affinity}。'
  ],
  sideEffects:[
    '副作用是容易突然想笑，而且不承认。','可能出现轻微的黏人症状，离熟悉的人越近越明显。','喝完会对{tag}颜色的东西多看两眼。',
    '如果被摸脑袋，药效会像被偷偷拧大一格。','偶尔会产生“再来一点也没关系吧”的危险念头。','短时间内会把普通巧合解释成炼金学证据。'
  ],
  descriptions:[
    '液体里浮着细小的{tone}光，晃一下就像把{ingredients}的脾气全摇醒了。','刚离锅时有一层薄雾，闻起来最先冒出来的是{tag}，后面才慢慢露出一点{affinity}。',
    '颜色很难一本正经地形容，大概介于{tone}和“这锅居然没炸”之间。','瓶壁会挂一圈细亮的泡，像{ingredients}在里面偷偷开小会。'
  ],
  notes:[
    '岑野临时批注：这锅没有标准答案，能喝出什么全看你刚才往里塞了什么。','岑野临时批注：配方不存在于正典里，但我承认它看起来挺像回事。',
    '岑野临时批注：先留样。要是明天还能复现，再考虑给它一个正经编号。','岑野临时批注：谁多扔的那一份材料，自己心里有数。'
  ]
});

function generateWildPotion(basket,options={}){
  const profile=deriveAlchemyProfile(basket);
  const pick=typeof options.pickIndex==='function'?options.pickIndex:(length)=>randInt(length);
  const choose=(arr)=>arr[Math.max(0,Math.min(arr.length-1,pick(arr.length)))];
  const topTag=profile.tags[0]||'soft';
  const topAffinity=profile.affinities[0]||'mischief';
  const tagWord=choose(WILD_LEXICON.tagWords[topTag]||['奇妙','怪味','未知','咕嘟']);
  const affinityWord=choose(WILD_LEXICON.affinityWords[topAffinity]||['乱来','试试看','发呆','靠近']);
  const form=choose(WILD_LEXICON.forms);
  let name=`${tagWord}${affinityWord}${form}`;
  if(CANONICAL_RECIPES.some(recipe=>recipe.name===name)) name=`野生${name}`;
  const vars={
    tag:tagWord,affinity:affinityWord,tone:profile.tones[0]||'朦胧',ingredients:profile.ingredientNames.join('、')
  };
  const fill=(text)=>text.replace(/\{(tag|affinity|tone|ingredients)\}/g,(_,key)=>vars[key]);
  // A0：id 仍然是「药剂类型 id」，不是库存实例 id（后者由 inventory 层的 randomUUID 生成）。
  // 这里只把生成方式改成【可选注入】：不传 makeId 时与 v1 逐字节等价，
  // 所以 runtime adapter（只传 pickIndex）的调用与返回行为零变化。
  const makeId=typeof options.makeId==='function'
    ? options.makeId
    : ()=>`wild-${Date.now().toString(36)}-${randInt(0x1000000).toString(36)}`;
  return {
    id:makeId(),
    name,
    effect:fill(choose(WILD_LEXICON.effects)),
    sideEffect:fill(choose(WILD_LEXICON.sideEffects)),
    description:fill(choose(WILD_LEXICON.descriptions)),
    note:fill(choose(WILD_LEXICON.notes)),
    profile
  };
}
