// 《床底下有什么》地图生成与不变量校验（design spec §6）
// 纯函数。随机只来自显式传入的 rng。

const UnderTheBedMapgen = (function(){
  const DELTAS = [[0, -1], [0, 1], [-1, 0], [1, 0]];   // 4 邻接，对角不算

  function isPassableTerrain(tile){
    // 可挖或已空：全部属于「非永久格」，I1 就建立在这个集合上。
    return tile !== '#';
  }

  // spec §6.3 I1：非 '#' 格在 4 邻接下的连通分量数。唯一分量时返回 1。
  function componentCount(tiles, w, h){
    const seen = new Uint8Array(w * h);
    let count = 0;
    for(let start = 0; start < w * h; start += 1){
      if(seen[start] || !isPassableTerrain(tiles[start])) continue;
      count += 1;
      const queue = [start];
      seen[start] = 1;
      while(queue.length){
        const index = queue.pop();
        const x = index % w;
        const y = (index - x) / w;
        for(const [dx, dy] of DELTAS){
          const nx = x + dx;
          const ny = y + dy;
          if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nIndex = ny * w + nx;
          if(seen[nIndex] || !isPassableTerrain(tiles[nIndex])) continue;
          seen[nIndex] = 1;
          queue.push(nIndex);
        }
      }
    }
    return count;
  }

  // 「挖掘路径距离」：可穿 . s h H，不可穿 #。不可达返回 null。
  function pathDistance(tiles, w, h, from, to){
    const startIndex = from.y * w + from.x;
    const goalIndex = to.y * w + to.x;
    if(!isPassableTerrain(tiles[startIndex]) || !isPassableTerrain(tiles[goalIndex])) return null;
    if(startIndex === goalIndex) return 0;

    const dist = new Int32Array(w * h).fill(-1);
    dist[startIndex] = 0;
    let queue = [startIndex];
    while(queue.length){
      const next = [];
      for(const index of queue){
        const x = index % w;
        const y = (index - x) / w;
        for(const [dx, dy] of DELTAS){
          const nx = x + dx;
          const ny = y + dy;
          if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nIndex = ny * w + nx;
          if(dist[nIndex] !== -1 || !isPassableTerrain(tiles[nIndex])) continue;
          dist[nIndex] = dist[index] + 1;
          if(nIndex === goalIndex) return dist[nIndex];
          next.push(nIndex);
        }
      }
      queue = next;
    }
    return null;
  }

  // 返回 from -> to 的一条最短挖掘路径（含端点）；不可达返回 null。
  function shortestPath(tiles, w, h, from, to){
    const startIndex = from.y * w + from.x;
    const goalIndex = to.y * w + to.x;
    if(!isPassableTerrain(tiles[startIndex]) || !isPassableTerrain(tiles[goalIndex])) return null;
    const prev = new Int32Array(w * h).fill(-2);
    prev[startIndex] = -1;
    let queue = [startIndex];
    while(queue.length){
      const next = [];
      for(const index of queue){
        if(index === goalIndex){
          const path = [];
          let cur = index;
          while(cur !== -1){ path.push({ x: cur % w, y: (cur - (cur % w)) / w }); cur = prev[cur]; }
          return path.reverse();
        }
        const x = index % w;
        const y = (index - x) / w;
        for(const [dx, dy] of DELTAS){
          const nx = x + dx;
          const ny = y + dy;
          if(nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nIndex = ny * w + nx;
          if(prev[nIndex] !== -2 || !isPassableTerrain(tiles[nIndex])) continue;
          prev[nIndex] = index;
          next.push(nIndex);
        }
      }
      queue = next;
    }
    return null;
  }

  // ---- spec §6.2 九步生成流程 ----

  function attempt(D, Rng, runSeed, floor, retryIndex){
    const W = D.BOARD_W, H = D.BOARD_H;
    const rng = Rng.derive(runSeed, 'layout', floor, retryIndex);
    const params = D.paramsForFloor(floor);
    const interior = (W - 2) * (H - 2);
    const idx = (x, y) => y * W + x;

    // 1. 外圈置 #，内部初始化为松土
    const tiles = new Array(W * H);
    for(let y = 0; y < H; y += 1){
      for(let x = 0; x < W; x += 1){
        const onRing = x === 0 || y === 0 || x === W - 1 || y === H - 1;
        tiles[idx(x, y)] = onRing ? D.TILE_PERMANENT : D.TILE_SOFT;
      }
    }

    // 2. 出生点：3x3 邻域必须整体落在内部，故取 [2, W-3]
    const spawn = {
      x: 2 + Rng.intBelow(rng, W - 4),
      y: 2 + Rng.intBelow(rng, H - 4)
    };
    const inSpawnBlock = (x, y) =>
      Math.abs(x - spawn.x) <= 1 && Math.abs(y - spawn.y) <= 1;
    for(let dy = -1; dy <= 1; dy += 1){
      for(let dx = -1; dx <= 1; dx += 1) tiles[idx(spawn.x + dx, spawn.y + dy)] = D.TILE_EMPTY;
    }

    // 3. 空地腔室：随机游走 + 小矩形，把松土雕成空地，直到达到空地配额
    const emptyQuota = Math.round(params.empty * interior);
    let emptyCount = 9;
    let walker = { x: spawn.x, y: spawn.y };
    let guard = 0;
    while(emptyCount < emptyQuota && guard < 6000){
      guard += 1;
      if(Rng.intBelow(rng, 12) === 0){
        // 偶尔挖一个 2x2 / 3x2 小腔室，形成开阔区
        const rw = 2 + Rng.intBelow(rng, 2);
        const rh = 2;
        const rx = 1 + Rng.intBelow(rng, W - 2 - rw);
        const ry = 1 + Rng.intBelow(rng, H - 2 - rh);
        for(let y = ry; y < ry + rh && emptyCount < emptyQuota; y += 1){
          for(let x = rx; x < rx + rw && emptyCount < emptyQuota; x += 1){
            if(tiles[idx(x, y)] === D.TILE_SOFT){ tiles[idx(x, y)] = D.TILE_EMPTY; emptyCount += 1; }
          }
        }
        walker = { x: rx, y: ry };
        continue;
      }
      const [dx, dy] = DELTAS[Rng.intBelow(rng, 4)];
      const nx = walker.x + dx;
      const ny = walker.y + dy;
      if(nx < 1 || ny < 1 || nx > W - 2 || ny > H - 2){
        walker = { x: spawn.x, y: spawn.y };
        continue;
      }
      walker = { x: nx, y: ny };
      if(tiles[idx(nx, ny)] === D.TILE_SOFT){ tiles[idx(nx, ny)] = D.TILE_EMPTY; emptyCount += 1; }
    }

    // 4. 硬墙：把部分松土升级为硬土，避开出生 3x3
    const softCells = [];
    for(let y = 1; y < H - 1; y += 1){
      for(let x = 1; x < W - 1; x += 1){
        if(tiles[idx(x, y)] === D.TILE_SOFT && !inSpawnBlock(x, y)) softCells.push({ x, y });
      }
    }
    const shuffledSoft = Rng.shuffle(rng, softCells);
    const hardQuota = Math.round(params.hard * interior);
    let cursor = 0;
    for(let n = 0; n < hardQuota && cursor < shuffledSoft.length; n += 1, cursor += 1){
      const cell = shuffledSoft[cursor];
      tiles[idx(cell.x, cell.y)] = D.TILE_HARD;
    }

    // 5. 永久障碍：逐个放置，每放一个立即校验 I1，破坏则回退；
    //    连续失败 PERMANENT_FAIL_LIMIT 次则停止放置，接受较低配额（绝不放宽 I1）。
    // 永久格配额是【上限】不是目标：I6 断言 perm/interior 不得超过 params.permanent。
    // 用 round 会在某些比例上自己越界 —— 例如 0.11 × 169 = 18.59 → 19，
    // 而 19/169 = 0.1124 已经超过 0.11，于是整层被 I6 判死、次次掉兜底模板。
    // 取 floor 才能保证「配额本身永远满足它要守的不变量」。
    const permQuota = Math.floor(params.permanent * interior);
    let placed = 0;
    let consecutiveFailures = 0;
    for(; cursor < shuffledSoft.length && placed < permQuota; cursor += 1){
      const cell = shuffledSoft[cursor];
      const at = idx(cell.x, cell.y);
      if(tiles[at] !== D.TILE_SOFT) continue;
      tiles[at] = D.TILE_PERMANENT;
      if(componentCount(tiles.join(''), W, H) === 1){
        placed += 1;
        consecutiveFailures = 0;
      }else{
        tiles[at] = D.TILE_SOFT;           // 回退该候选点
        consecutiveFailures += 1;
        if(consecutiveFailures >= D.PERMANENT_FAIL_LIMIT) break;
      }
    }

    // 6. 梯子：在与出生点挖掘路径距离 >= LADDER_MIN_DISTANCE 的格中选一格，置空地
    let text = tiles.join('');
    const candidates = [];
    for(let y = 1; y < H - 1; y += 1){
      for(let x = 1; x < W - 1; x += 1){
        if(tiles[idx(x, y)] === D.TILE_PERMANENT || inSpawnBlock(x, y)) continue;
        const d = pathDistance(text, W, H, spawn, { x, y });
        if(d !== null && d >= D.LADDER_MIN_DISTANCE) candidates.push({ x, y });
      }
    }
    if(candidates.length === 0) return null;
    const ladder = Rng.pick(rng, candidates);
    tiles[idx(ladder.x, ladder.y)] = D.TILE_EMPTY;
    text = tiles.join('');

    // 7. 隐藏区：一个被可挖墙包裹的 2x2 / 3x2 空腔，不与主线最短挖掘路径相交。
    //    T9：出现概率按 spec §17.3「隐藏区概率」一列分层；每层最多 1 个。
    const mainPath = shortestPath(text, W, H, spawn, ladder) || [];
    const onMainPath = new Set(mainPath.map(p => `${p.x},${p.y}`));
    const wantsHidden = rng() < D.hiddenChanceForFloor(floor);
    const hidden = wantsHidden
      ? carveHidden(D, Rng, rng, tiles, W, H, onMainPath, ladder, inSpawnBlock)
      : null;
    text = tiles.join('');

    // 8. 怪物与内容：T10 已把六类事件正式接入；高层拥挤时的间距降级见 §6.2。
    const entities = placeMonsters(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden);
    // T6：保底强化。正式的宝箱掉落在 T8，这里只放 spec §17.3 的保底数量。
    const perkDrops = placePerkDrops(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden, entities);
    // T7：装备对象。放在强化之后，共用同一条 rng 流，落位不与怪物 / 强化 / 梯子重叠。
    const equipDrops = placeEquipmentDrops(D, Rng, rng, tiles, W, H, floor, spawn, ladder,
                                           hidden, entities, perkDrops);
    // T8：宝箱。与强化 / 装备共用候选集，彼此不重叠。
    const chests = placeChests(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden,
                               entities, [...perkDrops, ...equipDrops]);
    // T8：隐藏区内容。放哪几种由 hidden:{floor} 键控（spec §5.2），
    // 具体是什么再由各自的 objectId 派生 —— ObjectState 依旧不存内容。
    const hiddenObjects = placeHidden(D, runSeed, floor, hidden, ladder,
                                      [...perkDrops, ...equipDrops, ...chests], entities);
    // T10：事件对象正式带 eventType；位置走 layout，类型 / 内容走独立 keyed 流。
    const events = placeEvents(D, Rng, rng, runSeed, tiles, W, H, floor, spawn, ladder, hidden,
                               entities, [...perkDrops, ...equipDrops, ...chests, ...hiddenObjects]);
    if(events.length !== D.eventsForFloor(floor)) return null;
    // T9：第 5 层固定 1 个休息点（spec §17.3）
    const rest = placeRest(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden, entities,
                           [...perkDrops, ...equipDrops, ...chests, ...hiddenObjects, ...events]);
    text = tiles.join('');
    const objects = [{ id: `f${floor}-ladder`, kind: 'ladder', x: ladder.x, y: ladder.y },
                     ...perkDrops, ...equipDrops, ...chests, ...hiddenObjects, ...events, ...rest];

    return {
      board: {
        w: W, h: H, tiles: text, crack: {},
        ladder: { x: ladder.x, y: ladder.y, discovered: false },
        hidden, retryIndex
      },
      spawn, entities, objects, usedTemplate: false
    };
  }

  function placeMonsters(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden){
    const idx = (x, y) => y * W + x;
    // 隐藏区在 T8 之前必须保持空腔室：怪物候选格排除它。
    const inHidden = (x, y) => !!hidden &&
      x >= hidden.x && x < hidden.x + hidden.w &&
      y >= hidden.y && y < hidden.y + hidden.h;
    const open = [];
    for(let y = 1; y < H - 1; y += 1){
      for(let x = 1; x < W - 1; x += 1){
        if(tiles[idx(x, y)] !== D.TILE_EMPTY) continue;
        if(x === ladder.x && y === ladder.y) continue;
        if(inHidden(x, y)) continue;
        if(Math.abs(x - spawn.x) + Math.abs(y - spawn.y) < D.MONSTER_MIN_SPAWN_DISTANCE) continue;
        open.push({ x, y });
      }
    }
    const shuffled = Rng.shuffle(rng, open);
    const placed = [];
    let serial = 0;
    for(const group of D.monstersForFloor(floor)){
      const spec = D.MONSTERS[group.kind];
      for(let n = 0; n < group.count; n += 1){
        // 首选：彼此至少隔 MONSTER_MIN_GAP，避免挤成一团。
        // 高层空地本来就少（§17.2：第 8–9 层只有 17–18% 空地），
        // 一律强求间距会放不下 §17.3 规定的怪物数量；此时降到「只要不重叠」，
        // 因为 I5（不重叠）是硬不变量，而间距只是手感上的偏好。
        const spot = shuffled.find(candidate =>
          !placed.some(p =>
            Math.abs(p.x - candidate.x) + Math.abs(p.y - candidate.y) < D.MONSTER_MIN_GAP))
          || shuffled[0];
        if(!spot) break;
        shuffled.splice(shuffled.indexOf(spot), 1);
        serial += 1;
        placed.push({
          id: `f${floor}-${group.kind}-${serial}`,
          kind: group.kind,
          x: spot.x, y: spot.y,
          facing: 'down',
          hp: spec.hp,
          state: 'idle',
          stateUntilTick: 0,
          moveReadyTick: 0,
          attackReadyTick: 0,
          noticeUntilTick: 0,
          seenByPlayer: false,
          // 蜘蛛守区：巢点就是出生格，必须随实体一起带着（并落盘），
          // 否则重载后它会把当前位置当成新巢，守区半径形同虚设。
          ...(spec.leashRadius !== undefined ? { homeX: spot.x, homeY: spot.y } : {})
        });
      }
    }
    return placed;
  }

  // 掉落物候选格。与怪物同样的落位规则：空地、距出生点 >= 4、不占梯子、不进隐藏区、
  // 不与怪物或已放好的对象重叠。强化与装备共用这一份候选集，避免两者叠在同一格。
  // 掉落物候选格。「距出生点 >= 4」对【怪物】是反偷袭硬规则（spec §9.5），
  // 对【对象】只是手感偏好：宝箱强化摆在脚边不会伤害任何设计意图。
  // 高层空地稀少（§17.2：第 8–9 层只有 17–18%），而且空地大多是从出生点
  // 走出来的，一律强求 >= 4 会让 §17.3 规定的对象数量放不下。
  // 所以这里返回「先远后近」的候选序：调用方顺序取用，自然优先摆远，
  // 实在不够才退到出生 3x3 之外的近格（I2 仍然成立）。
  function dropSpots(D, Rng, rng, tiles, W, H, spawn, ladder, hidden, taken){
    const idx = (x, y) => y * W + x;
    const inHidden = (x, y) => !!hidden &&
      x >= hidden.x && x < hidden.x + hidden.w &&
      y >= hidden.y && y < hidden.y + hidden.h;
    const far = [];
    const near = [];
    for(let y = 1; y < H - 1; y += 1){
      for(let x = 1; x < W - 1; x += 1){
        if(tiles[idx(x, y)] !== D.TILE_EMPTY) continue;
        if(x === ladder.x && y === ladder.y) continue;
        if(inHidden(x, y)) continue;
        if(taken.has(`${x},${y}`)) continue;
        // I2：出生点 3x3 永远不放对象
        if(Math.abs(x - spawn.x) <= 1 && Math.abs(y - spawn.y) <= 1) continue;
        const md = Math.abs(x - spawn.x) + Math.abs(y - spawn.y);
        (md >= D.MONSTER_MIN_SPAWN_DISTANCE ? far : near).push({ x, y });
      }
    }
    return Rng.shuffle(rng, far).concat(Rng.shuffle(rng, near));
  }

  // 保底强化掉落物。
  function placePerkDrops(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden, entities){
    const taken = new Set(entities.map(e => `${e.x},${e.y}`));
    const shuffled = dropSpots(D, Rng, rng, tiles, W, H, spawn, ladder, hidden, taken);
    const count = D.perkDropsForFloor(floor);
    const out = [];
    for(let n = 0; n < count && n < shuffled.length; n += 1){
      const spot = shuffled[n];
      // 具体是哪一个强化由 objectId 键控派生（spec §5.2 perk:{objectId}），不在这里掷
      out.push({ id: `f${floor}-perk-${n + 1}`, kind: 'perk', x: spot.x, y: spot.y });
    }
    return out;
  }

  // 宝箱（spec §17.3）。落位规则与强化 / 装备一致；内容【不】在这里掷，
  // 开箱时才由 chest:{objectId} 现场派生（spec §4.3、§5.2）。
  function placeChests(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden, entities, objects){
    const count = D.chestsForFloor(floor);
    if(count <= 0) return [];
    const taken = new Set([...entities, ...objects].map(o => `${o.x},${o.y}`));
    const shuffled = dropSpots(D, Rng, rng, tiles, W, H, spawn, ladder, hidden, taken);
    const out = [];
    for(let n = 0; n < count && n < shuffled.length; n += 1){
      out.push({ id: `f${floor}-chest-${n + 1}`, kind: 'chest',
                 x: shuffled[n].x, y: shuffled[n].y });
    }
    return out;
  }

  // 休息点（spec §17.3）。只在第 5 层，固定 1 个，是这一层「呼吸感」的落点。
  function placeRest(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden, entities, objects){
    if(floor !== D.REST_FLOOR) return [];
    const taken = new Set([...entities, ...objects].map(o => `${o.x},${o.y}`));
    const shuffled = dropSpots(D, Rng, rng, tiles, W, H, spawn, ladder, hidden, taken);
    if(shuffled.length === 0) return [];
    return [{ id: `f${floor}-rest-1`, kind: 'rest', x: shuffled[0].x, y: shuffled[0].y }];
  }

  // ---- T10 · event:{objectId} ----
  // event 决定类型与低复杂度奖励；神龛 / 背包 / 商人 / 洞口再用各自独立 keyed 流。
  function eventFromRng(rng, floor){
    const D = getData();
    const Rng = getRng();
    const types = floor === D.REST_FLOOR ? D.EVENT_TYPES_FLOOR5 : D.EVENT_TYPES;
    const eventType = Rng.pick(rng, types);
    if(eventType === 'broken-box'){
      const kind = Rng.weightedPick(rng, D.BROKEN_BOX_REWARD_WEIGHTS);
      if(kind === 'consumable'){
        return { eventType, reward: { kind, itemId: Rng.pick(rng, D.CONSUMABLE_ORDER), amount: 1 } };
      }
      const span = D.BROKEN_BOX_SHARDS_MAX - D.BROKEN_BOX_SHARDS_MIN + 1;
      return { eventType, reward: { kind: 'shards', amount: D.BROKEN_BOX_SHARDS_MIN + Rng.intBelow(rng, span) } };
    }
    if(eventType === 'shiny-dirt'){
      const kind = Rng.weightedPick(rng, D.SHINY_DIRT_REWARD_WEIGHTS);
      if(kind === 'perk'){
        return { eventType, reward: { kind, perkId: Rng.pick(rng, Object.keys(D.PERKS)) } };
      }
      const span = D.SHINY_DIRT_SHARDS_MAX - D.SHINY_DIRT_SHARDS_MIN + 1;
      return { eventType, reward: { kind: 'shards', amount: D.SHINY_DIRT_SHARDS_MIN + Rng.intBelow(rng, span) } };
    }
    return { eventType, reward: null };
  }

  function spiderThreatens(D, board, spider, target){
    const range = (D.MONSTERS.spider && D.MONSTERS.spider.shotRange) || 0;
    const sameRow = spider.y === target.y, sameCol = spider.x === target.x;
    if(!sameRow && !sameCol) return false;
    const distance = Math.abs(spider.x - target.x) + Math.abs(spider.y - target.y);
    if(distance <= 0 || distance > range) return false;
    const dx = sameRow ? Math.sign(target.x - spider.x) : 0;
    const dy = sameCol ? Math.sign(target.y - spider.y) : 0;
    let x = spider.x + dx, y = spider.y + dy;
    while(x !== target.x || y !== target.y){
      if(board.tiles[y * board.w + x] !== D.TILE_EMPTY) return false;
      x += dx; y += dy;
    }
    return board.tiles[target.y * board.w + target.x] === D.TILE_EMPTY;
  }

  // hole:{objectId}：候选只依赖进层时的地图 / 怪物初始位置，玩家当时站位不参与。
  function holeDestinationFromRng(rng, result, objectId, originOverride){
    const D = getData();
    const Rng = getRng();
    const board = result.board;
    const originObj = (result.objects || []).find(o => o.id === objectId);
    const origin = originOverride || originObj;
    if(!origin) return null;
    const occupied = new Set((result.objects || []).map(o => `${o.x},${o.y}`));
    // placeEvents 的候选阶段还没把 ladder ObjectState 拼进 objects，
    // 所以梯子必须直接从 board.ladder 进入占用集合；否则洞口可能把梯子当成唯一安全落点，
    // 到最终图重算时又因 ladder ObjectState 出现而变成 null，破坏 keyed 恒定。
    if(board.ladder) occupied.add(`${board.ladder.x},${board.ladder.y}`);
    for(const e of (result.entities || [])) occupied.add(`${e.x},${e.y}`);
    const monsters = (result.entities || []).filter(e => e.kind !== 'projectile');
    const spiders = monsters.filter(e => e.kind === 'spider');
    const candidates = [];
    for(let y = 1; y < board.h - 1; y += 1){
      for(let x = 1; x < board.w - 1; x += 1){
        if(x === origin.x && y === origin.y) continue;
        if(board.tiles[y * board.w + x] !== D.TILE_EMPTY) continue;
        if(occupied.has(`${x},${y}`)) continue;
        const target = { x, y };
        if(monsters.some(mon => Math.abs(mon.x - x) + Math.abs(mon.y - y) < D.HOLE_MIN_MONSTER_DIST)) continue;
        if(spiders.some(spider => spiderThreatens(D, board, spider, target))) continue;
        if(monsters.some(mon => mon.state === 'windup' && Math.abs(mon.x - x) + Math.abs(mon.y - y) <= 1)) continue;
        const travel = pathDistance(board.tiles, board.w, board.h, origin, target);
        if(travel === null || travel < D.HOLE_MIN_TRAVEL_DIST) continue;
        candidates.push(target);
      }
    }
    if(candidates.length === 0) return null;
    return candidates[Rng.intBelow(rng, candidates.length)];
  }

  // 正式事件：位置仍走 layout 流；eventType / 内部内容只走 event:{objectId}。
  function placeEvents(D, Rng, rng, runSeed, tiles, W, H, floor, spawn, ladder, hidden, entities, objects){
    const count = D.eventsForFloor(floor);
    if(count <= 0) return [];
    const taken = new Set([...entities, ...objects].map(o => `${o.x},${o.y}`));
    const spots = dropSpots(D, Rng, rng, tiles, W, H, spawn, ladder, hidden, taken);
    const out = [];
    for(let n = 0; n < count; n += 1){
      const id = `f${floor}-event-${n + 1}`;
      const spec = eventFromRng(Rng.derive(runSeed, 'event', id), floor);
      let chosenIndex = -1;
      let reservedHoleDestination = null;
      for(let i = 0; i < spots.length; i += 1){
        const spot = spots[i];
        if(spec.eventType !== 'odd-hole'){ chosenIndex = i; break; }
        const provisional = { id, kind: 'event', x: spot.x, y: spot.y, eventType: spec.eventType };
        const pseudo = { board: { w: W, h: H, tiles: tiles.join(''), ladder: { ...ladder } }, entities,
          objects: [...objects, ...out, provisional] };
        const destination = holeDestinationFromRng(Rng.derive(runSeed, 'hole', id), pseudo, id);
        if(destination){
          chosenIndex = i;
          reservedHoleDestination = destination;
          break;
        }
      }
      if(chosenIndex < 0) break;
      const spot = spots.splice(chosenIndex, 1)[0];
      // 洞口的最终 keyed 候选集合还会看到后续事件；把当前推导出的安全落点从
      // 后续事件源点候选中预留，保证最终图上至少仍有一个安全候选，不会被后一个事件占掉。
      if(reservedHoleDestination){
        const reservedIndex = spots.findIndex(p =>
          p.x === reservedHoleDestination.x && p.y === reservedHoleDestination.y);
        if(reservedIndex >= 0) spots.splice(reservedIndex, 1);
      }
      if(spec.eventType === 'shiny-dirt') tiles[spot.y * W + spot.x] = D.TILE_SOFT;
      out.push({ id, kind: 'event', x: spot.x, y: spot.y, eventType: spec.eventType });
    }
    return out;
  }

  // 隐藏区内容（spec §11.1）。只放在腔体格上，不参与主路径，
  // 因此天然满足 I4；与已有对象 / 实体不重叠以满足 I5。
  function placeHidden(D, runSeed, floor, hidden, ladder, objects, entities){
    if(!hidden) return [];
    const taken = new Set([...entities, ...objects].map(o => `${o.x},${o.y}`));
    const cells = [];
    for(let dy = 0; dy < hidden.h; dy += 1){
      for(let dx = 0; dx < hidden.w; dx += 1){
        const x = hidden.x + dx, y = hidden.y + dy;
        if(x === ladder.x && y === ladder.y) continue;
        if(taken.has(`${x},${y}`)) continue;
        cells.push({ x, y });
      }
    }
    const wanted = hiddenContents(runSeed, floor);
    const out = [];
    for(let n = 0; n < wanted.length && n < cells.length; n += 1){
      out.push({ id: `f${floor}-hidden-${n + 1}`, kind: wanted[n].kind,
                 x: cells[n].x, y: cells[n].y });
    }
    return out;
  }

  // 装备对象（spec §17.3）。按层概率决定这层有没有，具体是哪一件由 equip:{objectId}
  // 键控派生（spec §5.2），所以这里只放位置，不掷内容。
  function placeEquipmentDrops(D, Rng, rng, tiles, W, H, floor, spawn, ladder, hidden, entities, objects){
    const chance = D.equipmentDropChanceForFloor(floor);
    if(chance <= 0) return [];
    if(rng() >= chance) return [];
    const taken = new Set([...entities, ...objects].map(o => `${o.x},${o.y}`));
    const shuffled = dropSpots(D, Rng, rng, tiles, W, H, spawn, ladder, hidden, taken);
    if(shuffled.length === 0) return [];
    const spot = shuffled[0];
    return [{ id: `f${floor}-equip-1`, kind: 'equipment', x: spot.x, y: spot.y }];
  }

  function carveHidden(D, Rng, rng, tiles, W, H, onMainPath, ladder, inSpawnBlock){
    const idx = (x, y) => y * W + x;
    const diggable = t => t === D.TILE_SOFT || t === D.TILE_HARD;
    const shapes = [{ w: 2, h: 2 }, { w: 3, h: 2 }, { w: 2, h: 3 }];
    const spots = [];

    for(const shape of shapes){
      for(let y = 2; y <= H - 2 - shape.h; y += 1){
        for(let x = 2; x <= W - 2 - shape.w; x += 1){
          let ok = true;
          // 腔体本身必须整块是可挖墙（藏在土里），且不碰主线路径 / 梯子 / 出生区
          for(let dy = 0; dy < shape.h && ok; dy += 1){
            for(let dx = 0; dx < shape.w && ok; dx += 1){
              const cx = x + dx, cy = y + dy;
              if(!diggable(tiles[idx(cx, cy)])) ok = false;
              else if(onMainPath.has(`${cx},${cy}`)) ok = false;
              else if(cx === ladder.x && cy === ladder.y) ok = false;
              else if(inSpawnBlock(cx, cy)) ok = false;
            }
          }
          if(!ok) continue;
          // 四面外沿：至少 3 面整条是可挖墙（不能被 # 包裹）
          const sides = [
            Array.from({ length: shape.w }, (_, i) => ({ x: x + i, y: y - 1 })),
            Array.from({ length: shape.w }, (_, i) => ({ x: x + i, y: y + shape.h })),
            Array.from({ length: shape.h }, (_, i) => ({ x: x - 1, y: y + i })),
            Array.from({ length: shape.h }, (_, i) => ({ x: x + shape.w, y: y + i }))
          ];
          const wrapped = sides.filter(side => side.every(c => diggable(tiles[idx(c.x, c.y)]))).length;
          if(wrapped >= 3) spots.push({ x, y, w: shape.w, h: shape.h });
        }
      }
    }

    if(spots.length === 0) return null;
    const spot = Rng.pick(rng, spots);
    for(let dy = 0; dy < spot.h; dy += 1){
      for(let dx = 0; dx < spot.w; dx += 1) tiles[idx(spot.x + dx, spot.y + dy)] = D.TILE_EMPTY;
    }
    return spot;
  }

  // ---- spec §5.2 `hidden:{floor}` ----
  // 隐藏区里【放哪几种对象】由层号键控决定；每个对象具体是什么，
  // 再由它自己的 objectId 派生（chest:/equip:/perk:）。这样 ObjectState 依旧
  // 只存身份与位置，内容一律现场推导（spec §4.3 防 save-scum 的核心）。
  function hiddenContents(runSeed, floor){
    return hiddenContentsFromRng(getRng().derive(runSeed, 'hidden', floor), floor);
  }

  // 核心：吃一条【已经派生好】的 rng。sim 走 ctx.rngFactory('hidden', floor) 进来，
  // mapgen 自己走 derive(runSeed,'hidden',floor)，两边是同一个 key、同一份实现。
  function hiddenContentsFromRng(rng, floor){
    const D = getData();
    const Rng = getRng();
    const pool = D.HIDDEN_CONTENT_POOL;
    // 至少 1 件：spec §11.1 明确隐藏区有内容，空腔室是 T2..T7 的临时状态
    const count = 1 + Rng.intBelow(rng, D.HIDDEN_CONTENT_MAX);
    const out = [];
    for(let n = 0; n < count; n += 1) out.push({ kind: Rng.weightedPick(rng, pool) });
    return out;
  }

  // spec §6.3：生成后置断言。返回被违反的不变量名数组，空数组 = 全过。
  function checkInvariants(result){
    const D = getData();
    const { board, spawn, objects, entities } = result;
    const { w, h, tiles } = board;
    const at = (x, y) => tiles[y * w + x];
    const bad = [];

    if(tiles.length !== w * h) bad.push('SHAPE');
    if(!/^[.shH#]+$/.test(tiles)) bad.push('CHARS');
    for(let i = 0; i < w; i += 1){
      if(at(i, 0) !== D.TILE_PERMANENT || at(i, h - 1) !== D.TILE_PERMANENT ||
         at(0, i) !== D.TILE_PERMANENT || at(w - 1, i) !== D.TILE_PERMANENT){
        bad.push('RING'); break;
      }
    }

    if(componentCount(tiles, w, h) !== 1) bad.push('I1');

    let i2 = true;
    for(let dy = -1; dy <= 1; dy += 1){
      for(let dx = -1; dx <= 1; dx += 1){
        const x = spawn.x + dx, y = spawn.y + dy;
        if(x < 0 || y < 0 || x >= w || y >= h || at(x, y) !== D.TILE_EMPTY) i2 = false;
        if(objects.some(o => o.x === x && o.y === y)) i2 = false;
        if(entities.some(e => e.x === x && e.y === y)) i2 = false;
      }
    }
    if(!i2) bad.push('I2');

    const bossFloor = (result.floorForParams || 1) === D.MAX_FLOOR;
    const ladder = board.ladder;
    if(bossFloor){
      // I3 在 Boss 层翻转：第 10 层【必须没有梯子】。
      if(ladder != null || objects.some(o => o.kind === 'ladder')) bad.push('I3');
    }else if(!ladder || at(ladder.x, ladder.y) !== D.TILE_EMPTY) bad.push('I3');
    else{
      const d = pathDistance(tiles, w, h, spawn, ladder);
      if(d === null || d < D.LADDER_MIN_DISTANCE) bad.push('I3');
    }

    if(board.hidden && ladder){
      const hid = board.hidden;
      const inHidden = (x, y) => x >= hid.x && x < hid.x + hid.w && y >= hid.y && y < hid.y + hid.h;
      if(inHidden(ladder.x, ladder.y)) bad.push('I4');
      else{
        const path = shortestPath(tiles, w, h, spawn, ladder);
        if(path && path.some(p => inHidden(p.x, p.y))) bad.push('I4');
      }
    }

    const seen = new Set();
    let i5 = true;
    for(const item of [...objects, ...entities]){
      if(at(item.x, item.y) === D.TILE_PERMANENT) i5 = false;
      const key = `${item.x},${item.y}`;
      if(seen.has(key)) i5 = false;
      seen.add(key);
    }
    if(!i5) bad.push('I5');

    const interior = (w - 2) * (h - 2);
    let perm = 0, empty = 0;
    for(let y = 1; y < h - 1; y += 1){
      for(let x = 1; x < w - 1; x += 1){
        if(at(x, y) === D.TILE_PERMANENT) perm += 1;
        if(at(x, y) === D.TILE_EMPTY) empty += 1;
      }
    }
    const params = D.paramsForFloor(result.floorForParams || 1);
    if(perm / interior > params.permanent + 0.001) bad.push('I6');
    if(empty / interior < 0.15) bad.push('I6');

    // I7：Boss 层中心 5×5 必须全为空地，为结算宝箱 / 出口和招式预告留稳定空间。
    if(bossFloor){
      for(let y=5;y<=9;y+=1){
        for(let x=5;x<=9;x+=1){
          if(at(x,y)!==D.TILE_EMPTY) bad.push('I7');
        }
      }
      if(!result.arena || !D.BOSS_ORDER.includes(result.arena.bossKind)) bad.push('I7');
    }

    return [...new Set(bad)];
  }

  function getData(){
    return (typeof UnderTheBedData !== 'undefined') ? UnderTheBedData : require('./data.js');
  }
  function getRng(){
    return (typeof UnderTheBedRng !== 'undefined') ? UnderTheBedRng : require('./rng.js');
  }

  // 安全模板兜底（spec §6.2 第 9 步）：手工设计，永远合法。
  // 安全模板兜底同样要产出一个「正常可玩的一层」：布局固定，但普通怪照常投放，
  // 否则一旦触发兜底就会得到一层空地图。怪物摆位由 runSeed + floor 键控，仍然确定。
  // 公共签名与 GenResult 已有字段语义不变，只改内部实现。
  function fromTemplate(D, Rng, runSeed, floor){
    const tpl = D.SAFE_TEMPLATE;
    const tiles = tpl.rows.join('').split('');
    const spawn = { x: tpl.spawn.x, y: tpl.spawn.y };
    const ladder = { x: tpl.ladder.x, y: tpl.ladder.y };
    const rng = Rng.derive(runSeed, 'template', floor);
    // 兜底层的内容不能因为走了安全模板就缩水：怪物与保底强化都照常投放，
    // 落位规则与随机层完全一致（空地、距出生点 >= 4、不占梯子、不与怪物重叠）。
    const entities = placeMonsters(D, Rng, rng, tiles, D.BOARD_W, D.BOARD_H,
                                   floor, spawn, ladder, null);
    const perkDrops = placePerkDrops(D, Rng, rng, tiles, D.BOARD_W, D.BOARD_H,
                                     floor, spawn, ladder, null, entities);
    const equipDrops = placeEquipmentDrops(D, Rng, rng, tiles, D.BOARD_W, D.BOARD_H,
                                           floor, spawn, ladder, null, entities, perkDrops);
    // 兜底层的宝箱与事件同样照常投放：内容不能因为走了安全模板就缩水，
    // 否则一旦 fallback 就会退回「只有甲虫和少量物件」的旧世界。
    const chests = placeChests(D, Rng, rng, tiles, D.BOARD_W, D.BOARD_H, floor, spawn, ladder,
                               null, entities, [...perkDrops, ...equipDrops]);
    const events = placeEvents(D, Rng, rng, runSeed, tiles, D.BOARD_W, D.BOARD_H, floor, spawn, ladder,
                               null, entities, [...perkDrops, ...equipDrops, ...chests]);
    const rest = placeRest(D, Rng, rng, tiles, D.BOARD_W, D.BOARD_H, floor, spawn, ladder,
                           null, entities, [...perkDrops, ...equipDrops, ...chests, ...events]);
    return {
      board: {
        w: D.BOARD_W, h: D.BOARD_H, tiles: tiles.join(''), crack: {},
        ladder: { x: ladder.x, y: ladder.y, discovered: false },
        hidden: null, retryIndex: -1
      },
      spawn,
      entities,
      objects: [{ id: `f${floor}-ladder`, kind: 'ladder', x: ladder.x, y: ladder.y },
                ...perkDrops, ...equipDrops, ...chests, ...events, ...rest],
      usedTemplate: true
    };
  }

  function bossArena(D, Rng, runSeed){
    const bossKind = Rng.pick(Rng.derive(runSeed, 'boss'), D.BOSS_ORDER);
    const profile = D.BOSS_ARENAS[bossKind];
    const W = D.BOARD_W, H = D.BOARD_H;
    const tiles = [];
    for(let y=0;y<H;y+=1){
      for(let x=0;x<W;x+=1){
        tiles.push(x===0||y===0||x===W-1||y===H-1 ? D.TILE_PERMANENT : D.TILE_EMPTY);
      }
    }
    const spec = D.MONSTERS[bossKind];
    const spawn = { ...profile.spawn };
    const boss = {
      id: 'f10-boss', kind: bossKind, x: profile.boss.x, y: profile.boss.y,
      facing: 'down', hp: spec.hp, state: 'idle', stateUntilTick: 0,
      moveReadyTick: 0, attackReadyTick: 0, noticeUntilTick: 0, seenByPlayer: false,
      ...((bossKind === 'boss-beetle-king' || bossKind === 'boss-great-ghost')
        ? { summonReadyTick: 0 } : {}),
      ...(bossKind === 'boss-mole-king' ? { actionCount: 0, hazards: [] } : {})
    };
    return {
      board: {
        w:W,h:H,tiles:tiles.join(''),crack:{},ladder:null,hidden:null,retryIndex:-2,exit:null
      },
      spawn, entities:[boss], objects:[], usedTemplate:false, floorForParams:10,
      arena: { bossKind, reward:{...profile.reward}, exit:{...profile.exit} }
    };
  }

  function generateFloor(options){
    const D = getData();
    const Rng = getRng();
    const runSeed = String(options.runSeed || '');
    const floor = options.floor;
    if(floor === D.MAX_FLOOR){
      const arena = bossArena(D,Rng,runSeed);
      const bad = checkInvariants(arena);
      if(bad.length) throw new Error(`Boss 竞技场不变量失败: ${bad.join(',')}`);
      return arena;
    }

    // forceRetryIndex 只用于测试确定性：固定走某一个 retryIndex 的派生。
    if(Number.isInteger(options.forceRetryIndex)){
      const forced = attempt(D, Rng, runSeed, floor, options.forceRetryIndex);
      if(forced){
        forced.floorForParams = floor;
        if(checkInvariants(forced).length === 0) return forced;
      }
    }

    // maxRetry 可被调低以验证兜底分支；默认取 data.js 的上限。
    const maxRetry = Number.isInteger(options.maxRetry) ? options.maxRetry : D.MAPGEN_MAX_RETRY;
    for(let retryIndex = 0; retryIndex <= maxRetry; retryIndex += 1){
      // spec §5.2：布局派生 key 固定为 layout:{floor}:{retryIndex}
      const result = attempt(D, Rng, runSeed, floor, retryIndex);
      if(!result) continue;
      result.floorForParams = floor;
      if(checkInvariants(result).length === 0) return result;
    }
    const fallback = fromTemplate(D, Rng, runSeed, floor);
    fallback.floorForParams = floor;
    return fallback;
  }

  return Object.freeze({ componentCount, pathDistance, generateFloor, checkInvariants,
    hiddenContents, hiddenContentsFromRng, eventFromRng, holeDestinationFromRng });
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = UnderTheBedMapgen; }
