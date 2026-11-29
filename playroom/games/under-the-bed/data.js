// 《床底下有什么》常量与内容表（design spec §18）
// 纯数据，无逻辑，不接触 DOM / 存储 / 时钟 / 随机源。

const UnderTheBedData = Object.freeze({
  TICK_MS: 50,
  MAX_CATCHUP_TICKS: 6,
  BOARD_W: 15,
  BOARD_H: 15,

  // 地形编码（spec §4.2）
  TILE_EMPTY: '.',
  TILE_SOFT: 's',
  TILE_HARD: 'h',
  TILE_CRACKED: 'H',
  TILE_PERMANENT: '#',

  // 冷却（spec §18）。规则层以 tick 为单位换算，data 里保留毫秒原值。
  MOVE_CD_MS: 170,
  DIG_CD_SOFT_MS: 260,
  DIG_CD_HARD_MS: 320,
  CRACK_DECAY_MS: 3000,

  // 地图生成（spec §6.2）
  MAPGEN_MAX_RETRY: 8,
  PERMANENT_FAIL_LIMIT: 40,
  LADDER_MIN_DISTANCE: 9,

  // 视野（spec §9.5、§18）
  SIGHT_RADIUS: 4.5,
  NOTICE_WINDOW_MS: 500,

  // 战斗（spec §9.1、§9.3、§18）
  PLAYER_MAX_HP_HALVES: 10,
  INVULN_MS: 700,

  // 鬼魂的默认警戒半径（spec §9.3 怪物表）。幽灵灯把它压到 5（§9.4）。
  // 鬼魂实体本身与它的 AI 在 T9 落地；T7 只需要这个可被饰品覆盖的基准值。
  GHOST_ALERT_RADIUS: 7,

  // 武器三级（spec §10.1）。同时只能装备 1 把。
  //   wave* 字段只有星叶刃有：每第 waveEvery 次攻击附带一道叶片波
  WEAPONS: Object.freeze({
    'wood-stick': Object.freeze({ tier: 1, name: '旧木棍', icon: '🥖',
      damage: 2, cdMs: 420, reach: 1 }),
    'iron-sword': Object.freeze({ tier: 2, name: '铁短剑', icon: '🗡️',
      damage: 3, cdMs: 340, reach: 1 }),
    'star-leaf':  Object.freeze({ tier: 3, name: '星叶刃', icon: '🌟',
      damage: 4, cdMs: 300, reach: 2,
      waveEvery: 3, waveDamage: 2, waveRange: 4 })
  }),
  WEAPON_ORDER: Object.freeze(['wood-stick', 'iron-sword', 'star-leaf']),

  // ---- 普通强化（spec §10.3）----
  // R3：全部平衡数值只出现在这里。sim 只读 levels[level-1]，不得内嵌任何数值。
  // levels 是 L1/L2/L3 三档；同名最多叠 3 层。
  PERK_MAX_STACKS: 3,
  PERK_RANGE_ALL: -1,            // 感知类的「整层标出」

  // 各类上限 / 下限（通用上限机制用，见 sim 的 cappedBonus）
  MELEE_REACH_CAP: 2,            // 近战射程封顶 2 格
  ATTACK_CD_FLOOR_MS: 240,
  MOVE_CD_FLOOR_MS: 120,
  HUNTER_MARK_EXPIRE_MS: 2500,
  WHIRL_LEAF_RADIUS: 1,          // 以玩家自身为中心的 3×3
  PEBBLE_SHOT_RANGE: 4,

  PERKS: Object.freeze({
    // 战斗强化 10 个
    fang: Object.freeze({ name: '尖牙', icon: '🦷', kind: 'combat',
      desc: '近战伤害提高', levels: Object.freeze([1, 2, 3]) }),
    'quick-hand': Object.freeze({ name: '快手', icon: '💨', kind: 'combat',
      desc: '攻击间隔缩短', levels: Object.freeze([50, 90, 120]) }),
    // reach = 本强化给的射程加成（射程本身走通用上限机制，封顶 MELEE_REACH_CAP）
    // farDamage = 第 2 格的额外伤害，只由本强化的层数决定，与武器基础射程无关
    'long-haft': Object.freeze({ name: '长柄', icon: '🥢', kind: 'combat',
      desc: '近战够得更远', levels: Object.freeze([
        Object.freeze({ reach: 1, farDamage: 0 }),
        Object.freeze({ reach: 1, farDamage: 1 }),
        Object.freeze({ reach: 1, farDamage: 2 })
      ]) }),
    'whirl-leaf': Object.freeze({ name: '回旋叶', icon: '🍃', kind: 'combat',
      desc: '命中偶尔追加横扫', levels: Object.freeze([0.12, 0.22, 0.30]) }),
    'pebble-shot': Object.freeze({ name: '弹射石', icon: '🪨', kind: 'combat',
      desc: '命中偶尔弹出石子', levels: Object.freeze([0.15, 0.25, 0.33]) }),
    'hard-shell': Object.freeze({ name: '硬壳', icon: '🛡️', kind: 'combat',
      desc: '护盾充能，进新层补满', levels: Object.freeze([1, 2, 3]) }),
    knockback: Object.freeze({ name: '击退', icon: '👊', kind: 'combat',
      desc: '打中普通怪会把它推开', levels: Object.freeze([0.40, 0.70, 1.00]) }),
    'hunter-mark': Object.freeze({ name: '猎手印记', icon: '🎯', kind: 'combat',
      desc: '连续打同一只会越打越痛', levels: Object.freeze([2, 3, 4]) }),
    'small-drain': Object.freeze({ name: '小吸血', icon: '🩸', kind: 'combat',
      desc: '击败怪物偶尔回半心', levels: Object.freeze([0.08, 0.14, 0.20]) }),
    'armor-break': Object.freeze({ name: '破甲', icon: '⛏️', kind: 'combat',
      desc: '对 Boss 额外伤害', levels: Object.freeze([1, 2, 3]) }),

    // 探索强化 5 个
    'light-shoes': Object.freeze({ name: '轻鞋', icon: '🥾', kind: 'explore',
      desc: '走得更跟手', levels: Object.freeze([20, 35, 45]) }),
    'dig-gloves': Object.freeze({ name: '掘土手套', icon: '🧤', kind: 'explore',
      desc: '裂纹不再复原，挖得更快',
      levels: Object.freeze([1, 0.85, 0.75]) }),   // L1 只保留裂纹；L2/L3 是挖掘 cd 系数
    'ladder-powder': Object.freeze({ name: '寻梯粉', icon: '🪜', kind: 'explore',
      desc: '靠近梯子会有提示', levels: Object.freeze([5, 8, -1]) }),
    'treasure-nose': Object.freeze({ name: '藏宝嗅觉', icon: '👃', kind: 'explore',
      desc: '附近有宝箱会有提示', levels: Object.freeze([4, 7, -1]) }),
    'scavenger-luck': Object.freeze({ name: '拾荒运气', icon: '🍀', kind: 'explore',
      desc: '更容易掉开路道具', levels: Object.freeze([0.08, 0.14, 0.20]) })
  }),

  // 五种开路消耗道具（spec §10.2）。shape 只描述形状与锚点，效果在 sim 里统一执行。
  //   anchor: 'front' = 玩家前方 1 格；'self' = 玩家所在格
  CONSUMABLE_MAX_EACH: 9,
  CONSUMABLES: Object.freeze({
    chisel:        Object.freeze({ name: '小凿子', icon: '🔩', shape: 'single', anchor: 'front' }),
    'row-charge':  Object.freeze({ name: '横扫弹', icon: '↔️', shape: 'row',    anchor: 'self'  }),
    'col-charge':  Object.freeze({ name: '直落弹', icon: '↕️', shape: 'column', anchor: 'self'  }),
    'cross-sigil': Object.freeze({ name: '十字符', icon: '✚',  shape: 'cross',  anchor: 'front' }),
    'nine-hammer': Object.freeze({ name: '九格锤', icon: '🔨', shape: 'square3', anchor: 'front' })
  }),
  CONSUMABLE_ORDER: Object.freeze(['chisel', 'row-charge', 'col-charge', 'cross-sigil', 'nine-hammer']),

  // T5 的试玩初值。正式来源（宝箱 / 怪物掉落）在 T8，届时这张表应降为 0 或删掉。
  STARTING_CONSUMABLES: Object.freeze({
    chisel: 3, 'row-charge': 1, 'col-charge': 1, 'cross-sigil': 1, 'nine-hammer': 1
  }),

  // 通用上限机制（spec §10.3「同类上限效果取上限，多余层数转小幅数值」）。
  // 不是给某个组合打的补丁：任何「基础值 + 加成、但有硬上限」的场合都用它，
  // 溢出的部分由调用方决定转成什么（长柄转成第 2 格伤害）。
  cappedBonus(base, bonus, cap){
    const want = base + bonus;
    const value = Math.min(want, cap);
    return { value, overflow: want - value };
  },

  // 预览与实际使用的【唯一】形状来源。纯函数，不修改 state。
  // 视图层必须调用它，不得另写一套算法，否则预览与实际效果迟早会分叉。
  shapeCells(state, itemId){
    const item = UnderTheBedData.CONSUMABLES[itemId];
    if(!item) throw new RangeError(`未知消耗品: ${itemId}`);

    const W = UnderTheBedData.BOARD_W, H = UnderTheBedData.BOARD_H;
    const DELTA = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    const step = DELTA[state.player.facing] || [0, 1];
    const anchor = item.anchor === 'front'
      ? { x: state.player.x + step[0], y: state.player.y + step[1] }
      : { x: state.player.x, y: state.player.y };

    const out = [];
    const push = (x, y) => {
      if(x < 0 || y < 0 || x >= W || y >= H) return;     // 裁掉界外
      out.push({ x, y });
    };

    if(item.shape === 'single'){
      push(anchor.x, anchor.y);
    }else if(item.shape === 'row'){
      // 整横列：玩家所在行的全部内部格，与 facing 无关
      for(let x = 1; x <= W - 2; x += 1) push(x, anchor.y);
    }else if(item.shape === 'column'){
      for(let y = 1; y <= H - 2; y += 1) push(anchor.x, y);
    }else if(item.shape === 'cross'){
      push(anchor.x, anchor.y);
      for(const [dx, dy] of Object.values(DELTA)) push(anchor.x + dx, anchor.y + dy);
    }else if(item.shape === 'square3'){
      for(let dy = -1; dy <= 1; dy += 1){
        for(let dx = -1; dx <= 1; dx += 1) push(anchor.x + dx, anchor.y + dy);
      }
    }
    return out;
  },

  // 护甲三级（spec §9.1 减免表）。条目形状由 T3 定下，T7 填数据：
  //   dr            第一级基础减免值
  //   appliesFrom   incoming >= 该值时第一级才生效（布外套为 2，其余为 1）
  //   floorFirstDr  第二级「每层第一次受伤」额外减免（只有厚探险服有）
  ARMORS: Object.freeze({
    'cloth-coat': Object.freeze({ tier: 1, name: '布外套', icon: '🧥',
      dr: 1, appliesFrom: 2 }),
    'old-suit':   Object.freeze({ tier: 2, name: '旧探险服', icon: '🦺',
      dr: 1, appliesFrom: 1 }),
    'thick-suit': Object.freeze({ tier: 3, name: '厚探险服', icon: '🧣',
      dr: 1, appliesFrom: 1, floorFirstDr: 1 })
  }),
  ARMOR_ORDER: Object.freeze(['cloth-coat', 'old-suit', 'thick-suit']),

  // 饰品 9 件（spec §10.1）。同时只能装备 1 件，效果固定，不做 +1/+2/+3。
  //   floorFirstDr  接入 §9.1 第二级「每层第一次受伤」减免（软垫扣）
  //   senseRadius   在棋盘上常亮标记的半径（怪物铃 / 藏宝针 / 寻路石）
  TRINKETS: Object.freeze({
    // 普通
    'monster-bell': Object.freeze({ rarity: 'common', name: '怪物铃', icon: '🔔',
      desc: '附近的怪物会常亮', senseRadius: 6, senses: 'monsters' }),
    'treasure-pin': Object.freeze({ rarity: 'common', name: '藏宝针', icon: '📍',
      desc: '附近的宝箱会常亮', senseRadius: 6, senses: 'chests' }),
    'soft-pad': Object.freeze({ rarity: 'common', name: '软垫扣', icon: '🧷',
      desc: '每层第一次挨打少掉半颗心', floorFirstDr: 1 }),

    // 稀有
    'path-stone': Object.freeze({ rarity: 'rare', name: '寻路石', icon: '🪨',
      desc: '靠近梯子会发亮', senseRadius: 6, senses: 'ladder' }),
    'scavenger-pendant': Object.freeze({ rarity: 'rare', name: '拾荒坠', icon: '🪬',
      desc: '更容易掉开路道具', dropBonus: 0.15 }),
    'renewal-leaf': Object.freeze({ rarity: 'rare', name: '回春叶', icon: '🌿',
      desc: '每下两层回半颗心', renewalEvery: 2, renewalHeal: 1 }),

    // 珍贵
    'life-charm': Object.freeze({ rarity: 'precious', name: '替命符', icon: '🧿',
      desc: '致死时留下一颗心，随后碎掉', reviveHpHalves: 2, reviveInvulnMs: 1500 }),
    'ghost-lamp': Object.freeze({ rarity: 'precious', name: '幽灵灯', icon: '🏮',
      desc: '鬼魂更早显形', ghostReveal: true, ghostAlertRadius: 5 }),
    'lucky-star': Object.freeze({ rarity: 'precious', name: '幸运星', icon: '⭐',
      desc: '宝箱可能多掉一个强化', chestBonusPerkChance: 0.20 }),

    // T12 横向解锁：与同稀有度既有饰品效果上限相同，只增加随机池花样。
    'echo-bell': Object.freeze({ rarity: 'common', name: '回声铃', icon: '🛎️',
      desc: '附近的怪物会常亮', senseRadius: 6, senses: 'monsters' }),
    'trail-compass': Object.freeze({ rarity: 'rare', name: '叶纹罗盘', icon: '🧭',
      desc: '靠近梯子会发亮', senseRadius: 6, senses: 'ladder' }),
    'moon-lamp': Object.freeze({ rarity: 'precious', name: '月芽灯', icon: '🌙',
      desc: '鬼魂更早显形', ghostReveal: true, ghostAlertRadius: 5 })
  }),
  // 基础池始终完整可通关；T12 解锁饰品不放在这里，由 equipmentWeightsForFloor 的
  // unlocked 参数按“下一局快照”加入。
  TRINKET_ORDER: Object.freeze([
    'monster-bell', 'treasure-pin', 'soft-pad',
    'path-stone', 'scavenger-pendant', 'renewal-leaf',
    'life-charm', 'ghost-lamp', 'lucky-star'
  ]),

  META_UNLOCKS: Object.freeze({
    'trinket-echo-bell': Object.freeze({
      id:'trinket-echo-bell', name:'回声铃入池', cost:12,
      kind:'trinket', itemId:'echo-bell', rarity:'common'
    }),
    'trinket-trail-compass': Object.freeze({
      id:'trinket-trail-compass', name:'叶纹罗盘入池', cost:20,
      kind:'trinket', itemId:'trail-compass', rarity:'rare'
    }),
    'trinket-moon-lamp': Object.freeze({
      id:'trinket-moon-lamp', name:'月芽灯入池', cost:32,
      kind:'trinket', itemId:'moon-lamp', rarity:'precious'
    })
  }),
  META_UNLOCK_ORDER: Object.freeze([
    'trinket-echo-bell','trinket-trail-compass','trinket-moon-lamp'
  ]),

  // 四类纯外观：角色 / 手柄 / 铲子 / 小装饰。只改 CSS token，不进入规则数值。
  COSMETICS: Object.freeze({
    character: Object.freeze({
      default: Object.freeze({ name:'原本的小探险家', cost:0 }),
      moss: Object.freeze({ name:'苔绿探险衣', cost:8 }),
      amber: Object.freeze({ name:'琥珀探险衣', cost:8 })
    }),
    gamepad: Object.freeze({
      default: Object.freeze({ name:'旧木手柄', cost:0 }),
      leaf: Object.freeze({ name:'叶纹手柄', cost:6 }),
      moon: Object.freeze({ name:'月白手柄', cost:6 })
    }),
    shovel: Object.freeze({
      default: Object.freeze({ name:'旧铲子', cost:0 }),
      brass: Object.freeze({ name:'黄铜铲', cost:6 }),
      silver: Object.freeze({ name:'银星铲', cost:6 })
    }),
    decoration: Object.freeze({
      default: Object.freeze({ name:'不挂装饰', cost:0 }),
      star: Object.freeze({ name:'小星星挂件', cost:4 }),
      mushroom: Object.freeze({ name:'小蘑菇挂件', cost:4 })
    })
  }),
  COSMETIC_CATEGORIES: Object.freeze(['character','gamepad','shovel','decoration']),

  // spec §9.3 四种普通怪。四只的定位差异靠「移动 / 前摇 / 警戒 / 行为」拉开，
  // 【不】靠堆血量和伤害 —— 战斗只是调味，不是本体。
  MONSTERS: Object.freeze({
    beetle: Object.freeze({
      name: '甲虫', icon: '🪲',
      hp: 3, damage: 1,
      moveCdMs: 320, attackCdMs: 700, windupMs: 200,
      alertRadius: 4,
      ai: 'chaser'
    }),
    rat: Object.freeze({
      name: '老鼠', icon: '🐭',
      hp: 2, damage: 1,
      moveCdMs: 220, attackCdMs: 650, windupMs: 150,
      alertRadius: 6,
      ai: 'skirmisher',
      fleeAtHp: 1          // hp <= 1 转 flee
    }),
    spider: Object.freeze({
      name: '蜘蛛', icon: '🕷️',
      hp: 3, damage: 1,
      moveCdMs: 400, attackCdMs: 1100, windupMs: 450,
      alertRadius: 5,
      ai: 'turret',
      leashRadius: 3,      // 离巢活动半径
      shotRange: 5         // 直线射程
    }),
    ghost: Object.freeze({
      name: '小鬼魂', icon: '👻',
      hp: 4, damage: 2,
      moveCdMs: 380, attackCdMs: 1000, windupMs: 600,
      alertRadius: 7,      // 幽灵灯把它压到 GHOST_ALERT_RADIUS 的覆盖值
      ai: 'phaser',
      phasesWalls: true    // 可穿 s/h/H，不可穿 #
    }),
    // 蜘蛛的投射物。它是 entity（spec §4.3 kind 枚举里的 projectile），
    // 不是特效：会被墙挡、会被看见、会随存档一起落盘。
    projectile: Object.freeze({
      name: '蛛丝', icon: '·',
      hp: 1, damage: 1,
      moveCdMs: 50, attackCdMs: 0, windupMs: 0,
      alertRadius: 0,
      ai: 'projectile'
    }),

    // T11 · Boss。招式细节由后续 11.3–11.8 接线；这里先让实体 / 存档 / 竞技场
    // 拥有唯一合法 kind，避免继续靠 T9 的 beetle fallback 假装 Boss。
    'boss-beetle-king': Object.freeze({
      name: '甲虫王', icon: '🪲', hp: 52, damage: 2,
      moveCdMs: 300, attackCdMs: 1200, windupMs: 800,
      alertRadius: 99, ai: 'boss-beetle',
      stunMs: 1600, stunDamageBonus: 1,
      summonBelowHp: 26, summonCooldownMs: 12000, summonCount: 2
    }),
    'boss-great-ghost': Object.freeze({
      name: '大鬼魂', icon: '👻', hp: 48, damage: 2,
      moveCdMs: 500, attackCdMs: 1400, windupMs: 1000,
      alertRadius: 99, ai: 'boss-ghost', phasesWalls: true,
      shadowCooldownMs: 10000, shadowMinCount: 1, shadowMaxCount: 2, shadowCap: 3,
      sighDepth: 3
    }),
    'ghost-shadow': Object.freeze({
      name: '幽灵影子', icon: '◌', hp: 1, damage: 1,
      moveCdMs: 650, attackCdMs: 1200, windupMs: 600,
      alertRadius: 99, ai: 'phaser', phasesWalls: true
    }),
    'boss-mole-king': Object.freeze({
      name: '鼹鼠王', icon: '🐾', hp: 50, damage: 2,
      moveCdMs: 420, attackCdMs: 1300, windupMs: 800,
      alertRadius: 99, ai: 'boss-mole',
      burrowMs: 1500, emergeWarningMs: 700,
      rockWindupMs: 900, rockMinCount: 2, rockMaxCount: 3, rockDamage: 1,
      pitLifetimeMs: 5000, pitDamage: 1
    })
  }),

  BOSS_ORDER: Object.freeze(['boss-beetle-king','boss-great-ghost','boss-mole-king']),

  // Boss 层统一使用“空竞技场”：没有 s/h/H、没有普通迷宫、没有梯子。
  // 三套 profile 只定义人物 / Boss / 结算标记位，保留每个 Boss 独立调手感的空间。
  // 外圈 # 是场地边界；内部 13×13 全部为 .。
  BOSS_ARENAS: Object.freeze({
    'boss-beetle-king': Object.freeze({
      spawn: Object.freeze({x:7,y:12}), boss: Object.freeze({x:7,y:3}),
      reward: Object.freeze({x:6,y:7}), exit: Object.freeze({x:8,y:7})
    }),
    'boss-great-ghost': Object.freeze({
      spawn: Object.freeze({x:7,y:12}), boss: Object.freeze({x:4,y:3}),
      reward: Object.freeze({x:6,y:7}), exit: Object.freeze({x:8,y:7})
    }),
    'boss-mole-king': Object.freeze({
      spawn: Object.freeze({x:7,y:12}), boss: Object.freeze({x:10,y:3}),
      reward: Object.freeze({x:6,y:7}), exit: Object.freeze({x:8,y:7})
    })
  }),

  // 生成后的唯一地图来源是 UnderTheBedMapgen.generateFloor。
  // SAFE_TEMPLATE 只在连续 8 次重试仍不满足不变量时兜底（spec §6.2 第 9 步）。
  SAFE_TEMPLATE: Object.freeze({
    spawn: Object.freeze({ x: 7, y: 7 }),
    ladder: Object.freeze({ x: 1, y: 1 }),   // 空地且距出生点挖掘路径 12 >= 9
    rows: Object.freeze([
    '###############',
    '#...ss..h..ss.#',
    '#.ss.#..s.#.s.#',
    '#..h.s..s..h..#',
    '#ss..s.#.ss..s#',
    '#.h..s.s.s..h.#',
    '#.s.s....s.h..#',
    '#.h.s....ss.h.#',
    '#..s.....s..s.#',
    '#.ss.h..#..ss.#',
    '#...s..s..h...#',
    '#.h#.ss..s.#h.#',
    '#..s..h.ss..s.#',
    '#.ss.h..s..hs.#',
    '###############',
    ])
  }),

  // spec §17.2 地形参数（针对内部 169 格）。
  // T2 全部层共用第 1 层一套；分层节奏由 T9 把这张表补全，只改这个函数。
  // spec §17.2 地形参数（针对内部 169 格）。这张表是唯一事实来源：
  // 规则层与 mapgen 都只从 paramsForFloor 读，绝不各自内嵌比例。
  FLOOR_PARAMS_BASE: Object.freeze({ permanent: 0.10, empty: 0.26, soft: 0.60, hard: 0.04 }),
  FLOOR_PARAMS: Object.freeze([
    Object.freeze({ permanent: 0.10, empty: 0.26, soft: 0.60, hard: 0.04 }),   // 1
    Object.freeze({ permanent: 0.10, empty: 0.24, soft: 0.60, hard: 0.06 }),   // 2
    Object.freeze({ permanent: 0.11, empty: 0.22, soft: 0.57, hard: 0.10 }),   // 3
    Object.freeze({ permanent: 0.11, empty: 0.21, soft: 0.54, hard: 0.14 }),   // 4
    Object.freeze({ permanent: 0.09, empty: 0.26, soft: 0.57, hard: 0.08 }),   // 5 刻意回落
    Object.freeze({ permanent: 0.12, empty: 0.20, soft: 0.50, hard: 0.18 }),   // 6
    Object.freeze({ permanent: 0.12, empty: 0.19, soft: 0.48, hard: 0.21 }),   // 7
    Object.freeze({ permanent: 0.13, empty: 0.18, soft: 0.46, hard: 0.23 }),   // 8
    Object.freeze({ permanent: 0.13, empty: 0.17, soft: 0.45, hard: 0.25 }),   // 9
    Object.freeze({ permanent: 0.13, empty: 0.17, soft: 0.45, hard: 0.25 })    // 10 Boss 层，T11 接管
  ]),
  // 每层怪物数量。T3 只投放甲虫、只用第 1 层这一套；
  // spec §17.3 的分层组成（老鼠/蜘蛛/鬼魂）由 T9 补全，同样只改 monstersForFloor。
  MONSTER_MIN_SPAWN_DISTANCE: 4,
  MONSTER_MIN_GAP: 2,
  // spec §17.3 怪物组成。总数恒在 2–5 只（§9.3 硬约束）。
  // 第 10 层是 Boss 层，普通怪由 T11 接管，这里给空表。
  FLOOR_MONSTERS: Object.freeze([
    Object.freeze([{ kind: 'beetle', count: 2 }]),                                       // 1
    Object.freeze([{ kind: 'beetle', count: 3 }]),                                       // 2
    Object.freeze([{ kind: 'beetle', count: 2 }, { kind: 'rat', count: 1 }]),             // 3
    Object.freeze([{ kind: 'beetle', count: 2 }, { kind: 'rat', count: 1 },
                   { kind: 'spider', count: 1 }]),                                        // 4
    Object.freeze([{ kind: 'beetle', count: 1 }, { kind: 'rat', count: 1 }]),             // 5 回落
    Object.freeze([{ kind: 'beetle', count: 1 }, { kind: 'rat', count: 1 },
                   { kind: 'spider', count: 1 }, { kind: 'ghost', count: 1 }]),           // 6
    Object.freeze([{ kind: 'beetle', count: 1 }, { kind: 'rat', count: 1 },
                   { kind: 'spider', count: 1 }, { kind: 'ghost', count: 1 }]),           // 7
    Object.freeze([{ kind: 'rat', count: 2 }, { kind: 'spider', count: 1 },
                   { kind: 'ghost', count: 2 }]),                                         // 8
    Object.freeze([{ kind: 'beetle', count: 1 }, { kind: 'rat', count: 1 },
                   { kind: 'spider', count: 1 }, { kind: 'ghost', count: 2 }]),           // 9
    Object.freeze([])                                                                     // 10
  ]),
  monstersForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.FLOOR_MONSTERS[floor - 1];
  },

  // spec §17.3「事件」一列。事件位置走 layout 流，类型 / 内容走独立 keyed 流。
  EVENT_COUNT: Object.freeze([1, 1, 1, 1, 1, 1, 1, 2, 2, 0]),
  eventsForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.EVENT_COUNT[floor - 1];
  },

  // T10 · 六类随机事件。第 5 层只允许神龛 / 鬼魂商人，形成稳定休息节点。
  EVENT_TYPES: Object.freeze([
    'broken-box', 'shiny-dirt', 'shrine', 'abandoned-pack', 'ghost-merchant', 'odd-hole'
  ]),
  EVENT_TYPES_FLOOR5: Object.freeze(['shrine', 'ghost-merchant']),
  SHRINE_OPTIONS: Object.freeze(['heal', 'consumable', 'monster-sense']),

  // 破箱子 / 闪亮土块的低复杂度奖励。数值集中在 data.js（R3）。
  BROKEN_BOX_REWARD_WEIGHTS: Object.freeze([
    Object.freeze({ value: 'consumable', weight: 65 }),
    Object.freeze({ value: 'shards', weight: 35 })
  ]),
  BROKEN_BOX_SHARDS_MIN: 1,
  BROKEN_BOX_SHARDS_MAX: 3,
  SHINY_DIRT_REWARD_WEIGHTS: Object.freeze([
    Object.freeze({ value: 'perk', weight: 50 }),
    Object.freeze({ value: 'shards', weight: 50 })
  ]),
  SHINY_DIRT_SHARDS_MIN: 3,
  SHINY_DIRT_SHARDS_MAX: 5,

  // 鬼魂商人只做局内取舍，不做长期经济：1–3 件、固定 keyed 库存、无刷新 / 还价。
  MERCHANT_MIN_ITEMS: 1,
  MERCHANT_MAX_ITEMS: 3,
  MERCHANT_KINDS: Object.freeze(['consumable', 'perk', 'trinket']),
  MERCHANT_PRICE_RANGES: Object.freeze({
    consumable: Object.freeze([3, 5]),
    perk: Object.freeze([7, 9]),
    'trinket-common': Object.freeze([9, 11]),
    'trinket-rare': Object.freeze([13, 15]),
    'trinket-precious': Object.freeze([18, 20])
  }),

  // 奇怪洞口安全阈值（spec §12 / §18）。
  HOLE_MIN_MONSTER_DIST: 4,
  HOLE_MIN_TRAVEL_DIST: 6,

  // spec §17.3：第 5 层额外固定放置 1 个休息点（回复 1 颗心，一次）
  REST_FLOOR: 5,
  REST_HEAL_HALVES: 2,

  // spec §17.3「隐藏区概率」一列
  HIDDEN_CHANCE: Object.freeze([0.15, 0.20, 0.25, 0.30, 0.20, 0.35, 0.35, 0.40, 0.40, 0]),
  hiddenChanceForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.HIDDEN_CHANCE[floor - 1];
  },

  // 每局 10 层（spec §1、§14.5 A1）。T2 曾为浏览器压力测试临时放开上限，
  // T4 收口回 1..10：规则层不得产生 floor 11，否则与 save validator 的 A1 冲突。
  // 第 10 层目前仍是普通层，T11 会把它替换成 Boss 竞技场。
  MAX_FLOOR: 10,

  // 每层保底强化数量（spec §17.3）。T6 只用第 1 层这一套，分层由 T9 补。
  PERK_COUNT: Object.freeze([1, 1, 1, 1, 1, 1, 1, 2, 2, 0]),
  perkDropsForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.PERK_COUNT[floor - 1];
  },

  // 每层宝箱数量（spec §17.3「宝箱」一列）。第 10 层是结算宝箱，属于 T11。
  CHEST_COUNT: Object.freeze([1, 1, 1, 2, 1, 2, 2, 2, 2, 0]),
  chestsForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.CHEST_COUNT[floor - 1];
  },

  // 每层出现「装备对象」的概率（spec §17.3「装备对象」一列）。
  // 第 10 层是 Boss 层，不放装备。掷骰走 layout 同源的键控派生，不消耗战斗游标。
  EQUIPMENT_DROP_CHANCE: Object.freeze([0.25, 0.30, 0.35, 0.40, 0.35, 0.50, 0.55, 0.60, 0.65, 0]),
  equipmentDropChanceForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.EQUIPMENT_DROP_CHANCE[floor - 1];
  },

  // ---- spec §11 掉落池 ----
  // 宝箱内容的五个类别。这里只定义【有哪些类别】这个结构；
  // 各层段的权重表是平衡数值，见 8.6 接入的 CHEST_WEIGHTS。
  CHEST_KINDS: Object.freeze(['consumable', 'perk', 'equipment', 'heal', 'shards']),

  // 宝箱内容权重（spec §11.2）。按层段分四张表，band 索引见 chestBandOf。
  CHEST_WEIGHTS: Object.freeze([
    //            consumable  perk  equipment  heal  shards
    Object.freeze({ consumable: 34, perk: 30, equipment: 16, heal: 12, shards: 8 }),  // 1–2
    Object.freeze({ consumable: 28, perk: 30, equipment: 22, heal: 12, shards: 8 }),  // 3–5
    Object.freeze({ consumable: 24, perk: 28, equipment: 28, heal: 12, shards: 8 }),  // 6–7
    Object.freeze({ consumable: 20, perk: 26, equipment: 32, heal: 12, shards: 10 })  // 8–9
  ]),
  chestBandOf(floor){
    if(floor <= 2) return 0;
    if(floor <= 5) return 1;
    if(floor <= 7) return 2;
    return 3;
  },
  chestWeightsForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    const table = UnderTheBedData.CHEST_WEIGHTS[UnderTheBedData.chestBandOf(floor)];
    return UnderTheBedData.CHEST_KINDS.map(value => ({ value, weight: table[value] }));
  },

  // 怪物掉落（spec §11.4）。碎片 1–2 恒掉，其余三项按下列概率。
  //   拾荒运气 / 拾荒坠对消耗品概率是【绝对百分点】相加，不是乘法。
  MONSTER_DROP_CONSUMABLE: 0.18,
  MONSTER_DROP_HALF_HEART: 0.07,
  MONSTER_DROP_FULL_HEART: 0.02,

  // 隐藏区内容（spec §11.1：宝箱 / 高级装备 / 饰品 / 额外消耗品）。
  // 这里只决定「放哪几种对象」，每个对象具体是什么由它自己的 objectId 再派生。
  HIDDEN_CONTENT_MAX: 2,
  HIDDEN_CONTENT_POOL: Object.freeze([
    { value: 'chest',      weight: 40 },
    { value: 'equipment',  weight: 35 },
    { value: 'perk',       weight: 25 }
  ]),

  // ---- 装备池分级投放（spec §11.3）----
  // T7 曾用「3 级 / 珍贵从第 6 层起进池」这条粗分档占位，T8 换成 §11.3 的精确权重表。
  // 表里只给【槽内】的等级 / 稀有度分布；spec 没有规定三个槽之间怎么分，
  // 这里按等权三分处理，单独列成常量以便日后调整（见 T8 报告里的待拍板项）。
  EQUIPMENT_SLOT_WEIGHTS: Object.freeze({ weapon: 1, armor: 1, trinket: 1 }),
  equipmentBandOf(floor){
    if(floor <= 3) return 0;
    if(floor <= 5) return 1;
    if(floor <= 7) return 2;
    return 3;
  },
  EQUIPMENT_TIERS: Object.freeze([
    Object.freeze({ weapon: { 1: 60, 2: 40 }, armor: { 1: 65, 2: 35 },
                    trinket: { common: 85, rare: 15 } }),                          // 1–3
    Object.freeze({ weapon: { 1: 30, 2: 60, 3: 10 }, armor: { 1: 30, 2: 60, 3: 10 },
                    trinket: { common: 60, rare: 38, precious: 2 } }),             // 4–5
    Object.freeze({ weapon: { 2: 60, 3: 40 }, armor: { 2: 60, 3: 40 },
                    trinket: { common: 35, rare: 50, precious: 15 } }),            // 6–7
    Object.freeze({ weapon: { 2: 35, 3: 65 }, armor: { 2: 35, 3: 65 },
                    trinket: { common: 15, rare: 55, precious: 30 } })             // 8–9
  ]),

  // 展开成「id → 权重」。解锁只增加同稀有度 sidegrade 成员，不改变槽位/稀有度总权重。
  equipmentWeightsForFloor(floor, unlocked){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    const band = UnderTheBedData.EQUIPMENT_TIERS[UnderTheBedData.equipmentBandOf(floor)];
    const slotW = UnderTheBedData.EQUIPMENT_SLOT_WEIGHTS;
    const out = [];
    const spread = (ids, keyOf, table, slot) => {
      for(const [key, pct] of Object.entries(table)){
        const members = ids.filter(id => String(keyOf(id)) === key);
        if(members.length === 0) continue;
        for(const id of members) out.push({ value: id, weight: slotW[slot] * pct / members.length });
      }
    };
    spread(UnderTheBedData.WEAPON_ORDER, id => UnderTheBedData.WEAPONS[id].tier, band.weapon, 'weapon');
    spread(UnderTheBedData.ARMOR_ORDER, id => UnderTheBedData.ARMORS[id].tier, band.armor, 'armor');
    const extra = Array.isArray(unlocked) ? unlocked
      .map(id => UnderTheBedData.META_UNLOCKS[id])
      .filter(spec => spec && spec.kind === 'trinket')
      .map(spec => spec.itemId) : [];
    const trinkets = [...UnderTheBedData.TRINKET_ORDER, ...extra.filter(id => !UnderTheBedData.TRINKET_ORDER.includes(id))];
    spread(trinkets, id => UnderTheBedData.TRINKETS[id].rarity, band.trinket, 'trinket');
    return out;
  },

  // 本层真正可能掉出的装备 id。由权重表推导，保证只有一个事实来源。
  equipmentPoolForFloor(floor, unlocked){
    return Object.freeze(UnderTheBedData.equipmentWeightsForFloor(floor, unlocked)
      .filter(e => e.weight > 0).map(e => e.value));
  },

  paramsForFloor(floor){
    if(!Number.isInteger(floor) || floor < 1 || floor > UnderTheBedData.MAX_FLOOR){
      throw new RangeError(`floor 必须是 1..${UnderTheBedData.MAX_FLOOR}`);
    }
    return UnderTheBedData.FLOOR_PARAMS[floor - 1];
  }
});

if (typeof module !== 'undefined' && module.exports) { module.exports = UnderTheBedData; }
