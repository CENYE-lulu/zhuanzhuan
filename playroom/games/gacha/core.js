(function(root,factory){
  const api=factory();
  if(root) root.XingyeGachaCore=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  const OPEN_DECKS = Object.freeze([
    {id:'eat',name:'今天吃什么',description:'决定不了吃什么的时候就摇一颗。',cards:Object.freeze([
      {id:'eat-hotpot',title:'火锅',note:'锅底先下，剩下的边吃边决定。'},
      {id:'eat-bbq',title:'烧烤',note:'今天适合把选择题交给烤盘。'},
      {id:'eat-fried-rice',title:'炒饭',note:'热乎、直接、不会想太久。'},
      {id:'eat-noodles',title:'汤面',note:'想吃点顺口又安稳的，就它。'},
      {id:'eat-fried-noodles',title:'炒面',note:'锅气派今天胜出。'},
      {id:'eat-rice-set',title:'米饭套餐',note:'认真吃一顿有菜有饭的。'},
      {id:'eat-salad',title:'沙拉 / 轻食',note:'今天让胃口轻松一点。'},
      {id:'eat-dumplings',title:'馄饨 / 饺子',note:'一口一个，不和菜单斗智斗勇。'},
      {id:'eat-new-place',title:'随便点一家没吃过的',note:'把今天留一点给陌生菜单。'},
      {id:'eat-simple-home',title:'自己做一顿简单的',note:'不用复杂，热的、香的、能吃饱就赢。'}
    ])},
    {id:'activity',name:'今天干什么',description:'空闲时抓一个活动。',cards:Object.freeze([
      {id:'activity-walk',title:'出门散步',note:'不规定路线，走到想回家为止。'},
      {id:'activity-movie',title:'看一部电影',note:'挑第一部让你有点好奇的。'},
      {id:'activity-game',title:'打一会儿游戏',note:'今天允许纯娱乐，不附加产出指标。'},
      {id:'activity-write',title:'写一点东西',note:'一小段也算，别等完整灵感。'},
      {id:'activity-tidy',title:'收拾一个小角落',note:'只收一个，不许顺手扩建成大扫除。'},
      {id:'activity-shower',title:'洗个澡换身舒服衣服',note:'刷新一下人类缓存。'},
      {id:'activity-nothing',title:'什么都不做一会儿',note:'这张卡不是偷懒，是正式项目。'},
      {id:'activity-photos',title:'随手拍几张今天的照片',note:'不用好看，只留今天。'}
    ])},
    {id:'date',name:'随机约会',description:'两个人都懒得做计划的时候用。',cards:Object.freeze([
      {id:'date-movie',title:'宅家看片约会',note:'零通勤，靠近一点坐。'},
      {id:'date-night-walk',title:'夜散步',note:'慢慢走，看到什么聊什么。'},
      {id:'date-snacks',title:'小吃巡游',note:'每人挑一样，凑成奇怪套餐。'},
      {id:'date-dessert',title:'一人替另一人选一份甜品',note:'不许提前审菜单。'},
      {id:'date-random-shop',title:'随机找一家店坐坐',note:'第一家顺眼的就进去。'},
      {id:'date-photos',title:'拍一组很随意的合照',note:'不摆大片，专拍笑场。'},
      {id:'date-cook',title:'一起做一顿饭',note:'一个主厨，一个负责捣乱。'},
      {id:'date-new-store',title:'去逛一家平时不会进的店',note:'今天给陌生货架十分钟。'}
    ])},
    {id:'break',name:'摸鱼许可证',description:'明确批准自己休息一会儿。',cards:Object.freeze([
      {id:'break-lie',title:'躺二十分钟',note:'不要求睡着，只要求别干活。'},
      {id:'break-video',title:'刷一会儿喜欢的视频',note:'定个小范围，安心刷。'},
      {id:'break-snack',title:'吃点喜欢的东西',note:'嘴巴今天也有投票权。'},
      {id:'break-shower',title:'洗个热水澡',note:'把脑子里那层灰冲掉一点。'},
      {id:'break-sun',title:'去晒晒太阳',note:'哪怕只晒一小会儿。'},
      {id:'break-music',title:'戴耳机听几首歌',note:'只听，不顺便处理任何事。'},
      {id:'break-nothing',title:'什么也别完成',note:'今天这一小段时间没有 KPI。'},
      {id:'break-delete',title:'把最烦的一件小任务删掉或延后',note:'能不做的，不自动升级成必须做。'}
    ])},
    {id:'reward',name:'今日小奖励',description:'做完事情以后摇一份轻量奖励。',cards:Object.freeze([
      {id:'reward-drink',title:'一杯喜欢的饮料',note:'选真的想喝的，不选“最合理”的。'},
      {id:'reward-dessert',title:'一份小甜品',note:'奖励就别假装正餐。'},
      {id:'reward-free-time',title:'半小时自由时间',note:'这半小时谁也不许征用。'},
      {id:'reward-budget-buy',title:'买一个预算内的小东西',note:'小就好，重点是开心。'},
      {id:'reward-meal',title:'点一顿真正想吃的',note:'今天菜单听你的馋虫。'},
      {id:'reward-episode',title:'看一集想看的东西',note:'不顺手开工作窗口。'},
      {id:'reward-early-off',title:'今天提早收工',note:'做完够用的部分就关门。'},
      {id:'reward-cute',title:'给自己挑一个可爱小玩意',note:'可爱本身就是功能。'}
    ])},

  ]);

  function secureRandInt(max){
    if(!Number.isInteger(max)||max<=0) throw new RangeError('max 必须是正整数');
    const arr=new Uint32Array(1),limit=Math.floor(0x100000000/max)*max;
    let value; do{crypto.getRandomValues(arr);value=arr[0];}while(value>=limit);
    return value%max;
  }
  function drawGacha(deck,rng=secureRandInt){
    if(!deck||!Array.isArray(deck.cards)||deck.cards.length<1) throw new RangeError('卡组至少 1 张卡才能抽取');
    return deck.cards[rng(deck.cards.length)];
  }
  function findOpenDeck(id){ return OPEN_DECKS.find(deck=>deck.id===id)||null; }
  return Object.freeze({OPEN_DECKS,secureRandInt,drawGacha,findOpenDeck});
});
