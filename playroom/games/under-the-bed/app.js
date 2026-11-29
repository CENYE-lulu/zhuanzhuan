// 《床底下有什么》视图层。
// 职责严格限定为：收集 intent → 调 sim → 消费 events → render。
// 绝不反向修改规则 state：state 只能由 UnderTheBedSim.step 的返回值替换。
(function(){
  const D = UnderTheBedData;
  const S = UnderTheBedSim;

  const boardEl = document.getElementById('board');
  const floorEl = document.getElementById('floor');
  const dugEl = document.getElementById('dug');
  const shardsEl = document.getElementById('shards');
  const tipEl = document.getElementById('tip');
  const descendEl = document.getElementById('descend');
  const heartsEl = document.getElementById('hearts');
  const buildEl = document.getElementById('buildbar');
  const itemBarEl = document.getElementById('itembar');
  const itemButtons = new Map();
  const overEl = document.getElementById('gameover');
  const endingCardEl = document.getElementById('ending-card');
  const endingFaceEl = document.getElementById('ending-face');
  const endingTitleEl = document.getElementById('ending-title');
  const overDetailEl = document.getElementById('gameover-detail');
  const restartEl = document.getElementById('restart');
  const gearEls = {
    weapon: document.getElementById('gear-weapon'),
    armor: document.getElementById('gear-armor'),
    trinket: document.getElementById('gear-trinket')
  };
  const swapEl = document.getElementById('swap');
  const eventEl = document.getElementById('event-panel');
  const eventIconEl = document.getElementById('event-icon');
  const eventTitleEl = document.getElementById('event-title');
  const eventTextEl = document.getElementById('event-text');
  const eventOptionsEl = document.getElementById('event-options');
  const metaPanelEl = document.getElementById('meta-panel');
  const metaShardsEl = document.getElementById('meta-shards');
  const metaUnlocksEl = document.getElementById('meta-unlocks');
  const metaCosmeticsEl = document.getElementById('meta-cosmetics');
  const metaCodexEl = document.getElementById('meta-codex');
  const metaHistoryEl = document.getElementById('meta-history');
  const endingSettlementEl = document.getElementById('ending-settlement');

  const SV = UnderTheBedSave;
  const Rep = UnderTheBedReport;
  const HISTORY_KEY = Rep.HISTORY_KEY;

  // ---- 存档读写（localStorage 只允许出现在视图层）----
  function readKey(key){
    try{ return localStorage.getItem(key); }catch(_){ return null; }
  }
  function writeKey(key, value){
    try{ localStorage.setItem(key, value); return true; }catch(_){ return false; }
  }
  function dropRun(){
    try{ localStorage.removeItem(SV.RUN_KEY); }catch(_){ /* 忽略 */ }
  }

  const HAPTIC_KEY='xingye-playroom-preview:under-the-bed:haptics:v1';
  let hapticsEnabled=readKey(HAPTIC_KEY)!=='0';
  function softHaptic(ms){
    if(hapticsEnabled && navigator.vibrate) navigator.vibrate(ms||10);
  }
  function renderHaptics(){
    const el=document.getElementById('haptics-toggle');
    if(el) el.textContent=hapticsEnabled?'开':'关';
  }

  // 载入流程（spec §14.4）：
  //   读不懂 / 版本不匹配 / 校验失败 → 作废这一局，但【绝不】动 META_KEY。
  let loadNotice = '';
  function loadRun(){
    const raw = readKey(SV.RUN_KEY);
    if(!raw) return null;
    try{
      return SV.parseRun(raw);
    }catch(error){
      loadNotice = '这局存档读不懂了，已经作废。';
      dropRun();                       // 只删 run，meta 一个字节都不碰
      return null;
    }
  }

  function loadMeta(){
    const raw=readKey(SV.META_KEY);
    if(!raw) return SV.emptyMeta();
    try{ return SV.parseMeta(raw); }
    catch(_){
      loadNotice = loadNotice || '收藏存档读不懂了，已用空收藏继续；当前游戏存档不受影响。';
      return SV.emptyMeta();
    }
  }

  // ?seed= 是复现 / 浏览器 gate 的显式调试入口：它必须优先于旧存档，
  // 否则换 seed 后页面仍会继续上一局，看起来像“固定 seed 失效”。
  function seedFromUrl(){
    const raw = new URLSearchParams(location.search).get('seed');
    return raw && /^[0-9a-f]{1,64}$/i.test(raw) ? raw.toLowerCase() : null;
  }
  const requestedSeed = seedFromUrl();
  const debugSession = !!requestedSeed;
  let meta = loadMeta();

  // plan §2.3：本局只有一个熵源。
  // 普通打开页面时继续旧局；显式 ?seed= 时从该 seed 开【隔离调试局】。
  // 调试局绝不删除、覆盖正常 run，关掉带参数的页面后还能继续原来的正式存档。
  const restored = requestedSeed ? null : loadRun();
  const runSeed = requestedSeed || (restored ? restored.runSeed : makeSeed());
  const ctx = { rngFactory: UnderTheBedRng.makeRngFactory(runSeed) };
  let state = restored || S.newRun({ runSeed, meta }, ctx);
  if(!restored && !debugSession){
    meta = SV.noteRunStarted(meta);
    writeKey(SV.META_KEY, SV.serializeMeta(meta));
    writeKey(SV.RUN_KEY, SV.serializeRun(state));
  }

  const reportIdPromise = debugSession
    ? Promise.resolve(null)
    : Rep.reportId(runSeed).catch(() => null);
  let terminalReportPromise = null;

  function loadHistory(){
    return Rep.parseOutbox(readKey(HISTORY_KEY));
  }

  function saveHistory(reports){
    if(!reports.length){
      try{ localStorage.removeItem(HISTORY_KEY); return true; }catch(_){ return false; }
    }
    return writeKey(HISTORY_KEY, Rep.serializeOutbox(reports));
  }

  async function queueTerminalReport(run,outcome,events){
    if(debugSession) return null;
    const id=await reportIdPromise;
    if(!id) return null;
    const report=await Rep.buildTerminalReport({
      state:run,outcome,events:events||[],id,
      endedAt:new Date().toISOString(),tickMs:D.TICK_MS
    });
    const pending=loadHistory();
    if(!pending.some(item=>item.id===report.id)){
      saveHistory([report,...pending].slice(0,20));
    }
    return report;
  }

  function historyEnding(report){
    if(report.outcome==='cleared') return `第 ${report.floor} 层 · 满载而归`;
    if(report.outcome==='abandoned') return `第 ${report.floor} 层 · 主动结束游戏`;
    const cause={monster:'死于怪物追逐',boss:'倒在 Boss 手里',hazard:'死于机关'}[report.cause]||'这一趟结束了';
    return `第 ${report.floor} 层 · ${cause}`;
  }

  async function renderHistory(){
    if(!metaHistoryEl) return;
    try{
      const reports=loadHistory().slice(0,20);
      metaHistoryEl.textContent='';
      if(!reports.length){
        const empty=document.createElement('div');
        empty.className='history-empty';
        empty.textContent='还没有结束过的游玩记录。';
        metaHistoryEl.appendChild(empty);
        return;
      }
      for(const report of reports){
        const row=document.createElement('div');
        row.className='history-row';
        const time=document.createElement('span');
        const when=new Date(report.endedAt);
        time.className='history-time';
        time.textContent=Number.isFinite(when.getTime())
          ? when.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false})
          : '--:--';
        const text=document.createElement('span');
        text.className='history-text';
        text.textContent=`${historyEnding(report)}`;
        row.append(time,text);
        metaHistoryEl.appendChild(row);
      }
    }catch(_){
      metaHistoryEl.textContent='';
      const empty=document.createElement('div');
      empty.className='history-empty';
      empty.textContent='暂时读不到本机战绩。';
      metaHistoryEl.appendChild(empty);
    }
  }

  // 浏览器验收的隔离调试入口。带 ?seed= 的局永不读写正式 RUN_KEY。
  // gate=t10：留在第 1 层验随机事件；gate=t11：沿真实 descend 路径直达第 10 层验 Boss。
  const gateName = new URLSearchParams(location.search).get('gate');
  const gateMode = !!requestedSeed && gateName === 't10';
  const bossGateMode = !!requestedSeed && gateName === 't11';

  // 调试局退出/重开只能“离开调试页”，绝不能删正式 RUN_KEY。
  function abandonRun(){
    if(debugSession){
      location.href = location.pathname;
      return;
    }
    dropRun();
    location.reload();
  }

  if(gateMode){
    state = {
      ...state,
      entities: [],
      board: { ...state.board, discovered: '1'.repeat(state.board.w * state.board.h) }
    };
  }

  if(bossGateMode){
    // 不直接伪造 floor=10：逐层复用正式 descend()，让第 10 层生成路径和真实游玩一致。
    while(state.floor < D.MAX_FLOOR){
      const ladder = state.board.ladder;
      if(!ladder) throw new Error('T11 gate 无法找到下一层梯子');
      state = {
        ...state,
        player: { ...state.player, x:ladder.x, y:ladder.y }
      };
      state = S.step(state, { intents:[S.Actions.descend()], ticks:1 }, ctx).state;
    }
    // gate 只帮忙省去 1–9 层跑路，并把竞技场揭开；装备/强化/血量不额外作弊。
    state = {
      ...state,
      board: { ...state.board, discovered:'1'.repeat(state.board.w * state.board.h) }
    };
  }

  // ---- intent 队列 ----
  const held = new Set();               // 按住的方向（持续走）
  const pending = new Set();            // 已按下但可能还没被任何 tick 消费过的方向
  const queued = [];                    // 一次性动作

  // 方向按 union 去重：一次按压在同一批里只产生一个 move intent。
  // pending 保证短于一个 tick 的点按不会被丢掉（ticks === 0 的帧不消费意图）。
  function drainIntents(){
    const intents = queued.splice(0, queued.length);
    const dirs = new Set([...pending, ...held]);
    pending.clear();
    for(const dir of dirs) intents.push(S.Actions.move(dir));
    return intents;
  }

  function applyCosmetics(){
    for(const category of D.COSMETIC_CATEGORIES){
      document.body.dataset[category]=meta.cosmetics[category]||'default';
    }
  }

  function applyDepthTheme(){
    document.body.dataset.depth = state.floor >= 8 ? 'glow' : state.floor >= 4 ? 'deep' : 'cellar';
  }

  function renderMeta(){
    metaShardsEl.textContent=String(meta.shards||0);
    metaUnlocksEl.textContent='';
    for(const id of D.META_UNLOCK_ORDER){
      const spec=D.META_UNLOCKS[id], owned=meta.unlocked.includes(id);
      const row=document.createElement('div'); row.className='meta-row';
      const label=document.createElement('span');
      label.textContent=`${spec.name} · ${spec.rarity} · 💠${spec.cost}`;
      const button=document.createElement('button');
      button.dataset.unlock=id; button.textContent=owned?'已解锁':'解锁';
      button.disabled=owned||meta.shards<spec.cost;
      row.append(label,button); metaUnlocksEl.appendChild(row);
    }
    metaCosmeticsEl.textContent='';
    for(const category of D.COSMETIC_CATEGORIES){
      const title=document.createElement('div'); title.className='meta-category'; title.textContent=category;
      metaCosmeticsEl.appendChild(title);
      for(const [id,spec] of Object.entries(D.COSMETICS[category])){
        if(id==='default') continue;
        const canonical=`${category}:${id}`;
        const owned=meta.cosmetics.owned.includes(canonical);
        const selected=meta.cosmetics[category]===id;
        const row=document.createElement('div'); row.className='meta-row';
        const label=document.createElement('span'); label.textContent=`${spec.name} · 💠${spec.cost}`;
        const button=document.createElement('button');
        button.dataset.cosmetic=canonical;
        button.textContent=selected?'使用中':owned?'使用':'购买';
        button.disabled=selected||(!owned&&meta.shards<spec.cost);
        row.append(label,button); metaCosmeticsEl.appendChild(row);
      }
    }
    const c=meta.codex;
    metaCodexEl.textContent=`怪物 ${c.monsters.length}/4 · 物品 ${c.items.length} · 事件 ${c.events.length}/${D.EVENT_TYPES.length} · Boss ${c.bosses.length}/${D.BOSS_ORDER.length}`;
    applyCosmetics();
    renderHaptics();
  }

  function openMeta(){
    renderMeta();
    metaPanelEl.hidden=false;
    void renderHistory();
  }

  // ---- 渲染 ----
  const cells = [];
  for(let i = 0; i < D.BOARD_W * D.BOARD_H; i += 1){
    const cell = document.createElement('div');
    cell.className = 'cell';
    boardEl.appendChild(cell);
    cells.push(cell);
  }
  // 玩家是独立的实体点，不再靠改整格背景来表示；这样站在箱子/梯子/NPC 上也不吃掉底图。
  const playerMarker = document.createElement('span');
  playerMarker.className = 'player-marker';
  playerMarker.setAttribute('aria-hidden', 'true');

  // 地形字符 -> class 名。不能直接拿 '#' 当 class 名：CSS 选择器匹配不上。
  const TILE_CLASS = {
    [D.TILE_EMPTY]: '',
    [D.TILE_SOFT]: ' soft',
    [D.TILE_HARD]: ' hard',
    [D.TILE_CRACKED]: ' crack',
    [D.TILE_PERMANENT]: ' perm'
  };

  // 5 颗心，半心粒度
  const heartCells = [];
  for(let i = 0; i < 5; i += 1){
    const span = document.createElement('span');
    heartsEl.appendChild(span);
    heartCells.push(span);
  }
  function renderHearts(){
    const halves = state.player.hpHalves;
    for(let i = 0; i < heartCells.length; i += 1){
      const left = halves - i * 2;
      const glyph = left >= 2 ? '❤️' : left === 1 ? '💔' : '🖤';
      if(heartCells[i].textContent !== glyph) heartCells[i].textContent = glyph;
      heartCells[i].className = left <= 0 ? 'empty' : '';
    }
  }

  let buildSignature = '';
  function renderBuild(){
    const perks = state.player.perks || {};
    const ids = Object.keys(perks).sort();
    const signature = ids.map(id => `${id}:${perks[id]}`).join('|');
    if(signature === buildSignature) return;
    buildSignature = signature;
    buildEl.textContent = '';
    for(const id of ids){
      const perk = D.PERKS[id];
      if(!perk) continue;
      const el = document.createElement('div');
      el.className = perks[id] >= D.PERK_MAX_STACKS ? 'perk maxed' : 'perk';
      el.title = perk.desc;
      el.innerHTML = `<span>${perk.icon}</span><span>${perk.name}</span>` +
                     `<span class="lv">L${perks[id]}</span>`;
      buildEl.appendChild(el);
    }
  }

  // 三个装备槽。空槽也保留占位，换装时只改文字 —— 行高恒定，棋盘不会被挤动。
  const SLOT_TABLE = { weapon: 'WEAPONS', armor: 'ARMORS', trinket: 'TRINKETS' };
  const SLOT_EMPTY = { weapon: '赤手空拳', armor: '没有护甲', trinket: '没有饰品' };
  let gearSignature = '';
  function renderGear(){
    const equipment = state.player.equipment || {};
    const signature = `${equipment.weapon}|${equipment.armor}|${equipment.trinket}`;
    if(signature === gearSignature) return;
    gearSignature = signature;
    for(const slot of Object.keys(gearEls)){
      const entry = equipment[slot] ? D[SLOT_TABLE[slot]][equipment[slot]] : null;
      const el = gearEls[slot];
      el.className = entry ? 'gear' : 'gear empty';
      el.title = entry ? (entry.desc || entry.name) : SLOT_EMPTY[slot];
      el.children[0].textContent = entry ? entry.icon : '·';
      el.children[1].textContent = entry ? entry.name : SLOT_EMPTY[slot];
    }
  }

  // ---- 换装对比卡 ----
  // 规则层只在踩上掉落物时抛出 equip:offer；换不换由玩家在这张卡上决定。
  // 「不换」只是关掉卡片，掉落物仍留在地上，之后还能回来拿。
  let pendingOffer = null;
  const SWAP_FIELDS = {
    icon: document.getElementById('swap-icon'),
    oldIcon: document.getElementById('swap-old-icon'),
    oldName: document.getElementById('swap-old-name'),
    oldDesc: document.getElementById('swap-old-desc'),
    newIcon: document.getElementById('swap-new-icon'),
    newName: document.getElementById('swap-new-name'),
    newDesc: document.getElementById('swap-new-desc')
  };

  // 武器 / 护甲没有 desc，按数值现编一句话，让对比卡三个槽都言之有物。
  function describe(slot, entry){
    if(!entry) return '—';
    if(slot === 'weapon'){
      const wave = entry.waveEvery ? `，每 ${entry.waveEvery} 击放出叶片波` : '';
      return `伤害 ${entry.damage} · 射程 ${entry.reach} · ${entry.cdMs}ms${wave}`;
    }
    if(slot === 'armor'){
      const first = entry.floorFirstDr ? `，每层第一次再少掉 ${entry.floorFirstDr} 半心` : '';
      const from = entry.appliesFrom > 1 ? `≥${entry.appliesFrom} 半心的伤害` : '所有伤害';
      return `${from} -${entry.dr} 半心${first}`;
    }
    return entry.desc || '';
  }

  function showOffer(offer){
    const slot = offer.slot;
    const table = D[SLOT_TABLE[slot]];
    const next = table[offer.itemId];
    const current = offer.current ? table[offer.current] : null;
    pendingOffer = offer;
    SWAP_FIELDS.icon.textContent = next ? next.icon : '🎒';
    SWAP_FIELDS.oldIcon.textContent = current ? current.icon : '·';
    SWAP_FIELDS.oldName.textContent = current ? current.name : SLOT_EMPTY[slot];
    SWAP_FIELDS.oldDesc.textContent = describe(slot, current);
    SWAP_FIELDS.newIcon.textContent = next ? next.icon : '·';
    SWAP_FIELDS.newName.textContent = next ? next.name : '—';
    SWAP_FIELDS.newDesc.textContent = describe(slot, next);
    swapEl.hidden = false;
  }

  function closeOffer(){
    pendingOffer = null;
    swapEl.hidden = true;
  }

  // ---- T10 · 事件选择卡 ----
  let pendingEventOffer = null;
  const EVENT_META = {
    shrine: ['⛩️', '小神龛', '挑一个。选定就结算，重进也不能反悔。'],
    'abandoned-pack': ['🎒', '废弃背包', '只能拿一件，另一件会消失。'],
    'ghost-merchant': ['👻', '鬼魂商人', '花掉的是本局碎片，结算时不会回来。']
  };

  function eventItemLabel(option, eventType){
    if(eventType === 'shrine'){
      if(option.id === 'heal') return '❤️ 回半颗心';
      if(option.id === 'monster-sense') return '🔔 本层怪物感应';
      const item = D.CONSUMABLES[option.itemId];
      return `${item ? item.icon : '✨'} 随机开路道具${item ? ` · ${item.name}` : ''}`;
    }
    if(eventType === 'abandoned-pack'){
      const slot = S.slotOf(option.itemId);
      const entry = slot ? D[SLOT_TABLE[slot]][option.itemId] : null;
      const currentId = slot ? state.player.equipment[slot] : null;
      const current = currentId ? D[SLOT_TABLE[slot]][currentId] : null;
      const currentName = current ? current.name : SLOT_EMPTY[slot];
      return `${entry ? entry.icon : '🎒'} ${currentName} → ${entry ? entry.name : option.itemId}`;
    }
    let entry = null;
    if(option.kind === 'consumable') entry = D.CONSUMABLES[option.itemId];
    else if(option.kind === 'perk') entry = D.PERKS[option.itemId];
    else entry = D.TRINKETS[option.itemId];
    if(option.kind === 'trinket'){
      const currentId = state.player.equipment.trinket;
      const current = currentId ? D.TRINKETS[currentId] : null;
      const currentName = current ? current.name : SLOT_EMPTY.trinket;
      return `${entry ? entry.icon : '✨'} ${currentName} → ${entry ? entry.name : option.itemId} · ${option.price} 💠`;
    }
    return `${entry ? entry.icon : '✨'} ${entry ? entry.name : option.itemId} · ${option.price} 💠`;
  }

  function showEventOffer(offer){
    pendingEventOffer = offer;
    const meta = EVENT_META[offer.eventType] || ['✨', '发现了什么', ''];
    eventIconEl.textContent = meta[0];
    eventTitleEl.textContent = meta[1];
    eventTextEl.textContent = meta[2];
    eventOptionsEl.textContent = '';
    for(const option of offer.options || []){
      const button = document.createElement('button');
      const choice = offer.eventType === 'shrine' ? option.id
        : offer.eventType === 'abandoned-pack' ? option.itemId : String(option.index);
      button.dataset.choice = choice;
      button.textContent = eventItemLabel(option, offer.eventType);
      if(offer.eventType === 'ghost-merchant' && option.price > state.shards){
        button.disabled = true;
        button.title = '碎片不够';
      }
      eventOptionsEl.appendChild(button);
    }
    if((offer.options || []).length === 0){
      const empty = document.createElement('p');
      empty.textContent = '这里已经没东西了。';
      eventOptionsEl.appendChild(empty);
    }
    eventEl.hidden = false;
  }

  function closeEventOffer(){
    pendingEventOffer = null;
    eventEl.hidden = true;
  }

  function ensureItemButtons(){
    if(itemButtons.size > 0) return;
    for(const itemId of D.CONSUMABLE_ORDER){
      const item = D.CONSUMABLES[itemId];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tool-chip';
      button.dataset.itemId = itemId;
      button.setAttribute('aria-label', `${item.name}，0 个`);
      button.innerHTML = '<span class="tool-icon"></span><span class="tool-name"></span><span class="tool-count"></span>';
      button.children[0].textContent = item.icon;
      button.children[1].textContent = item.name;
      button.addEventListener('pointerdown', event => {
        event.preventDefault();
        if(button.disabled) return;
        queued.push(S.Actions.switchItem(itemId));
      });
      itemBarEl.appendChild(button);
      itemButtons.set(itemId, button);
    }
  }

  function renderItems(){
    ensureItemButtons();
    const selected = state.player.selectedConsumable;
    const stock = state.player.consumables || {};
    for(const itemId of D.CONSUMABLE_ORDER){
      const item = D.CONSUMABLES[itemId];
      const button = itemButtons.get(itemId);
      const count = stock[itemId] || 0;
      const isSelected = itemId === selected;
      const cls = 'tool-chip' + (isSelected ? ' selected' : '') + (count <= 0 ? ' empty' : '');
      if(button.className !== cls) button.className = cls;
      button.disabled = count <= 0;
      button.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
      button.setAttribute('aria-label', `${item.name}，${count} 个${isSelected ? '，已选中' : ''}`);
      button.title = `${item.name} ×${count}`;
      button.children[2].textContent = '×' + count;
    }
  }

  let swingIndex = -1;
  let swingTimer = 0;
  let bossDanger = { untilTick: 0, cells: [] };

  function render(){
    const board = state.board;
    const { tiles, discovered } = board;
    const visible = S.visibleMask(state);
    const meIndex = state.player.y * D.BOARD_W + state.player.x;
    const ladder = board.ladder;
    const ladderIndex = ladder ? ladder.y * D.BOARD_W + ladder.x : -1;
    const exitIndex = board.exit ? board.exit.y * D.BOARD_W + board.exit.x : -1;

    // 地上的强化物；感知类强化标出的位置（即使还没探索到也给方向感）
    const drops = new Set();
    const equipDrops = new Set();
    const chestCells = new Map();
    const restCells = new Map();
    const eventCells = new Map();
    for(const o of state.objects){
      if(o.kind === 'perk') drops.add(o.y * D.BOARD_W + o.x);
      else if(o.kind === 'equipment') equipDrops.add(o.y * D.BOARD_W + o.x);
      // 开过的箱子不撤走：它是玩家自己踩过的路标，撤掉反而让人以为没搜过
      else if(o.kind === 'chest'){
        chestCells.set(o.y * D.BOARD_W + o.x, !!(state.resolved && state.resolved[o.id]));
      }
      else if(o.kind === 'rest'){
        restCells.set(o.y * D.BOARD_W + o.x, !!(state.flags && state.flags.restClaimed));
      }
      else if(o.kind === 'event'){
        const type = S.eventTypeOf(state, ctx, o);
        const used = !!(state.resolved && state.resolved[o.id]);
        eventCells.set(o.y * D.BOARD_W + o.x, { type, used });
      }
    }
    const sensed = new Set();
    if(state.status === 'active'){
      const marks = S.sensedMarkers(state);
      if(marks.ladder) sensed.add(marks.ladder.y * D.BOARD_W + marks.ladder.x);
      for(const c of marks.chests) sensed.add(c.y * D.BOARD_W + c.x);
      // 怪物铃标出的怪【无视视野】，所以和梯子 / 宝箱标记走同一条未探索区也可见的通道
      for(const m of marks.monsters) sensed.add(m.y * D.BOARD_W + m.x);
    }

    // 怪物只在「当前看得见」时画出来（spec §9.5：图标只在被看见后显示）
    // 怪物只在「当前看得见」时画出来（spec §9.5）。
    // 鬼魂躲在墙里时默认看不见 —— 除非戴了幽灵灯（spec §9.4）。
    const lamp = state.status === 'active' && S.ghostRevealed(state);
    const monsters = new Map();
    const molePits = new Set();
    const moleRise = new Set();
    const moleRocks = new Set();
    for(const entity of state.entities){
      if(entity.kind === 'boss-mole-king'){
        for(const h of (entity.hazards || [])){
          if(h.untilTick > state.tick) molePits.add(h.y * D.BOARD_W + h.x);
        }
        if(entity.state === 'burrow-warning'){
          moleRise.add(entity.burrowTargetY * D.BOARD_W + entity.burrowTargetX);
        }
        if(entity.state === 'rock-windup'){
          for(const c of (entity.rockTargets || [])) moleRocks.add(c.y * D.BOARD_W + c.x);
        }
        if(S.moleUnderground(entity)) continue;
      }
      const index = entity.y * D.BOARD_W + entity.x;
      const hiddenInWall = S.ghostInWall(state, entity);
      if(hiddenInWall && !lamp) continue;
      if(!hiddenInWall && visible[index] !== '1') continue;
      if(hiddenInWall && discovered[index] !== '1') continue;
      monsters.set(index, entity);
    }

    // 道具范围预览：形状来源【只有】D.shapeCells，与实际使用完全同一套算法。
    // 会被清掉的格 = preview；范围内但打不动的永久障碍 = preview-blocked（不亮成会炸）。
    const preview = new Map();
    const itemId = state.player.selectedConsumable;
    if(state.status === 'active' && itemId && (state.player.consumables[itemId] > 0)){
      for(const cell of D.shapeCells(state, itemId)){
        const index = cell.y * D.BOARD_W + cell.x;
        const tile = tiles[index];
        if(tile === D.TILE_PERMANENT) preview.set(index, 'preview-blocked');
        else if(tile !== D.TILE_EMPTY) preview.set(index, 'preview');
        else preview.set(index, 'preview-idle');   // 已经是空地：标出落点但明确「不会有效果」
      }
    }

    for(let i = 0; i < cells.length; i += 1){
      let className;
      if(discovered[i] !== '1'){
        className = 'cell unknown';                       // 从没看见过
      }else{
        // 已探索：视野内是亮的，视野外保留暗色记忆态
        className = 'cell' + TILE_CLASS[tiles[i]] + (visible[i] === '1' ? '' : ' memo');
        if(i === ladderIndex && ladder.discovered) className += ' ladder';
        if(i === exitIndex) className = 'cell home-exit';
        if(drops.has(i)) className = 'cell perkdrop';
        if(equipDrops.has(i)) className = 'cell equipdrop';
        if(chestCells.has(i)) className = 'cell chest' + (chestCells.get(i) ? ' opened' : '');
        if(eventCells.has(i)){
          const info = eventCells.get(i);
          className = 'cell eventspot ' + (info.type || 'unknown') + (info.used ? ' used' : '');
        }
        if(restCells.has(i)) className = 'cell rest' + (restCells.get(i) ? ' used' : '');
        const monster = monsters.get(i);
        if(monster){
          className = 'cell mob ' + monster.kind;
          if(S.ghostInWall(state, monster)) className += ' inwall';
          if(state.tick < monster.noticeUntilTick) className += ' notice';
          else if(monster.state === 'windup' || monster.state === 'charge-windup' ||
                  monster.state === 'sigh-windup') className += ' windup';
          else if(monster.state === 'stunned') className += ' stunned';
          else if(monster.state === 'flee') className += ' flee';
        }
        if(i === meIndex){
          // 保留底层对象/地形 class；玩家实体由独立 marker 叠在上面。
          className += ' me';
        }
      }
      if(sensed.has(i) && i !== meIndex){
        // 感知标记要能在未探索区域也看见，否则寻梯粉 L3 等于没用
        if(className === 'cell unknown') className = 'cell unknown sensed';
        else className += ' sensed';
      }
      if(i === swingIndex) className += ' swing';
      if(molePits.has(i)) className += ' mole-pit';
      if(moleRise.has(i)) className += ' mole-rise';
      if(moleRocks.has(i)) className += ' mole-rock';
      if(state.tick < bossDanger.untilTick && bossDanger.cells.includes(i)) className += ' boss-danger';
      const hint = preview.get(i);
      if(hint && discovered[i] === '1') className += ' ' + hint;
      if(cells[i].className !== className) cells[i].className = className;
    }
    playerMarker.className = state.tick < state.player.invulnUntilTick
      ? 'player-marker hurt' : 'player-marker';
    cells[meIndex].appendChild(playerMarker);

    renderHearts();
    renderItems();
    renderBuild();
    renderGear();
    floorEl.textContent = String(state.floor);
    applyDepthTheme();
    dugEl.textContent = String(state.stats.tilesDug);
    shardsEl.textContent = String(state.shards || 0);
    overEl.hidden = state.status === 'active';
    if(state.status !== 'active'){
      const cleared = state.status === 'cleared';
      overEl.classList.toggle('victory', cleared);
      endingCardEl.classList.toggle('victory', cleared);
      endingFaceEl.textContent = cleared ? '✦ᴗ✦' : '×_×';
      endingTitleEl.textContent = cleared ? '满载而归！' : '这一趟到这儿了';
      overDetailEl.textContent = cleared
        ? `打穿第 ${state.floor} 层，挖开 ${state.stats.tilesDug} 格`
        : `在第 ${state.floor} 层，挖开 ${state.stats.tilesDug} 格`;
      restartEl.textContent = cleared ? '再探一次' : '再来一局';
      const settlement=S.settleRun(state);
      endingSettlementEl.textContent = `带回 💠 ${settlement.carried} · 家里现有 💠 ${meta.shards}`;
    }

    // 同一上下文按钮：普通层叫“下一层”，Boss 击败后出口格叫“回家”。
    descendEl.textContent = state.floor === D.MAX_FLOOR && board.exit ? '回家' : '下一层 ↓';
    descendEl.hidden = !S.canDescend(state);
  }

  // events 只用于表现，永不回写 state
  function consume(events){
    for(const event of events){
      if(event.type === 'blocked' && event.reason === 'permanent'){
        flash('这堵墙挖不动。');
      }else if(event.type === 'dig:hit'){
        flash('裂开了一道缝，再挖一次。');
      }else if(event.type === 'crack:decay'){
        flash('离开太久，裂缝又合上了。');
      }else if(event.type === 'ladder:found'){
        flash('看见往下的梯子了。');
      }else if(event.type === 'floor:enter'){
        flash(`第 ${event.floor} 层。`);
      }else if(event.type === 'attack:swing'){
        const delta = { up:[0,-1], down:[0,1], left:[-1,0], right:[1,0] }[event.facing];
        swingIndex = (state.player.y + delta[1]) * D.BOARD_W + (state.player.x + delta[0]);
        swingTimer = 10;   // ≈165ms，太短会看不清挥击方向
      }else if(event.type === 'entity:notice'){
        flash('它注意到你了。');
      }else if(event.type === 'entity:death'){
        const spec = D.MONSTERS[event.kind];
        flash(spec ? `${spec.name}不动了。` : '');
      }else if(event.type === 'projectile:spawn'){
        flash('蜘蛛吐丝了，让开！');
      }else if(event.type === 'boss:charge:windup'){
        bossDanger = { untilTick:event.untilTick,
          cells:(event.path || []).map(c => c.y * D.BOARD_W + c.x) };
        flash('甲虫王刨地了——离开这条冲锋线！');
      }else if(event.type === 'boss:stunned'){
        bossDanger = { untilTick:0, cells:[] };
        flash('撞晕了！现在打它更疼。');
      }else if(event.type === 'boss:summon'){
        flash('甲虫王叫来了两只小甲虫。');
      }else if(event.type === 'boss:sigh:windup'){
        bossDanger = { untilTick:event.untilTick,
          cells:(event.cells || []).map(c => c.y * D.BOARD_W + c.x) };
        flash('大鬼魂深吸了一口气——躲开亮起来的区域！');
      }else if(event.type === 'boss:sigh:hit'){
        bossDanger = { untilTick:0, cells:[] };
        flash('叹息波扫过来了！');
      }else if(event.type === 'boss:shadow:summon'){
        flash('大鬼魂分出了影子。');
      }else if(event.type === 'boss:burrow:start'){
        flash('鼹鼠王钻进地下了。');
      }else if(event.type === 'boss:burrow:warning'){
        flash('地面鼓起来了——它要从那里钻出来！');
      }else if(event.type === 'boss:rock:windup'){
        flash('头顶有碎石声——躲开标记格！');
      }else if(event.type === 'boss:pit:trigger'){
        flash('踩进土坑了！');
      }else if(event.type === 'boss:defeated'){
        bossDanger = { untilTick:0, cells:[] };
        softHaptic(18);
        flash('打赢了！结算宝箱和回家的出口出现了。');
      }else if(event.type === 'run:cleared'){
        flash('回家。');
      }else if(event.type === 'rest:claim'){
        flash('歇了一会儿，回了一颗心。');
      }else if(event.type === 'perk:pickup'){
        const perk = D.PERKS[event.perkId];
        flash(perk ? `${perk.name} L${event.level}：${perk.desc}` : '');
      }else if(event.type === 'perk:maxed'){
        const perk = D.PERKS[event.perkId];
        flash(perk ? `${perk.name}已经满了，换成一个道具。` : '');
      }else if(event.type === 'perk:whirl'){
        flash('回旋叶横扫！');
      }else if(event.type === 'perk:pebble'){
        flash('弹射石飞出去了。');
      }else if(event.type === 'item:empty'){
        flash('这个道具用完了。');
      }else if(event.type === 'item:switch'){
        const item = D.CONSUMABLES[event.itemId];
        flash(item ? `换成${item.name}。` : '');
      }else if(event.type === 'chest:open'){
        flash('箱子开了。');
      }else if(event.type === 'loot:drop'){
        flash(describeLoot(event));
      }else if(event.type === 'equip:offer'){
        showOffer(event);
      }else if(event.type === 'event:offer'){
        showEventOffer(event);
      }else if(event.type === 'event:resolved'){
        const names = { 'broken-box':'破箱子', 'shiny-dirt':'闪亮土块', shrine:'神龛', 'abandoned-pack':'背包' };
        flash(`${names[event.eventType] || '事件'}结算了。`);
      }else if(event.type === 'merchant:buy'){
        flash(`花了 ${event.price} 块碎片。`);
      }else if(event.type === 'merchant:refused'){
        flash('碎片不够。');
      }else if(event.type === 'merchant:soldout'){
        flash('鬼魂商人摊摊手：卖完啦。');
      }else if(event.type === 'hole:travel'){
        flash('洞口把你送到了另一边。');
      }else if(event.type === 'hole:blocked'){
        flash('那边现在不太安全，洞口没把你送过去。');
      }else if(event.type === 'equip:change'){
        const entry = D[SLOT_TABLE[event.slot]][event.itemId];
        flash(entry ? `换上${entry.name}了。` : '');
      }else if(event.type === 'trinket:break'){
        const entry = D.TRINKETS[event.trinket];
        flash(entry ? `${entry.name}替你挡了这一下，然后碎了。` : '');
      }else if(event.type === 'heal'){
        flash('回了半颗心。');
      }else if(event.type === 'player:mitigated'){
        softHaptic(8);
        flash('挡下来了。');
      }else if(event.type === 'player:death'){
        softHaptic(22);
        flash('');
      }
    }
  }

  // 掉落提示。文案全部从内容表读，不在这里写第二份名字。
  function describeLoot(event){
    if(event.kind === 'shards') return `捡到 ${event.amount} 块碎片。`;
    if(event.kind === 'heal') return '捡到回血。';
    if(event.kind === 'consumable'){
      const item = D.CONSUMABLES[event.itemId];
      return item ? `捡到${item.name} ×${event.amount}。` : '';
    }
    if(event.kind === 'perk'){
      const perk = D.PERKS[event.perkId];
      const extra = String(event.source || '').endsWith(':lucky-star') ? '幸运星又抖出一个：' : '';
      return perk ? `${extra}${perk.name}。` : '';
    }
    if(event.kind === 'equipment'){
      const slot = S.slotOf(event.itemId);
      const entry = slot ? D[SLOT_TABLE[slot]][event.itemId] : null;
      return entry ? `箱子里是${entry.name}。` : '';
    }
    return '';
  }

  let tipTimer = 0;
  function flash(text){
    tipEl.textContent = text;
    tipTimer = 120;                      // ≈2 秒，够看清拾取 / 事件结果；纯表现层
  }

  // ---- 写盘（spec §14.3）----
  // 200ms 合并的正确语义：state 变脏后，若当前没有 pending flush 就安排一次 200ms 后的写入；
  // 期间继续变脏【不】重置这个 deadline。否则连续游玩时每个 50ms tick 都会把 timer 推后，
  // 结果变成「停下来才写」，一直不落盘。
  let dirty = false;
  let flushTimer = 0;
  let lastWriteAt = 0;
  let writeCount = 0;

  function flushNow(){
    if(flushTimer){ clearTimeout(flushTimer); flushTimer = 0; }
    dirty = false;
    // ?seed= / gate 都是隔离调试局：绝不覆盖玩家唯一的正式 run。
    if(debugSession) return;
    if(state.status === 'active'){
      writeKey(SV.RUN_KEY, SV.serializeRun(state));   // 每次都是完整快照
    }else{
      // 结算必须 meta 先落盘、run 后落盘；applySettlement 按 runSeed 幂等。
      const settlement=S.settleRun(state);
      const nextMeta=SV.applySettlement(meta,state,settlement);
      writeKey(SV.META_KEY, SV.serializeMeta(nextMeta));
      meta=nextMeta;
      writeKey(SV.RUN_KEY, SV.serializeRun(state));
      renderMeta();
    }
    writeCount += 1;
    lastWriteAt = performance.now();
    if(typeof window !== 'undefined') window.__utbWrites = writeCount;
  }

  function markDirty(){
    dirty = true;
    if(flushTimer) return;            // 已有 deadline，不重置
    flushTimer = setTimeout(() => {
      flushTimer = 0;
      if(dirty) flushNow();
      if(dirty) markDirty();          // flush 后又脏了就再排一次
    }, 200);
  }

  // ---- tick 累加器（plan §2.7）----
  let last = performance.now();
  let acc = 0;

  function frame(now){
    acc += now - last;
    last = now;
    let ticks = Math.floor(acc / D.TICK_MS);
    acc -= ticks * D.TICK_MS;
    if(ticks > D.MAX_CATCHUP_TICKS){ ticks = D.MAX_CATCHUP_TICKS; acc = 0; }
    // 模态弹层（换装对比卡 / 丢下这一局）期间不推进模拟：
    // 这两张卡都会盖住手柄，玩家在读字的时候不该被甲虫打死。
    // 纯视图层决定 —— 规则层没有暂停概念，只是这几帧不调用 step。
    if(!swapEl.hidden || !eventEl.hidden || !confirmEl.hidden || !metaPanelEl.hidden){
      acc = 0;
      drainIntents();
      if(swingTimer > 0 && --swingTimer === 0){ swingIndex = -1; render(); }
      if(tipTimer > 0 && --tipTimer === 0) tipEl.textContent = '';
      requestAnimationFrame(frame);
      return;
    }
    // 玩家死亡后不再推进模拟：AI 停摆、不卡死，等玩家按「再来一局」
    if(ticks > 0 && state.status === 'active'){
      // 只有真正推进 tick 的帧才抽空 intent 队列；ticks === 0 的帧把输入留到下一帧。
      const before = state;
      const result = S.step(state, { intents: drainIntents(), ticks }, ctx);
      state = result.state;
      consume(result.events);
      // 已提交的状态变更 → 标脏。combatCursor 与它造成的后果在同一个 state 里，
      // 因此永远是同一次写入落盘。
      if(state !== before) markDirty();
      // 结算必须在这一帧画结算卡【之前】完成：结算卡上的「家里现有」读的是 meta，
      // 先画再结算会让玩家看见一帧结算前的余额（第一帧 9、下一帧 26）。
      if(state.status !== 'active' && before.status === 'active'){
        terminalReportPromise=queueTerminalReport(state,state.status,result.events).catch(() => null);
        flushNow();   // 死亡 / 通关同步 flush；小报先进入异步 outbox 队列
      }
      render();
    }else if(ticks > 0){
      drainIntents();                 // 丢弃死亡后的输入，避免堆积
      render();
    }
    if(swingTimer > 0 && --swingTimer === 0){ swingIndex = -1; render(); }
    if(tipTimer > 0 && --tipTimer === 0) tipEl.textContent = '';
    requestAnimationFrame(frame);
  }

  // ---- 输入绑定 ----
  function bindDir(button){
    const dir = button.dataset.dir;
    const press = event => { event.preventDefault(); pending.add(dir); held.add(dir); };
    const release = event => { event.preventDefault(); held.delete(dir); };
    button.addEventListener('pointerdown', press);
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('pointerleave', release);
  }
  document.querySelectorAll('.key').forEach(bindDir);

  // 动作键与方向键一致走 pointerdown：实时游戏里等 click 会明显粘滞。
  function bindAction(el, makeAction){
    el.addEventListener('pointerdown', event => {
      event.preventDefault();
      queued.push(makeAction());
    });
  }
  bindAction(document.getElementById('attack'), () => S.Actions.attack());
  bindAction(document.getElementById('use'), () => S.Actions.use());
  // 开路道具改为一排直接点选；Tab 仍保留环形切换作为键盘 fallback。
  bindAction(descendEl, () => S.Actions.descend());
  // 「再来一局」：结算态下直接开新局（旧 run 已经结束，无需确认）
  restartEl.addEventListener('click', async() => {
    if(terminalReportPromise) await terminalReportPromise.catch(() => null);
    abandonRun();
  });
  document.getElementById('meta-open').addEventListener('click', openMeta);
  document.getElementById('ending-meta-open').addEventListener('click', openMeta);
  document.getElementById('meta-close').addEventListener('click', () => { metaPanelEl.hidden=true; });
  document.getElementById('haptics-toggle').addEventListener('click', () => {
    hapticsEnabled=!hapticsEnabled;
    writeKey(HAPTIC_KEY,hapticsEnabled?'1':'0');
    renderHaptics();
  });
  metaPanelEl.addEventListener('click', event => {
    const unlock=event.target.closest('button[data-unlock]');
    if(unlock){
      const next=SV.purchaseUnlock(meta,unlock.dataset.unlock);
      if(next!==meta){ meta=next; writeKey(SV.META_KEY,SV.serializeMeta(meta)); renderMeta(); }
      return;
    }
    const cosmetic=event.target.closest('button[data-cosmetic]');
    if(!cosmetic) return;
    const canonical=cosmetic.dataset.cosmetic;
    const [category,id]=canonical.split(':');
    let next=meta;
    if(!meta.cosmetics.owned.includes(canonical)) next=SV.purchaseCosmetic(next,canonical);
    if(next.cosmetics.owned.includes(canonical)) next=SV.selectCosmetic(next,category,id);
    if(next!==meta){ meta=next; writeKey(SV.META_KEY,SV.serializeMeta(meta)); renderMeta(); }
  });

  // spec §14.1：已有进行中的 run 时，「新开一局」必须二次确认；确认后旧 run 直接作废。
  const confirmEl = document.getElementById('confirm');
  document.getElementById('newrun').addEventListener('click', async() => {
    if(debugSession){ abandonRun(); return; }
    if(state.status !== 'active'){
      if(terminalReportPromise) await terminalReportPromise.catch(() => null);
      abandonRun();
      return;
    }
    confirmEl.hidden = false;
  });
  // 「换 / 不换」。换 = 发一个 equip 动作；不换 = 只关卡片，掉落物留在地上。
  document.getElementById('swap-yes').addEventListener('click', () => {
    if(pendingOffer) queued.push(S.Actions.equip(pendingOffer.objectId));
    closeOffer();
  });
  document.getElementById('swap-no').addEventListener('click', closeOffer);

  eventOptionsEl.addEventListener('click', event => {
    const button = event.target.closest('button[data-choice]');
    if(!button || button.disabled || !pendingEventOffer) return;
    queued.push(S.Actions.event(pendingEventOffer.objectId, button.dataset.choice));
    closeEventOffer();
  });
  document.getElementById('event-close').addEventListener('click', closeEventOffer);

  document.getElementById('confirm-no').addEventListener('click', () => { confirmEl.hidden = true; });
  document.getElementById('confirm-yes').addEventListener('click', async() => {
    if(flushTimer){ clearTimeout(flushTimer); flushTimer = 0; }
    dirty = false;
    terminalReportPromise=queueTerminalReport(state,'abandoned',[]);
    try{
      await terminalReportPromise;  // 只等本地 outbox 落盘，不等网络成功
      abandonRun();                 // 正式局作废 run；调试局只退出调试页
    }catch(_){
      terminalReportPromise=null;
      confirmEl.hidden=true;
      flash('游玩小报没存好，先没有丢掉这一局。');
    }
  });

  // 载入提示用独立横幅，不与普通流水提示共用一行 ——
  // 「存档读不懂了」如果跟甲虫提示挤在一起，几十毫秒就会被冲掉。
  const noticeEl = document.getElementById('notice');
  const noticeTextEl = document.getElementById('notice-text');
  document.getElementById('notice-close').addEventListener('click', () => { noticeEl.hidden = true; });
  if(loadNotice){
    noticeTextEl.textContent = loadNotice;
    noticeEl.hidden = false;
  }

  // 结算态：status !== active 时直接进死亡界面，不允许回到游戏；旧页面重开也要幂等补结算。
  if(state.status !== 'active'){
    overEl.hidden = false;
    terminalReportPromise=queueTerminalReport(state,state.status,[]).catch(() => null);
    flushNow();
  }

  const KEYMAP = { ArrowUp:'up', ArrowDown:'down', ArrowLeft:'left', ArrowRight:'right',
                   w:'up', s:'down', a:'left', d:'right' };
  window.addEventListener('keydown', event => {
    const dir = KEYMAP[event.key];
    if(dir){
      event.preventDefault();
      if(!event.repeat) pending.add(dir);
      held.add(dir);
    }
    else if(event.key === 'j') queued.push(S.Actions.attack());
    else if(event.key === 'k') queued.push(S.Actions.use());
    else if(event.key === 'Enter') queued.push(S.Actions.descend());
    else if(event.key === 'Tab'){ event.preventDefault(); queued.push(S.Actions.switchItem()); }
  });
  window.addEventListener('keyup', event => {
    const dir = KEYMAP[event.key];
    if(dir) held.delete(dir);
  });
  window.addEventListener('blur', () => { held.clear(); pending.clear(); });

  // spec §14.3：pagehide 与 visibilitychange→hidden 必须同步 flush
  window.addEventListener('pagehide', () => { if(dirty) flushNow(); });
  document.addEventListener('visibilitychange', () => {
    if(document.visibilityState === 'hidden' && dirty) flushNow();
  });

  // 不传 ?seed= 时才走 Web Crypto；显式 seed 已在启动阶段被优先处理。
  function makeSeed(){
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  }

  renderMeta();
  render();
  requestAnimationFrame(frame);
})();
