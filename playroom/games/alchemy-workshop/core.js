'use strict';

const PROGRESS_KEY='xingye-playroom-preview:alchemy:progress:v1';

function normalizeBasket(entries){
  if(!Array.isArray(entries)||entries.length===0) throw new Error('至少 1 份材料才可以开炼');
  const counts=new Map();
  for(const entry of entries){
    if(!entry||!ingredientById(entry.ingredientId)) throw new Error('存在未知材料');
    if(!Number.isInteger(entry.count)||entry.count<1||entry.count>9) throw new Error('每种材料份数必须为 1～9');
    const next=(counts.get(entry.ingredientId)||0)+entry.count;
    if(next>9) throw new Error('每种材料份数必须为 1～9');
    counts.set(entry.ingredientId,next);
  }
  return Array.from(counts,([ingredientId,count])=>({ingredientId,count}));
}

function basketCountMap(basket){
  return new Map(normalizeBasket(basket).map(entry=>[entry.ingredientId,entry.count]));
}

function matchesRecipe(basket,recipe){
  const counts=basketCountMap(basket);
  return Object.entries(recipe.requirements||{}).every(([id,min])=>(counts.get(id)||0)>=min);
}

function recipeRequiredTotal(recipe){
  return Object.values(recipe.requirements||{}).reduce((sum,count)=>sum+count,0);
}

function rankMatchingRecipes(basket,recipes=CANONICAL_RECIPES){
  return recipes.filter(recipe=>matchesRecipe(basket,recipe)).slice().sort((a,b)=>{
    const totalDiff=recipeRequiredTotal(b)-recipeRequiredTotal(a);
    if(totalDiff) return totalDiff;
    const kindsDiff=Object.keys(b.requirements||{}).length-Object.keys(a.requirements||{}).length;
    if(kindsDiff) return kindsDiff;
    return (a.priority??Number.MAX_SAFE_INTEGER)-(b.priority??Number.MAX_SAFE_INTEGER);
  });
}

function findCanonicalMatch(basket){
  return rankMatchingRecipes(basket,CANONICAL_RECIPES)[0]||null;
}

function recipeProgressDefaults(){
  return Object.fromEntries(CANONICAL_RECIPES.map(recipe=>[recipe.id,{discovered:false,failedAttempts:0,revealedHints:0}]));
}

function makeInitialProgress(){
  return {version:1,trackedRecipeId:null,recipes:recipeProgressDefaults(),unlockedBottleIds:[],unlockedDecorationIds:[]};
}

function cloneProgress(progress){
  return {
    version:1,
    trackedRecipeId:progress.trackedRecipeId??null,
    recipes:Object.fromEntries(Object.entries(progress.recipes).map(([id,state])=>[id,{...state}])),
    unlockedBottleIds:[...progress.unlockedBottleIds],
    unlockedDecorationIds:[...progress.unlockedDecorationIds]
  };
}

function requireRecipeState(progress,recipeId){
  if(!CANONICAL_RECIPES.some(recipe=>recipe.id===recipeId)||!progress.recipes[recipeId]) throw new Error('未知正典配方');
}

function revealHint(progress,recipeId){
  requireRecipeState(progress,recipeId);
  const next=cloneProgress(progress);
  if(!next.recipes[recipeId].discovered) next.recipes[recipeId].revealedHints=Math.min(3,next.recipes[recipeId].revealedHints+1);
  return next;
}

function trackRecipe(progress,recipeId){
  requireRecipeState(progress,recipeId);
  if(progress.recipes[recipeId].discovered) throw new Error('已发现的正典无需追踪');
  const next=cloneProgress(progress);
  next.trackedRecipeId=recipeId;
  return next;
}

function recordTrackedFailure(progress){
  const next=cloneProgress(progress);
  const id=next.trackedRecipeId;
  if(!id||!next.recipes[id]||next.recipes[id].discovered) return next;
  const state=next.recipes[id];
  state.failedAttempts+=1;
  if(state.failedAttempts%5===0) state.revealedHints=Math.min(3,state.revealedHints+1);
  return next;
}

function discoverRecipe(progress,recipe){
  requireRecipeState(progress,recipe.id);
  const next=cloneProgress(progress);
  next.recipes[recipe.id].discovered=true;
  if(next.trackedRecipeId===recipe.id) next.trackedRecipeId=null;
  for(const unlock of recipe.unlocks||[]){
    const target=unlock.type==='bottle'?next.unlockedBottleIds:unlock.type==='decoration'?next.unlockedDecorationIds:null;
    if(!target) continue;
    if(!target.includes(unlock.id)) target.push(unlock.id);
  }
  return next;
}

function availableBottleIds(progress){
  return BASE_BOTTLES.filter(item=>!item.locked||progress.unlockedBottleIds.includes(item.id)).map(item=>item.id);
}

function availableDecorationIds(progress){
  return BASE_DECORATIONS.filter(item=>!item.locked||progress.unlockedDecorationIds.includes(item.id)).map(item=>item.id);
}

function serializeProgress(progress){
  const normalized=parseProgress(JSON.stringify(progress));
  return JSON.stringify(normalized);
}

function parseProgress(raw){
  let parsed;
  try{parsed=typeof raw==='string'?JSON.parse(raw):raw;}catch(_){throw new Error('进度读取失败');}
  if(!parsed||typeof parsed!=='object') throw new Error('进度读取失败');
  if(parsed.version!==1) throw new Error('不支持的进度版本');
  if(parsed.trackedRecipeId!==null&&typeof parsed.trackedRecipeId!=='undefined'&&!CANONICAL_RECIPES.some(r=>r.id===parsed.trackedRecipeId)) throw new Error('进度包含未知正典配方');
  if(!parsed.recipes||typeof parsed.recipes!=='object'||Array.isArray(parsed.recipes)) throw new Error('进度读取失败');
  for(const id of Object.keys(parsed.recipes)) if(!CANONICAL_RECIPES.some(r=>r.id===id)) throw new Error('进度包含未知正典配方');
  if(!Array.isArray(parsed.unlockedBottleIds)||!Array.isArray(parsed.unlockedDecorationIds)) throw new Error('进度读取失败');
  const next=makeInitialProgress();
  next.trackedRecipeId=parsed.trackedRecipeId??null;
  for(const recipe of CANONICAL_RECIPES){
    const src=parsed.recipes[recipe.id]||{};
    const failed=Number.isInteger(src.failedAttempts)&&src.failedAttempts>=0?src.failedAttempts:0;
    const hints=Number.isInteger(src.revealedHints)&&src.revealedHints>=0&&src.revealedHints<=3?src.revealedHints:null;
    if(hints===null) throw new Error('进度提示数量非法');
    next.recipes[recipe.id]={discovered:src.discovered===true,failedAttempts:failed,revealedHints:hints};
  }
  next.unlockedBottleIds=[...new Set(parsed.unlockedBottleIds.filter(id=>BASE_BOTTLES.some(b=>b.id===id&&b.locked)))];
  next.unlockedDecorationIds=[...new Set(parsed.unlockedDecorationIds.filter(id=>BASE_DECORATIONS.some(d=>d.id===id&&d.locked)))];
  if(next.trackedRecipeId&&next.recipes[next.trackedRecipeId].discovered) next.trackedRecipeId=null;
  return next;
}
