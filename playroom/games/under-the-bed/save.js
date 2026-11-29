// 《床底下有什么》存档序列化与载入校验（design spec §14）
// 纯函数层：只做字符串进出与校验，【不】接触 localStorage / DOM / 时钟 / 随机源。
// 读写由 app.js 完成。

const UnderTheBedSave = (function(){
  const D = (typeof UnderTheBedData !== 'undefined') ? UnderTheBedData : require('./data.js');

  const RUN_KEY = 'xingye-playroom-preview:under-the-bed:run:v1';
  const META_KEY = 'xingye-playroom-preview:under-the-bed:meta:v1';
  const RUN_VERSION = 1;
  const META_VERSION = 1;

  // 白名单式序列化：只落 RunState 里真实存在的字段。
  // 派生内容（visibleMask）、ctx / rngFactory、UI 计时器一律不落盘；
  // 将来由 objectId 键控 RNG 可重新推出的掉落内容同样不落（spec §14.2）。
  const PLAYER_KEYS = Object.freeze([
    'x', 'y', 'facing',
    'moveReadyTick', 'digReadyTick', 'attackReadyTick', 'invulnUntilTick',
    'attackCount',
    'hpHalves', 'maxHpHalves',
    'shieldCharges', 'armorFloorMitigationUsed', 'padFloorMitigationUsed',
    'equipment', 'perks',
    'markTargetId', 'markStacks', 'markExpireTick',
    'consumables', 'selectedConsumable'
  ]);

  const BOARD_KEYS = Object.freeze([
    'w', 'h', 'tiles', 'crack', 'discovered', 'ladder', 'hidden', 'retryIndex',
    'exit'   // T11
  ]);

  // 怪物的 notice 状态必须持久化，否则重载会白送一次 500ms 静止窗口
  const ENTITY_KEYS = Object.freeze([
    'id', 'kind', 'x', 'y', 'facing', 'hp',
    'state', 'stateUntilTick',
    'moveReadyTick', 'attackReadyTick',
    'noticeUntilTick', 'seenByPlayer',
    // T9：蜘蛛的巢点与投射物的剩余射程。
    // 巢点不落盘的话，重载后守区规则就失效（蜘蛛会把新位置当成巢）。
    'homeX', 'homeY', 'life', 'ownerId', 'summonReadyTick',
    // T11 鼹鼠王：临时危险区与招式状态必须跨重载保持，不能靠 F5 擦掉前摇/土坑。
    'actionCount', 'burrowTargetX', 'burrowTargetY', 'phaseUntilTick',
    'rockTargets', 'hazards'
  ]);

  const OBJECT_KEYS = Object.freeze(['id', 'kind', 'x', 'y', 'eventType', 'revealed']);
  const STATS_KEYS = Object.freeze(['tilesDug', 'kills', 'damageTaken', 'chestsOpened']);
  const TOP_KEYS = Object.freeze([
    'runSeed', 'status', 'tick', 'floor', 'floorEnteredTick',
    'combatCursor', 'flags',
    'resolved', 'shards'   // T8
  ]);

  function pick(source, keys){
    const out = {};
    for(const key of keys){
      if(source && Object.prototype.hasOwnProperty.call(source, key)) out[key] = source[key];
    }
    return out;
  }

  function serializeRun(state){
    const snapshot = pick(state, TOP_KEYS);
    snapshot.version = RUN_VERSION;
    snapshot.player = pick(state.player, PLAYER_KEYS);
    snapshot.board = pick(state.board, BOARD_KEYS);
    snapshot.objects = (state.objects || []).map(o => pick(o, OBJECT_KEYS));
    snapshot.entities = (state.entities || []).map(e => pick(e, ENTITY_KEYS));
    snapshot.stats = pick(state.stats, STATS_KEYS);
    return JSON.stringify(snapshot);
  }

  function parseRun(raw){
    let data;
    try{ data = JSON.parse(raw); }
    catch(_){ throw new Error('存档读取失败：不是合法 JSON'); }
    if(!data || typeof data !== 'object') throw new Error('存档读取失败：结构不对');
    if(data.version !== RUN_VERSION){
      throw new Error(`存档版本不支持：${data.version}`);
    }
    const state = pick(data, TOP_KEYS);
    state.version = RUN_VERSION;
    state.player = pick(data.player, PLAYER_KEYS);
    state.board = pick(data.board, BOARD_KEYS);
    state.objects = Array.isArray(data.objects) ? data.objects.map(o => pick(o, OBJECT_KEYS)) : [];
    state.entities = Array.isArray(data.entities) ? data.entities.map(e => pick(e, ENTITY_KEYS)) : [];
    state.stats = pick(data.stats, STATS_KEYS);

    const bad = validateRun(state);
    if(bad.length > 0) throw new Error(`存档校验失败：${bad.join(', ')}`);
    return state;
  }

  // ---- spec §14.5 载入断言 A1–A11 ----
  // 阶段字段规则：尚未被引入的未来字段（T8 的 shards / resolved）允许缺失；
  // 一旦存在就按对应规则校验。字段被正式引入后，对应的 A 规则必须同步收紧成「必填」
  // —— T5 的 consumables / selectedConsumable 已经走完这一步（见 A8）。
  // 谁引入字段谁在这里补规则，谁让字段转正谁负责收紧（R2）。
  const FACINGS = Object.freeze(['up', 'down', 'left', 'right']);
  const STATUSES = Object.freeze(['active', 'dead', 'cleared']);

  function isInt(value){ return Number.isInteger(value); }
  function isNonNegInt(value){ return Number.isInteger(value) && value >= 0; }

  function validateRun(state){
    const bad = new Set();
    const add = code => bad.add(code);
    if(!state || typeof state !== 'object') return ['SHAPE'];

    const board = state.board || {};
    const player = state.player || {};
    const w = board.w, h = board.h;
    const tiles = typeof board.tiles === 'string' ? board.tiles : '';

    // A5 先判：后面的坐标校验要靠 tiles
    if(!isInt(w) || !isInt(h) || w !== D.BOARD_W || h !== D.BOARD_H) add('A5');
    if(tiles.length !== D.BOARD_W * D.BOARD_H) add('A5');
    if(!/^[.shH#]*$/.test(tiles)) add('A5');
    if(typeof board.discovered !== 'string' ||
       board.discovered.length !== D.BOARD_W * D.BOARD_H ||
       !/^[01]*$/.test(board.discovered)) add('A5');
    const tilesUsable = !bad.has('A5');
    const at = (x, y) => tiles[y * D.BOARD_W + x];
    const inBounds = (x, y) => isInt(x) && isInt(y) &&
      x >= 0 && y >= 0 && x < D.BOARD_W && y < D.BOARD_H;

    // T11 board.exit：只允许第 10 层出现，且必须落在可通行空地。
    if(board.exit != null){
      if(state.floor !== D.MAX_FLOOR || !inBounds(board.exit.x, board.exit.y)) add('A5');
      else if(tilesUsable && at(board.exit.x, board.exit.y) !== D.TILE_EMPTY) add('A5');
    }

    // A1 · 1 <= floor <= 10
    if(!isInt(state.floor) || state.floor < 1 || state.floor > D.MAX_FLOOR) add('A1');

    // A2 · status 与血量必须自洽（spec §14.5）
    //   active  → hpHalves > 0
    //   dead    → hpHalves <= 0
    //   cleared → hpHalves > 0
    // 「dead 但还有血」和「cleared 但没血」都是不可能状态：前者会让「关 app 逃避死亡」
    // 的存档被接受，后者在 T11 落地通关后同样不该存在。这里只做校验，不含任何 T11 逻辑。
    const hp = player.hpHalves;
    if(!isInt(hp) || hp > D.PLAYER_MAX_HP_HALVES) add('A2');
    if(!STATUSES.includes(state.status)) add('A2');
    else if(!isInt(hp)) add('A2');
    else if(state.status === 'dead'){ if(hp > 0) add('A2'); }
    else if(!(hp > 0)) add('A2');          // active 与 cleared 都必须活着

    // A3 · maxHpHalves 恒为 10（禁止永久数值成长）
    if(player.maxHpHalves !== D.PLAYER_MAX_HP_HALVES) add('A3');

    // A4 · 玩家坐标合法且不在 #
    if(!inBounds(player.x, player.y)) add('A4');
    else if(tilesUsable && at(player.x, player.y) === D.TILE_PERMANENT) add('A4');
    if(!FACINGS.includes(player.facing)) add('A4');

    // A6 · 强化 id 合法、层数 1..3
    const perks = player.perks;
    if(!perks || typeof perks !== 'object') add('A6');
    else{
      for(const [id, level] of Object.entries(perks)){
        if(!D.PERKS || !D.PERKS[id]) add('A6');
        if(!isInt(level) || level < 1 || level > D.PERK_MAX_STACKS) add('A6');
      }
    }

    // A7 · 装备 id 合法。测试 sentinel 绝不能成为合法存档装备。
    const equipment = player.equipment;
    if(!equipment || typeof equipment !== 'object') add('A7');
    else{
      if(!equipment.weapon || !D.WEAPONS[equipment.weapon]) add('A7');
      if(equipment.armor !== null && !D.ARMORS[equipment.armor]) add('A7');
      if(equipment.trinket !== null && !D.TRINKETS[equipment.trinket]) add('A7');
    }

    // A8 · 消耗品（T5 已正式引入，两个字段都必填）
    //   consumables        五个正式 id 必须齐全，计数为 0..9 的整数，不得出现未知 id
    //   selectedConsumable 必须是合法 id；【不】要求当前数量 > 0
    //                      （T5 已批准：玩家可以先选好一个没货的道具等掉落）
    const consumables = player.consumables;
    if(!consumables || typeof consumables !== 'object' || Array.isArray(consumables)){
      add('A8');
    }else{
      for(const id of D.CONSUMABLE_ORDER){
        if(!Object.prototype.hasOwnProperty.call(consumables, id)) add('A8');
      }
      for(const [id, count] of Object.entries(consumables)){
        if(!D.CONSUMABLES[id]) add('A8');
        if(!isNonNegInt(count) || count > D.CONSUMABLE_MAX_EACH) add('A8');
      }
    }
    if(typeof player.selectedConsumable !== 'string' ||
       !D.CONSUMABLES[player.selectedConsumable]) add('A8');

    // A9 · 实体 / 对象坐标合法且不在 #；怪物的 notice 状态必须完整保留
    const seen = new Set();
    for(const entity of (state.entities || [])){
      if(!entity || !entity.id) { add('A9'); continue; }
      if(!D.MONSTERS[entity.kind]) add('A9');
      if(!inBounds(entity.x, entity.y)) add('A9');
      else if(tilesUsable && at(entity.x, entity.y) === D.TILE_PERMANENT) add('A9');
      if(!isInt(entity.hp) || entity.hp <= 0) add('A9');
      if(typeof entity.seenByPlayer !== 'boolean') add('A9');
      if(!isNonNegInt(entity.noticeUntilTick)) add('A9');
      if(!isNonNegInt(entity.stateUntilTick)) add('A9');
      if(!isNonNegInt(entity.moveReadyTick) || !isNonNegInt(entity.attackReadyTick)) add('A9');
      if(entity.summonReadyTick !== undefined && !isNonNegInt(entity.summonReadyTick)) add('A9');
      if(entity.actionCount !== undefined && !isNonNegInt(entity.actionCount)) add('A9');
      if(entity.phaseUntilTick !== undefined && !isNonNegInt(entity.phaseUntilTick)) add('A9');
      if(entity.burrowTargetX !== undefined && !inBounds(entity.burrowTargetX, entity.burrowTargetY)) add('A9');
      if(entity.rockTargets !== undefined){
        if(!Array.isArray(entity.rockTargets) || entity.rockTargets.length > D.MONSTERS['boss-mole-king'].rockMaxCount ||
           entity.rockTargets.some(c => !c || !inBounds(c.x,c.y))) add('A9');
      }
      if(entity.hazards !== undefined){
        if(!Array.isArray(entity.hazards) ||
           entity.hazards.some(h => !h || !inBounds(h.x,h.y) || !isNonNegInt(h.untilTick))) add('A9');
      }
      if(seen.has(entity.id)) add('A9');
      seen.add(entity.id);
    }
    for(const object of (state.objects || [])){
      if(!object || !object.id) { add('A9'); continue; }
      if(!inBounds(object.x, object.y)) add('A9');
      else if(tilesUsable && at(object.x, object.y) === D.TILE_PERMANENT) add('A9');
      // T9 存档里的事件对象 eventType 为 null；T10 可由 event:{objectId} 无损重推。
      // 因此兼容 null，但任何非空未知值仍拒绝。
      if(object.kind === 'event' && object.eventType != null && !D.EVENT_TYPES.includes(object.eventType)) add('A9');
    }

    // A10 · combatCursor / tick / shards / chestsOpened 非负整数
    // A12 · resolved 必须是「objectId → 已结算记录」的普通对象（T8 引入）
    if(!isNonNegInt(state.combatCursor)) add('A10');
    if(!isNonNegInt(player.attackCount)) add('A10');
    if(!isNonNegInt(state.tick)) add('A10');
    if(!isNonNegInt(state.floorEnteredTick)) add('A10');
    // T8 正式引入 shards / resolved / stats.chestsOpened，三者同步转为【必填】。
    // 缺失即拒：否则「删掉 resolved 再重载」就是一条无成本的宝箱刷新路径（spec §5.4）。
    if(!isNonNegInt(state.shards)) add('A10');
    if(!isNonNegInt((state.stats || {}).chestsOpened)) add('A10');
    const resolved = state.resolved;
    if(!resolved || typeof resolved !== 'object' || Array.isArray(resolved)){
      add('A12');
    }else{
      for(const record of Object.values(resolved)){
        // ResolvedRecord 只允许承载「已结算」信息，绝不能藏掷骰结果（spec §14.2）
        if(!record || typeof record !== 'object' || Array.isArray(record)){ add('A12'); continue; }
        if(!isNonNegInt(record.tick)) add('A12');
      }
    }

    // A10（续）· 持久化 flag（spec §4.1）。T7 正式引入 reviveUsed / renewalCounter，
    // 因此两者都转为必填 —— 缺失或被改成非法值就拒绝整份存档，
    // 否则「删掉 reviveUsed 重载」就是一条无成本的替命符刷新路径（spec §14.5 存档利用一栏）。
    // restClaimed 属于 T10 休息点，存在即校验、缺失允许。
    const flags = state.flags;
    if(!flags || typeof flags !== 'object' || Array.isArray(flags)){
      add('A10');
    }else{
      if(typeof flags.reviveUsed !== 'boolean') add('A10');
      if(!isNonNegInt(flags.renewalCounter)) add('A10');
      // T9 正式引入休息点，restClaimed 一并转为必填（R2）：
      // 缺失即拒，否则「删掉这一位再重载」就能把第 5 层的一颗心反复领。
      if(typeof flags.restClaimed !== 'boolean') add('A10');
      // T10：神龛的本层怪物感应要跨重载保持；0 表示当前无效果。
      if(!isNonNegInt(flags.monsterSenseFloor) || flags.monsterSenseFloor > D.MAX_FLOOR) add('A10');
      // T12（R2）：这两个字段都直接换钱，缺了校验就是白送。
      // poolUnlocks 是开局那一刻的解锁快照，决定本局装备池 —— 手改它等于不付碎片就扩池。
      // codexSeen 在结算时并进 MetaState.codex —— 塞进非法 id，写出去的 meta 下次就读不回来，
      // 整份收藏会被当成损坏回退成空。两者都必填，且只接受与 parseMeta 同一套白名单。
      if(!Array.isArray(flags.poolUnlocks) ||
         flags.poolUnlocks.some(id => !D.META_UNLOCKS[id]) ||
         new Set(flags.poolUnlocks).size !== flags.poolUnlocks.length) add('A10');
      const seen = flags.codexSeen;
      if(!seen || typeof seen !== 'object' || Array.isArray(seen)){
        add('A10');
      }else{
        const validSeen = validCodexIds();
        for(const key of ['monsters', 'items', 'events', 'bosses']){
          const list = seen[key];
          if(!Array.isArray(list) || list.some(id => !validSeen[key].has(id)) ||
             new Set(list).size !== list.length){ add('A10'); break; }
        }
      }
    }

    // A11 · 外圈 56 格全 #
    if(tilesUsable){
      for(let i = 0; i < D.BOARD_W; i += 1){
        if(at(i, 0) !== D.TILE_PERMANENT || at(i, D.BOARD_H - 1) !== D.TILE_PERMANENT ||
           at(0, i) !== D.TILE_PERMANENT || at(D.BOARD_W - 1, i) !== D.TILE_PERMANENT){
          add('A11');
          break;
        }
      }
    }

    if(typeof state.runSeed !== 'string' || state.runSeed.length === 0) add('SEED');
    return [...bad].sort();
  }

  // ---- spec §4.4 MetaState ----
  // T4 只建骨架与 serialize/parse。碎片入账、解锁、图鉴、外观的玩法属于 T12。
  function emptyMeta(){
    return {
      version: META_VERSION,
      shards: 0,
      unlocked: [],
      codex: { monsters: [], items: [], events: [], bosses: [] },
      cosmetics: {
        character: 'default', gamepad: 'default', shovel: 'default', decoration: 'default', owned: []
      },
      runsStarted: 0,
      runsCleared: 0,
      bestFloor: 1,
      // 只做本地幂等去重，不参与玩法；避免 meta 已写而 run 写失败时重复结算。
      settledRuns: []
    };
  }

  const META_KEYS = Object.freeze([
    'shards', 'unlocked', 'codex', 'cosmetics', 'runsStarted', 'runsCleared', 'bestFloor', 'settledRuns'
  ]);

  function serializeMeta(meta){
    const snapshot = pick(meta, META_KEYS);
    snapshot.version = META_VERSION;
    return JSON.stringify(snapshot);
  }

  function validCodexIds(){
    return {
      monsters:new Set(['beetle','rat','spider','ghost']),
      items:new Set([
        ...Object.keys(D.CONSUMABLES), ...Object.keys(D.PERKS),
        ...Object.keys(D.WEAPONS), ...Object.keys(D.ARMORS), ...Object.keys(D.TRINKETS)
      ]),
      events:new Set(D.EVENT_TYPES),
      bosses:new Set(D.BOSS_ORDER)
    };
  }

  function cosmeticKey(category,id){ return `${category}:${id}`; }

  function validateMeta(meta){
    const bad=[];
    if(!meta || typeof meta!=='object') return ['M0'];
    if(!isNonNegInt(meta.shards)) bad.push('M1');
    if(!Array.isArray(meta.unlocked) ||
       meta.unlocked.some(id=>!D.META_UNLOCKS[id]) ||
       new Set(meta.unlocked).size!==meta.unlocked.length) bad.push('M2');

    const valid=validCodexIds();
    if(!meta.codex || typeof meta.codex!=='object') bad.push('M3');
    else for(const key of ['monsters','items','events','bosses']){
      const list=meta.codex[key];
      if(!Array.isArray(list) || list.some(id=>!valid[key].has(id)) ||
         new Set(list).size!==list.length) bad.push('M3');
    }

    const c=meta.cosmetics;
    if(!c || typeof c!=='object' || !Array.isArray(c.owned)) bad.push('M4');
    else{
      const validOwned=new Set();
      for(const category of D.COSMETIC_CATEGORIES){
        const table=D.COSMETICS[category];
        for(const id of Object.keys(table)){
          if(id!=='default') validOwned.add(cosmeticKey(category,id));
        }
        if(!table[c[category]]) bad.push('M4');
        if(c[category]!=='default' && !c.owned.includes(cosmeticKey(category,c[category]))) bad.push('M4');
      }
      if(c.owned.some(id=>!validOwned.has(id)) || new Set(c.owned).size!==c.owned.length) bad.push('M4');
    }

    if(!isNonNegInt(meta.runsStarted)||!isNonNegInt(meta.runsCleared)||
       !isInt(meta.bestFloor)||meta.bestFloor<1||meta.bestFloor>D.MAX_FLOOR) bad.push('M5');
    if(!Array.isArray(meta.settledRuns) || meta.settledRuns.some(id=>typeof id!=='string'||!id) ||
       new Set(meta.settledRuns).size!==meta.settledRuns.length) bad.push('M6');
    return [...new Set(bad)];
  }

  function parseMeta(raw){
    let data;
    try{ data = JSON.parse(raw); }
    catch(_){ throw new Error('meta 读取失败：不是合法 JSON'); }
    if(!data || typeof data !== 'object') throw new Error('meta 读取失败：结构不对');
    if(data.version !== META_VERSION) throw new Error('meta 版本不支持');
    const base = emptyMeta();
    const out = { ...base, ...pick(data, META_KEYS), version: META_VERSION };
    // 只收四个已知类别：旧存档里多出来的键既没人读，又会一直往后传，
    // 白白让这份 meta 越滚越大。
    const codex = data.codex || {};
    out.codex = {
      monsters: codex.monsters !== undefined ? codex.monsters : base.codex.monsters,
      items: codex.items !== undefined ? codex.items : base.codex.items,
      events: codex.events !== undefined ? codex.events : base.codex.events,
      bosses: codex.bosses !== undefined ? codex.bosses : base.codex.bosses
    };
    out.cosmetics = { ...base.cosmetics, ...(data.cosmetics || {}) };
    if(!Array.isArray(out.settledRuns)) out.settledRuns=[];
    const bad=validateMeta(out);
    if(bad.length) throw new Error(`meta 校验失败：${bad.join(', ')}`);
    return out;
  }

  function noteRunStarted(meta){
    return { ...meta, runsStarted:(meta.runsStarted||0)+1 };
  }

  function applySettlement(meta,state,settlement){
    if((meta.settledRuns||[]).includes(state.runSeed)) return meta;
    const union=(a,b)=>[...new Set([...(a||[]),...(b||[])])];
    const delta=settlement.codexDelta||{};
    return {
      ...meta,
      shards:(meta.shards||0)+(settlement.carried||0),
      codex:{
        monsters:union(meta.codex.monsters,delta.monsters),
        items:union(meta.codex.items,delta.items),
        events:union(meta.codex.events,delta.events),
        bosses:union(meta.codex.bosses,delta.bosses)
      },
      runsCleared:(meta.runsCleared||0)+(state.status==='cleared'?1:0),
      bestFloor:Math.max(meta.bestFloor||1,state.floor||1),
      settledRuns:[...(meta.settledRuns||[]),state.runSeed]
    };
  }

  function purchaseUnlock(meta,id){
    const spec=D.META_UNLOCKS[id];
    if(!spec) throw new RangeError(`未知解锁: ${id}`);
    if(meta.unlocked.includes(id)) return meta;
    if(meta.shards<spec.cost) return meta;
    return { ...meta, shards:meta.shards-spec.cost, unlocked:[...meta.unlocked,id] };
  }

  function findCosmetic(canonical){
    for(const category of D.COSMETIC_CATEGORIES){
      const prefix=category+':';
      if(!canonical.startsWith(prefix)) continue;
      const id=canonical.slice(prefix.length);
      if(D.COSMETICS[category]&&D.COSMETICS[category][id]) return {category,id,spec:D.COSMETICS[category][id]};
    }
    return null;
  }

  function purchaseCosmetic(meta,canonical){
    const found=findCosmetic(canonical);
    if(!found||found.id==='default') throw new RangeError(`未知外观: ${canonical}`);
    if(meta.cosmetics.owned.includes(canonical)) return meta;
    if(meta.shards<found.spec.cost) return meta;
    return { ...meta, shards:meta.shards-found.spec.cost,
      cosmetics:{...meta.cosmetics,owned:[...meta.cosmetics.owned,canonical]} };
  }

  function selectCosmetic(meta,category,id){
    if(!D.COSMETICS[category]||!D.COSMETICS[category][id]) throw new RangeError('未知外观');
    if(id!=='default'&&!meta.cosmetics.owned.includes(cosmeticKey(category,id))) return meta;
    return { ...meta, cosmetics:{...meta.cosmetics,[category]:id} };
  }

  return Object.freeze({
    RUN_KEY, META_KEY, RUN_VERSION, META_VERSION,
    serializeRun, parseRun, validateRun,
    serializeMeta, parseMeta, emptyMeta, validateMeta,
    noteRunStarted, applySettlement, purchaseUnlock, purchaseCosmetic, selectCosmetic
  });
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = UnderTheBedSave; }
