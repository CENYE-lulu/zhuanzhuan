(function(root,factory){
  const api=factory();
  if(root) root.XingyeRandomLabCore=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  function secureRandInt(max){
    if(!Number.isInteger(max)||max<=0) throw new RangeError('max 必须是正整数');
    const arr=new Uint32Array(1),limit=Math.floor(0x100000000/max)*max;
    let value; do{crypto.getRandomValues(arr);value=arr[0];}while(value>=limit);
    return value%max;
  }
  function shuffle(array,rng=secureRandInt){
    const copy=Array.from(array);
    for(let i=copy.length-1;i>0;i--){const j=rng(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];}
    return copy;
  }
  function sampleWithoutReplacement(array,count,rng=secureRandInt){
    if(!Number.isInteger(count)||count<0) throw new RangeError('count 必须是非负整数');
    if(count>array.length) throw new RangeError('候选不足，无法完成无放回抽取');
    return shuffle(array,rng).slice(0,count);
  }

  function validateCoinCount(value){const n=Number(value);if(!Number.isInteger(n))throw new RangeError('次数必须是整数');if(n<1||n>100)throw new RangeError('次数必须在 1 到 100 之间');return n;}
  function cleanCoinLabel(value,fallback){const text=String(value??'').trim();return text||fallback;}
  function flipCoins(count,frontLabel='正面',backLabel='反面',rng=secureRandInt){
    const n=validateCoinCount(count),front=cleanCoinLabel(frontLabel,'正面'),back=cleanCoinLabel(backLabel,'反面');
    const values=Array.from({length:n},()=>rng(2)===0?front:back);
    const frontCount=values.filter(x=>x===front).length,backCount=values.length-frontCount;
    return {values,front,back,frontCount,backCount};
  }

  function validateSides(value){const n=Number(value);if(!Number.isInteger(n))throw new RangeError('面数必须是整数');if(n<2||n>1000000)throw new RangeError('面数必须在 2 到 1000000 之间');return n;}
  function validateDiceCount(value){const n=Number(value);if(!Number.isInteger(n))throw new RangeError('骰子数量必须是整数');if(n<1||n>100)throw new RangeError('骰子数量必须在 1 到 100 之间');return n;}
  function rollDice(sides,count,rng=secureRandInt){
    const s=validateSides(sides),c=validateDiceCount(count),values=Array.from({length:c},()=>1+rng(s));
    return {values,total:values.reduce((a,b)=>a+b,0),min:Math.min(...values),max:Math.max(...values)};
  }

  function toInteger(value,name){const n=Number(value);if(!Number.isInteger(n))throw new RangeError(`${name}必须是整数`);return n;}
  function isPrime(n){if(!Number.isInteger(n)||n<2)return false;if(n===2)return true;if(n%2===0)return false;for(let i=3;i*i<=n;i+=2)if(n%i===0)return false;return true;}
  function buildCandidates(min,max,mode='any',multiple){
    const lo=toInteger(min,'最小值'),hi=toInteger(max,'最大值');
    if(lo>hi)throw new RangeError('最小值不能大于最大值');
    if(hi-lo+1>200000)throw new RangeError('范围太大：最多允许 200000 个整数');
    let predicate;
    switch(mode){
      case'any':predicate=()=>true;break;
      case'odd':predicate=n=>Math.abs(n%2)===1;break;
      case'even':predicate=n=>n%2===0;break;
      case'prime':predicate=isPrime;break;
      case'multiple':{const m=toInteger(multiple,'倍数');if(m===0)throw new RangeError('倍数不能是 0');predicate=n=>n%m===0;break;}
      default:throw new RangeError('未知筛选模式');
    }
    const out=[];for(let n=lo;n<=hi;n++)if(predicate(n))out.push(n);return out;
  }
  function drawNumbers({min,max,count,mode='any',multiple,allowRepeat=false},rng=secureRandInt){
    const c=toInteger(count,'抽取数量');if(c<1||c>100)throw new RangeError('抽取数量必须在 1 到 100 之间');
    const candidates=buildCandidates(min,max,mode,multiple);if(candidates.length===0)throw new RangeError('这个条件下没有合法数字');
    if(!allowRepeat&&c>candidates.length)throw new RangeError(`候选不足：只有 ${candidates.length} 个合法数字，不能无放回抽 ${c} 个`);
    return allowRepeat?Array.from({length:c},()=>candidates[rng(candidates.length)]):sampleWithoutReplacement(candidates,c,rng);
  }

  const ALL_SUITS=Object.freeze(['spades','hearts','clubs','diamonds']);
  const ALL_RANKS=Object.freeze(['A','2','3','4','5','6','7','8','9','10','J','Q','K']);
  const SUIT_META=Object.freeze({spades:Object.freeze(['♠','black']),hearts:Object.freeze(['♥','red']),clubs:Object.freeze(['♣','black']),diamonds:Object.freeze(['♦','red'])});
  function createCardDeck(includeJokers=false){
    const deck=[];
    for(const suit of ALL_SUITS){const [symbol,color]=SUIT_META[suit];for(const rank of ALL_RANKS)deck.push({id:`${suit}-${rank}`,suit,rank,label:`${rank}${symbol}`,symbol,color});}
    if(includeJokers)deck.push({id:'joker-big',suit:'joker',rank:'Joker',label:'大王',symbol:'★',color:'joker'},{id:'joker-small',suit:'joker',rank:'Joker',label:'小王',symbol:'☆',color:'joker'});
    return deck;
  }
  function filterCards(deck,options={}){
    const suits=options.suits||ALL_SUITS,ranks=options.ranks||ALL_RANKS,colors=options.colors||null,faceOnly=!!options.faceOnly;
    return deck.filter(card=>{if(card.suit==='joker')return !!options.includeJokers&&!faceOnly&&!colors;if(!suits.includes(card.suit)||!ranks.includes(card.rank))return false;if(colors&&!colors.includes(card.color))return false;if(faceOnly&&!['J','Q','K'].includes(card.rank))return false;return true;});
  }
  function drawCards(options,rng=secureRandInt){
    const count=Number(options.count);if(!Number.isInteger(count)||count<1)throw new RangeError('抽牌数量必须是正整数');
    const deck=createCardDeck(!!options.includeJokers),candidates=filterCards(deck,{...options,includeJokers:!!options.includeJokers});
    if(count>candidates.length)throw new RangeError(`候选不足：只有 ${candidates.length} 张，不能无放回抽 ${count} 张`);
    return sampleWithoutReplacement(candidates,count,rng);
  }

  return Object.freeze({secureRandInt,shuffle,sampleWithoutReplacement,validateCoinCount,cleanCoinLabel,flipCoins,validateSides,validateDiceCount,rollDice,toInteger,isPrime,buildCandidates,drawNumbers,ALL_SUITS,ALL_RANKS,SUIT_META,createCardDeck,filterCards,drawCards});
});
