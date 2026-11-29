// Browser-only shared journal for the eight original Starleaf games.
// Game outcomes are produced locally by the original rules, never by this layer.
// Only an opaque record id, the game id, timestamp and short display summary travel
// to the Only-Lulu-protected server. No OAuth token, full state, seed or inventory.
(()=>{
  'use strict';
  const paths={
    tarot:'tarot','fortune-slip':'fortune-slip',gacha:'gacha',
    'little-rascal-spinner':'little-rascal-spinner',
    'tiny-race-meet':'tiny-race-meet','fate-plinko':'fate-plinko',
    'alchemy-workshop':'alchemy-workshop'
  };
  const script=document.currentScript;
  const localOnly=script?.dataset?.history==='local';
  const gamesPath=localOnly?new URL('../',script.src).pathname:'/';
  if(!location.pathname.startsWith(gamesPath))return;
  const parts=location.pathname.slice(gamesPath.length).split('/').filter(Boolean);
  if(parts[0]!=='games')return;
  const gameId=parts[1]==='random-lab'
    ? ({coin:'random-coin',dice:'random-dice',number:'random-number',cards:'random-cards'}[parts[2]]||null)
    : (paths[parts[1]]||null);
  if(!gameId)return;
  const LIMIT=20;
  const OUTBOX_KEY=localOnly?'xingye-playroom-preview:play-history:v1':'xingye-playroom:play-history:outbox:v1';
  const ENDPOINT='/api/play-history';
  let inFlight=null,dialog=null,listNode=null,statusNode=null;
  const readPending=()=>{
    let raw;
    try{raw=localStorage.getItem(OUTBOX_KEY);}catch{return null;}
    if(!raw)return [];
    try{
      const parsed=JSON.parse(raw);
      return Array.isArray(parsed)&&parsed.every(item=>
        item&&typeof item.id==='string'&&typeof item.gameId==='string'&&
        typeof item.summary==='string'&&typeof item.occurredAt==='string')
        ?parsed:null;
    }catch{return null;}
  };
  function recentEntries(items){
    const counts=new Map();
    return [...items].sort((a,b)=>b.occurredAt.localeCompare(a.occurredAt)||b.id.localeCompare(a.id))
      .filter(item=>{
        const count=counts.get(item.gameId)??0;
        if(count>=LIMIT)return false;
        counts.set(item.gameId,count+1);
        return true;
      }).reverse();
  }
  function savePending(items){
    try{
      if(items.length) localStorage.setItem(OUTBOX_KEY,JSON.stringify(items));
      else localStorage.removeItem(OUTBOX_KEY);
      return true;
    }catch{return false;}
  }
  function showStatus(message){if(statusNode)statusNode.textContent=message;}
  async function flush(){
    if(localOnly)return;
    if(inFlight)return inFlight;
    inFlight=(async()=>{
      for(;;){
        const items=readPending();
        if(!items){showStatus('本地待同步记录读不懂，请保留浏览器数据。');break;}
        if(!items.length)break;
        const entry=items[0];
        try{
          const response=await fetch(ENDPOINT,{
            method:'POST',credentials:'same-origin',cache:'no-store',
            headers:{'content-type':'application/json'},body:JSON.stringify(entry)
          });
          if(!response.ok)break;
          if(!String(response.headers.get('content-type')||'').includes('application/json'))break;
          const body=await response.json();
          if(body?.ok!==true||body.entry?.id!==entry.id)break;
          // Re-read before removing: a concurrent game action may have added records.
          const latest=readPending();
          if(!latest||!savePending(latest.filter(item=>item.id!==entry.id))){
            showStatus('服务器已保存，但本地队列更新失败；下次会安全重试。');
            break;
          }
        }catch{break;}
      }
    })().finally(()=>{inFlight=null;});
    return inFlight;
  }
  function record(summary){
    if(typeof summary!=='string'||!summary.trim())return false;
    const pending=readPending();
    if(!pending){
      showStatus('本地记录无法读取，先保留浏览器数据。');
      return false;
    }
    if(!globalThis.crypto?.randomUUID){
      showStatus('当前页面缺少安全随机记录编号，游玩记录未保存。');
      return false;
    }
    const entry={id:crypto.randomUUID(),gameId,
      occurredAt:new Date().toISOString(),summary:summary.trim().slice(0,1000)};
    if(!savePending(recentEntries([...pending,entry]))){
      showStatus('本地空间不足，记录尚未保存。');
      return false;
    }
    void flush().then(()=>{
      // A record can arrive while the initial empty-queue flush is finishing.
      // Do one fresh read so it is not left waiting for the 30s retry timer.
      if(readPending()?.some(item=>item.id===entry.id))void flush();
      if(dialog&&!dialog.hidden)void renderHistory();
    });
    return true;
  }
  async function renderHistory(){
    if(!listNode)return;
    listNode.replaceChildren();
    if(!localOnly)showStatus('正在读取东京服务器…');
    await flush();
    let remote=[],serverOK=localOnly;
    if(!localOnly)try{
      const response=await fetch(ENDPOINT+'?gameId='+encodeURIComponent(gameId)+'&limit='+LIMIT,
        {credentials:'same-origin',cache:'no-store'});
      if(!response.ok||!String(response.headers.get('content-type')||'').includes('application/json'))
        throw new Error('history unavailable');
      const body=await response.json();
      if(!body||body.ok!==true||!Array.isArray(body.entries))throw new Error('invalid history');
      remote=body.entries;serverOK=true;
    }catch{/* Read-only fallback below: never erase pending records. */}
    const pending=readPending();
    const merged=new Map(remote.map(item=>[item.id,{...item,pending:false}]));
    for(const item of pending||[])if(item.gameId===gameId&&!merged.has(item.id))
      merged.set(item.id,{...item,pending:!localOnly});
    const entries=[...merged.values()].sort((a,b)=>
      b.occurredAt.localeCompare(a.occurredAt)||b.id.localeCompare(a.id)).slice(0,LIMIT);
    showStatus(!pending?'本地待同步记录读不懂，请保留浏览器数据。'
      : localOnly?'本机最近 20 条游玩记录。'
      : !serverOK?'暂时连不上服务器；下面仅显示当前设备待同步的记录。'
      : pending.some(item=>item.gameId===gameId)?'云端记录与本机待同步记录（断网后会重试）。'
      :'已读取服务器历史。');
    if(!entries.length){const empty=document.createElement('p');empty.textContent=serverOK?'还没有游玩记录。':'暂时读不到历史，稍后再试。';listNode.append(empty);return;}
    for(const entry of entries){
      const card=document.createElement('article');
      const time=document.createElement('time');
      const date=new Date(entry.occurredAt);
      time.textContent=Number.isFinite(date.getTime())?date.toLocaleString('zh-CN',{hour12:false}):'';
      const text=document.createElement('div');text.textContent=entry.summary;
      card.append(time,text);
      if(entry.actor==='cenye'){
        const who=document.createElement('small');
        who.textContent='🌿 岑野 · MCP 游玩';
        card.append(who);
      }
      if(entry.pending){const pendingTag=document.createElement('small');pendingTag.textContent='本机待同步';card.append(pendingTag);}
      listNode.append(card);
    }
  }
  function mount(){
    const style=document.createElement('style');
    style.textContent=`
      #historyToggle,#historyPanel{display:none!important}
      .xy-journal-toolbar{display:flex;justify-content:flex-end;margin-bottom:8px}
      .xy-journal-btn{margin-inline-start:auto;border:1px solid #bba56c;border-radius:999px;background:#18251e;color:#f7e9b9;
        padding:8px 12px;font:600 14px system-ui;white-space:nowrap;cursor:pointer}
      .xy-journal-backdrop{position:fixed;inset:0;z-index:3000;background:#0a110cbb;
        display:grid;place-items:center;padding:16px;color:#e9e6d8;font:14px/1.6 system-ui}
      .xy-journal-backdrop[hidden]{display:none}
      .xy-journal-panel{width:min(520px,100%);max-height:85dvh;overflow:auto;background:#17251d;
        padding:17px;border:1px solid #ab9c6b;border-radius:18px;box-shadow:0 10px 40px #0008}
      .xy-journal-head{display:flex;justify-content:space-between;align-items:center;gap:10px}
      .xy-journal-head strong{font-size:19px;color:#f4dda7}
      .xy-journal-head button{background:transparent;color:#f4dda7;border:1px solid #ab9c6b;
        border-radius:10px;padding:4px 12px;font-size:20px;cursor:pointer}
      .xy-journal-status{color:#c5c1a9;margin:12px 0}
      .xy-journal-entries{display:grid;gap:9px}
      .xy-journal-entries article{padding:11px 12px;border-radius:10px;
        background:#243429;overflow-wrap:anywhere;white-space:pre-wrap}
      .xy-journal-entries time{display:block;color:#dfc892;font-size:12px;margin-bottom:5px}
      .xy-journal-entries small{color:#f4cf89}
    `;
    document.head.append(style);
    const button=document.createElement('button');
    button.type='button';button.className='xy-journal-btn';
    button.textContent='📜 游玩记录';button.setAttribute('aria-label',localOnly?'查看本机游玩历史':'查看云端游玩历史');
    const toolbar=document.querySelector('.topbar[aria-label="游戏导航"],.back-links');
    if(toolbar)toolbar.append(button);
    else{
      const row=document.createElement('div');row.className='xy-journal-toolbar';row.append(button);
      (document.querySelector('main,.app')??document.body).prepend(row);
    }
    dialog=document.createElement('div');dialog.className='xy-journal-backdrop';dialog.hidden=true;
    dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');
    dialog.setAttribute('aria-label','游玩历史');
    const panel=document.createElement('section');panel.className='xy-journal-panel';
    const head=document.createElement('div');head.className='xy-journal-head';
    const title=document.createElement('strong');title.textContent='📜 游玩历史';
    const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭游玩历史');
    head.append(title,close);
    statusNode=document.createElement('div');statusNode.className='xy-journal-status';statusNode.setAttribute('role','status');
    listNode=document.createElement('div');listNode.className='xy-journal-entries';
    panel.append(head,statusNode,listNode);dialog.append(panel);document.body.append(dialog);
    const hide=()=>{dialog.hidden=true;button.focus();};
    close.addEventListener('click',hide);
    dialog.addEventListener('click',event=>{if(event.target===dialog)hide();});
    document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!dialog.hidden)hide();});
    button.addEventListener('click',()=>{dialog.hidden=false;close.focus();void renderHistory();});
    // Old in-page history is session-only; show this persistent journal instead.
    const old=document.getElementById('historyToggle');
    if(old)old.setAttribute('aria-hidden','true');
  }
  window.PlayHistory=Object.freeze({record,flush});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
  if(!localOnly){
    window.addEventListener('online',()=>void flush());
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)void flush();});
    setInterval(()=>{if(!document.hidden)void flush();},30000);
    void flush();
  }
})();
