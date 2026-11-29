(function(root,factory){
  const api=factory();
  if(root) root.XingyeTarotCore=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const MAJORS = [
    ['愚人','The Fool'],['魔术师','The Magician'],['女祭司','The High Priestess'],['皇后','The Empress'],
    ['皇帝','The Emperor'],['教皇','The Hierophant'],['恋人','The Lovers'],['战车','The Chariot'],
    ['力量','Strength'],['隐者','The Hermit'],['命运之轮','Wheel of Fortune'],['正义','Justice'],
    ['倒吊人','The Hanged Man'],['死神','Death'],['节制','Temperance'],['恶魔','The Devil'],
    ['高塔','The Tower'],['星星','The Star'],['月亮','The Moon'],['太阳','The Sun'],
    ['审判','Judgement'],['世界','The World']
  ];
  const SUITS = [['权杖','Wands','🔥'],['圣杯','Cups','💧'],['宝剑','Swords','🗡️'],['星币','Pentacles','✦']];
  const RANKS = [
    ['王牌','Ace'],['二','Two'],['三','Three'],['四','Four'],['五','Five'],['六','Six'],['七','Seven'],
    ['八','Eight'],['九','Nine'],['十','Ten'],['侍从','Page'],['骑士','Knight'],['王后','Queen'],['国王','King']
  ];

  function secureRandInt(max){
    if(!Number.isInteger(max)||max<=0) throw new RangeError('max 必须是正整数');
    const arr=new Uint32Array(1);
    const limit=Math.floor(0x100000000/max)*max;
    let value;
    do{crypto.getRandomValues(arr);value=arr[0];}while(value>=limit);
    return value%max;
  }

  function createTarotDeck(){
    const deck=[];
    MAJORS.forEach((x,i)=>deck.push({id:`M${i}`,no:String(i).padStart(2,'0'),name:x[0],eng:x[1],symbol:'☾'}));
    SUITS.forEach((s,si)=>RANKS.forEach((r,ri)=>deck.push({
      id:`S${si}-${ri}`,no:String(22+si*14+ri).padStart(2,'0'),name:s[0]+r[0],eng:`${r[1]} of ${s[1]}`,symbol:s[2]
    })));
    return deck;
  }

  function shuffleTarot(deck,rng=secureRandInt){
    const copy=deck.map(card=>({...card}));
    for(let i=copy.length-1;i>0;i--){
      const j=rng(i+1);
      [copy[i],copy[j]]=[copy[j],copy[i]];
    }
    return copy;
  }

  function drawTarot({deck,count,rng=secureRandInt}){
    if(!Array.isArray(deck)) throw new TypeError('牌组必须是数组');
    const n=Number(count);
    if(![1,3,5].includes(n)) throw new RangeError('只能抽 1 / 3 / 5 张');
    if(deck.length<n) throw new RangeError('剩余牌不足');
    const next=deck.map(card=>({...card}));
    const cards=[];
    for(let i=0;i<n;i++){
      const card=next.pop();
      cards.push({...card,reversed:rng(2)===1});
    }
    return {deck:next,cards};
  }

  return Object.freeze({MAJORS,SUITS,RANKS,secureRandInt,createTarotDeck,shuffleTarot,drawTarot});
});
