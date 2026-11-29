const STATUS_TABLE = [
  {id:'normal',label:'正常跑',weight:48,duration:[1,3],delta:[0.055,0.095]},
  {id:'sprint',label:'爆冲',weight:17,duration:[1,2],delta:[0.110,0.180]},
  {id:'sleep',label:'睡着',weight:13,duration:[1,3],delta:[0,0]},
  {id:'reverse',label:'跑反',weight:9,duration:[1,2],delta:[-0.080,-0.030]},
  {id:'wobble',label:'跑歪',weight:9,duration:[1,3],delta:[-0.020,0.040]},
  {id:'dnf',label:'出圈',weight:4,duration:[1,1],dnf:true}
];

function randInt(max){
  if(!Number.isInteger(max)||max<=0) throw new RangeError('max 必须是正整数');
  const arr=new Uint32Array(1);
  const limit=Math.floor(0x100000000/max)*max;
  let value;
  do{crypto.getRandomValues(arr);value=arr[0];}while(value>=limit);
  return value%max;
}

function randRange(min,max,scale=1000,rng=randInt){
  if(!Number.isInteger(scale)||scale<=0) throw new RangeError('scale 必须是正整数');
  const lo=Math.round(Number(min)*scale);
  const hi=Math.round(Number(max)*scale);
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||hi<lo) throw new RangeError('随机区间无效');
  return (lo+rng(hi-lo+1))/scale;
}

function graphemes(value){
  const text=String(value??'').trim();
  if(typeof Intl!=='undefined'&&Intl.Segmenter){
    const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
    return Array.from(segmenter.segment(text),item=>item.segment);
  }
  return Array.from(text);
}

function normalizeRacers(racers){
  if(!Array.isArray(racers)) throw new Error('选手列表无效');
  return racers.map((racer,index)=>{
    const name=String(racer&&racer.name||'').trim();
    const nameParts=graphemes(name);
    if(!name) throw new Error(`第 ${index+1} 名选手名字不能为空`);
    if(nameParts.length>20) throw new Error(`第 ${index+1} 名选手名字不能超过 20 个字符`);
    const emojiParts=graphemes(racer&&racer.emoji||'');
    if(!emojiParts.length) throw new Error(`第 ${index+1} 名选手 Emoji 不能为空`);
    return {id:`racer-${index+1}`,name,emoji:emojiParts[0]};
  });
}

function validateRaceConfig(racers,laps){
  if(!Array.isArray(racers)||racers.length<2||racers.length>5) throw new Error('每场需要 2～5 名选手');
  const target=Number(laps);
  if(!Number.isInteger(target)||target<1||target>10) throw new Error('圈数必须在 1～10 圈');
  normalizeRacers(racers);
  return true;
}

function pickStatus(rng=randInt){
  let roll=rng(100);
  for(const status of STATUS_TABLE){
    if(roll<status.weight){
      const duration=status.duration[0]+rng(status.duration[1]-status.duration[0]+1);
      return {...status,duration};
    }
    roll-=status.weight;
  }
  throw new Error('状态表权重无效');
}

function makeInitialState(racers){
  return racers.map(racer=>({
    racerId:racer.id,
    name:racer.name,
    emoji:racer.emoji,
    distance:0,
    status:null,
    statusLabel:'等待起跑',
    statusTicksLeft:0,
    dnf:false
  }));
}

function stepRacer(racerState,rng=randInt){
  if(racerState.dnf){
    return {state:{...racerState},from:racerState.distance,to:racerState.distance,delta:0,status:racerState.status,statusLabel:racerState.statusLabel,statusTicksLeft:racerState.statusTicksLeft,dnf:true,event:'out-of-track'};
  }
  let state={...racerState};
  let definition=STATUS_TABLE.find(item=>item.id===state.status)||null;
  if(state.statusTicksLeft<=0||!definition){
    const picked=pickStatus(rng);
    definition=picked;
    state.status=picked.id;
    state.statusLabel=picked.label;
    state.statusTicksLeft=picked.duration;
  }
  const from=state.distance;
  if(definition.dnf){
    state.dnf=true;
    state.statusTicksLeft=0;
    return {state,from,to:from,delta:0,status:state.status,statusLabel:state.statusLabel,statusTicksLeft:0,dnf:true,event:'out-of-track'};
  }
  const delta=definition.delta[0]===definition.delta[1] ? definition.delta[0] : randRange(definition.delta[0],definition.delta[1],1000,rng);
  const to=Math.max(0,from+delta);
  state.distance=to;
  state.statusTicksLeft=Math.max(0,state.statusTicksLeft-1);
  return {state,from,to,delta:to-from,status:state.status,statusLabel:state.statusLabel,statusTicksLeft:state.statusTicksLeft,dnf:false,event:state.status};
}

function crossingFraction(from,to,target){
  if(!(to>from)||!(target>=from&&target<=to)) throw new Error('撞线区间无效');
  return (target-from)/(to-from);
}

function chooseWinner(crossers,rng=randInt){
  if(!Array.isArray(crossers)||crossers.length<1) throw new Error('没有撞线选手');
  const earliestFraction=Math.min(...crossers.map(item=>item.fraction));
  const earliest=crossers.filter(item=>item.fraction===earliestFraction);
  if(earliest.length===1) return earliest[0];
  const ranked=earliest.map(item=>({...item,tie:Number.isFinite(item.tie)?item.tie:rng(0x100000000)}));
  ranked.sort((a,b)=>a.tie-b.tie);
  const bestTie=ranked[0].tie;
  const exact=ranked.filter(item=>item.tie===bestTie);
  return exact.length===1 ? exact[0] : exact[rng(exact.length)];
}

function snapshotFieldOrder(states){
  return [...states]
    .sort((a,b)=>{
      if(a.dnf!==b.dnf) return a.dnf?1:-1;
      if(b.distance!==a.distance) return b.distance-a.distance;
      return a.racerId.localeCompare(b.racerId);
    })
    .map(item=>({racerId:item.racerId,distance:item.distance,dnf:item.dnf}));
}

function generateRaceTimeline(racers,laps,maxTicks=2000,rng=randInt){
  validateRaceConfig(racers,laps);
  if(!Number.isInteger(maxTicks)||maxTicks<1||maxTicks>2000) throw new Error('maxTicks 必须在 1～2000');
  const normalized=normalizeRacers(racers);
  let states=makeInitialState(normalized);
  const ticks=[];
  let result={winnerId:null,finishTick:null,allDnf:false,timeout:false,fieldOrder:[]};

  for(let tickIndex=0;tickIndex<maxTicks;tickIndex++){
    const tickRows=[];
    const crossers=[];
    const nextStates=[];

    for(const state of states){
      if(state.dnf){nextStates.push(state);continue;}
      const stepped=stepRacer(state,rng);
      nextStates.push(stepped.state);
      tickRows.push({
        racerId:state.racerId,
        from:stepped.from,
        to:stepped.to,
        delta:stepped.delta,
        status:stepped.status,
        statusLabel:stepped.statusLabel,
        statusTicksLeft:stepped.statusTicksLeft,
        dnf:stepped.dnf,
        event:stepped.event
      });
      if(!stepped.dnf&&stepped.from<laps&&stepped.to>=laps){
        crossers.push({racerId:state.racerId,fraction:crossingFraction(stepped.from,stepped.to,laps)});
      }
    }

    states=nextStates;
    ticks.push({index:tickIndex,racers:tickRows});

    if(crossers.length){
      const winner=chooseWinner(crossers,rng);
      result={winnerId:winner.racerId,finishTick:tickIndex,allDnf:false,timeout:false,fieldOrder:snapshotFieldOrder(states)};
      return {laps:Number(laps),racers:normalized,ticks,result};
    }
    if(states.every(state=>state.dnf)){
      result={winnerId:null,finishTick:null,allDnf:true,timeout:false,fieldOrder:snapshotFieldOrder(states)};
      return {laps:Number(laps),racers:normalized,ticks,result};
    }
  }

  result={winnerId:null,finishTick:null,allDnf:false,timeout:true,fieldOrder:snapshotFieldOrder(states)};
  return {laps:Number(laps),racers:normalized,ticks,result};
}

if(typeof module!=='undefined'&&module.exports){
  module.exports={STATUS_TABLE,randInt,randRange,graphemes,normalizeRacers,validateRaceConfig,pickStatus,makeInitialState,stepRacer,crossingFraction,chooseWinner,snapshotFieldOrder,generateRaceTimeline};
}
