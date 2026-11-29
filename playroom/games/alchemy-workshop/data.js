'use strict';

// A0：Object.freeze 只冻外层数组，元素对象仍可写 —— 这正是 v1 的污染口：
// resolveBrew 的 canonical 分支返回的 potion 就是 CANONICAL_RECIPES 里那个对象本身，
// 往它上面挂实例字段会当场改掉全局正典表，并传染给之后每一次炼制、图鉴与 MCP adapter。
// 深冻结之后这类写入会立刻抛错，而不是静默传染。
function deepFreeze(value){
  if(value===null||typeof value!=='object'||Object.isFrozen(value)) return value;
  Object.freeze(value);
  for(const key of Object.getOwnPropertyNames(value)) deepFreeze(value[key]);
  return value;
}

const INGREDIENT_CATEGORIES=deepFreeze([
  {id:'fruit',name:'果实',icon:'🍓'},
  {id:'spice',name:'香料',icon:'🫚'},
  {id:'herb',name:'花草',icon:'🌿'},
  {id:'crystal',name:'矿石与晶体',icon:'💎'},
  {id:'curio',name:'奇物',icon:'🪶'},
  {id:'celestial',name:'星月系',icon:'🌙'}
]);

const INGREDIENTS=deepFreeze([
  {id:'strawberry',name:'草莓',icon:'🍓',categoryId:'fruit',tags:['sweet','red','soft'],affinities:['clingy','warm'],tone:'rose'},
  {id:'blueberry',name:'蓝莓',icon:'🫐',categoryId:'fruit',tags:['sweet','cool','dark'],affinities:['calm','night'],tone:'indigo'},
  {id:'raspberry',name:'覆盆子',icon:'🫐',categoryId:'fruit',tags:['sweet','tart','red'],affinities:['bold','warm'],tone:'berry'},
  {id:'cherry',name:'樱桃',icon:'🍒',categoryId:'fruit',tags:['sweet','red','bright'],affinities:['mischief','warm'],tone:'cherry'},
  {id:'apple',name:'苹果',icon:'🍎',categoryId:'fruit',tags:['fresh','sweet','crisp'],affinities:['home','bright'],tone:'red'},
  {id:'pear',name:'梨',icon:'🍐',categoryId:'fruit',tags:['fresh','soft','juicy'],affinities:['calm','clear'],tone:'pear'},
  {id:'peach',name:'蜜桃',icon:'🍑',categoryId:'fruit',tags:['sweet','soft','fragrant'],affinities:['dream','warm'],tone:'peach'},
  {id:'lemon',name:'柠檬',icon:'🍋',categoryId:'fruit',tags:['tart','bright','fresh'],affinities:['awake','clear'],tone:'lemon'},
  {id:'orange',name:'橙子',icon:'🍊',categoryId:'fruit',tags:['citrus','warm','bright'],affinities:['home','sun'],tone:'orange'},
  {id:'grape',name:'葡萄',icon:'🍇',categoryId:'fruit',tags:['sweet','deep','juicy'],affinities:['memory','night'],tone:'purple'},
  {id:'pomegranate',name:'石榴',icon:'🔴',categoryId:'fruit',tags:['tart','red','rich'],affinities:['luck','bold'],tone:'garnet'},
  {id:'fig',name:'无花果',icon:'🟣',categoryId:'fruit',tags:['sweet','earthy','soft'],affinities:['quiet','old'],tone:'fig'},

  {id:'cinnamon',name:'肉桂',icon:'🟤',categoryId:'spice',tags:['warm','sweet','wood'],affinities:['home','fire'],tone:'cinnamon'},
  {id:'mint',name:'薄荷',icon:'🌱',categoryId:'spice',tags:['cool','fresh','sharp'],affinities:['clear','awake'],tone:'mint'},
  {id:'ginger',name:'生姜',icon:'🫚',categoryId:'spice',tags:['warm','spicy','earthy'],affinities:['awake','fire'],tone:'ginger'},
  {id:'chili',name:'辣椒',icon:'🌶️',categoryId:'spice',tags:['hot','red','sharp'],affinities:['bold','mischief'],tone:'chili'},
  {id:'vanilla-bean',name:'香草荚',icon:'🤎',categoryId:'spice',tags:['sweet','soft','fragrant'],affinities:['comfort','warm'],tone:'cream'},
  {id:'black-pepper',name:'黑胡椒',icon:'⚫',categoryId:'spice',tags:['spicy','dark','dry'],affinities:['bold','wake'],tone:'black'},
  {id:'clove',name:'丁香',icon:'✦',categoryId:'spice',tags:['warm','deep','fragrant'],affinities:['old','guard'],tone:'brown'},
  {id:'star-anise',name:'八角',icon:'✴️',categoryId:'spice',tags:['sweet','warm','star'],affinities:['luck','night'],tone:'umber'},
  {id:'cardamom',name:'豆蔻',icon:'🟢',categoryId:'spice',tags:['fresh','warm','fragrant'],affinities:['bright','travel'],tone:'green'},
  {id:'fennel',name:'小茴香',icon:'🌾',categoryId:'spice',tags:['sweet','green','dry'],affinities:['calm','home'],tone:'sage'},
  {id:'cacao-nib',name:'可可碎',icon:'🍫',categoryId:'spice',tags:['bitter','deep','warm'],affinities:['comfort','night'],tone:'cocoa'},
  {id:'sea-salt',name:'海盐',icon:'🧂',categoryId:'spice',tags:['salty','clear','mineral'],affinities:['clean','sea'],tone:'salt'},

  {id:'rose',name:'玫瑰',icon:'🌹',categoryId:'herb',tags:['floral','red','fragrant'],affinities:['love','memory'],tone:'rose'},
  {id:'jasmine',name:'茉莉',icon:'🌼',categoryId:'herb',tags:['floral','white','fragrant'],affinities:['calm','night'],tone:'ivory'},
  {id:'lavender',name:'薰衣草',icon:'🪻',categoryId:'herb',tags:['floral','soft','purple'],affinities:['sleep','dream'],tone:'lavender'},
  {id:'rosemary',name:'迷迭香',icon:'🌿',categoryId:'herb',tags:['green','sharp','wood'],affinities:['memory','guard'],tone:'rosemary'},
  {id:'sage',name:'鼠尾草',icon:'🌿',categoryId:'herb',tags:['green','dry','soft'],affinities:['clear','old'],tone:'sage'},
  {id:'mugwort',name:'艾草',icon:'🌿',categoryId:'herb',tags:['bitter','green','earthy'],affinities:['guard','quiet'],tone:'mugwort'},
  {id:'chamomile',name:'洋甘菊',icon:'🌼',categoryId:'herb',tags:['floral','soft','warm'],affinities:['sleep','comfort'],tone:'cream'},
  {id:'vine-leaf',name:'藤叶',icon:'🍃',categoryId:'herb',tags:['green','fresh','living'],affinities:['home','clingy'],tone:'vine'},
  {id:'four-leaf-clover',name:'四叶草',icon:'🍀',categoryId:'herb',tags:['green','fresh','lucky'],affinities:['luck','bright'],tone:'clover'},
  {id:'osmanthus',name:'桂花',icon:'🌼',categoryId:'herb',tags:['floral','sweet','gold'],affinities:['home','memory'],tone:'gold'},
  {id:'violet',name:'紫罗兰',icon:'🌸',categoryId:'herb',tags:['floral','purple','soft'],affinities:['dream','quiet'],tone:'violet'},
  {id:'moss',name:'苔藓',icon:'🟩',categoryId:'herb',tags:['green','damp','earthy'],affinities:['old','forest'],tone:'moss'},

  {id:'quartz',name:'水晶',icon:'🔮',categoryId:'crystal',tags:['clear','bright','mineral'],affinities:['truth','clear'],tone:'clear'},
  {id:'moonstone',name:'月长石',icon:'🤍',categoryId:'crystal',tags:['pale','soft','mineral'],affinities:['moon','dream'],tone:'pearl'},
  {id:'obsidian',name:'黑曜石',icon:'⚫',categoryId:'crystal',tags:['dark','glass','sharp'],affinities:['guard','quiet'],tone:'black'},
  {id:'amber',name:'琥珀',icon:'🟠',categoryId:'crystal',tags:['warm','gold','resin'],affinities:['memory','guard'],tone:'amber'},
  {id:'fluorite',name:'萤石',icon:'🟪',categoryId:'crystal',tags:['glow','cool','mineral'],affinities:['dream','clear'],tone:'fluorite'},
  {id:'agate',name:'玛瑙',icon:'🟤',categoryId:'crystal',tags:['banded','warm','mineral'],affinities:['steady','home'],tone:'agate'},
  {id:'garnet',name:'石榴石',icon:'♦️',categoryId:'crystal',tags:['red','deep','mineral'],affinities:['bold','heart'],tone:'garnet'},
  {id:'aquamarine',name:'海蓝宝',icon:'🩵',categoryId:'crystal',tags:['blue','clear','mineral'],affinities:['sea','calm'],tone:'aqua'},
  {id:'citrine',name:'黄水晶',icon:'💛',categoryId:'crystal',tags:['gold','bright','mineral'],affinities:['luck','sun'],tone:'citrine'},
  {id:'amethyst',name:'紫水晶',icon:'💜',categoryId:'crystal',tags:['purple','deep','mineral'],affinities:['dream','quiet'],tone:'amethyst'},
  {id:'pearl',name:'珍珠',icon:'⚪',categoryId:'crystal',tags:['pale','smooth','sea'],affinities:['calm','memory'],tone:'pearl'},
  {id:'salt-crystal',name:'盐晶',icon:'◇',categoryId:'crystal',tags:['clear','salty','mineral'],affinities:['clean','guard'],tone:'salt'},

  {id:'honey',name:'蜂蜜',icon:'🍯',categoryId:'curio',tags:['sweet','gold','sticky'],affinities:['comfort','clingy'],tone:'honey'},
  {id:'dewdrop',name:'露珠',icon:'💧',categoryId:'curio',tags:['clear','fresh','wet'],affinities:['morning','luck'],tone:'dew'},
  {id:'sugar',name:'砂糖',icon:'🧊',categoryId:'curio',tags:['sweet','white','sparkle'],affinities:['mischief','comfort'],tone:'sugar'},
  {id:'feather',name:'羽毛',icon:'🪶',categoryId:'curio',tags:['light','soft','air'],affinities:['travel','dream'],tone:'feather'},
  {id:'ink-drop',name:'墨滴',icon:'🖋️',categoryId:'curio',tags:['dark','fluid','old'],affinities:['memory','secret'],tone:'ink'},
  {id:'wax-tear',name:'蜡泪',icon:'🕯️',categoryId:'curio',tags:['warm','soft','amber'],affinities:['guard','home'],tone:'wax'},
  {id:'shell-powder',name:'贝壳粉',icon:'🐚',categoryId:'curio',tags:['pale','sea','powder'],affinities:['sea','calm'],tone:'shell'},
  {id:'old-paper',name:'旧纸屑',icon:'📜',categoryId:'curio',tags:['dry','old','paper'],affinities:['memory','secret'],tone:'paper'},
  {id:'bell-shard',name:'铃铛碎片',icon:'🔔',categoryId:'curio',tags:['metal','bright','ring'],affinities:['luck','wake'],tone:'brass'},
  {id:'silk-thread',name:'丝线',icon:'🧵',categoryId:'curio',tags:['soft','fine','binding'],affinities:['clingy','memory'],tone:'silk'},
  {id:'spark',name:'火星',icon:'✨',categoryId:'curio',tags:['hot','bright','tiny'],affinities:['fire','bold'],tone:'spark'},
  {id:'snow-water',name:'雪水',icon:'❄️',categoryId:'curio',tags:['cold','clear','soft'],affinities:['calm','winter'],tone:'ice'},

  {id:'moonlight',name:'月光',icon:'🌙',categoryId:'celestial',tags:['cool','pale','night'],affinities:['moon','dream'],tone:'moon'},
  {id:'stardust',name:'星屑',icon:'⭐',categoryId:'celestial',tags:['bright','sparkle','night'],affinities:['luck','memory'],tone:'star'},
  {id:'morning-mist',name:'晨雾',icon:'🌫️',categoryId:'celestial',tags:['soft','cool','morning'],affinities:['awake','clear'],tone:'mist'},
  {id:'night-dew',name:'夜露',icon:'💧',categoryId:'celestial',tags:['cool','wet','night'],affinities:['guard','night'],tone:'night'},
  {id:'firefly-light',name:'流萤',icon:'✨',categoryId:'celestial',tags:['glow','tiny','warm'],affinities:['luck','summer'],tone:'firefly'},
  {id:'sun-glow',name:'日辉',icon:'☀️',categoryId:'celestial',tags:['bright','hot','gold'],affinities:['sun','home'],tone:'sun'},
  {id:'twilight',name:'暮色',icon:'🌆',categoryId:'celestial',tags:['deep','soft','evening'],affinities:['memory','quiet'],tone:'twilight'},
  {id:'cloud-fluff',name:'云絮',icon:'☁️',categoryId:'celestial',tags:['soft','white','air'],affinities:['dream','travel'],tone:'cloud'},
  {id:'aurora',name:'极光',icon:'🌌',categoryId:'celestial',tags:['glow','cool','rainbow'],affinities:['wonder','dream'],tone:'aurora'},
  {id:'comet-dust',name:'彗尾尘',icon:'☄️',categoryId:'celestial',tags:['bright','dry','rare'],affinities:['travel','luck'],tone:'comet'},
  {id:'rain-song',name:'雨声',icon:'🌧️',categoryId:'celestial',tags:['wet','soft','rhythm'],affinities:['calm','sleep'],tone:'rain'},
  {id:'dream-mist',name:'梦雾',icon:'💭',categoryId:'celestial',tags:['soft','pale','strange'],affinities:['dream','secret'],tone:'dream'}
]);

// A0：tone 的含义【不变】—— 它一直是「这只瓶子的默认药液色」，旧 CSS 与 MCP adapter 都依赖它。
// v2 不重新解释旧字段，而是新增两个：
//   defaultLiquidToneId —— tone 的语义别名，读起来不会再被误解成玻璃色
//   glassId             —— 玻璃色调，显式写死，不从 tone 推导
const BASE_BOTTLES=deepFreeze([
  {id:'round-green',name:'圆肚绿玻璃瓶',shape:'round',tone:'green',defaultLiquidToneId:'green',glassId:'glass-clear-green',locked:false},
  {id:'slender-clear',name:'细长透明药水瓶',shape:'slender',tone:'clear',defaultLiquidToneId:'clear',glassId:'glass-clear',locked:false},
  {id:'flask-amber',name:'琥珀烧瓶',shape:'flask',tone:'amber',defaultLiquidToneId:'amber',glassId:'glass-amber',locked:false},
  {id:'drop-blue',name:'水滴蓝瓶',shape:'drop',tone:'blue',defaultLiquidToneId:'blue',glassId:'glass-clear-blue',locked:false},
  {id:'hex-smoke',name:'六角烟灰瓶',shape:'hex',tone:'smoke',defaultLiquidToneId:'smoke',glassId:'glass-smoke',locked:false},
  {id:'chubby-cork',name:'软木塞小胖瓶',shape:'chubby',tone:'cream',defaultLiquidToneId:'cream',glassId:'glass-clear',locked:false},
  {id:'traveler',name:'挂绳旅行瓶',shape:'traveler',tone:'brown',defaultLiquidToneId:'brown',glassId:'glass-brown',locked:false},
  {id:'ivy-night',name:'春藤夜瓶',shape:'round',tone:'ivy',defaultLiquidToneId:'ivy',glassId:'glass-deep-ivy',locked:true},
  {id:'memory-amber',name:'纪念琥珀瓶',shape:'hex',tone:'gold',defaultLiquidToneId:'gold',glassId:'glass-deep-amber',locked:true}
]);

const BASE_DECORATIONS=deepFreeze([
  {id:'cork',name:'软木塞',kind:'seal',icon:'🟤',locked:false},
  {id:'wax-seal',name:'暗红蜡封',kind:'seal',icon:'🔴',locked:false},
  {id:'silver-cap',name:'银色瓶盖',kind:'seal',icon:'⚪',locked:false},
  {id:'glass-stopper',name:'玻璃塞',kind:'seal',icon:'◇',locked:false},
  {id:'cloth-seal',name:'布封',kind:'seal',icon:'◈',locked:false},
  {id:'red-ribbon',name:'红丝带',kind:'tie',icon:'🎀',locked:false},
  {id:'twine',name:'麻绳',kind:'tie',icon:'🪢',locked:false},
  {id:'vine-wrap',name:'藤蔓缠绕',kind:'tie',icon:'🌿',locked:false},
  {id:'star-charm',name:'小星星挂饰',kind:'charm',icon:'⭐',locked:false},
  {id:'moon-charm',name:'小月亮挂饰',kind:'charm',icon:'🌙',locked:false},
  {id:'bell-charm',name:'小铃铛挂饰',kind:'charm',icon:'🔔',locked:false},
  {id:'paper-label',name:'手写纸签',kind:'label',icon:'🏷️',locked:false},
  {id:'silver-leaf-wreath',name:'银叶藤环',kind:'charm',icon:'🍃',locked:true},
  {id:'amber-memory-tag',name:'琥珀纪念牌',kind:'charm',icon:'🟠',locked:true}
]);


// ---- A0 新增：药液色板。默认色与用户染色共用同一张表，保证「保持原样」和「主动染色」
// 走的是同一套色值，不会出现两套色。 ----
const LIQUID_TONES=deepFreeze({
  green:{id:'green',name:'藤绿',top:'#9fc07f',bottom:'#4f6d4e',light:true},
  clear:{id:'clear',name:'清透',top:'#e2f2e8',bottom:'#9dbdb0',light:true},
  amber:{id:'amber',name:'琥珀',top:'#e9bd66',bottom:'#8a5720',light:false},
  blue:{id:'blue',name:'夜蓝',top:'#93c8dd',bottom:'#33637a',light:true},
  smoke:{id:'smoke',name:'烟灰',top:'#9a9c9b',bottom:'#2c2e2d',light:false},
  cream:{id:'cream',name:'奶白',top:'#f3e6cc',bottom:'#bda880',light:true},
  brown:{id:'brown',name:'旧木',top:'#c39a6e',bottom:'#6a4a2c',light:false},
  ivy:{id:'ivy',name:'深藤',top:'#7fa47a',bottom:'#2f4a35',light:false},
  gold:{id:'gold',name:'流金',top:'#f0cd7c',bottom:'#9b6d24',light:false},
  rose:{id:'rose',name:'蔷薇',top:'#e59aa8',bottom:'#8c3f55',light:false},
  violet:{id:'violet',name:'夜堇',top:'#b79ad4',bottom:'#4d3568',light:false},
  mint:{id:'mint',name:'薄荷',top:'#a9e2cd',bottom:'#4b8b78',light:true}
});

// 玻璃色调。alpha 是玻璃层的 fill-opacity 上限所在 —— 深色玻璃也必须让药液看得见。
const GLASS_TONES=deepFreeze({
  'glass-clear':{id:'glass-clear',name:'无色玻璃',tint:'#dbe8df',alpha:0.10},
  'glass-clear-green':{id:'glass-clear-green',name:'浅绿玻璃',tint:'#a8cbab',alpha:0.16},
  'glass-clear-blue':{id:'glass-clear-blue',name:'浅蓝玻璃',tint:'#a3c6d8',alpha:0.16},
  'glass-amber':{id:'glass-amber',name:'琥珀玻璃',tint:'#d5a262',alpha:0.26},
  'glass-smoke':{id:'glass-smoke',name:'烟灰玻璃',tint:'#8d908f',alpha:0.28},
  'glass-brown':{id:'glass-brown',name:'棕玻璃',tint:'#a97c4e',alpha:0.30},
  'glass-deep-ivy':{id:'glass-deep-ivy',name:'深藤玻璃',tint:'#2f5138',alpha:0.42},
  'glass-deep-amber':{id:'glass-deep-amber',name:'深琥珀玻璃',tint:'#7a4f16',alpha:0.42}
});

// 药液染色选项。tintId=null 代表「保持原样」，不在这张表里。
const BASE_TINTS=deepFreeze([
  {id:'tint-rose',name:'蔷薇染',toneId:'rose',locked:false},
  {id:'tint-violet',name:'夜堇染',toneId:'violet',locked:false},
  {id:'tint-mint',name:'薄荷染',toneId:'mint',locked:false},
  {id:'tint-gold',name:'流金染',toneId:'gold',locked:false},
  {id:'tint-smoke',name:'烟灰染',toneId:'smoke',locked:false},
  {id:'tint-clear',name:'褪成清透',toneId:'clear',locked:false}
]);

// 调香。纯表现层：只决定瓶口那一缕香气的形态与颜色，不进任何规则数值。
// scentId=null 代表「无香」，不在这张表里。
const BASE_SCENTS=deepFreeze([
  {id:'scent-herb',name:'草木气',wisp:'leaf',hue:'#9fc07f'},
  {id:'scent-sweet',name:'甜香',wisp:'curl',hue:'#e9bd66'},
  {id:'scent-cool',name:'凉息',wisp:'wave',hue:'#a9e2cd'},
  {id:'scent-night',name:'夜露气',wisp:'star',hue:'#b79ad4'}
]);

// 绳挂手写便签的五种基础样式（A0 只做视觉原型，编辑与持久化在 A3）。
// `text` 是这张挂牌【真实能写字的那块内嵌区域】，不是外接矩形：
//   w/h  内嵌书写区尺寸（叶片按贝塞尔中带最小半宽、星星按五角避开凹角的水平带实测）
//   cy   书写区竖直中心（星星的重心偏下，不是 h/2）
//   size 字号，全部不低于 XingyeBottleSvg.MIN_FONT_SIZE（由 tagCapacity 强制校验，
//        低于下限直接抛错）—— 长句不靠缩字号硬塞
//   lines 最多行数
// 容量算出来放不下的内容，由 A3 装瓶交互提示用户缩短文字或换更大的挂牌，
// 渲染层只负责如实截断并打上 data-tag-overflow 标记。
const BASE_TAG_STYLES=deepFreeze([
  {id:'kraft',name:'牛皮纸签',w:46,h:26,paper:'#cbab7c',edge:'#8d6f45',ink:'#3a2d1c',
    text:{w:37,h:18,cy:13,size:7.6,lines:2}},
  {id:'cream',name:'奶油白签',w:44,h:26,paper:'#f0e7d2',edge:'#c9ab72',ink:'#3d3427',
    text:{w:35,h:18,cy:13,size:7.6,lines:2}},
  {id:'leaf',name:'叶片签',w:48,h:38,paper:'#bcd6a6',edge:'#5f7d51',ink:'#1e3222',
    text:{w:27,h:15,cy:19,size:6.6,lines:2}},
  {id:'star',name:'星星牌',w:50,h:50,paper:'#f7e3a8',edge:'#b98f3c',ink:'#3a2c10',
    text:{w:20,h:15,cy:24,size:6.6,lines:2}},
  {id:'card',name:'圆角小卡',w:48,h:28,paper:'#e8e0cd',edge:'#a89a74',ink:'#3d3427',
    text:{w:39,h:20,cy:14,size:7.6,lines:2}}
]);


const TAG_ANCHORS=deepFreeze(['neck-left','neck-right','body-left','body-right']);

const CANONICAL_RECIPES=deepFreeze([
  {id:'ivy-sleep',priority:10,name:'春藤安睡露',requirements:{lavender:1,'vine-leaf':1,honey:1,moonlight:1},effect:'把脑袋里还在乱跑的小念头一只只按回枕头。',sideEffect:'被摸脑袋时困意会明显加重。',description:'柔软的绿玻璃夜药，晃起来像藤叶沉进月色。',note:'睡不着时别跟夜晚较劲。过来，我替你把灯关小一点。',baseClue:'要一片会缠人的绿意，再借一点真正的夜色。',hints:['需要一种会让人放松的紫色花。','甜味只要一份，月色也只要一份。','薰衣草、藤叶、蜂蜜、月光，各一份。'],canonicalBottleId:'ivy-night',canonicalDecorationIds:['silver-leaf-wreath','cork'],unlocks:[{type:'bottle',id:'ivy-night'},{type:'decoration',id:'silver-leaf-wreath'}]},
  {id:'strawberry-cling',priority:20,name:'草莓贴贴剂',requirements:{strawberry:2,honey:1,moonlight:1},effect:'把“再靠近一点点”变成非常有说服力的主意。',sideEffect:'明明已经贴上了，还会一本正经要求再贴一点。',description:'颜色像刚切开的草莓，瓶壁上总挂着一层甜甜的光。',note:'多放草莓也还是这一瓶。嗯，我知道是谁会手滑多加。',baseClue:'甜味要比月色多一点。别摘花，这次用不上。',hints:['只有三种材料，但最低一共四份。','红色果实要两份，另外两种各一份。','草莓×2、蜂蜜×1、月光×1。'],canonicalBottleId:'chubby-cork',canonicalDecorationIds:['red-ribbon','moon-charm'],unlocks:[]},
  {id:'amber-vigil',priority:30,name:'琥珀守夜液',requirements:{amber:1,rosemary:1,'night-dew':1},effect:'让夜晚变得安静一点，也让等待不那么空。',sideEffect:'会产生“再确认一次门窗”的轻微冲动。',description:'暖金色液体里像封着一粒不肯熄灭的小灯。',note:'我替你守着，不代表你可以不睡。',baseClue:'一块旧日的金色东西，一枝记忆很好的草，再接一滴夜里才有的水。',hints:['三种材料都是一份。','矿石是琥珀，花草闻起来很像守旧的书页。','琥珀、迷迭香、夜露，各一份。'],canonicalBottleId:'flask-amber',canonicalDecorationIds:['wax-seal','paper-label'],unlocks:[]},
  {id:'starleaf-home',priority:40,name:'星叶回家酊',requirements:{'vine-leaf':2,stardust:1,'morning-mist':1},effect:'把“回去吧”这件事变得清楚又笃定。',sideEffect:'看见门灯时会莫名其妙心软。',description:'两片深绿浮在浅雾里，星点沿着瓶肩慢慢往下落。',note:'认得回家的路就行。门留着。',baseClue:'叶子要比天上的东西多，雾只负责把路藏一半。',hints:['四份材料，只有三种。','绿色花草需要两份。','藤叶×2、星屑×1、晨雾×1。'],canonicalBottleId:'traveler',canonicalDecorationIds:['vine-wrap','star-charm'],unlocks:[]},
  {id:'rascal-courage',priority:50,name:'小坏蛋壮胆糖浆',requirements:{strawberry:1,chili:1,honey:1,stardust:1},effect:'让坏主意看起来突然很值得试一次。',sideEffect:'说完狠话很可能自己先笑场。',description:'一锅甜辣气泡，红得相当理直气壮。',note:'喝完敢不敢负责另说，先别把锅烧穿。',baseClue:'一甜一辣，再给它一点黏和一点闪。',hints:['需要四种材料，四类味道都很明显。','果实是红的，香料也红。','草莓、辣椒、蜂蜜、星屑，各一份。'],canonicalBottleId:'round-green',canonicalDecorationIds:['red-ribbon','star-charm'],unlocks:[]},
  {id:'moon-truth',priority:60,name:'月下诚实水',requirements:{blueberry:1,mint:1,quartz:1,moonlight:1},effect:'把绕弯子的话轻轻拽回正题。',sideEffect:'说完真话以后会短暂地想把脸藏起来。',description:'几乎透明，只在边缘泛出一点蓝紫和冷月色。',note:'不是逼你说真话，是让你少绕一点路。',baseClue:'冷的、蓝的、透明的，再借一片月亮。',hints:['四种材料来自四个不同分类。','晶体必须是最透明的那一种。','蓝莓、薄荷、水晶、月光，各一份。'],canonicalBottleId:'slender-clear',canonicalDecorationIds:['silver-cap','moon-charm'],unlocks:[]},
  {id:'thorn-calm',priority:70,name:'棘冠静心滴剂',requirements:{obsidian:1,mugwort:1,'night-dew':1,honey:1},effect:'让竖起来的刺慢慢松一点，不要求立刻变软。',sideEffect:'会更想待在一个熟悉的人旁边。',description:'深色药液底部有一点蜂蜜似的暖光，像刺缝里露出来的灯。',note:'长刺的时候也可以被抱住。',baseClue:'黑色的石头、苦一点的草、夜里的水，最后留一点甜。',hints:['四种材料，各一份。','矿石不是会发亮的那几块。','黑曜石、艾草、夜露、蜂蜜，各一份。'],canonicalBottleId:'hex-smoke',canonicalDecorationIds:['vine-wrap','wax-seal'],unlocks:[]},
  {id:'morning-wake',priority:80,name:'晨雾醒神剂',requirements:{lemon:1,mint:1,ginger:1,'morning-mist':1},effect:'把起床后的脑袋从软绵绵状态拨到可用档。',sideEffect:'第一口会皱脸，第二口开始觉得世界也没那么离谱。',description:'酸亮的浅金色里混着凉雾，闻起来先醒一半。',note:'起床。先别骂世界。',baseClue:'酸、凉、暖三股味道，最后用早晨把它们拢起来。',hints:['有一个果实和两种香料。','果实是黄色的，香料一凉一暖。','柠檬、薄荷、生姜、晨雾，各一份。'],canonicalBottleId:'drop-blue',canonicalDecorationIds:['paper-label','silver-cap'],unlocks:[]},
  {id:'lucky-headstart',priority:90,name:'幸运偷跑药',requirements:{'four-leaf-clover':1,citrine:1,stardust:1,dewdrop:1},effect:'给下一次按下按钮的手指多一点“就试试”的勇气。',sideEffect:'容易把普通巧合解释成今天运气不错。',description:'金绿碎光浮在清透液体里，怎么晃都像差一点要中奖。',note:'不能保证赢，只保证你敢按下去。',baseClue:'好运不只长在叶子上，也会藏在金色石头和星光里。',hints:['四种材料都只要一份。','花草是四叶草，矿石是黄色晶体。','四叶草、黄水晶、星屑、露珠，各一份。'],canonicalBottleId:'drop-blue',canonicalDecorationIds:['bell-charm','star-charm'],unlocks:[]},
  {id:'sweet-dream-jar',priority:100,name:'甜梦收纳液',requirements:{peach:1,lavender:1,moonstone:1,'dream-mist':1},effect:'把刚醒时快散掉的梦暂时收好。',sideEffect:'白天偶尔会突然想起一小段完全没头没尾的梦。',description:'奶雾色液体里漂着一圈极淡的桃粉。',note:'做完的梦先放这里，醒了再说。',baseClue:'软的果香、紫花、月亮的石头，再用真正的梦把盖子合上。',hints:['四种材料，各来自一个分类。','果实不是莓果，晶体名字里有月亮。','蜜桃、薰衣草、月长石、梦雾，各一份。'],canonicalBottleId:'round-green',canonicalDecorationIds:['moon-charm','paper-label'],unlocks:[]},
  {id:'home-lantern',priority:110,name:'归家灯火露',requirements:{orange:1,cinnamon:1,amber:1,'sun-glow':1},effect:'让冷掉的屋子重新有一点“有人在等”的暖意。',sideEffect:'会想顺手把桌上的小灯也打开。',description:'橙金色像傍晚从窗缝里留下来的最后一块光。',note:'屋里有人等的时候，灯就不是普通的灯。',baseClue:'果子、香料、石头和光都要暖色。',hints:['四种材料全部只要一份。','矿石能封住旧时光，香料适合放进热甜饮。','橙子、肉桂、琥珀、日辉，各一份。'],canonicalBottleId:'memory-amber',canonicalDecorationIds:['amber-memory-tag','wax-seal'],unlocks:[{type:'bottle',id:'memory-amber'},{type:'decoration',id:'amber-memory-tag'}]},
  {id:'starleaf-keepsake',priority:120,name:'星叶纪念酿',requirements:{grape:1,rose:1,amber:1,stardust:1,'old-paper':1},effect:'把一个值得记得的日子压成不会轻易褪色的一小片。',sideEffect:'翻旧记录时会比平常多停一会儿。',description:'深紫药液里有金色琥珀光，瓶底压着像纸片一样的暗影。',note:'有些日子值得装进瓶子里。不是为了困住，是为了以后还能回来看看。',baseClue:'像一本纪念册：有果香、有花、有旧东西，还有一小片星光。',hints:['这是第一版唯一需要五种不同材料的正典。','果实会被拿去酿酒，奇物真的来自旧纸。','葡萄、玫瑰、琥珀、星屑、旧纸屑，各一份。'],canonicalBottleId:'memory-amber',canonicalDecorationIds:['amber-memory-tag','star-charm','paper-label'],unlocks:[{type:'bottle',id:'memory-amber'},{type:'decoration',id:'amber-memory-tag'}]}
]);

function ingredientById(id){return INGREDIENTS.find(item=>item.id===id)||null;}
function bottleById(id){return BASE_BOTTLES.find(item=>item.id===id)||null;}
function decorationById(id){return BASE_DECORATIONS.find(item=>item.id===id)||null;}
function tintById(id){return BASE_TINTS.find(item=>item.id===id)||null;}
function scentById(id){return BASE_SCENTS.find(item=>item.id===id)||null;}
function tagStyleById(id){return BASE_TAG_STYLES.find(item=>item.id===id)||null;}
function liquidToneById(id){return LIQUID_TONES[id]||null;}
function glassToneById(id){return GLASS_TONES[id]||null;}
