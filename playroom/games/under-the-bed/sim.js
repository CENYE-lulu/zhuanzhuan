// 《床底下有什么》规则引擎（design spec §3.3 纯度契约、§8.1 step 语义）
// 不得接触 DOM / 存储 / 系统时钟 / 随机源。时间只来自 state.tick。

const Actions = Object.freeze({
  move(dir){ return { type: 'move', dir }; },
  attack(){ return { type: 'attack' }; },
  use(){ return { type: 'use' }; },
  switchItem(itemId = null){ return { type: 'switch_item', itemId }; },
  descend(){ return { type: 'descend' }; },
  equip(objectId){ return { type: 'equip', objectId }; },
  event(objectId, choice){ return { type: 'event', objectId, choice }; }
});

// spec §8.1：ticks 必须是 >= 1 的整数；ticks: 0 非法，不引入零时长动作。
function validateBatch(batch){
  const raw = batch || {};
  const ticks = raw.ticks;
  if(!Number.isInteger(ticks) || ticks < 1){
    throw new RangeError('ticks 必须是 >= 1 的整数');
  }
  const intents = raw.intents === undefined ? [] : raw.intents;
  if(!Array.isArray(intents)){
    throw new TypeError('intents 必须是数组');
  }
  return { intents, ticks };
}

const D = (typeof UnderTheBedData !== 'undefined')
  ? UnderTheBedData
  : require('./data.js');

// plan §2.3：ctx = { rngFactory }，T2 起必填，由 UnderTheBedRng.makeRngFactory(runSeed) 产生。
// 这里做显式校验而不是静默退化 —— 契约不被校验就会悄悄烂掉。
// 注意：T2 的 sim 本身还不消费 rngFactory（地图走 mapgen 的键控派生），
// 但契约从 T2 起生效，T3 的战斗游标流会是第一个使用者。
function requireCtx(ctx){
  if(!ctx || typeof ctx.rngFactory !== 'function'){
    throw new TypeError('ctx.rngFactory 必填（plan §2.3）');
  }
  return ctx;
}

const Mapgen = (typeof UnderTheBedMapgen !== 'undefined')
  ? UnderTheBedMapgen
  : require('./mapgen.js');


// 地图的唯一来源是 Mapgen.generateFloor（内部在重试用尽时回退到 SAFE_TEMPLATE）。
function buildFloor(runSeed, floor){
  const generated = Mapgen.generateFloor({ runSeed, floor });
  return {
    board: {
      w: generated.board.w,
      h: generated.board.h,
      tiles: generated.board.tiles,
      crack: {},
      discovered: '0'.repeat(generated.board.w * generated.board.h),
      ladder: generated.board.ladder ? { ...generated.board.ladder } : null,
      hidden: generated.board.hidden,
      retryIndex: generated.board.retryIndex,
      ...(Object.prototype.hasOwnProperty.call(generated.board,'exit') ? { exit: generated.board.exit } : {})
    },
    spawn: generated.spawn,
    objects: generated.objects,
    entities: generated.entities
  };
}

// spec §9.5：圆形视野 + 墙体遮挡。墙体本身可见，墙后不可见。
// 用对称 Bresenham 视线检查：射线经过的中间格若阻挡视线，则目标不可见。
function blocksSight(tile){
  return tile !== D.TILE_EMPTY;
}

function hasLineOfSight(board, from, to){
  let x0 = from.x, y0 = from.y;
  const x1 = to.x, y1 = to.y;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for(;;){
    if(x0 === x1 && y0 === y1) return true;
    const e2 = 2 * err;
    if(e2 >= dy){ err += dy; x0 += sx; }
    if(e2 <= dx){ err += dx; y0 += sy; }
    // 终点自身即使是墙也算「看得见这堵墙」，只有中间格才遮挡。
    if(x0 === x1 && y0 === y1) return true;
    if(blocksSight(tileAt(board, x0, y0))) return false;
  }
}

// 单格可见判定：半径 + 视线遮挡。visibleMask 与反偷袭 notice 共用它，
// 不存在第二套视野算法，也不需要把上一帧掩码存进 RunState。
function isCellVisible(state, x, y){
  const dx = x - state.player.x;
  const dy = y - state.player.y;
  const radius = D.SIGHT_RADIUS;
  if(dx * dx + dy * dy > radius * radius) return false;
  return hasLineOfSight(state.board, state.player, { x, y });
}

// 把当前视野内的格写进 discovered（只增不减，构成永久记忆态）。
function emptyCodexSeen(){
  return { monsters:[], items:[], events:[], bosses:[] };
}

function withCodex(state, category, id){
  if(!id) return state;
  const flags=state.flags||{};
  const seen=flags.codexSeen||emptyCodexSeen();
  const list=Array.isArray(seen[category])?seen[category]:[];
  if(list.includes(id)) return state;
  return { ...state, flags:{ ...flags, codexSeen:{ ...seen, [category]:[...list,id] } } };
}

function poolUnlocks(state){
  return state.flags && Array.isArray(state.flags.poolUnlocks) ? state.flags.poolUnlocks : [];
}

function revealAround(state){
  const board = state.board;
  const radius = D.SIGHT_RADIUS;
  const chars = board.discovered.split('');
  const events = [];
  const minX = Math.max(0, Math.floor(state.player.x - radius));
  const maxX = Math.min(board.w - 1, Math.ceil(state.player.x + radius));
  const minY = Math.max(0, Math.floor(state.player.y - radius));
  const maxY = Math.min(board.h - 1, Math.ceil(state.player.y + radius));
  let changed = false;

  for(let y = minY; y <= maxY; y += 1){
    for(let x = minX; x <= maxX; x += 1){
      const index = y * board.w + x;
      if(chars[index] === '1') continue;
      const dx = x - state.player.x;
      const dy = y - state.player.y;
      if(dx * dx + dy * dy > radius * radius) continue;
      if(!hasLineOfSight(board, state.player, { x, y })) continue;
      chars[index] = '1';
      changed = true;
      events.push({ type: 'tile:discover', tick: state.tick, x, y });
    }
  }

  let next = state;
  if(changed) next = { ...state, board: { ...board, discovered: chars.join('') } };

  // 梯子第一次进入视野 → 标记已发现并发 ladder:found
  const ladder = next.board.ladder;
  if(ladder && !ladder.discovered && chars[ladder.y * board.w + ladder.x] === '1'){
    next = {
      ...next,
      board: { ...next.board, ladder: { ...ladder, discovered: true } }
    };
    events.push({ type: 'ladder:found', tick: next.tick, x: ladder.x, y: ladder.y });
  }

  // 进入过视野的普通怪 / Boss 记入本局图鉴日志。只记录身份，不记录隐藏位置。
  for(const entity of (next.entities || [])){
    const index=entity.y*board.w+entity.x;
    if(chars[index] !== '1') continue;
    if(D.BOSS_ORDER.includes(entity.kind)) next=withCodex(next,'bosses',entity.kind);
    else if(['beetle','rat','spider','ghost'].includes(entity.kind)) next=withCodex(next,'monsters',entity.kind);
  }

  return { state: next, events };
}

function newRun(options, ctx){
  requireCtx(ctx);
  const runSeed = String((options && options.runSeed) || '');
  const meta = options && options.meta && typeof options.meta === 'object' ? options.meta : null;
  const built = buildFloor(runSeed, 1);
  const state = {
    version: 1,
    runSeed,
    status: 'active',
    tick: 0,
    floor: 1,
    floorEnteredTick: 0,
    player: {
      x: built.spawn.x,
      y: built.spawn.y,
      facing: 'down',
      moveReadyTick: 0,
      digReadyTick: 0,
      attackReadyTick: 0,
      invulnUntilTick: 0,
      attackCount: 0,          // 星叶刃的叶片波按「每第 N 次攻击」计

      hpHalves: D.PLAYER_MAX_HP_HALVES,
      maxHpHalves: D.PLAYER_MAX_HP_HALVES,

      // 以下字段由 T3 引入并被受伤 / 攻击管线真实读取；来源由 T6（强化）与 T7（装备）提供
      shieldCharges: 0,
      armorFloorMitigationUsed: false,
      padFloorMitigationUsed: false,
      equipment: { weapon: 'wood-stick', armor: null, trinket: null },
      perks: {},
      markTargetId: null,
      markStacks: 0,
      markExpireTick: 0,

      // T5：初始给固定数量用于试玩；正式掉落来源在 T8。
      consumables: { ...D.STARTING_CONSUMABLES },
      selectedConsumable: D.CONSUMABLE_ORDER[0]
    },
    board: built.board,
    objects: built.objects,
    entities: built.entities,
    combatCursor: 0,
    // spec §4.1、§14.2：resolved 只记「有没有结算过」，绝不存掷骰结果。
    resolved: {},
    shards: 0,
    // spec §4.1：持久化 flag。monsterSenseFloor=0 表示当前没有神龛的本层怪物感应。
    flags: {
      reviveUsed: false, renewalCounter: 0, restClaimed: false, monsterSenseFloor: 0,
      poolUnlocks: meta && Array.isArray(meta.unlocked) ? [...meta.unlocked] : [],
      codexSeen: {
        monsters: [],
        items: ['wood-stick', ...D.CONSUMABLE_ORDER.filter(id => D.STARTING_CONSUMABLES[id] > 0)],
        events: [],
        bosses: []
      }
    },
    stats: { tilesDug: 0, kills: 0, damageTaken: 0, chestsOpened: 0 }
  };
  return revealAround(state).state;
}

const DIRECTIONS = Object.freeze({
  up:    { dx: 0, dy: -1 },
  down:  { dx: 0, dy: 1 },
  left:  { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 }
});

// ---- spec §9.2：强化层数查询。T3 恒返回 0，T6 提供来源。----
function perkLevel(state, id){
  const perks = state.player.perks;
  return (perks && perks[id]) || 0;
}

// ---- spec §9.1 受伤管线 ----
// incoming → 护甲基础减免（最低 1） → 每层首次减免（可到 0） → 硬壳护盾 → 扣血 → 无敌帧
//
// 两级减免都是「查表 + 读标记位」的泛化实现：T7 只要往 ARMORS / TRINKETS 里
// 填 dr / appliesFrom / floorFirstDr 就能接上，不需要再改这里的结构。
function armorEntry(state){
  const id = state.player.equipment && state.player.equipment.armor;
  if(!id) return null;
  return D.ARMORS[id] || null;
}

function trinketEntry(state){
  const id = state.player.equipment && state.player.equipment.trinket;
  if(!id) return null;
  return D.TRINKETS[id] || null;
}

// 第一级：护甲基础减免，结果最低 1，不得把伤害降到 0
function armorBaseReduction(state, incoming){
  const armor = armorEntry(state);
  if(!armor || !armor.dr) return incoming;
  if(incoming < (armor.appliesFrom || 1)) return incoming;
  return Math.max(1, incoming - armor.dr);
}

// 第二级：每层首次减免，可到 0。两个来源各自独立、可叠加，
// 每个标记位一层只消耗一次 —— 即使本次伤害被减到 0 也算已消耗。
function floorFirstReduction(state, amount){
  let out = amount;
  const player = { ...state.player };
  let changed = false;

  const armor = armorEntry(state);
  if(armor && armor.floorFirstDr && !player.armorFloorMitigationUsed){
    out = Math.max(0, out - armor.floorFirstDr);
    player.armorFloorMitigationUsed = true;
    changed = true;
  }

  const trinket = trinketEntry(state);
  if(trinket && trinket.floorFirstDr && !player.padFloorMitigationUsed){
    out = Math.max(0, out - trinket.floorFirstDr);
    player.padFloorMitigationUsed = true;
    changed = true;
  }

  return { amount: out, player: changed ? player : state.player };
}

function resolveDamage(state, incoming, source){
  const tick = state.tick;
  if(state.status !== 'active') return { state, events: [] };
  // 无敌帧内的伤害判定整体作废：不扣血、不消耗护盾、不消耗每层首次标记位、不发事件。
  if(tick < state.player.invulnUntilTick) return { state, events: [] };

  const raw = Math.max(0, Math.floor(incoming));
  const afterArmor = armorBaseReduction(state, raw);
  const second = floorFirstReduction(state, afterArmor);

  let player = { ...second.player };
  let amount = second.amount;
  let mitigated = amount === 0;

  // 硬壳护盾：两级减免后仍 > 0 且有充能时，完全免除本次伤害
  if(amount > 0 && player.shieldCharges > 0){
    player.shieldCharges -= 1;
    amount = 0;
    mitigated = true;
  }

  // 任何一次「已结算」的伤害判定都给无敌帧 —— 包括被两级减免或护盾吃成 0 的那次。
  // 这样同一次攻击不会被重复结算，也不会出现「0 伤害不给帧 → 下一 tick 再挨一下」。
  player.invulnUntilTick = tick + msToTicks(D.INVULN_MS);
  player.hpHalves = Math.max(0, player.hpHalves - amount);

  // 替命符（spec §10.1）：扣血之后、判定死亡之前接管一次致死伤害。
  // 留下规定半心、清空饰品槽、换成更长的无敌帧，并把 flags.reviveUsed 永久置真
  // —— 这一位随存档持久化，所以重载也不能重新触发（spec §14.5 存档利用一栏）。
  let flags = state.flags;
  const revived = [];
  if(player.hpHalves <= 0 && !(state.flags && state.flags.reviveUsed)){
    const trinketId = state.player.equipment && state.player.equipment.trinket;
    const trinket = trinketEntry(state);
    if(trinket && trinket.reviveHpHalves > 0){
      player.hpHalves = trinket.reviveHpHalves;
      player.equipment = { ...player.equipment, trinket: null };
      player.invulnUntilTick = tick + msToTicks(trinket.reviveInvulnMs);
      flags = { ...(state.flags || {}), reviveUsed: true };
      revived.push({ type: 'trinket:break', tick, trinket: trinketId, hpHalves: player.hpHalves });
    }
  }

  const events = [];
  if(amount > 0){
    events.push({ type: 'player:damage', tick, amount, hpHalves: player.hpHalves, source });
  }else{
    events.push({ type: 'player:mitigated', tick, incoming: raw, source });
  }
  events.push(...revived);

  let next = {
    ...state,
    player,
    flags,
    stats: { ...state.stats, damageTaken: state.stats.damageTaken + amount }
  };

  if(player.hpHalves <= 0){
    next = { ...next, status: 'dead' };
    events.push({ type: 'player:death', tick, floor: next.floor });
  }
  return { state: next, events };
}

function tileAt(board, x, y){
  if(x < 0 || y < 0 || x >= board.w || y >= board.h) return D.TILE_PERMANENT;
  return board.tiles[y * board.w + x];
}

function isDiggable(tile){
  return tile === D.TILE_SOFT || tile === D.TILE_HARD || tile === D.TILE_CRACKED;
}

function moleUnderground(entity){
  return !!entity && entity.kind === 'boss-mole-king' &&
    (entity.state === 'burrowed' || entity.state === 'burrow-warning');
}

function entityAt(state, x, y){
  const list = state.entities;
  if(!Array.isArray(list)) return null;
  // 钻地鼹鼠既看不见、打不到，也不该成为一格“无形墙”。
  return list.find(e => !moleUnderground(e) && e.x === x && e.y === y) || null;
}

function applyMove(state, action, ctx){
  const delta = DIRECTIONS[action.dir];
  if(!delta) throw new RangeError(`未知方向: ${action.dir}`);
  // spec §8.2：任何方向输入都先无条件更新 facing，即使不能前进。
  const player = { ...state.player, facing: action.dir };
  const next = { ...state, player };
  const tx = player.x + delta.dx;
  const ty = player.y + delta.dy;
  const target = tileAt(next.board, tx, ty);

  // 4. 前方有怪物 → 只转向，不移动，不自动攻击
  if(entityAt(next, tx, ty)){
    return { state: next, events: [{ type: 'blocked', tick: next.tick, reason: 'entity', x: tx, y: ty }] };
  }
  // 1. 前方空地 → 转向并移动（受移动冷却限制），落地后结算拾取
  if(target === D.TILE_EMPTY){
    if(next.tick < player.moveReadyTick) return { state: next, events: [] };
    const moved = moveInto(next, tx, ty);
    const picked = pickUpAt(moved.state, ctx, tx, ty);
    return { state: picked.state, events: [...moved.events, ...picked.events] };
  }
  // 2. 前方可挖墙 → 转向并自动挖
  if(isDiggable(target)){
    return digInto(next, ctx, tx, ty, target);
  }
  // 3. 前方永久障碍 → 只转向，不移动，不消耗冷却
  return { state: next, events: [{ type: 'blocked', tick: next.tick, reason: 'permanent', x: tx, y: ty }] };
}

// 踩到强化物 → 立即生效（spec §10.3「捡到立即生效」）。
// 具体是哪一个强化由 objectId 键控派生（spec §5.2 的 perk:{objectId}），
// 因此不落盘、反复重进也恒定。
function pickUpAt(state, ctx, x, y){
  const here = (state.objects || []).filter(o => o.x === x && o.y === y);

  const equipDrop = here.find(o => o.kind === 'equipment');
  if(equipDrop){
    // 装备不是捡到就穿：踩上去只抛出一张「换 / 不换」对比卡，掉落物留在原地。
    // 真正换装要玩家确认（equip 动作），所以这里【不】改 state。
    const itemId = offeredEquipment(ctx, equipDrop.id, state.floor, poolUnlocks(state));
    return {
      state,
      events: [{ type: 'equip:offer', tick: state.tick, objectId: equipDrop.id,
                 itemId, slot: slotOf(itemId), current: state.player.equipment[slotOf(itemId)] }]
    };
  }

  // spec §17.3 第 5 层休息点。沿用「踩到对象触发」的既有交互模型 ——
  // 不新增冻结 Action 类型，也【不】把 use() 重载成休息（§8.4 交互语义不变）。
  const rest = here.find(o => o.kind === 'rest');
  if(rest && !(state.flags && state.flags.restClaimed)){
    const before = state.player.hpHalves;
    const hpHalves = Math.min(state.player.maxHpHalves, before + D.REST_HEAL_HALVES);
    return {
      state: { ...state,
               player: { ...state.player, hpHalves },
               flags: { ...(state.flags || {}), restClaimed: true } },
      events: [{ type: 'rest:claim', tick: state.tick, objectId: rest.id },
               { type: 'heal', tick: state.tick, amount: hpHalves - before,
                 hpHalves, source: rest.id }]
    };
  }

  const event = here.find(o => o.kind === 'event');
  if(event) return enterEvent(state, ctx, event);

  const chest = here.find(o => o.kind === 'chest');
  if(chest) return openChest(state, ctx, chest);

  const drop = here.find(o => o.kind === 'perk');
  if(!drop) return { state, events: [] };

  const without = { ...state, objects: state.objects.filter(o => o.id !== drop.id) };
  return grantPerk(without, rollPerk(ctx.rngFactory, drop.id), ctx);
}

// ---- spec §5.4 已结算记录 ----
// 宝箱开过就写 resolved[objectId]，箱子本身留在地上（视图层画成开着的）。
// 「内容现场由 id 推导 + 只落已结算标记」这一对组合，才是防 save-scum 的完整闭环：
// 重载既拿不回未结算状态，也换不出第二种内容。
function isResolved(state, objectId){
  return !!(state.resolved && state.resolved[objectId]);
}

function markResolved(state, objectId){
  return { ...state, resolved: { ...(state.resolved || {}), [objectId]: { tick: state.tick } } };
}

// spec §11.3：已持有同级或更高级装备时，掉到同级 / 更低级要改成一个随机开路消耗品。
// 「不要让玩家捡到纯废物」是已批准的体验规则，所以判定发生在【发给玩家之前】。
//   武器 / 护甲按 tier 比；饰品按 common < rare < precious 的稀有度序比。
// 注意这里用的仍是【同一条键控流】：替换结果照样可复现，重载换不出第二种东西。
const RARITY_RANK = Object.freeze({ common: 1, rare: 2, precious: 3 });

function equipmentRank(itemId){
  if(D.WEAPONS[itemId]) return D.WEAPONS[itemId].tier;
  if(D.ARMORS[itemId]) return D.ARMORS[itemId].tier;
  if(D.TRINKETS[itemId]) return RARITY_RANK[D.TRINKETS[itemId].rarity];
  return 0;
}

function substituteWaste(state, loot, rng){
  if(!loot || loot.kind !== 'equipment') return loot;
  const slot = slotOf(loot.itemId);
  if(!slot) return loot;
  const current = state.player.equipment[slot];
  if(!current) return loot;                                   // 空槽：任何装备都是升级
  if(equipmentRank(loot.itemId) > equipmentRank(current)) return loot;
  return { kind: 'consumable', itemId: pickFrom(rng, D.CONSUMABLE_ORDER), amount: 1 };
}

function openChest(state, ctx, chest){
  if(isResolved(state, chest.id)){
    // 已开过的箱子不再产出任何东西。唯一的例外是「开出装备但玩家还没决定换不换」：
    // 再踩上来重新弹一次对比卡，让人可以回头再想想。这不会被刷 ——
    // 一旦换上，pendingEquipOf 就查不出装备了（见那里的说明）。
    const pending = pendingEquipOf(state, ctx, chest.id);
    if(!pending) return { state, events: [] };
    return { state,
             events: [{ type: 'equip:offer', tick: state.tick, objectId: chest.id,
                        itemId: pending.itemId, slot: slotOf(pending.itemId),
                        current: state.player.equipment[slotOf(pending.itemId)] }] };
  }

  // 同一条 chest:{objectId} 流：先掷内容，再用它掷「废物替换」的替代品。
  const rng = ctx.rngFactory('chest', chest.id);
  const loot = substituteWaste(state, chestLoot(rng, state.floor, poolUnlocks(state)), rng);

  let next = markResolved(state, chest.id);
  next = { ...next, stats: { ...next.stats, chestsOpened: next.stats.chestsOpened + 1 } };

  const events = [{ type: 'chest:open', tick: state.tick, objectId: chest.id, floor: state.floor }];
  const granted = grantLoot(next, ctx, loot, chest.id);
  next = granted.state;
  events.push(...granted.events);

  // 幸运星（spec §11.2、§5.3）：开箱后额外 20% 掉 1 个强化。
  // 这一次判定【不】与对象绑定 —— 它是即时 proc，按 spec §5.3 走 combatCursor。
  // 因此它不受「同一个箱子永远同一样东西」的约束，也不该受：
  // 它本来就不是箱子的内容，而是饰品在开箱这一刻触发的效果。
  const bonusChance = chestBonusPerkChance(next);
  if(bonusChance > 0){
    const gate = combatRoll(next, ctx, `lucky-star:${chest.id}`);
    next = { ...next, combatCursor: gate.cursor };
    if(gate.value < bonusChance){
      const pickRoll = combatRoll(next, ctx, `lucky-star-perk:${chest.id}`);
      next = { ...next, combatCursor: pickRoll.cursor };
      const ids = Object.keys(D.PERKS);
      const perkId = ids[Math.floor(pickRoll.value * ids.length) % ids.length];
      const extra = grantLoot(next, ctx, { kind: 'perk', perkId }, `${chest.id}:lucky-star`);
      next = extra.state;
      events.push(...extra.events);
    }
  }

  return { state: next, events };
}

// 把一份掉落真正发给玩家。宝箱 / 隐藏区 / 怪物掉落共用这一条通道。
function grantLoot(state, ctx, loot, sourceId){
  const drop = { type: 'loot:drop', tick: state.tick, source: sourceId, kind: loot.kind };

  if(loot.kind === 'consumable'){
    const got = grantConsumable(state, loot.itemId, loot.amount);
    return { state: got.state,
             events: [{ ...drop, itemId: loot.itemId, amount: loot.amount },
                      { type: 'item:grant', tick: state.tick, itemId: loot.itemId,
                        amount: loot.amount, overflow: got.overflow }] };
  }

  if(loot.kind === 'perk'){
    const got = grantPerk(state, loot.perkId, ctx);
    return { state: got.state, events: [{ ...drop, perkId: loot.perkId }, ...got.events] };
  }

  if(loot.kind === 'equipment'){
    state = withCodex(state, 'items', loot.itemId);
    // spec §10.1：换装是玩家的 build 取舍，【不】自动强制换上。
    // 稀有度 / 等级更高不等于玩家一定想换 —— 饰品尤其如此（怪物铃换成替命符，
    // 可能正好毁掉一套「看得见怪」的玩法）。所以这里只抛出 T7 已有的「换 / 不换」
    // 对比卡，真正换装要等玩家确认（equip 动作 → equip:change），不新增事件词汇。
    // 注意：能走到这里的一定已经高于当前 rank，同级 / 更低级在掷骰阶段
    // 就被 substituteWaste 换成消耗品了（spec §11.3）。
    const slot = slotOf(loot.itemId);
    return { state,
             events: [{ ...drop, itemId: loot.itemId },
                      { type: 'equip:offer', tick: state.tick, objectId: sourceId,
                        itemId: loot.itemId, slot, current: state.player.equipment[slot] }] };
  }

  if(loot.kind === 'heal'){
    const before = state.player.hpHalves;
    const hpHalves = Math.min(state.player.maxHpHalves, before + loot.halves);
    return { state: { ...state, player: { ...state.player, hpHalves } },
             events: [{ ...drop, halves: loot.halves },
                      { type: 'heal', tick: state.tick, amount: hpHalves - before,
                        hpHalves, source: sourceId }] };
  }

  return { state: { ...state, shards: (state.shards || 0) + loot.amount },
           events: [{ ...drop, amount: loot.amount }] };
}

// spec §5.2：装备掉落物是哪一件由 equip:{objectId} 键控派生 ——
// 不依赖调用顺序、不消耗战斗游标，因此反复退出重进永远是同一件，也不需要落盘。
// 运行时查询：这个装备掉落物现在提供哪一件。
// 【必须】原样复用 rollEquipment —— 装备 roll 只允许有一份实现。
// 曾经这里是对 equipmentPoolForFloor() 的均匀抽样，那只回答了「谁在池里」，
// 把 §11.3 的精确权重整张丢掉了（I/II/III 与三档稀有度全被拉平）。
function offeredEquipment(ctx, objectId, floor, unlocked){
  return rollEquipment(ctx.rngFactory, objectId, floor, unlocked);
}

function moveInto(state, tx, ty){
  const player = {
    ...state.player,
    x: tx,
    y: ty,
    moveReadyTick: state.tick + msToTicks(moveCooldownMs(state))
  };
  return {
    state: { ...state, player },
    events: [{ type: 'move', tick: state.tick, x: tx, y: ty, facing: player.facing }]
  };
}

function setTile(board, x, y, tile){
  const index = y * board.w + x;
  return board.tiles.slice(0, index) + tile + board.tiles.slice(index + 1);
}

function msToTicks(ms){
  return Math.ceil(ms / D.TICK_MS);
}

function digInto(state, ctx, tx, ty, target){
  // 挖掘冷却未就绪：只保留已更新的 facing，不做任何事。
  if(state.tick < state.player.digReadyTick) return { state, events: [] };

  const cdMs = digCooldownMs(state, target);
  const player = { ...state.player, digReadyTick: state.tick + msToTicks(cdMs) };
  const key = `${tx},${ty}`;
  const crack = { ...state.board.crack };

  // 硬土第一次挖 → 裂纹；松土或已裂硬土 → 破坏。
  if(target === D.TILE_HARD){
    crack[key] = state.tick;
    const board = { ...state.board, tiles: setTile(state.board, tx, ty, D.TILE_CRACKED), crack };
    return {
      state: { ...state, player, board },
      events: [{ type: 'dig:hit', tick: state.tick, x: tx, y: ty, tile: D.TILE_CRACKED }]
    };
  }

  delete crack[key];
  const board = { ...state.board, tiles: setTile(state.board, tx, ty, D.TILE_EMPTY), crack };
  const stats = { ...state.stats, tilesDug: state.stats.tilesDug + 1 };
  const base = { ...state, player, board, stats };
  const shiny = resolveShinyAt(base, ctx, tx, ty);
  return {
    state: shiny.state,
    events: [{ type: 'dig:break', tick: state.tick, x: tx, y: ty, from: target }, ...shiny.events]
  };
}

// spec §8.5 / §13.4：同一个 descend 动作承担两种上下文。
// 1–9 层：站在梯子格 → 下一层；10 层：Boss 死后站在回家出口 → cleared。
function canDescend(state){
  if(state.status !== 'active') return false;
  if(state.floor === D.MAX_FLOOR){
    const exit = state.board.exit;
    return !!exit && state.player.x === exit.x && state.player.y === exit.y;
  }
  const ladder = state.board.ladder;
  if(!ladder) return false;
  return state.player.x === ladder.x && state.player.y === ladder.y;
}

function applyDescend(state, ctx){
  if(!canDescend(state)) return { state, events: [] };

  if(state.floor === D.MAX_FLOOR){
    return {
      state: { ...state, status: 'cleared' },
      events: [{ type:'run:cleared', tick:state.tick, floor:state.floor }]
    };
  }

  const floor = state.floor + 1;
  const built = buildFloor(state.runSeed, floor);

  // 回春叶（spec §10.4）：每次成功 descend 计 1，到 renewalEvery 时回血并归零。
  // 计数器是持久化 flag，卸下饰品时既不清零也不再累加（下面的分支根本不会进）。
  const trinket = trinketEntry(state);
  let flags = state.flags || {};
  let heal = 0;
  if(trinket && trinket.renewalEvery > 0){
    const counted = (flags.renewalCounter || 0) + 1;
    if(counted >= trinket.renewalEvery){
      heal = trinket.renewalHeal;
      flags = { ...flags, renewalCounter: 0 };
    }else{
      flags = { ...flags, renewalCounter: counted };
    }
  }
  const healedHp = Math.min(state.player.maxHpHalves, state.player.hpHalves + heal);

  const moved = {
    ...state,
    floor,
    floorEnteredTick: state.tick,
    flags,
    player: {
      ...state.player,
      hpHalves: healedHp,
      x: built.spawn.x,
      y: built.spawn.y,
      facing: 'down',
      moveReadyTick: state.tick,
      digReadyTick: state.tick,

      // spec §9.1：进入新层时两个「每层第一次」标记位重置，硬壳护盾同时补满。
      armorFloorMitigationUsed: false,
      padFloorMitigationUsed: false,
      shieldCharges: perkLevel(state, 'hard-shell'),

      // 换层后旧怪已不存在，猎手印记的连击目标随之失效。
      markTargetId: null,
      markStacks: 0,
      markExpireTick: 0
    },
    board: built.board,
    objects: built.objects,
    entities: built.entities
  };
  const revealed = revealAround(moved);
  const healEvents = healedHp > state.player.hpHalves
    ? [{ type: 'heal', tick: state.tick, amount: healedHp - state.player.hpHalves,
         hpHalves: healedHp, source: 'renewal-leaf' }]
    : [];
  return {
    state: revealed.state,
    events: [
      { type: 'descend', tick: state.tick, from: state.floor, to: floor },
      { type: 'floor:enter', tick: state.tick, floor },
      ...healEvents,
      ...revealed.events
    ]
  };
}

// ---- 强化派生值（spec §10.3）----
// 所有平衡数值都从 D.PERKS[id].levels 读，这里只负责组合规则（R3）。
function perkValue(state, id){
  const level = perkLevel(state, id);
  if(level <= 0) return 0;
  return D.PERKS[id].levels[level - 1];
}

function attackCooldownMs(state){
  const weapon = D.WEAPONS[state.player.equipment.weapon];
  const base = weapon ? weapon.cdMs : 420;
  return Math.max(D.ATTACK_CD_FLOOR_MS, base - perkValue(state, 'quick-hand'));
}

function moveCooldownMs(state){
  return Math.max(D.MOVE_CD_FLOOR_MS, D.MOVE_CD_MS - perkValue(state, 'light-shoes'));
}

function digCooldownMs(state, tile){
  const base = tile === D.TILE_SOFT ? D.DIG_CD_SOFT_MS : D.DIG_CD_HARD_MS;
  const level = perkLevel(state, 'dig-gloves');
  // 掘土手套 L1 只保留裂纹；L2/L3 的 levels 值是挖掘 cd 系数
  const scale = level > 0 ? D.PERKS['dig-gloves'].levels[level - 1] : 1;
  return Math.round(base * scale);
}

// 近战射程与第 2 格加成。
//   射程：武器基础射程 + 长柄给的射程加成，走通用上限机制封顶 MELEE_REACH_CAP。
//   第 2 格加成：只由长柄自己的层数决定，【与武器基础射程无关】——
//     基础射程本来就是 2 的武器（T7 星叶刃）不该因为「射程溢出」白拿伤害。
// 两者都不按具体武器 id 特判，数值全部来自 D.PERKS['long-haft'].levels。
function meleeProfile(baseReach, longHaftLevel){
  const entry = longHaftLevel > 0 ? D.PERKS['long-haft'].levels[longHaftLevel - 1] : null;
  const capped = D.cappedBonus(baseReach, entry ? entry.reach : 0, D.MELEE_REACH_CAP);
  return { reach: capped.value, farBonus: entry ? entry.farDamage : 0 };
}

function meleeProfileOf(state){
  const weapon = D.WEAPONS[state.player.equipment.weapon];
  return meleeProfile(weapon ? weapon.reach : 1, perkLevel(state, 'long-haft'));
}
function meleeReach(state){ return meleeProfileOf(state).reach; }

// 感知类强化的半径。0 = 没有这个强化；D.PERK_RANGE_ALL = 整层标出。
function senseRadius(state, perkId){
  const level = perkLevel(state, perkId);
  if(level <= 0) return 0;
  return D.PERKS[perkId].levels[level - 1];
}

// 感知类饰品的半径。kind 是被感知对象的种类（'monsters' / 'chests' / 'ladder'）。
// 一件饰品只感知一种东西，靠 TRINKETS[id].senses 声明，不按 id 特判。
function trinketSenseRadius(state, kind){
  const trinket = trinketEntry(state);
  if(!trinket || trinket.senses !== kind) return 0;
  return trinket.senseRadius || 0;
}

// 强化与饰品的感知半径取较大者：两条来源互不覆盖，谁看得远听谁的。
// PERK_RANGE_ALL（整层）是特殊值，优先级最高。
function combinedSenseRadius(perkRadius, trinketRadius){
  if(perkRadius === D.PERK_RANGE_ALL || trinketRadius === D.PERK_RANGE_ALL) return D.PERK_RANGE_ALL;
  return Math.max(perkRadius, trinketRadius);
}

// 派生纯函数：当前该在棋盘上标出哪些东西（寻梯粉 / 藏宝嗅觉 / 怪物铃 / 藏宝针 / 寻路石）。
// 不是 RunState 字段，视图层按需调用。
function sensedMarkers(state){
  const from = { x: state.player.x, y: state.player.y };
  const within = (radius, target) => {
    if(radius === D.PERK_RANGE_ALL) return true;
    if(radius <= 0) return false;
    const distance = Mapgen.pathDistance(state.board.tiles, state.board.w, state.board.h, from, target);
    return distance !== null && distance <= radius;
  };

  // 寻路石（spec §10.1）：梯子未发现时按半径发亮，已发现后常亮方向指示。
  const ladderRadius = combinedSenseRadius(senseRadius(state, 'ladder-powder'),
                                           trinketSenseRadius(state, 'ladder'));
  const ladderPinned = trinketSenseRadius(state, 'ladder') > 0 &&
                       !!(state.board.ladder && state.board.ladder.discovered);
  const ladder = (state.board.ladder && (ladderPinned || within(ladderRadius, state.board.ladder)))
    ? { x: state.board.ladder.x, y: state.board.ladder.y }
    : null;

  const chestRadius = combinedSenseRadius(senseRadius(state, 'treasure-nose'),
                                          trinketSenseRadius(state, 'chests'));
  const chests = (state.objects || [])
    .filter(o => o.kind === 'chest' && within(chestRadius, o))
    .map(o => ({ x: o.x, y: o.y }));

  // 怪物铃：半径内的怪常亮，【无视视野】——所以这里不查 discovered / visibleMask。
  const shrineSense = !!(state.flags && state.flags.monsterSenseFloor === state.floor);
  const monsterRadius = shrineSense ? D.PERK_RANGE_ALL : trinketSenseRadius(state, 'monsters');
  const monsters = (state.entities || [])
    .filter(e => e.kind !== 'projectile' && within(monsterRadius, e))
    .map(e => ({ x: e.x, y: e.y, kind: e.kind }));

  return { ladder, chests, monsters };
}

// 拾荒运气 + 拾荒坠：开路消耗品掉率的绝对百分点加成，两者叠加。T8 的掉落表会调它。
function consumableDropChance(state, base){
  const trinket = trinketEntry(state);
  const bonus = perkValue(state, 'scavenger-luck') + ((trinket && trinket.dropBonus) || 0);
  return Math.min(1, base + bonus);
}

// ---- 幽灵灯（spec §9.4）----
// T7 只负责把参数接到可读位置：鬼魂实体本身与它的 AI 属于 T9。
function ghostRevealed(state){
  const trinket = trinketEntry(state);
  return !!(trinket && trinket.ghostReveal);
}

function ghostAlertRadius(state){
  const trinket = trinketEntry(state);
  if(trinket && trinket.ghostAlertRadius > 0) return trinket.ghostAlertRadius;
  return D.GHOST_ALERT_RADIUS;
}

// 幸运星：宝箱额外掉 1 个强化的概率。T7 只给出这个读取位，开箱接线在 T8。
function chestBonusPerkChance(state){
  const trinket = trinketEntry(state);
  return (trinket && trinket.chestBonusPerkChance) || 0;
}

// ---- spec §9.2 伤害公式 ----
// 武器基础 + 尖牙层数 + 猎手印记叠加 +（仅对 Boss）破甲层数
// T3 只有武器基础有来源，其余项恒为 0；结构现在就完整，T6/T7 不需要重写公式。
function isBossKind(kind){
  return typeof kind === 'string' && kind.startsWith('boss-');
}

// 猎手印记只在「同一目标 + 尚未过期」时计入伤害。
// T3 只负责正确读取这三个字段；命中后如何累积、换目标重置、续期是 T6 的事。
function markBonus(state, target){
  const player = state.player;
  if(!player.markTargetId || !target) return 0;
  if(player.markTargetId !== target.id) return 0;
  if(state.tick >= player.markExpireTick) return 0;
  return player.markStacks || 0;
}

function meleeDamage(state, target, distance){
  const weapon = D.WEAPONS[state.player.equipment.weapon];
  const base = weapon ? weapon.damage : 1;
  const fang = perkValue(state, 'fang');
  const mark = markBonus(state, target);
  const armorBreak = isBossKind(target && target.kind) ? perkValue(state, 'armor-break') : 0;
  // 第 2 格加成：只看长柄层数，不看武器基础射程
  const far = distance >= 2 ? meleeProfileOf(state).farBonus : 0;
  return base + fang + mark + armorBreak + far;
}

// spec §8.3：从玩家前方第 1 格起沿 facing 检查，长度 = 武器射程，遇到墙体即停止。
function meleeTarget(state){
  const delta = DIRECTIONS[state.player.facing];
  const reach = meleeReach(state);
  for(let step = 1; step <= reach; step += 1){
    const x = state.player.x + delta.dx * step;
    const y = state.player.y + delta.dy * step;
    const target = entityAt(state, x, y);
    // spec §9.4：墙内的鬼魂不被普通近战命中（近战被墙挡住）。
    // 它和下面那条「墙体阻挡近战」是同一件事的两面：这一格不是空地，
    // 就既打不到躲在里面的鬼魂，也不能继续往前找。
    if(target && !ghostInWall(state, target)) return { target, distance: step };
    // 墙体阻挡近战：这一格不是空地就不再往前找
    if(tileAt(state.board, x, y) !== D.TILE_EMPTY) return null;
  }
  return null;
}

// 对一只怪造成伤害的统一出口：返回更新后的 state 与事件。
// 击杀时走小吸血判定（spec §5.3：非对象绑定的战斗 proc 统一走 combatCursor）。
function damageEntity(state, ctx, targetId, amount, reason){
  const target = state.entities.find(e => e.id === targetId);
  if(!target) return { state, events: [] };
  // 鼹鼠王钻地阶段是真正不可命中，不只是“视图上消失”。
  if(moleUnderground(target)) return { state, events: [] };
  const spec = D.MONSTERS[target.kind];
  const stunBonus = target.kind === 'boss-beetle-king' && target.state === 'stunned'
    ? (spec.stunDamageBonus || 0) : 0;
  const dealt = amount + stunBonus;
  const hp = target.hp - dealt;
  const events = [{ type: 'attack:hit', tick: state.tick, targetId, x: target.x, y: target.y,
                    damage: dealt, bonus: stunBonus, hp: Math.max(0, hp), reason: reason || 'melee' }];
  if(hp > 0){
    return {
      state: { ...state, entities: state.entities.map(e => e.id === targetId ? { ...e, hp } : e) },
      events
    };
  }

  let next = {
    ...state,
    entities: state.entities.filter(e => e.id !== targetId),
    stats: { ...state.stats, kills: state.stats.kills + 1 }
  };
  events.push({ type: 'entity:death', tick: state.tick, id: targetId, kind: target.kind,
                x: target.x, y: target.y });

  // T11：Boss 死亡立刻结束战斗，清掉召唤物 / 投射物，
  // 并在该 Boss profile 的固定标记位生成结算宝箱与回家出口。
  if(isBossKind(target.kind) && state.floor === D.MAX_FLOOR){
    const profile = D.BOSS_ARENAS[target.kind];
    if(!profile) throw new Error(`Boss 缺少竞技场 profile: ${target.kind}`);
    const rewardId = `f10-reward-${target.kind}`;
    const discovered = next.board.discovered.split('');
    discovered[profile.reward.y * next.board.w + profile.reward.x] = '1';
    discovered[profile.exit.y * next.board.w + profile.exit.x] = '1';
    next = {
      ...next,
      entities: [],
      board: { ...next.board, exit:{...profile.exit}, discovered:discovered.join('') },
      objects: [
        ...next.objects.filter(o => o.id !== rewardId),
        { id:rewardId, kind:'chest', x:profile.reward.x, y:profile.reward.y }
      ]
    };
    events.push(
      { type:'boss:defeated', tick:next.tick, kind:target.kind, id:target.id },
      { type:'boss:reward:spawn', tick:next.tick, objectId:rewardId,
        x:profile.reward.x, y:profile.reward.y },
      { type:'exit:spawn', tick:next.tick, x:profile.exit.x, y:profile.exit.y }
    );
  }

  // Boss 召唤物是战斗机制，不是无限提款机。ownerId 指向当前 Boss 时，
  // 击杀它既不掉碎片/消耗品/回血，也不触发小吸血；Boss 死亡时它们会一起清场。
  const bossSummon = !!target.ownerId &&
    state.entities.some(e => e.id === target.ownerId && isBossKind(e.kind));

  // spec §11.4 普通怪掉落。走 drop:{entityId} 键控 —— 掉什么由这只怪的身份决定，
  // 与击杀顺序、重载次数无关，因此「打死再重载换掉落」这条路也是堵死的。
  // 消耗品掉率的拾荒运气 / 拾荒坠加成是【绝对百分点】相加（见 consumableDropChance）。
  if(!isBossKind(target.kind) && !bossSummon && !isResolved(next, targetId)){
    const drop = monsterDropFromRng(ctx.rngFactory('drop', targetId),
                                    next.floor, consumableDropChance(next, 0));
    next = markResolved(next, targetId);
    next = { ...next, shards: (next.shards || 0) + drop.shards };
    events.push({ type: 'loot:drop', tick: next.tick, source: targetId,
                  kind: 'shards', amount: drop.shards });
    if(drop.itemId){
      const got = grantConsumable(next, drop.itemId, 1);
      next = got.state;
      events.push({ type: 'loot:drop', tick: next.tick, source: targetId,
                    kind: 'consumable', itemId: drop.itemId, amount: 1 },
                  { type: 'item:grant', tick: next.tick, itemId: drop.itemId,
                    amount: 1, overflow: got.overflow });
    }
    if(drop.healHalves > 0){
      const before = next.player.hpHalves;
      const hpHalves = Math.min(next.player.maxHpHalves, before + drop.healHalves);
      next = { ...next, player: { ...next.player, hpHalves } };
      events.push({ type: 'loot:drop', tick: next.tick, source: targetId,
                    kind: 'heal', halves: drop.healHalves },
                  { type: 'heal', tick: next.tick, amount: hpHalves - before,
                    hpHalves, source: targetId });
    }
  }

  // 小吸血：击败普通怪按概率回半心
  const drain = perkValue(next, 'small-drain');
  if(drain > 0 && !isBossKind(target.kind) && !bossSummon){
    const roll = combatRoll(next, ctx, `drain:${targetId}`);
    next = { ...next, combatCursor: roll.cursor };
    if(roll.value < drain && next.player.hpHalves < next.player.maxHpHalves){
      next = { ...next, player: { ...next.player, hpHalves: next.player.hpHalves + 1 } };
      events.push({ type: 'heal', tick: next.tick, amount: 1, source: 'small-drain' });
    }
  }
  return { state: next, events };
}

function applyAttack(state, ctx){
  if(state.tick < state.player.attackReadyTick) return { state, events: [] };

  const player = {
    ...state.player,
    attackReadyTick: state.tick + msToTicks(attackCooldownMs(state)),
    attackCount: (state.player.attackCount || 0) + 1
  };
  const events = [{ type: 'attack:swing', tick: state.tick, facing: player.facing }];

  // 星叶刃：每第 waveEvery 次【攻击动作】附带一道叶片波。
  // 空挥也算攻击周期，所以这里不能依赖 meleeTarget 命中；只有伤害结算时才排除
  // 本次近战主目标，避免同一刀对它重复结算（与回旋叶一致）。
  function releaseWave(from, ctx2, primaryId){
    const weapon = D.WEAPONS[from.player.equipment.weapon];
    if(!weapon || !weapon.waveEvery) return { state: from, events: [] };
    if(from.player.attackCount % weapon.waveEvery !== 0) return { state: from, events: [] };

    const delta = DIRECTIONS[from.player.facing];
    const path = [];
    for(let step = 1; step <= weapon.waveRange; step += 1){
      const x = from.player.x + delta.dx * step;
      const y = from.player.y + delta.dy * step;
      if(tileAt(from.board, x, y) !== D.TILE_EMPTY) break;   // 被墙阻挡
      path.push({ x, y });
    }
    const victims = from.entities
      .filter(e => e.id !== primaryId && path.some(c => c.x === e.x && c.y === e.y))
      .map(e => e.id);

    let cur = from;
    const out = [{ type: 'weapon:wave', tick: from.tick, damage: weapon.waveDamage,
                   range: weapon.waveRange, path, victims }];
    for(const id of victims){
      const struck = damageEntity(cur, ctx2, id, weapon.waveDamage, 'leaf-wave');
      cur = struck.state;
      out.push(...struck.events);
    }
    return { state: cur, events: out };
  }

  const found = meleeTarget(state);
  if(!found){
    const wave = releaseWave({ ...state, player }, ctx, null);
    return { state: wave.state, events: [...events, ...wave.events] };
  }

  const { target, distance } = found;

  // 猎手印记先结算再算伤害：同目标连续命中应是 base, base+1, base+2 ……
  // 若先算伤害再更新层数，第一刀与第二刀会都落在 +0 上（off-by-one）。
  const markCap = perkValue(state, 'hunter-mark');
  let marked = player;
  if(markCap > 0){
    const continuing = player.markTargetId === target.id && state.tick < player.markExpireTick;
    marked = {
      ...player,
      markTargetId: target.id,
      markStacks: continuing ? Math.min(markCap, player.markStacks + 1) : 0,
      markExpireTick: state.tick + msToTicks(D.HUNTER_MARK_EXPIRE_MS)
    };
  }

  const damage = meleeDamage({ ...state, player: marked }, target, distance);
  let next = { ...state, player: marked };

  const hit = damageEntity(next, ctx, target.id, damage, 'melee');
  next = hit.state;
  events.push(...hit.events);
  const survived = next.entities.some(e => e.id === target.id);

  const wave = releaseWave(next, ctx, target.id);
  next = wave.state;
  events.push(...wave.events);

  // 击退：普通怪按概率后退 1 格；后方是任何非空地或有实体则不后退，也不产生额外伤害
  const knock = perkValue(next, 'knockback');
  if(knock > 0 && survived && !isBossKind(target.kind)){
    const roll = combatRoll(next, ctx, `knock:${target.id}`);
    next = { ...next, combatCursor: roll.cursor };
    if(roll.value < knock){
      const delta = DIRECTIONS[player.facing];
      const bx = target.x + delta.dx * 1;
      const by = target.y + delta.dy * 1;
      if(canStandOn(next, bx, by, target.id)){
        next = { ...next,
          entities: next.entities.map(e => e.id === target.id ? { ...e, x: bx, y: by } : e) };
        events.push({ type: 'entity:knockback', tick: next.tick, id: target.id, x: bx, y: by });
      }
    }
  }

  // 回旋叶：以玩家自身为中心的 3×3 横扫，伤害为近战一半向下取整、最低 1
  const whirl = perkValue(next, 'whirl-leaf');
  if(whirl > 0){
    const roll = combatRoll(next, ctx, `whirl:${target.id}`);
    next = { ...next, combatCursor: roll.cursor };
    if(roll.value < whirl){
      const sweepDamage = Math.max(1, Math.floor(damage / 2));
      const radius = D.WHIRL_LEAF_RADIUS;
      const victims = next.entities
        .filter(e => e.id !== target.id &&
                     Math.abs(e.x - next.player.x) <= radius &&
                     Math.abs(e.y - next.player.y) <= radius)
        .map(e => e.id);
      events.push({ type: 'perk:whirl', tick: next.tick, damage: sweepDamage, victims });
      for(const id of victims){
        const swept = damageEntity(next, ctx, id, sweepDamage, 'whirl-leaf');
        next = swept.state;
        events.push(...swept.events);
      }
    }
  }

  // 弹射石：命中后按概率沿 facing 弹出石子，射程 4，被墙阻挡，打中第一个挡路的怪
  const pebble = perkValue(next, 'pebble-shot');
  if(pebble > 0){
    const roll = combatRoll(next, ctx, `pebble:${target.id}`);
    next = { ...next, combatCursor: roll.cursor };
    if(roll.value < pebble){
      const shotDamage = Math.max(1, Math.floor(damage / 2));
      const delta = DIRECTIONS[player.facing];
      let hitId = null;
      let stopAt = null;
      for(let step = 1; step <= D.PEBBLE_SHOT_RANGE; step += 1){
        const x = next.player.x + delta.dx * step;
        const y = next.player.y + delta.dy * step;
        stopAt = { x, y };
        if(tileAt(next.board, x, y) !== D.TILE_EMPTY) break;   // 被墙阻挡
        const other = next.entities.find(e => e.x === x && e.y === y && e.id !== target.id);
        if(other){ hitId = other.id; break; }
      }
      events.push({ type: 'perk:pebble', tick: next.tick, damage: shotDamage,
                    to: stopAt, targetId: hitId });
      if(hitId){
        const shot = damageEntity(next, ctx, hitId, shotDamage, 'pebble-shot');
        next = shot.state;
        events.push(...shot.events);
      }
    }
  }

  return { state: next, events };
}

function applyUse(state, ctx){
  const itemId = state.player.selectedConsumable;
  const consumables = state.player.consumables || {};
  if(!itemId || !D.CONSUMABLES[itemId] || !(consumables[itemId] > 0)){
    return { state, events: [{ type: 'item:empty', tick: state.tick, itemId: itemId || null }] };
  }

  const cells = D.shapeCells(state, itemId);
  let tiles = state.board.tiles;
  let crack = null;
  const cleared = [];

  for(const cell of cells){
    const tile = tileAt(state.board, cell.x, cell.y);
    if(!isDiggable(tile)) continue;                    // '.' 与 '#' 都跳过，'#' 永远不动
    tiles = setTile({ ...state.board, tiles }, cell.x, cell.y, D.TILE_EMPTY);
    cleared.push({ x: cell.x, y: cell.y, from: tile });
    const crackKey = `${cell.x},${cell.y}`;
    if(state.board.crack[crackKey] !== undefined){
      crack = crack || { ...state.board.crack };
      delete crack[crackKey];
    }
  }

  const player = {
    ...state.player,
    consumables: { ...consumables, [itemId]: consumables[itemId] - 1 }
  };
  const board = { ...state.board, tiles, crack: crack || state.board.crack };
  const stats = { ...state.stats, tilesDug: state.stats.tilesDug + cleared.length };
  let next = { ...state, player, board, stats };
  const events = [{ type: 'item:use', tick: state.tick, itemId, cells, cleared }];
  for(const cell of cleared){
    const shiny = resolveShinyAt(next, ctx, cell.x, cell.y);
    next = shiny.state;
    events.push(...shiny.events);
  }
  return { state: next, events };
}

// spec §10.2：每种最多持有 9 个，溢出部分不掉落。
// T5 只提供这个入口与截断规则；真正的掉落来源（宝箱 / 怪物）在 T8 接上。
// 返回 overflow 以便调用方知道有多少被丢弃 —— 「溢出不掉落」是明确的，不转成别的东西。
function grantConsumable(state, itemId, amount){
  if(!D.CONSUMABLES[itemId]) throw new RangeError(`未知消耗品: ${itemId}`);
  state = withCodex(state, 'items', itemId);
  const consumables = state.player.consumables || {};
  const current = consumables[itemId] || 0;
  const want = current + Math.max(0, Math.floor(amount));
  const next = Math.min(D.CONSUMABLE_MAX_EACH, want);
  return {
    state: { ...state, player: { ...state.player, consumables: { ...consumables, [itemId]: next } } },
    overflow: want - next
  };
}

// spec §10.2：规则层同时保留两种切换形式；视图层以五个直接点选按钮为主。
//   switch_item()     环形循环到下一个持有量 > 0 的道具（键盘 Tab / API fallback）
//   switch_item(id)   直接切到指定道具（HUD 主路径；不要求有货，规则层保持通用）
function applySwitchItem(state, action){
  const order = D.CONSUMABLE_ORDER;
  const consumables = state.player.consumables || {};

  if(action.itemId){
    if(!D.CONSUMABLES[action.itemId]) throw new RangeError(`未知消耗品: ${action.itemId}`);
    if(state.player.selectedConsumable === action.itemId) return { state, events: [] };
    return {
      state: { ...state, player: { ...state.player, selectedConsumable: action.itemId } },
      events: [{ type: 'item:switch', tick: state.tick, itemId: action.itemId }]
    };
  }

  const start = order.indexOf(state.player.selectedConsumable);
  for(let step = 1; step <= order.length; step += 1){
    const candidate = order[(start + step) % order.length];
    if(!(consumables[candidate] > 0)) continue;
    if(candidate === state.player.selectedConsumable) return { state, events: [] };
    return {
      state: { ...state, player: { ...state.player, selectedConsumable: candidate } },
      events: [{ type: 'item:switch', tick: state.tick, itemId: candidate }]
    };
  }
  return { state, events: [] };     // 全为 0：不崩，也不改选中项
}

// spec §10.3：强化捡到立即生效，同名最多叠 3 层。
// 满 3 层再捡 → 不再叠层，转为 1 个随机开路消耗品（掷骰走 combatCursor）。
function grantPerk(state, perkId, ctx){
  if(!D.PERKS[perkId]) throw new RangeError(`未知强化: ${perkId}`);
  state = withCodex(state, 'items', perkId);
  const current = perkLevel(state, perkId);

  if(current < D.PERK_MAX_STACKS){
    const perks = { ...state.player.perks, [perkId]: current + 1 };
    let next = { ...state, player: { ...state.player, perks } };
    // 硬壳提高上限时立刻把护盾补到新上限（进新层补满的逻辑在 descend，不在这里重写）
    if(perkId === 'hard-shell'){
      next = { ...next, player: { ...next.player, shieldCharges: current + 1 } };
    }
    return {
      state: next,
      events: [{ type: 'perk:pickup', tick: state.tick, perkId, level: current + 1 }]
    };
  }

  const roll = combatRoll(state, ctx, `perk-overflow:${perkId}`);
  const index = Math.floor(roll.value * D.CONSUMABLE_ORDER.length) % D.CONSUMABLE_ORDER.length;
  const itemId = D.CONSUMABLE_ORDER[index];
  const granted = grantConsumable({ ...state, combatCursor: roll.cursor }, itemId, 1);
  return {
    state: granted.state,
    events: [
      { type: 'perk:maxed', tick: state.tick, perkId },
      { type: 'item:grant', tick: state.tick, itemId, amount: 1, overflow: granted.overflow }
    ]
  };
}

// ---- spec §5.2 键控掉落：对象绑定的随机 ----
//
// 分两层写，是为了同时满足两个硬约束：
//   1. plan T8 要求一组【纯函数】API，好让「同一个对象永远开出同一样东西」
//      可以脱离 state 直接被测；
//   2. plan §2.3 的单一熵源契约 —— 运行时一切随机都必须经 ctx.rngFactory，
//      规则层不许自建第二条流（combat-smoke 有一条扫描钉死这件事）。
// 所以 roll* 收的是 rngFactory 而不是裸 runSeed：派生这一步永远发生在
// 同一个 factory 里。测试传 makeRngFactory(seed)，运行时传 ctx.rngFactory，
// 两边同 key、同实现，不可能出现「测的和跑的不是一套」。
//
// 这五类【绝不】消费 combatCursor：内容由身份决定，与交互顺序、重载次数无关，
// 这正是 spec §5.4 封死 save-scum 的核心。

// 下面三个小工具只负责【消费一条已经派生好的流】，本身不产生熵，
// 因此不从 rng.js 引进来（也不允许，见上）：熵的所有权留在 rng.js，
// sim 只决定怎么读它手里这一条流。
function pickFrom(rng, array){
  return array[Math.floor(rng() * array.length) % array.length];
}
function intBelow(rng, max){
  return Math.floor(rng() * max) % max;
}
function shuffleFrom(rng, array){
  const out = array.slice();
  for(let i = out.length - 1; i > 0; i -= 1){
    const j = intBelow(rng, i + 1);
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}
function weightedFrom(rng, entries){
  let total = 0;
  for(const entry of entries) total += entry.weight;
  let roll = rng() * total;
  for(const entry of entries){
    roll -= entry.weight;
    if(roll < 0) return entry.value;
  }
  return entries[entries.length - 1].value;
}

// —— 宝箱（spec §11.2）——
function chestLoot(rng, floor, unlocked){
  const kind = weightedFrom(rng, D.chestWeightsForFloor(floor));
  if(kind === 'consumable'){
    return { kind, itemId: pickFrom(rng, D.CONSUMABLE_ORDER), amount: 1 + intBelow(rng, 2) };
  }
  if(kind === 'perk')      return { kind, perkId: perkFromRng(rng) };
  if(kind === 'equipment') return { kind, itemId: equipmentFromRng(rng, floor, unlocked) };
  if(kind === 'heal')      return { kind, halves: 1 + intBelow(rng, 2) };
  return { kind: 'shards', amount: 2 + intBelow(rng, 3) };            // 2–4
}

function perkFromRng(rng){
  return pickFrom(rng, Object.keys(D.PERKS));
}

function equipmentFromRng(rng, floor, unlocked){
  return weightedFrom(rng, D.equipmentWeightsForFloor(floor, unlocked));
}

// —— 怪物掉落（spec §11.4）——
function monsterDropFromRng(rng, floor, dropBonus){
  const shards = 1 + intBelow(rng, 2);                                // 1–2，100%
  const wants = rng() < Math.min(1, D.MONSTER_DROP_CONSUMABLE + (dropBonus || 0));
  const itemId = wants ? pickFrom(rng, D.CONSUMABLE_ORDER) : null;
  // 半心与一心是【同一次】掷骰的两段，不是两次独立判定 ——
  // 否则同一只怪可能同时掉半心和一心，而 §11.4 给的是各自的边际概率。
  const healRoll = rng();
  let healHalves = 0;
  if(healRoll < D.MONSTER_DROP_FULL_HEART) healHalves = 2;
  else if(healRoll < D.MONSTER_DROP_FULL_HEART + D.MONSTER_DROP_HALF_HEART) healHalves = 1;
  return { shards, itemId, healHalves };
}

// ---- 纯 API（plan T8 produces）。rngFactory 由 makeRngFactory(runSeed) 产生 ----
function rollChest(rngFactory, objectId, floor, unlocked){
  return chestLoot(rngFactory('chest', objectId), floor, unlocked);
}
function rollPerk(rngFactory, objectId){
  return perkFromRng(rngFactory('perk', objectId));
}
function rollEquipment(rngFactory, objectId, floor, unlocked){
  return equipmentFromRng(rngFactory('equip', objectId), floor, unlocked);
}
function rollMonsterDrop(rngFactory, entityId, floor, dropBonus){
  return monsterDropFromRng(rngFactory('drop', entityId), floor, dropBonus);
}
function rollHidden(rngFactory, floor){
  return Mapgen.hiddenContentsFromRng(rngFactory('hidden', floor), floor);
}

// T11 · Boss 在开局 seed 上由独立 boss key 锁死；不吃 combatCursor，不受动作顺序影响。
function rollBoss(rngFactory){
  return pickFrom(rngFactory('boss'), D.BOSS_ORDER);
}

// ---- T10 · 五条事件 keyed 流 ----
function rollEvent(rngFactory, objectId, floor){
  return Mapgen.eventFromRng(rngFactory('event', objectId), floor);
}

function rollShrine(rngFactory, objectId){
  const rng = rngFactory('shrine', objectId);
  const itemId = pickFrom(rng, D.CONSUMABLE_ORDER);
  return shuffleFrom(rng, D.SHRINE_OPTIONS).map(id => id === 'consumable' ? { id, itemId } : { id });
}

function rollPack(rngFactory, objectId, floor, unlocked){
  const rng = rngFactory('pack', objectId);
  const weights = D.equipmentWeightsForFloor(floor, unlocked);
  const first = weightedFrom(rng, weights);
  const remaining = weights.filter(entry => entry.value !== first);
  if(remaining.length === 0) throw new RangeError('废弃背包装备池至少需要 2 件不同装备');
  const second = weightedFrom(rng, remaining);
  return [first, second];
}

function merchantPriceFromRng(rng, kind, itemId){
  let key = kind;
  if(kind === 'trinket') key = `trinket-${D.TRINKETS[itemId].rarity}`;
  const range = D.MERCHANT_PRICE_RANGES[key];
  return range[0] + intBelow(rng, range[1] - range[0] + 1);
}

function rollMerchant(rngFactory, objectId, floor, unlocked){
  const rng = rngFactory('merchant', objectId);
  const count = D.MERCHANT_MIN_ITEMS + intBelow(rng, D.MERCHANT_MAX_ITEMS - D.MERCHANT_MIN_ITEMS + 1);
  const out = [];
  const seen = new Set();
  let guard = 0;
  while(out.length < count && guard < 48){
    guard += 1;
    const kind = pickFrom(rng, D.MERCHANT_KINDS);
    let itemId;
    if(kind === 'consumable') itemId = pickFrom(rng, D.CONSUMABLE_ORDER);
    else if(kind === 'perk') itemId = pickFrom(rng, Object.keys(D.PERKS));
    else {
      const pool = D.equipmentWeightsForFloor(floor, unlocked).filter(entry => D.TRINKETS[entry.value]);
      itemId = weightedFrom(rng, pool);
    }
    const sig = `${kind}:${itemId}`;
    if(seen.has(sig)) continue;
    seen.add(sig);
    out.push({ index: out.length, kind, itemId, price: merchantPriceFromRng(rng, kind, itemId) });
  }
  if(out.length === 0){
    const itemId = D.CONSUMABLE_ORDER[0];
    out.push({ index: 0, kind: 'consumable', itemId, price: D.MERCHANT_PRICE_RANGES.consumable[0] });
  }
  return out;
}

function rollHoleDestination(rngFactory, runSeed, floor, objectId, origin){
  const initial = Mapgen.generateFloor({ runSeed, floor });
  return Mapgen.holeDestinationFromRng(rngFactory('hole', objectId), initial, objectId, origin);
}

// ---- T10 · 六类随机事件的运行时接线 ----
function eventTypeOf(state, ctx, obj){
  if(!obj || obj.kind !== 'event') return null;
  return obj.eventType || rollEvent(ctx.rngFactory, obj.id, state.floor).eventType;
}

function merchantResolvedKey(objectId, index){ return `${objectId}:merchant:${index}`; }

function eventOfferFor(state, ctx, obj){
  const eventType = eventTypeOf(state, ctx, obj);
  if(!eventType) return null;
  if((eventType === 'shrine' || eventType === 'abandoned-pack') && isResolved(state, obj.id)) return null;
  if(eventType === 'shrine'){
    return { type: 'event:offer', tick: state.tick, objectId: obj.id, eventType, options: rollShrine(ctx.rngFactory, obj.id) };
  }
  if(eventType === 'abandoned-pack'){
    return { type: 'event:offer', tick: state.tick, objectId: obj.id, eventType,
             options: rollPack(ctx.rngFactory, obj.id, state.floor, poolUnlocks(state)).map(itemId => ({ itemId })) };
  }
  if(eventType === 'ghost-merchant'){
    const options = rollMerchant(ctx.rngFactory, obj.id, state.floor, poolUnlocks(state))
      .filter(item => !isResolved(state, merchantResolvedKey(obj.id, item.index)))
      // 已经戴着的同一饰品不是“商品升级”，不应让玩家白花碎片买一次 no-op。
      .filter(item => !(item.kind === 'trinket' && state.player.equipment.trinket === item.itemId));
    return { type: 'event:offer', tick: state.tick, objectId: obj.id, eventType, options, shards: state.shards };
  }
  return null;
}

function holeDynamicallySafe(state, destination){
  if(!destination || entityAt(state, destination.x, destination.y)) return false;
  for(const entity of state.entities || []){
    const md = Math.abs(entity.x - destination.x) + Math.abs(entity.y - destination.y);
    if(entity.state === 'windup' && md <= 1) return false;
    if(entity.kind !== 'spider') continue;
    const range = D.MONSTERS.spider.shotRange;
    const sameRow = entity.y === destination.y, sameCol = entity.x === destination.x;
    const dist = Math.abs(entity.x - destination.x) + Math.abs(entity.y - destination.y);
    if(!(sameRow || sameCol) || dist <= 0 || dist > range) continue;
    const dx = sameRow ? Math.sign(destination.x - entity.x) : 0;
    const dy = sameCol ? Math.sign(destination.y - entity.y) : 0;
    let x = entity.x + dx, y = entity.y + dy, clear = true;
    while(x !== destination.x || y !== destination.y){
      if(tileAt(state.board, x, y) !== D.TILE_EMPTY){ clear = false; break; }
      x += dx; y += dy;
    }
    if(clear && tileAt(state.board, destination.x, destination.y) === D.TILE_EMPTY) return false;
  }
  return true;
}

function resolveEventReward(state, ctx, obj){
  if(isResolved(state, obj.id)) return { state, events: [] };
  const eventType = eventTypeOf(state, ctx, obj);
  state = withCodex(state, 'events', eventType);
  const rolled = rollEvent(ctx.rngFactory, obj.id, state.floor);
  // 新图永远同源；若手工/旧数据把 object.eventType 改成另一类，宁可显式报错，
  // 也不要拿 A 类图标静默结算 B 类奖励。
  if(rolled.eventType !== eventType){
    throw new Error(`事件类型与键控结果不一致: ${obj.id} ${eventType} != ${rolled.eventType}`);
  }
  if(!rolled.reward) return { state, events: [] };
  const marked = markResolved(state, obj.id);
  const granted = grantLoot(marked, ctx, rolled.reward, obj.id);
  return { state: granted.state, events: [{ type: 'event:resolved', tick: state.tick,
    objectId: obj.id, eventType }, ...granted.events] };
}

function resolveShinyAt(state, ctx, x, y){
  const obj = (state.objects || []).find(o => o.kind === 'event' && o.x === x && o.y === y &&
    eventTypeOf(state, ctx, o) === 'shiny-dirt');
  return obj ? resolveEventReward(state, ctx, obj) : { state, events: [] };
}

function enterEvent(state, ctx, obj){
  const eventType = eventTypeOf(state, ctx, obj);
  state = withCodex(state, 'events', eventType);
  if(eventType === 'broken-box') return resolveEventReward(state, ctx, obj);
  if(eventType === 'shiny-dirt') return { state, events: [] };
  if(eventType === 'odd-hole'){
    const destination = rollHoleDestination(ctx.rngFactory, state.runSeed, state.floor, obj.id, obj);
    if(!destination || !holeDynamicallySafe(state, destination)){
      return { state, events: [{ type: 'hole:blocked', tick: state.tick, objectId: obj.id }] };
    }
    const moved = { ...state, player: { ...state.player, x: destination.x, y: destination.y } };
    const revealed = revealAround(moved);
    return { state: revealed.state, events: [{ type: 'hole:travel', tick: state.tick,
      objectId: obj.id, x: destination.x, y: destination.y }, ...revealed.events] };
  }
  const offer = eventOfferFor(state, ctx, obj);
  return offer ? { state, events: [offer] } : { state, events: [] };
}

function applyEventChoice(state, action, ctx){
  const obj = (state.objects || []).find(o => o.id === action.objectId && o.kind === 'event');
  if(!obj || state.player.x !== obj.x || state.player.y !== obj.y) return { state, events: [] };
  const eventType = eventTypeOf(state, ctx, obj);
  state = withCodex(state, 'events', eventType);
  if(eventType === 'shrine'){
    if(isResolved(state, obj.id)) return { state, events: [] };
    const choice = rollShrine(ctx.rngFactory, obj.id).find(option => option.id === action.choice);
    if(!choice) return { state, events: [] };
    let next = markResolved(state, obj.id);
    const events = [{ type: 'event:resolved', tick: state.tick, objectId: obj.id, eventType, choice: choice.id }];
    if(choice.id === 'heal'){
      const before = next.player.hpHalves;
      const hpHalves = Math.min(next.player.maxHpHalves, before + 1);
      next = { ...next, player: { ...next.player, hpHalves } };
      events.push({ type: 'heal', tick: state.tick, amount: hpHalves - before, hpHalves, source: obj.id });
    }else if(choice.id === 'consumable'){
      const got = grantConsumable(next, choice.itemId, 1); next = got.state;
      events.push({ type: 'item:grant', tick: state.tick, itemId: choice.itemId, amount: 1, overflow: got.overflow });
    }else{
      next = { ...next, flags: { ...(next.flags || {}), monsterSenseFloor: next.floor } };
      events.push({ type: 'sense:monsters', tick: state.tick, floor: next.floor });
    }
    return { state: next, events };
  }
  if(eventType === 'abandoned-pack'){
    if(isResolved(state, obj.id)) return { state, events: [] };
    const itemId = String(action.choice || '');
    const options = rollPack(ctx.rngFactory, obj.id, state.floor, poolUnlocks(state));
    if(!options.includes(itemId)) return { state, events: [] };
    const marked = markResolved(state, obj.id);
    const equipped = equipItem(marked, slotOf(itemId), itemId);
    return { state: equipped.state, events: [{ type: 'event:resolved', tick: state.tick,
      objectId: obj.id, eventType, choice: itemId }, ...equipped.events] };
  }
  if(eventType === 'ghost-merchant'){
    const index = Number(action.choice);
    const item = rollMerchant(ctx.rngFactory, obj.id, state.floor, poolUnlocks(state)).find(entry => entry.index === index);
    if(!item) return { state, events: [] };
    const key = merchantResolvedKey(obj.id, item.index);
    if(isResolved(state, key)) return { state, events: [] };
    if(item.kind === 'trinket' && state.player.equipment.trinket === item.itemId){
      return { state, events: [{ type: 'merchant:refused', tick: state.tick, objectId: obj.id,
        index: item.index, price: item.price, shards: state.shards, reason: 'already-equipped' }] };
    }
    if(state.shards < item.price){
      return { state, events: [{ type: 'merchant:refused', tick: state.tick, objectId: obj.id,
        index: item.index, price: item.price, shards: state.shards }] };
    }
    let next = markResolved({ ...state, shards: state.shards - item.price }, key);
    const events = [{ type: 'merchant:buy', tick: state.tick, objectId: obj.id, index: item.index,
      kind: item.kind, itemId: item.itemId, price: item.price }];
    if(item.kind === 'consumable'){
      const got = grantConsumable(next, item.itemId, 1); next = got.state;
      events.push({ type: 'item:grant', tick: state.tick, itemId: item.itemId, amount: 1, overflow: got.overflow });
    }else if(item.kind === 'perk'){
      const got = grantPerk(next, item.itemId, ctx); next = got.state; events.push(...got.events);
    }else{
      const got = equipItem(next, 'trinket', item.itemId); next = got.state; events.push(...got.events);
    }
    const again = eventOfferFor(next, ctx, obj);
    if(again && again.options.length > 0) events.push(again);
    else events.push({ type: 'merchant:soldout', tick: state.tick, objectId: obj.id });
    return { state: next, events };
  }
  return { state, events: [] };
}

// ---- spec §10.1 换装：三个槽，选定即生效、旧件消失 ----
// 「换 / 不换」的对比卡是视图层的事；规则层只提供「确认换上」这一步，
// 保证换装是一次原子的状态转移，不留中间态。
const EQUIP_SLOTS = Object.freeze({
  weapon:  { table: 'WEAPONS',  allowEmpty: false },
  armor:   { table: 'ARMORS',   allowEmpty: true },
  trinket: { table: 'TRINKETS', allowEmpty: true }
});

// 某个 id 属于哪个槽。装备掉落只带 id，槽位由内容表反查，不另存一份映射。
function slotOf(itemId){
  for(const [slot, meta] of Object.entries(EQUIP_SLOTS)){
    if(D[meta.table][itemId]) return slot;
  }
  return null;
}

function equipItem(state, slot, itemId){
  const meta = EQUIP_SLOTS[slot];
  if(!meta) throw new RangeError(`未知装备槽: ${slot}`);
  if(itemId === null){
    if(!meta.allowEmpty) throw new RangeError(`${slot} 槽不能为空`);
  }else if(!D[meta.table][itemId]){
    throw new RangeError(`未知装备: ${itemId}`);
  }

  if(itemId) state = withCodex(state, 'items', itemId);
  const previous = state.player.equipment[slot];
  if(previous === itemId) return { state, events: [] };

  let flags = state.flags || {};
  // spec §10.4：回春叶的计数器在【装备时】归零。换成别的饰品不动这个值——
  // 「卸下冻结」要求它保留；再戴回来才重新从 0 开始。
  if(slot === 'trinket' && itemId && D.TRINKETS[itemId].renewalEvery > 0){
    flags = { ...flags, renewalCounter: 0 };
  }

  let player = {
    ...state.player,
    equipment: { ...state.player.equipment, [slot]: itemId }
  };
  // attackCount 是【当前武器】的攻击周期，不是整局累计。
  // previous === itemId 已在上方 no-op 返回，因此这里只要真的换武器就归零。
  if(slot === 'weapon') player = { ...player, attackCount: 0 };

  return {
    state: {
      ...state,
      flags,
      player
    },
    // 旧件直接消失（不回到地上、不进背包）：spec §10.1 的换装是一次性取舍。
    events: [{ type: 'equip:change', tick: state.tick, slot, itemId, replaced: previous }]
  };
}

function equipWeapon(state, itemId){ return equipItem(state, 'weapon', itemId); }
function equipArmor(state, itemId){ return equipItem(state, 'armor', itemId); }
function equipTrinket(state, itemId){ return equipItem(state, 'trinket', itemId); }

function applyIntent(state, action, ctx){
  if(!action || typeof action.type !== 'string') throw new TypeError('非法动作');
  if(action.type === 'move') return applyMove(state, action, ctx);
  if(action.type === 'attack') return applyAttack(state, ctx);
  if(action.type === 'use') return applyUse(state, ctx);
  if(action.type === 'switch_item') return applySwitchItem(state, action);
  if(action.type === 'descend') return applyDescend(state, ctx);
  if(action.type === 'equip') return applyEquipOffer(state, action, ctx);
  if(action.type === 'event') return applyEventChoice(state, action, ctx);
  return { state, events: [] };
}

// 「换」被确认：把掉落物换上身，旧件直接消失，掉落物从地上移除。
// 「不换」不需要动作 —— 对比卡关掉就行，掉落物留在原地可以之后再来拿。
// 「这个对象此刻提供哪一件装备」。地面掉落物与已开的宝箱共用同一个入口，
// 这样确认换装只有一条路径，不会出现两套 roll。
// 全部是键控重算：确认时重新推导出来的结果，与弹卡那一刻完全一致。
function pendingEquipOf(state, ctx, objectId){
  const obj = (state.objects || []).find(o => o.id === objectId);
  if(!obj) return null;

  if(obj.kind === 'equipment'){
    return { obj, itemId: offeredEquipment(ctx, obj.id, state.floor, poolUnlocks(state)), consume: true };
  }

  if(obj.kind === 'chest' && isResolved(state, obj.id)){
    // 已开的箱子：重算它的内容。若玩家已经把这件穿上，substituteWaste 会因为
    // 「同级」把它换成消耗品，于是这里自然返回 null —— 不需要额外记一个「领过了」的位，
    // 也就不存在反复领同一件装备的口子。
    const rng = ctx.rngFactory('chest', obj.id);
    const loot = substituteWaste(state, chestLoot(rng, state.floor, poolUnlocks(state)), rng);
    if(loot.kind === 'equipment') return { obj, itemId: loot.itemId, consume: false };
  }
  return null;
}

function applyEquipOffer(state, action, ctx){
  const pending = pendingEquipOf(state, ctx, action.objectId);
  if(!pending) return { state, events: [] };
  const { obj, itemId, consume } = pending;
  // 只有站在来源那一格上才能确认换装：对比卡是「踩上去」弹出来的
  if(state.player.x !== obj.x || state.player.y !== obj.y) return { state, events: [] };

  const equipped = equipItem(state, slotOf(itemId), itemId);
  // 地面掉落物换完即消失；宝箱留在原地（它已经是 resolved 的路标）
  const next = consume
    ? { ...equipped.state, objects: equipped.state.objects.filter(o => o.id !== obj.id) }
    : equipped.state;
  // 来源 id 挂在同一条 equip:change 上，视图层不需要第二种事件类型
  return {
    state: next,
    events: equipped.events.map(e =>
      e.type === 'equip:change' ? { ...e, objectId: obj.id } : e)
  };
}

function isAdjacent(player, x, y){
  return Math.abs(player.x - x) + Math.abs(player.y - y) === 1;
}

// spec §7.3：玩家不再与裂纹墙正交相邻时开始计时，离开满 3 秒复原；重新相邻则计时取消。
function decayCracks(state){
  const keys = Object.keys(state.board.crack);
  if(keys.length === 0) return { state, events: [] };
  // 掘土手套：硬墙裂纹在本层内不再复原（跨层不保留，因为层已重建）
  if(perkLevel(state, 'dig-gloves') > 0) return { state, events: [] };

  const events = [];
  let crack = null;
  let tiles = state.board.tiles;
  for(const key of keys){
    const [x, y] = key.split(',').map(Number);
    if(isAdjacent(state.player, x, y)){
      // 相邻：把计时基准推到当前 tick，等价于取消计时。
      if(state.board.crack[key] !== state.tick){
        crack = crack || { ...state.board.crack };
        crack[key] = state.tick;
      }
      continue;
    }
    if(state.tick - state.board.crack[key] < msToTicks(D.CRACK_DECAY_MS)) continue;
    crack = crack || { ...state.board.crack };
    delete crack[key];
    tiles = setTile({ ...state.board, tiles }, x, y, D.TILE_HARD);
    events.push({ type: 'crack:decay', tick: state.tick, x, y });
  }

  if(!crack) return { state, events };
  return { state: { ...state, board: { ...state.board, tiles, crack } }, events };
}

// ---- spec §9.3 甲虫 AI ----
// 四态：idle → alert → windup → attack。
// 分层结构（感知 / 接近 / 前摇预告 / 出手）是 roguelike 里的通用做法，
// 这里按本项目的 tick 模型与冷却字段自行实现，不引入任何外部依赖。
//
// 所有 AI 随机（靠近时的轴向抖动）只经 ctx.rngFactory + combatCursor，
// 绝不直接 derive(state.runSeed, ...)，也绝不用系统随机。
function combatRoll(state, ctx, label){
  const rng = ctx.rngFactory('combat', state.combatCursor, label);
  return { value: rng(), cursor: state.combatCursor + 1 };
}

function chebyshev(a, b){
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

function orthAdjacent(a, b){
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

function canStandOn(state, x, y, selfId){
  if(tileAt(state.board, x, y) !== D.TILE_EMPTY) return false;
  if(state.player.x === x && state.player.y === y) return false;
  return !state.entities.some(e => e.id !== selfId && !moleUnderground(e) && e.x === x && e.y === y);
}

// 朝玩家靠近：优先走差值大的那个轴；两轴相等时用 combatCursor 决定先走哪个。
function stepToward(state, ctx, entity){
  const dx = state.player.x - entity.x;
  const dy = state.player.y - entity.y;
  let cursor = state.combatCursor;
  let preferX = Math.abs(dx) > Math.abs(dy);
  if(Math.abs(dx) === Math.abs(dy)){
    const roll = combatRoll({ ...state, combatCursor: cursor }, ctx, `axis:${entity.id}`);
    cursor = roll.cursor;
    preferX = roll.value < 0.5;
  }
  const options = preferX
    ? [{ dx: Math.sign(dx), dy: 0 }, { dx: 0, dy: Math.sign(dy) }]
    : [{ dx: 0, dy: Math.sign(dy) }, { dx: Math.sign(dx), dy: 0 }];
  for(const option of options){
    if(option.dx === 0 && option.dy === 0) continue;
    const nx = entity.x + option.dx;
    const ny = entity.y + option.dy;
    if(canStandOn(state, nx, ny, entity.id)){
      const facing = option.dx === 0 ? (option.dy < 0 ? 'up' : 'down') : (option.dx < 0 ? 'left' : 'right');
      return { moved: true, x: nx, y: ny, facing, cursor };
    }
  }
  return { moved: false, x: entity.x, y: entity.y, facing: entity.facing, cursor };
}

function facingToward(entity, target){
  const dx = target.x - entity.x;
  const dy = target.y - entity.y;
  if(Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}

// 老鼠：侧向优先的贪心寻路（spec §9.3「绕路接近」）。
// 与甲虫的「差值大的轴优先、直线压近」刻意不同：
//   · 正好和玩家同行 / 同列时，先横向错开一格 —— 这就是那条「绕」出来的弧线；
//   · 一旦已经偏离轴线，就沿差值大的轴收口，保证绕路最终仍然收敛。
// 所以老鼠看起来滑头、难缠，但走位不会原地打转，也没有额外伤害或血量。
function stepFlank(state, ctx, entity){
  const player = state.player;
  const dx = player.x - entity.x;
  const dy = player.y - entity.y;
  let cursor = state.combatCursor;
  const tryMove = options => {
    for(const option of options){
      if(option.dx === 0 && option.dy === 0) continue;
      const nx = entity.x + option.dx;
      const ny = entity.y + option.dy;
      if(!canStandOn(state, nx, ny, entity.id)) continue;
      const facing = option.dx === 0 ? (option.dy < 0 ? 'up' : 'down')
                                     : (option.dx < 0 ? 'left' : 'right');
      return { moved: true, x: nx, y: ny, facing, cursor };
    }
    return null;
  };

  if((dx === 0 || dy === 0) && chebyshev(entity, player) > 1){
    // 轴对齐：先错开。往哪一边错由 combatCursor 决定，不另起熵流。
    const roll = combatRoll({ ...state, combatCursor: cursor }, ctx, `flank:${entity.id}`);
    cursor = roll.cursor;
    const side = roll.value < 0.5 ? 1 : -1;
    const sidestep = dx === 0 ? { dx: side, dy: 0 } : { dx: 0, dy: side };
    const back = dx === 0 ? { dx: -side, dy: 0 } : { dx: 0, dy: -side };
    const along = dx === 0 ? { dx: 0, dy: Math.sign(dy) } : { dx: Math.sign(dx), dy: 0 };
    const out = tryMove([sidestep, back, along]);
    if(out) return { ...out, cursor };
    return { moved: false, x: entity.x, y: entity.y, facing: entity.facing, cursor };
  }

  // 已偏离轴线：沿差值大的轴收口
  const preferX = Math.abs(dx) > Math.abs(dy);
  const options = preferX
    ? [{ dx: Math.sign(dx), dy: 0 }, { dx: 0, dy: Math.sign(dy) }]
    : [{ dx: 0, dy: Math.sign(dy) }, { dx: Math.sign(dx), dy: 0 }];
  const out = tryMove(options);
  if(out) return { ...out, cursor };
  return { moved: false, x: entity.x, y: entity.y, facing: entity.facing, cursor };
}

// 逃跑：挑一个真正拉开曼哈顿距离的方向。
// flee 必须是【实际远离】，不是换一个 state 名字继续贴着玩家。
function stepAway(state, ctx, entity){
  const player = state.player;
  const here = Math.abs(player.x - entity.x) + Math.abs(player.y - entity.y);
  const dirs = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];
  let best = null;
  for(const option of dirs){
    const nx = entity.x + option.dx;
    const ny = entity.y + option.dy;
    if(!canStandOn(state, nx, ny, entity.id)) continue;
    const gain = Math.abs(player.x - nx) + Math.abs(player.y - ny);
    if(gain <= here) continue;
    if(!best || gain > best.gain) best = { gain, option, nx, ny };
  }
  if(!best) return { moved: false, x: entity.x, y: entity.y, facing: entity.facing,
                     cursor: state.combatCursor };
  const facing = best.option.dx === 0 ? (best.option.dy < 0 ? 'up' : 'down')
                                      : (best.option.dx < 0 ? 'left' : 'right');
  return { moved: true, x: best.nx, y: best.ny, facing, cursor: state.combatCursor };
}

// ---- 蜘蛛：守区 + 直线远程（spec §9.3）----
// 巢点是进层时的出生格，存在 entity 上随存档落盘 —— 否则重载后守区规则就失效了。
function spiderHome(entity){
  return { x: entity.homeX === undefined ? entity.x : entity.homeX,
           y: entity.homeY === undefined ? entity.y : entity.homeY };
}

// 合法射线：同行或同列，且中间每一格都是空地。不做穿墙弹。
// 返回朝向，没有合法射线返回 null。
function shotLineTo(state, entity, target, range){
  if(entity.x !== target.x && entity.y !== target.y) return null;
  const dx = Math.sign(target.x - entity.x);
  const dy = Math.sign(target.y - entity.y);
  if(dx === 0 && dy === 0) return null;
  const steps = Math.abs(target.x - entity.x) + Math.abs(target.y - entity.y);
  if(steps > range) return null;
  for(let i = 1; i < steps; i += 1){
    if(tileAt(state.board, entity.x + dx * i, entity.y + dy * i) !== D.TILE_EMPTY) return null;
  }
  return dx === 0 ? (dy < 0 ? 'up' : 'down') : (dx < 0 ? 'left' : 'right');
}

// 守区移动：朝玩家靠近，但绝不越过离巢半径。
function stepLeashed(state, ctx, entity, spec){
  const home = spiderHome(entity);
  const walk = stepToward(state, ctx, entity);
  if(!walk.moved) return walk;
  if(chebyshev({ x: walk.x, y: walk.y }, home) > spec.leashRadius){
    // 会拉出守区就原地不动，只转向 —— 蜘蛛是「守着一块地」，不是追击型
    return { moved: false, x: entity.x, y: entity.y, facing: walk.facing, cursor: walk.cursor };
  }
  return walk;
}

// ---- 投射物（spec §4.3 kind: projectile）----
// 它是实体不是特效：会被墙挡、会被看见、会随存档落盘。
// 每 tick 沿 facing 走一格；踩到非空地就停（发 blocked 的 projectile:hit），
// 撞到玩家就结算伤害，飞满 life 格自然消失。
function tickProjectile(state, entity){
  const events = [];
  const delta = DIRECTIONS[entity.facing];
  const nx = entity.x + delta.dx;
  const ny = entity.y + delta.dy;

  if(tileAt(state.board, nx, ny) !== D.TILE_EMPTY){
    events.push({ type: 'projectile:hit', tick: state.tick, id: entity.id,
                  x: entity.x, y: entity.y, blocked: true });
    return { entity: null, events, damageToPlayer: 0 };
  }
  if(state.player.x === nx && state.player.y === ny){
    events.push({ type: 'projectile:hit', tick: state.tick, id: entity.id,
                  x: nx, y: ny, blocked: false });
    return { entity: null, events, damageToPlayer: D.MONSTERS.projectile.damage };
  }
  const life = (entity.life === undefined ? D.MONSTERS.spider.shotRange : entity.life) - 1;
  if(life <= 0){
    events.push({ type: 'projectile:hit', tick: state.tick, id: entity.id,
                  x: nx, y: ny, blocked: false, spent: true });
    return { entity: null, events, damageToPlayer: 0 };
  }
  return { entity: { ...entity, x: nx, y: ny, life }, events, damageToPlayer: 0 };
}

// 通用怪物 tick。四态骨架（idle → alert → windup → attack）对所有 kind 共用，
// 差异只落在「怎么走」和「怎么出手」两处，由 spec.ai 分派。
// 表里没有的 kind 按甲虫档位走：T11 的三个 Boss 会带着自己的 MONSTERS 条目进来，
// 在那之前（以及测试里的占位 kind）保持 T3 就有的行为，不静默改变既有语义。
// ---- 鬼魂的墙内规则（spec §9.4）----
// 「在墙里」= 站在任何非空地的格上。这一条同时管三件事：
//   不能进入 windup、造成的伤害恒为 0、不被普通近战命中。
// 三者合起来才封死两个退化局面：隔墙挨打，以及躲墙里无敌耗死玩家。
function ghostInWall(state, entity){
  if(!entity) return false;
  const spec = D.MONSTERS[entity.kind];
  if(!spec || !spec.phasesWalls) return false;
  return tileAt(state.board, entity.x, entity.y) !== D.TILE_EMPTY;
}

// 鬼魂可落脚的格：可穿 s/h/H，【不可穿】#，也不与玩家 / 其它实体重叠。
function ghostCanStandOn(state, x, y, selfId){
  if(tileAt(state.board, x, y) === D.TILE_PERMANENT) return false;
  if(state.player.x === x && state.player.y === y) return false;
  return !state.entities.some(e => e.id !== selfId && e.x === x && e.y === y);
}

// 穿墙移动。穿过去【不】改变地形。
// 两种模式：
//   · 在空地上：直奔玩家，差值大的轴优先 —— 墙对它不是障碍，所以走直线。
//   · 在墙里：【优先钻出到空地】。因为 spec §9.4 规定墙内不能起前摇，
//     如果继续只顾着贴近玩家，就会出现「贴着脸卡在墙里永远打不着」的死局 ——
//     那正是 §9.4 想封掉的退化局面之一。宁可暂时离远一格也要先出来。
function stepPhasing(state, ctx, entity){
  const player = state.player;
  const distTo = (x, y) => Math.abs(player.x - x) + Math.abs(player.y - y);
  const dirs = [{ dx: 0, dy: -1 }, { dx: 0, dy: 1 }, { dx: -1, dy: 0 }, { dx: 1, dy: 0 }];
  const facingOf = o => o.dx === 0 ? (o.dy < 0 ? 'up' : 'down') : (o.dx < 0 ? 'left' : 'right');
  const stay = { moved: false, x: entity.x, y: entity.y, facing: entity.facing,
                 cursor: state.combatCursor };

  if(ghostInWall(state, entity)){
    // 出墙要有明确目标，否则会在「钻出来 / 又钻回去」之间来回摆。
    // 目标 = 玩家身边的空地（站上去才能起前摇，§9.4）。
    // 【对所有出口取最小值】而不是先锁定一个：只锁一个的话，
    // 选中玩家背面那格时，几个候选的曼哈顿距离会被拉平，又变回原地摆动。
    const exits = [];
    for(const option of dirs){
      const gx = state.player.x + option.dx;
      const gy = state.player.y + option.dy;
      if(tileAt(state.board, gx, gy) === D.TILE_EMPTY) exits.push({ x: gx, y: gy });
    }
    const toGoal = (x, y) => exits.length === 0
      ? distTo(x, y)                        // 玩家被完全封住时退回「靠近玩家」
      : Math.min(...exits.map(g => Math.abs(g.x - x) + Math.abs(g.y - y)));

    let best = null;
    for(const option of dirs){
      const nx = entity.x + option.dx;
      const ny = entity.y + option.dy;
      if(!ghostCanStandOn(state, nx, ny, entity.id)) continue;
      const empty = tileAt(state.board, nx, ny) === D.TILE_EMPTY;
      // 先按「是不是空地」排，再按离目标空地的距离排
      const score = (empty ? 0 : 1000) + toGoal(nx, ny);
      if(!best || score < best.score){
        best = { score, x: nx, y: ny, facing: facingOf(option) };
      }
    }
    if(!best) return stay;
    return { moved: true, x: best.x, y: best.y, facing: best.facing,
             cursor: state.combatCursor };
  }

  const dx = player.x - entity.x;
  const dy = player.y - entity.y;
  const preferX = Math.abs(dx) > Math.abs(dy);
  const options = preferX
    ? [{ dx: Math.sign(dx), dy: 0 }, { dx: 0, dy: Math.sign(dy) }]
    : [{ dx: 0, dy: Math.sign(dy) }, { dx: Math.sign(dx), dy: 0 }];
  for(const option of options){
    if(option.dx === 0 && option.dy === 0) continue;
    const nx = entity.x + option.dx;
    const ny = entity.y + option.dy;
    if(!ghostCanStandOn(state, nx, ny, entity.id)) continue;
    return { moved: true, x: nx, y: ny, facing: facingOf(option),
             cursor: state.combatCursor };
  }
  return stay;
}

// ---- T11 · 甲虫王：800ms 冲锋预告 → 直线高速冲锋 → 撞墙眩晕。
function beetleChargePath(state, entity, facing){
  const delta = DIRECTIONS[facing];
  const path = [];
  let x = entity.x + delta.dx, y = entity.y + delta.dy;
  while(tileAt(state.board, x, y) === D.TILE_EMPTY){
    path.push({ x, y });
    x += delta.dx; y += delta.dy;
  }
  return path;
}

function beetleKingSummons(state, boss, count){
  const candidates = [
    { x:1, y:3 }, { x:13, y:11 }, { x:3, y:1 }, { x:11, y:13 },
    { x:1, y:11 }, { x:13, y:3 }, { x:11, y:1 }, { x:3, y:13 }
  ];
  const out = [];
  for(const spot of candidates){
    if(out.length >= count) break;
    if(state.player.x === spot.x && state.player.y === spot.y) continue;
    if(state.entities.some(e => e.x === spot.x && e.y === spot.y)) continue;
    if(out.some(e => e.x === spot.x && e.y === spot.y)) continue;
    const spec = D.MONSTERS.beetle;
    out.push({
      id: `${boss.id}-summon-${state.tick}-${out.length + 1}`, kind:'beetle',
      x:spot.x, y:spot.y, facing:facingToward(spot, state.player), hp:spec.hp,
      state:'idle', stateUntilTick:0, moveReadyTick:state.tick,
      attackReadyTick:state.tick, noticeUntilTick:state.tick + msToTicks(D.NOTICE_WINDOW_MS),
      seenByPlayer:true, ownerId:boss.id
    });
  }
  return out;
}

function tickBeetleKing(state, ctx, entity){
  const spec = D.MONSTERS['boss-beetle-king'];
  const tick = state.tick;
  const events = [];
  let next = { ...entity };
  let damageToPlayer = 0;
  const spawns = [];

  if(!next.seenByPlayer || tick < next.noticeUntilTick){
    return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
  }

  if(next.hp < spec.summonBelowHp && tick >= (next.summonReadyTick || 0)){
    spawns.push(...beetleKingSummons(state, next, spec.summonCount));
    next.summonReadyTick = tick + msToTicks(spec.summonCooldownMs);
    if(spawns.length){
      events.push({ type:'boss:summon', tick, id:next.id, kind:'beetle', count:spawns.length });
    }
  }

  if(next.state === 'stunned'){
    if(tick < next.stateUntilTick){
      return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
    }
    next.state = 'alert';
  }

  if(next.state === 'charge-windup'){
    if(tick < next.stateUntilTick){
      return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
    }
    next.state = 'charge';
    events.push({ type:'boss:charge:start', tick, id:next.id, facing:next.facing });
  }

  if(next.state === 'charge'){
    const delta = DIRECTIONS[next.facing];
    const nx = next.x + delta.dx, ny = next.y + delta.dy;

    if(tileAt(state.board, nx, ny) !== D.TILE_EMPTY){
      next.state = 'stunned';
      next.stateUntilTick = tick + msToTicks(spec.stunMs);
      next.attackReadyTick = next.stateUntilTick;
      events.push({ type:'boss:stunned', tick, id:next.id, x:next.x, y:next.y,
                    untilTick:next.stateUntilTick });
      return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
    }

    if(state.player.x === nx && state.player.y === ny){
      damageToPlayer = spec.damage;
      next.state = 'alert';
      next.attackReadyTick = tick + msToTicks(spec.attackCdMs);
      events.push({ type:'boss:charge:hit', tick, id:next.id, x:nx, y:ny, damage:spec.damage });
      return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
    }

    if(state.entities.some(e => e.id !== next.id && e.x === nx && e.y === ny)){
      next.state = 'alert';
      next.attackReadyTick = tick + msToTicks(spec.attackCdMs);
      return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
    }

    next.x = nx; next.y = ny;
    events.push({ type:'boss:charge:step', tick, id:next.id, x:nx, y:ny });
    return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
  }

  if(tick >= next.attackReadyTick){
    next.facing = facingToward(next, state.player);
    next.state = 'charge-windup';
    next.stateUntilTick = tick + msToTicks(spec.windupMs);
    const path = beetleChargePath(state, next, next.facing);
    events.push({ type:'boss:charge:windup', tick, id:next.id, facing:next.facing,
                  untilTick:next.stateUntilTick, path });
  }

  return { entity:next, events, cursor:state.combatCursor, damageToPlayer, spawns };
}

// ---- T11 · 大鬼魂：慢追踪 + 影子分身 + 1000ms 叹息波。
function greatGhostCone(state, entity, facing, depth){
  const cells = [];
  const delta = DIRECTIONS[facing];
  const side = delta.dx === 0 ? { dx:1, dy:0 } : { dx:0, dy:1 };
  for(let d=1; d<=depth; d+=1){
    const spread = d - 1;
    for(let s=-spread; s<=spread; s+=1){
      const x = entity.x + delta.dx*d + side.dx*s;
      const y = entity.y + delta.dy*d + side.dy*s;
      if(tileAt(state.board,x,y) === D.TILE_PERMANENT) continue;
      cells.push({x,y});
    }
  }
  return cells;
}

function greatGhostShadows(state, boss, count){
  const spec=D.MONSTERS['ghost-shadow'];
  const candidates=[
    {x:boss.x-1,y:boss.y},{x:boss.x+1,y:boss.y},{x:boss.x,y:boss.y-1},{x:boss.x,y:boss.y+1},
    {x:boss.x-1,y:boss.y-1},{x:boss.x+1,y:boss.y-1},{x:boss.x-1,y:boss.y+1},{x:boss.x+1,y:boss.y+1}
  ];
  const out=[];
  for(const spot of candidates){
    if(out.length>=count) break;
    if(tileAt(state.board,spot.x,spot.y)===D.TILE_PERMANENT) continue;
    if(state.player.x===spot.x&&state.player.y===spot.y) continue;
    if(state.entities.some(e=>e.x===spot.x&&e.y===spot.y)) continue;
    if(out.some(e=>e.x===spot.x&&e.y===spot.y)) continue;
    out.push({
      id:`${boss.id}-shadow-${state.tick}-${out.length+1}`,kind:'ghost-shadow',
      x:spot.x,y:spot.y,facing:facingToward(spot,state.player),hp:spec.hp,
      state:'idle',stateUntilTick:0,moveReadyTick:state.tick,
      attackReadyTick:state.tick,noticeUntilTick:state.tick+msToTicks(D.NOTICE_WINDOW_MS),
      seenByPlayer:true,ownerId:boss.id
    });
  }
  return out;
}

function tickGreatGhost(state, ctx, entity){
  const spec=D.MONSTERS['boss-great-ghost'];
  const tick=state.tick;
  const events=[];
  let next={...entity};
  let cursor=state.combatCursor;
  let damageToPlayer=0;
  const spawns=[];

  if(!next.seenByPlayer || tick<next.noticeUntilTick){
    return {entity:next,events,cursor,damageToPlayer,spawns};
  }

  // 首次见面只启动 10 秒分身计时，不立刻糊玩家一脸小怪。
  if(!(next.summonReadyTick>0)){
    next.summonReadyTick=tick+msToTicks(spec.shadowCooldownMs);
  }else if(tick>=next.summonReadyTick){
    const existing=state.entities.filter(e=>e.kind==='ghost-shadow').length;
    const room=Math.max(0,spec.shadowCap-existing);
    if(room>0){
      const roll=combatRoll({...state,combatCursor:cursor},ctx,`ghost-shadow-count:${next.id}`);
      cursor=roll.cursor;
      const want=spec.shadowMinCount+
        Math.floor(roll.value*(spec.shadowMaxCount-spec.shadowMinCount+1));
      spawns.push(...greatGhostShadows(state,next,Math.min(room,want)));
      if(spawns.length){
        events.push({type:'boss:shadow:summon',tick,id:next.id,count:spawns.length});
      }
    }
    next.summonReadyTick=tick+msToTicks(spec.shadowCooldownMs);
  }

  if(next.state==='sigh-windup'){
    if(tick<next.stateUntilTick){
      return {entity:next,events,cursor,damageToPlayer,spawns};
    }
    const cells=greatGhostCone(state,next,next.facing,spec.sighDepth);
    if(cells.some(c=>c.x===state.player.x&&c.y===state.player.y)){
      damageToPlayer=spec.damage;
      events.push({type:'boss:sigh:hit',tick,id:next.id,damage:spec.damage});
    }else{
      events.push({type:'boss:sigh:miss',tick,id:next.id});
    }
    next.state='alert';
    next.attackReadyTick=tick+msToTicks(spec.attackCdMs);
    return {entity:next,events,cursor,damageToPlayer,spawns};
  }

  if(tick>=next.attackReadyTick){
    next.facing=facingToward(next,state.player);
    next.state='sigh-windup';
    next.stateUntilTick=tick+msToTicks(spec.windupMs);
    const cells=greatGhostCone(state,next,next.facing,spec.sighDepth);
    events.push({type:'boss:sigh:windup',tick,id:next.id,facing:next.facing,
                 untilTick:next.stateUntilTick,cells});
    return {entity:next,events,cursor,damageToPlayer,spawns};
  }

  if(tick>=next.moveReadyTick){
    const moved=stepPhasing({...state,combatCursor:cursor},ctx,next);
    cursor=moved.cursor;
    next.facing=moved.facing;
    if(moved.moved){
      next.x=moved.x; next.y=moved.y;
      next.moveReadyTick=tick+msToTicks(spec.moveCdMs);
    }
  }
  return {entity:next,events,cursor,damageToPlayer,spawns};
}

// ---- T11 · 鼹鼠王：钻地 / 落石 / 临时土坑。竞技场 tiles 永远不改。
function moleReservedCell(x,y){
  const profile=D.BOSS_ARENAS['boss-mole-king'];
  return (profile.reward.x===x&&profile.reward.y===y) ||
         (profile.exit.x===x&&profile.exit.y===y);
}

function moleHazardSafe(state,boss,x,y){
  if(tileAt(state.board,x,y)!==D.TILE_EMPTY) return false;
  if(moleReservedCell(x,y)) return false;
  if(state.player.x===x&&state.player.y===y) return false;
  if(boss.x===x&&boss.y===y) return false;
  return !state.entities.some(e=>e.id!==boss.id&&!moleUnderground(e)&&e.x===x&&e.y===y);
}

// 钻地目标是在 1.5 秒前挑的；冒头时玩家/召唤物可能已经走到那里。
// 冒头前重新挑离预告格最近的合法空格，避免 Boss 与玩家同格。
// 排序完全确定，不额外消费 RNG，也不改地形。
function moleEmergeCell(state,boss,targetX,targetY){
  const candidates=[];
  for(let y=1;y<state.board.h-1;y+=1){
    for(let x=1;x<state.board.w-1;x+=1){
      if(!moleHazardSafe(state,boss,x,y)) continue;
      candidates.push({x,y,d:Math.abs(x-targetX)+Math.abs(y-targetY)});
    }
  }
  candidates.sort((a,b)=>a.d-b.d||a.y-b.y||a.x-b.x);
  return candidates.length ? {x:candidates[0].x,y:candidates[0].y} : {x:boss.x,y:boss.y};
}

function moleBurrowTarget(state,ctx,boss,cursor){
  const candidates=[];
  for(let y=2;y<=12;y+=1){
    for(let x=2;x<=12;x+=1){
      if(tileAt(state.board,x,y)!==D.TILE_EMPTY) continue;
      if(moleReservedCell(x,y)) continue;
      if(state.player.x===x&&state.player.y===y) continue;
      if(state.entities.some(e=>e.id!==boss.id&&e.x===x&&e.y===y)) continue;
      if(Math.abs(state.player.x-x)+Math.abs(state.player.y-y)<4) continue;
      candidates.push({x,y});
    }
  }
  if(candidates.length===0) return {cell:{x:boss.x,y:boss.y},cursor};
  const roll=combatRoll({...state,combatCursor:cursor},ctx,`mole-burrow:${boss.id}`);
  const index=Math.min(candidates.length-1,Math.floor(roll.value*candidates.length));
  return {cell:candidates[index],cursor:roll.cursor};
}

function moleRockTargets(state,ctx,boss,cursor,count){
  const around=[
    {x:state.player.x,y:state.player.y},
    {x:state.player.x+1,y:state.player.y},{x:state.player.x-1,y:state.player.y},
    {x:state.player.x,y:state.player.y+1},{x:state.player.x,y:state.player.y-1},
    {x:state.player.x+1,y:state.player.y+1},{x:state.player.x-1,y:state.player.y-1},
    {x:state.player.x+1,y:state.player.y-1},{x:state.player.x-1,y:state.player.y+1}
  ].filter(c=>tileAt(state.board,c.x,c.y)===D.TILE_EMPTY &&
              !(c.x===boss.x&&c.y===boss.y) && !moleReservedCell(c.x,c.y));
  if(around.length<=count) return {cells:around,cursor};
  // 第一格固定压玩家当前位，剩余格用 combatCursor 旋转选取；重载仍可复现。
  const first=around.find(c=>c.x===state.player.x&&c.y===state.player.y);
  const rest=around.filter(c=>c!==first);
  const roll=combatRoll({...state,combatCursor:cursor},ctx,`mole-rocks:${boss.id}`);
  const start=Math.floor(roll.value*rest.length)%rest.length;
  const cells=first?[first]:[];
  for(let i=0;cells.length<count&&i<rest.length;i+=1){
    cells.push(rest[(start+i)%rest.length]);
  }
  return {cells,cursor:roll.cursor};
}

function tickMoleKing(state,ctx,entity){
  const spec=D.MONSTERS['boss-mole-king'];
  const tick=state.tick;
  const events=[];
  let next={...entity,hazards:(entity.hazards||[]).filter(h=>h.untilTick>tick)};
  let cursor=state.combatCursor;
  let damageToPlayer=0;

  // 土坑踩中立即消失；即使本帧处于无敌也不能留下来反复碰瓷。
  const pit=(next.hazards||[]).find(h=>h.x===state.player.x&&h.y===state.player.y);
  if(pit){
    next.hazards=next.hazards.filter(h=>h!==pit);
    damageToPlayer=spec.pitDamage;
    events.push({type:'boss:pit:trigger',tick,id:next.id,x:pit.x,y:pit.y,damage:spec.pitDamage});
    return {entity:next,events,cursor,damageToPlayer,spawns:[]};
  }

  if(!next.seenByPlayer || tick<next.noticeUntilTick){
    return {entity:next,events,cursor,damageToPlayer,spawns:[]};
  }

  if(next.state==='burrowed'){
    if(tick<next.phaseUntilTick){
      return {entity:next,events,cursor,damageToPlayer,spawns:[]};
    }
    next.state='burrow-warning';
    events.push({type:'boss:burrow:warning',tick,id:next.id,
                 x:next.burrowTargetX,y:next.burrowTargetY,untilTick:next.stateUntilTick});
    return {entity:next,events,cursor,damageToPlayer,spawns:[]};
  }

  if(next.state==='burrow-warning'){
    if(tick<next.stateUntilTick){
      return {entity:next,events,cursor,damageToPlayer,spawns:[]};
    }
    const old={x:next.x,y:next.y};
    const emerged=moleEmergeCell(state,next,next.burrowTargetX,next.burrowTargetY);
    next.x=emerged.x;
    next.y=emerged.y;
    next.state='alert';
    next.attackReadyTick=tick+msToTicks(spec.attackCdMs);
    next.actionCount=(next.actionCount||0)+1;
    if(moleHazardSafe(state,next,old.x,old.y)){
      next.hazards=[...(next.hazards||[]),
        {x:old.x,y:old.y,untilTick:tick+msToTicks(spec.pitLifetimeMs)}];
      events.push({type:'boss:pit:create',tick,id:next.id,x:old.x,y:old.y,
                   untilTick:tick+msToTicks(spec.pitLifetimeMs)});
    }
    events.push({type:'boss:burrow:emerge',tick,id:next.id,x:next.x,y:next.y});
    return {entity:next,events,cursor,damageToPlayer,spawns:[]};
  }

  if(next.state==='rock-windup'){
    if(tick<next.stateUntilTick){
      return {entity:next,events,cursor,damageToPlayer,spawns:[]};
    }
    const targets=next.rockTargets||[];
    if(targets.some(c=>c.x===state.player.x&&c.y===state.player.y)){
      damageToPlayer=spec.rockDamage;
      events.push({type:'boss:rock:hit',tick,id:next.id,damage:spec.rockDamage});
    }else{
      events.push({type:'boss:rock:miss',tick,id:next.id});
    }
    next.rockTargets=[];
    next.state='alert';
    next.attackReadyTick=tick+msToTicks(spec.attackCdMs);
    next.actionCount=(next.actionCount||0)+1;
    return {entity:next,events,cursor,damageToPlayer,spawns:[]};
  }

  if(tick>=next.attackReadyTick){
    const action=(next.actionCount||0)%2;
    if(action===0){
      const picked=moleBurrowTarget(state,ctx,next,cursor);
      cursor=picked.cursor;
      next.state='burrowed';
      next.burrowTargetX=picked.cell.x;
      next.burrowTargetY=picked.cell.y;
      next.phaseUntilTick=tick+msToTicks(spec.burrowMs-spec.emergeWarningMs);
      next.stateUntilTick=tick+msToTicks(spec.burrowMs);
      events.push({type:'boss:burrow:start',tick,id:next.id,untilTick:next.stateUntilTick});
    }else{
      const countRoll=combatRoll({...state,combatCursor:cursor},ctx,`mole-rock-count:${next.id}`);
      cursor=countRoll.cursor;
      const count=spec.rockMinCount+
        Math.floor(countRoll.value*(spec.rockMaxCount-spec.rockMinCount+1));
      const picked=moleRockTargets(state,ctx,next,cursor,count);
      cursor=picked.cursor;
      next.rockTargets=picked.cells;
      next.state='rock-windup';
      next.stateUntilTick=tick+msToTicks(spec.rockWindupMs);
      events.push({type:'boss:rock:windup',tick,id:next.id,untilTick:next.stateUntilTick,
                   cells:next.rockTargets});
    }
  }
  return {entity:next,events,cursor,damageToPlayer,spawns:[]};
}

function tickBeetle(state, ctx, entity){
  const spec = D.MONSTERS[entity.kind] || D.MONSTERS.beetle;
  const tick = state.tick;
  const events = [];
  let next = { ...entity };
  let cursor = state.combatCursor;
  let damageToPlayer = 0;

  // 反偷袭静止窗口：既不能移动也不能攻击
  if(tick < next.noticeUntilTick){
    return { entity: next, events, cursor, damageToPlayer };
  }

  const player = state.player;
  const distance = chebyshev(next, player);

  // windup 结束 → 出手
  if(next.state === 'windup'){
    if(tick < next.stateUntilTick) return { entity: next, events, cursor, damageToPlayer };
    next.state = 'attack';
    next.attackReadyTick = tick + msToTicks(spec.attackCdMs);
    next.facing = facingToward(next, player);

    if(spec.ai === 'turret'){
      // 前摇结束时重新确认射线：这半秒里玩家可能已经躲到墙后，
      // 那就空放一次 —— 躲开预警必须真的有用。
      const dir = shotLineTo(state, next, player, spec.shotRange);
      if(dir){
        next.facing = dir;
        // 一次前摇只出一发，不做弹幕
        events.push({ type: 'projectile:spawn', tick, id: next.id,
                      x: next.x, y: next.y, facing: dir, range: spec.shotRange });
      }
      next.state = 'alert';
      return { entity: next, events, cursor, damageToPlayer, spawn: dir ? { facing: dir } : null };
    }

    // spec §9.4：鬼魂在墙内造成的伤害【恒为 0】。这里再挡一次 ——
    // 起前摇那边已经拦过，但状态可能被存档 / 外部构造直接塞成 windup，
    // 伤害结算点必须自己也成立，不能依赖上游。
    if(orthAdjacent(next, player) && !ghostInWall(state, next)){
      damageToPlayer = spec.damage;
      events.push({ type: 'entity:attack', tick, id: next.id, x: next.x, y: next.y });
    }
    next.state = 'alert';
    return { entity: next, events, cursor, damageToPlayer };
  }

  // 残血逃跑（spec §9.3 老鼠：HP <= 1 时逃跑）。
  // 放在感知判定之前：已经怕了就不该因为「玩家走远了」又变回 idle 继续贴上来。
  if(spec.fleeAtHp !== undefined && next.hp <= spec.fleeAtHp){
    next.state = 'flee';
    if(tick >= next.moveReadyTick){
      const away = stepAway({ ...state, combatCursor: cursor }, ctx, next);
      cursor = away.cursor;
      next.facing = away.facing;
      if(away.moved){
        next.x = away.x;
        next.y = away.y;
        next.moveReadyTick = tick + msToTicks(spec.moveCdMs);
      }
    }
    return { entity: next, events, cursor, damageToPlayer };
  }

  // 感知：进入警戒半径转 alert；出了半径回 idle。
  // 鬼魂的半径可被幽灵灯压低（spec §9.4：7 → 5），所以走统一的读取位。
  const alertRadius = spec.ai === 'phaser' ? ghostAlertRadius(state) : spec.alertRadius;
  if(distance > alertRadius){
    next.state = 'idle';
    return { entity: next, events, cursor, damageToPlayer };
  }
  if(next.state === 'idle') next.state = 'alert';

  // 蜘蛛：有合法直线射线且冷却就绪 → 起前摇（450ms 的明显预告，够玩家躲）
  if(spec.ai === 'turret'){
    const dir = shotLineTo(state, next, player, spec.shotRange);
    if(dir && tick >= next.attackReadyTick){
      next.state = 'windup';
      next.stateUntilTick = tick + msToTicks(spec.windupMs);
      next.facing = dir;
      events.push({ type: 'entity:windup', tick, id: next.id, x: next.x, y: next.y,
                    untilTick: next.stateUntilTick });
      return { entity: next, events, cursor, damageToPlayer };
    }
  }

  // 相邻且攻击冷却就绪 → 起前摇（明显预告，spec 要求看得见）。
  // 鬼魂必须先移动到 . 格上才能起前摇（spec §9.4）。
  const wallBound = ghostInWall(state, next);
  if(orthAdjacent(next, player) && tick >= next.attackReadyTick && !wallBound){
    next.state = 'windup';
    // 前摇从本 tick 起算，满 windupMs 才出手（tick < stateUntilTick 期间保持静止）
    next.stateUntilTick = tick + msToTicks(spec.windupMs);
    next.facing = facingToward(next, player);
    events.push({ type: 'entity:windup', tick, id: next.id, x: next.x, y: next.y,
                  untilTick: next.stateUntilTick });
    return { entity: next, events, cursor, damageToPlayer };
  }

  // 接近：走法按 spec.ai 分派。甲虫直线压近，老鼠侧向绕路，鬼魂穿墙。
  // 通常贴脸就不再移动（该起前摇了），但墙内的鬼魂是例外：
  // 它贴着脸也起不了前摇（§9.4），不放它动就会永远卡在墙里干瞪眼。
  if((!orthAdjacent(next, player) || wallBound) && tick >= next.moveReadyTick){
    const walk = spec.ai === 'skirmisher' ? stepFlank
               : spec.ai === 'turret' ? ((st, c, e) => stepLeashed(st, c, e, spec))
               : spec.ai === 'phaser' ? stepPhasing
               : stepToward;
    const moved = walk({ ...state, combatCursor: cursor }, ctx, next);
    cursor = moved.cursor;
    next.facing = moved.facing;
    if(moved.moved){
      next.x = moved.x;
      next.y = moved.y;
      next.moveReadyTick = tick + msToTicks(spec.moveCdMs);
    }
  }
  return { entity: next, events, cursor, damageToPlayer };
}

// spec §9.5 反偷袭：怪物「第一次被玩家看见」时获得 500ms 静止窗口。
// 只需要每只怪自己的 seenByPlayer 一个布尔位，不需要上一帧的整张掩码。
function noticePass(state){
  const events = [];
  let changed = false;
  const entities = state.entities.map(entity => {
    if(entity.seenByPlayer) return entity;
    if(!isCellVisible(state, entity.x, entity.y)) return entity;
    changed = true;
    events.push({ type: 'entity:notice', tick: state.tick, id: entity.id,
                  kind: entity.kind, x: entity.x, y: entity.y });
    return {
      ...entity,
      seenByPlayer: true,
      noticeUntilTick: state.tick + msToTicks(D.NOTICE_WINDOW_MS)
    };
  });
  if(!changed) return { state, events };
  return { state: { ...state, entities }, events };
}

function tickEntities(state, ctx){
  if(!Array.isArray(state.entities) || state.entities.length === 0){
    return { state, events: [] };
  }
  // 玩家已死：AI 整体停摆，不再移动也不再造成伤害
  if(state.status !== 'active') return { state, events: [] };

  // notice 必须在 AI 之前结算，否则刚被看见的怪会在同一 tick 就动起来
  const noticed = noticePass(state);
  state = noticed.state;
  const events = [...noticed.events];
  let cursor = state.combatCursor;
  let working = state;
  const updated = [];

  const spawned = [];
  let serial = 0;
  for(const entity of state.entities){
    // 投射物走自己的一套：每 tick 前进一格，撞墙 / 命中 / 飞满射程就消失。
    if(entity.kind === 'projectile'){
      const shot = tickProjectile({ ...working, combatCursor: cursor }, entity);
      events.push(...shot.events);
      updated.push(shot.entity);          // null = 本 tick 消失，下面统一过滤
      working = { ...working, entities: updated.filter(Boolean)
        .concat(state.entities.slice(updated.length)) };
      if(shot.damageToPlayer > 0){
        const hurt = resolveDamage({ ...working, combatCursor: cursor }, shot.damageToPlayer, entity.id);
        working = hurt.state;
        events.push(...hurt.events);
        if(working.status !== 'active') break;
      }
      continue;
    }

    const result = entity.kind === 'boss-beetle-king'
      ? tickBeetleKing({ ...working, combatCursor: cursor }, ctx, entity)
      : entity.kind === 'boss-great-ghost'
        ? tickGreatGhost({ ...working, combatCursor: cursor }, ctx, entity)
        : entity.kind === 'boss-mole-king'
          ? tickMoleKing({ ...working, combatCursor: cursor }, ctx, entity)
          : tickBeetle({ ...working, combatCursor: cursor }, ctx, entity);
    cursor = result.cursor;
    events.push(...result.events);
    updated.push(result.entity);
    working = { ...working, entities: updated.filter(Boolean)
      .concat(state.entities.slice(updated.length)) };

    // 蜘蛛开火：投射物在下一 tick 才开始飞，本 tick 只是出现在蜘蛛前方一格。
    if(result.spawn){
      const delta = DIRECTIONS[result.spawn.facing];
      const sx = result.entity.x + delta.dx;
      const sy = result.entity.y + delta.dy;
      if(tileAt(working.board, sx, sy) === D.TILE_EMPTY){
        serial += 1;
        spawned.push({ id: `${entity.id}-shot-${state.tick}-${serial}`, kind: 'projectile',
                       x: sx, y: sy, facing: result.spawn.facing,
                       hp: D.MONSTERS.projectile.hp, state: 'attack', stateUntilTick: 0,
                       moveReadyTick: 0, attackReadyTick: 0,
                       noticeUntilTick: 0, seenByPlayer: true,
                       life: D.MONSTERS.spider.shotRange - 1, ownerId: entity.id });
      }
    }

    if(Array.isArray(result.spawns) && result.spawns.length){
      spawned.push(...result.spawns);
    }

    if(result.damageToPlayer > 0){
      const hurt = resolveDamage({ ...working, combatCursor: cursor }, result.damageToPlayer, entity.id);
      working = hurt.state;
      events.push(...hurt.events);
      if(working.status !== 'active') break;
    }
  }

  const merged = updated.filter(Boolean)
    .concat(state.entities.slice(updated.length))
    .concat(spawned);
  return { state: { ...working, entities: merged, combatCursor: cursor }, events };
}

function advanceTick(state, ctx){
  const decayed = decayCracks(state);
  const revealed = revealAround(decayed.state);
  const ai = tickEntities(revealed.state, ctx);
  return {
    state: { ...ai.state, tick: ai.state.tick + 1 },
    events: [...decayed.events, ...revealed.events, ...ai.events]
  };
}

function step(state, batch, ctx){
  requireCtx(ctx);
  const { intents, ticks } = validateBatch(batch);
  const events = [];
  let next = state;
  // run:start 由 tick 0 推导，无需额外状态，重放与载入都不会重复发出。
  if(next.tick === 0) events.push({ type: 'run:start', tick: 0, floor: next.floor });
  for(let i = 0; i < ticks; i += 1){
    // spec §8.1：intents 只在本批第一个 tick 被消费，且消费发生在推进之前。
    if(i === 0){
      for(const action of intents){
        const applied = applyIntent(next, action, ctx);
        next = applied.state;
        events.push(...applied.events);
      }
    }
    const advanced = advanceTick(next, ctx);
    next = advanced.state;
    events.push(...advanced.events);
  }
  return { state: next, events };
}

// 派生纯函数：当前这一刻哪些格在视野内（区别于 discovered 的永久记忆）。
// 不是 RunState 字段，只从 state 推导，视图层用它区分「正在看见」与「记得」。
function visibleMask(state){
  const board = state.board;
  const chars = new Array(board.w * board.h).fill('0');
  for(let y = 0; y < board.h; y += 1){
    for(let x = 0; x < board.w; x += 1){
      if(isCellVisible(state, x, y)) chars[y * board.w + x] = '1';
    }
  }
  return chars.join('');
}

function settleRun(state){
  if(!state || (state.status !== 'dead' && state.status !== 'cleared')){
    return { carried:0, codexDelta:emptyCodexSeen() };
  }
  const seen=(state.flags&&state.flags.codexSeen)||emptyCodexSeen();
  const codexDelta={
    monsters:[...(seen.monsters||[])],
    items:[...(seen.items||[])],
    events:[...(seen.events||[])],
    bosses:[...(seen.bosses||[])]
  };
  const carried=state.status==='cleared'
    ? Math.max(0,Math.floor(state.shards||0))
    : Math.floor(Math.max(0,state.shards||0)/2);
  return { carried, codexDelta };
}

function legalActions(state){
  if(!state || state.status !== 'active') return [];
  const out=['move:up','move:down','move:left','move:right','attack'];
  const selected=state.player.selectedConsumable;
  if(selected && state.player.consumables && state.player.consumables[selected] > 0) out.push('use');
  if(canDescend(state)) out.push('descend');
  for(const id of D.CONSUMABLE_ORDER){
    if(state.player.consumables && state.player.consumables[id] > 0) out.push(`switch_item:${id}`);
  }
  return out;
}

function observeTelegraphs(state){
  const out=[];
  for(const entity of (state.entities||[])){
    if(entity.kind==='boss-beetle-king' && entity.state==='charge-windup'){
      const ticksRemaining=Math.max(0,(entity.stateUntilTick||0)-state.tick);
      for(const cell of beetleChargePath(state,entity,entity.facing)){
        out.push({kind:'boss-charge',x:cell.x,y:cell.y,ticksRemaining});
      }
    }
    if(entity.kind==='boss-great-ghost' && entity.state==='sigh-windup'){
      const ticksRemaining=Math.max(0,(entity.stateUntilTick||0)-state.tick);
      const spec=D.MONSTERS['boss-great-ghost'];
      for(const cell of greatGhostCone(state,entity,entity.facing,spec.sighDepth)){
        out.push({kind:'boss-sigh',x:cell.x,y:cell.y,ticksRemaining});
      }
    }
    if(entity.kind==='boss-mole-king'){
      for(const hazard of (entity.hazards||[])){
        const ticksRemaining=Math.max(0,(hazard.untilTick||0)-state.tick);
        if(ticksRemaining>0) out.push({kind:'mole-pit',x:hazard.x,y:hazard.y,ticksRemaining});
      }
      if(entity.state==='burrow-warning'){
        out.push({
          kind:'mole-rise',
          x:entity.burrowTargetX,y:entity.burrowTargetY,
          ticksRemaining:Math.max(0,(entity.stateUntilTick||0)-state.tick)
        });
      }
      if(entity.state==='rock-windup'){
        const ticksRemaining=Math.max(0,(entity.stateUntilTick||0)-state.tick);
        for(const cell of (entity.rockTargets||[])){
          out.push({kind:'mole-rock',x:cell.x,y:cell.y,ticksRemaining});
        }
      }
    }
  }
  return out;
}

function observe(state){
  const remembered=(state.board.discovered||'').split('');
  const tiles=state.board.tiles;
  const visible=remembered.map((v,i)=>v==='1'?tiles[i]:'?').join('');
  const now=visibleMask(state);
  const telegraphStates=new Set(['windup','charge-windup','sigh-windup','rock-windup']);
  const entities=(state.entities||[]).filter(entity=>{
    if(!entity.seenByPlayer || moleUnderground(entity)) return false;
    const index=entity.y*state.board.w+entity.x;
    if(ghostInWall(state,entity)){
      return ghostRevealed(state) && remembered[index]==='1';
    }
    return now[index]==='1';
  }).map(entity=>{
    const out={id:entity.id,kind:entity.kind,x:entity.x,y:entity.y,state:entity.state};
    const noticeTicksRemaining=Math.max(0,(entity.noticeUntilTick||0)-state.tick);
    if(noticeTicksRemaining>0) out.noticeTicksRemaining=noticeTicksRemaining;
    if(telegraphStates.has(entity.state)){
      const telegraphTicksRemaining=Math.max(0,(entity.stateUntilTick||0)-state.tick);
      if(telegraphTicksRemaining>0) out.telegraphTicksRemaining=telegraphTicksRemaining;
    }
    return out;
  });
  const objects=(state.objects||[]).filter(obj=>{
    const index=obj.y*state.board.w+obj.x;
    return remembered[index]==='1';
  }).map(obj=>{
    const out={id:obj.id,kind:obj.kind,x:obj.x,y:obj.y};
    if(obj.kind==='chest') out.opened=isResolved(state,obj.id);
    if(obj.kind==='event'){
      out.used=isResolved(state,obj.id);
      // 浏览器给每一类事件格单独上色（.eventspot.shrine / .ghost-merchant / ...），
      // 所以「这格是什么事件」本来就是玩家已探索后看得见的信息，不是隐藏内容。
      // 隐藏的是它的【内容】（神龛选项 / 商人库存 / 背包物品），那些仍然只在踩上去时才算。
      if(obj.eventType) out.eventType=obj.eventType;
    }
    if(obj.kind==='rest') out.used=!!(state.flags&&state.flags.restClaimed);
    return out;
  });
  const ladder=state.board.ladder&&state.board.ladder.discovered
    ? {x:state.board.ladder.x,y:state.board.ladder.y}
    : null;
  const exit=state.board.exit ? {x:state.board.exit.x,y:state.board.exit.y} : null;
  return {
    floor:state.floor,status:state.status,
    hp:{halves:state.player.hpHalves,max:state.player.maxHpHalves},
    shards:state.shards||0,
    player:{
      x:state.player.x,y:state.player.y,facing:state.player.facing,
      selectedConsumable:state.player.selectedConsumable||null
    },
    board:{w:state.board.w,h:state.board.h,visible,ladder,exit},
    entities,objects,
    telegraphs:observeTelegraphs(state),
    // 感知标记与浏览器同门：结算态不再画（app.js 的 status === 'active' 分支）。
    sensed:state.status==='active'
      ? sensedMarkers(state)
      : {ladder:null,chests:[],monsters:[]},
    inventory:{...(state.player.consumables||{})},
    equipment:{...(state.player.equipment||{})},
    perks:{...(state.player.perks||{})},
    legalActions:legalActions(state)
  };
}

const UnderTheBedSim = Object.freeze({
  Actions,
  newRun,
  step,
  visibleMask,
  canDescend,
  legalActions,
  observe,
  perkLevel,
  perkValue,
  attackCooldownMs,
  moveCooldownMs,
  digCooldownMs,
  meleeReach,
  meleeProfile,
  senseRadius,
  trinketSenseRadius,
  sensedMarkers,
  consumableDropChance,
  ghostRevealed,
  ghostAlertRadius,
  ghostInWall,
  moleUnderground,
  chestBonusPerkChance,
  resolveDamage,
  grantConsumable,
  grantPerk,
  rollChest,
  substituteWaste,
  equipmentRank,
  rollPerk,
  rollEquipment,
  rollMonsterDrop,
  rollHidden,
  rollBoss,
  rollEvent,
  rollShrine,
  rollPack,
  rollMerchant,
  rollHoleDestination,
  eventTypeOf,
  settleRun,
  slotOf,
  offeredEquipment,
  equipItem,
  equipWeapon,
  equipArmor,
  equipTrinket,
  applyAction(state, action, ctx){
    // 同一个 ctx 原样转交，不在这里重建或补默认值
    return step(state, { intents: [action], ticks: 1 }, ctx);
  }
});

if (typeof module !== 'undefined' && module.exports) { module.exports = UnderTheBedSim; }
