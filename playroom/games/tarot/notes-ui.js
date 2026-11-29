(function(){
  if(typeof document==="undefined") return;

  const ownScript=document.currentScript;
  const baseUrl=ownScript&&ownScript.src?new URL("./",ownScript.src):new URL("./",location.href);
  const deckByNo=new Map(
    (globalThis.XingyeTarotCore?.createTarotDeck?.()||[]).map(card=>[card.no,card])
  );

  function loadScript(file){
    return new Promise((resolve,reject)=>{
      const existing=[...document.scripts].find(script=>script.src&&script.src.includes(file.split("?")[0]));
      if(existing){
        if(existing.dataset.loaded==="true") return resolve();
        existing.addEventListener("load",resolve,{once:true});
        existing.addEventListener("error",reject,{once:true});
        return;
      }
      const script=document.createElement("script");
      script.src=new URL(file,baseUrl).toString();
      script.async=false;
      script.addEventListener("load",()=>{script.dataset.loaded="true";resolve();},{once:true});
      script.addEventListener("error",reject,{once:true});
      document.head.appendChild(script);
    });
  }

  async function loadMeanings(){
    if(globalThis.XingyeTarotMeanings) return globalThis.XingyeTarotMeanings;
    for(const file of [
      "meanings-major.js?v=3",
      "meanings-wands.js?v=3",
      "meanings-cups.js?v=3",
      "meanings-swords.js?v=3",
      "meanings-pentacles.js?v=3",
      "meanings.js?v=3"
    ]) await loadScript(file);
    return globalThis.XingyeTarotMeanings;
  }

  function injectStyle(){
    if(document.getElementById("tarot-card-note-style")) return;
    const style=document.createElement("style");
    style.id="tarot-card-note-style";
    style.textContent=`
      #cards .card{cursor:pointer}
      #cards .card:focus-visible{outline:2px solid var(--gold-soft,#e6cf93);outline-offset:3px}
      .card-note-dialog{width:min(430px,calc(100% - 28px));max-width:430px;border:1px solid rgba(201,164,76,.5);border-radius:18px;padding:0;background:linear-gradient(180deg,#f1e8cf,#e3d6b4);color:#3a3323;box-shadow:0 24px 70px rgba(0,0,0,.55);font-family:var(--serif,"Noto Serif SC",serif)}
      .card-note-dialog::backdrop{background:rgba(4,10,7,.68);backdrop-filter:blur(3px)}
      .card-note-sheet{position:relative;padding:24px 22px 22px;max-height:78vh;overflow:auto}
      .card-note-sheet::before{content:"";position:absolute;inset:8px;border:1px solid rgba(90,68,34,.22);border-radius:12px;pointer-events:none}
      .card-note-close{position:absolute;right:14px;top:12px;width:40px;height:40px;border:0;background:transparent;color:#6f6042;font-size:25px;line-height:1;cursor:pointer;border-radius:999px}
      .card-note-close:focus-visible{outline:2px solid #8b7340;outline-offset:2px}
      .card-note-head{padding-right:42px;margin-bottom:18px}
      .card-note-kicker{font-size:11px;letter-spacing:.14em;color:#8a7650;margin-bottom:5px}
      .card-note-title{margin:0;font-size:25px;line-height:1.25;color:#332b1d}
      .card-note-orientation{display:inline-block;margin-top:8px;padding:4px 9px;border-radius:999px;background:rgba(91,122,86,.14);color:#4f6b4e;font-size:12px}
      .card-note-orientation.rev{background:rgba(169,87,82,.13);color:#934b48}
      .card-note-section{position:relative;padding:12px 0;border-top:1px solid rgba(89,69,38,.16)}
      .card-note-label{display:block;margin-bottom:6px;font-size:11px;letter-spacing:.12em;color:#8b7347}
      .card-note-text{margin:0;font-size:14px;line-height:1.85;color:#463c2a}
      .card-note-cenye{margin-top:3px;padding:12px 14px;border-radius:12px;background:rgba(42,72,51,.08);border:1px solid rgba(65,97,70,.14)}
      .card-note-cenye .card-note-label{color:#526b52}
      @media(max-width:420px){.card-note-sheet{padding:22px 18px 18px}.card-note-title{font-size:22px}.card-note-text{font-size:13.5px}}
    `;
    document.head.appendChild(style);
  }

  function ensureDialog(){
    let dialog=document.getElementById("card-note-dialog");
    if(dialog) return dialog;
    dialog=document.createElement("dialog");
    dialog.id="card-note-dialog";
    dialog.className="card-note-dialog";
    dialog.innerHTML=`
      <div class="card-note-sheet">
        <button class="card-note-close" type="button" aria-label="关闭注解">×</button>
        <div class="card-note-head">
          <div class="card-note-kicker">TAROT NOTE</div>
          <h2 class="card-note-title" data-note-title></h2>
          <span class="card-note-orientation" data-note-orientation></span>
        </div>
        <section class="card-note-section">
          <span class="card-note-label">卡面描述</span>
          <p class="card-note-text" data-note-image></p>
        </section>
        <section class="card-note-section">
          <span class="card-note-label">本次牌义</span>
          <p class="card-note-text" data-note-meaning></p>
        </section>
      </div>`;
    dialog.querySelector(".card-note-close").addEventListener("click",()=>dialog.close());
    dialog.addEventListener("click",event=>{if(event.target===dialog) dialog.close();});
    document.body.appendChild(dialog);
    return dialog;
  }

  function openCardNote(card,reversed){
    const entry=globalThis.XingyeTarotMeanings?.[card.id];
    if(!entry) return;
    const direction=reversed?"reversed":"upright";
    const current=entry[direction];
    const dialog=ensureDialog();
    dialog.querySelector("[data-note-title]").textContent=`${card.name} · ${card.eng}`;
    const orientation=dialog.querySelector("[data-note-orientation]");
    orientation.textContent=reversed?"逆位 ↕":"正位 ↑";
    orientation.classList.toggle("rev",reversed);
    dialog.querySelector("[data-note-image]").textContent=entry.imageDescription;
    dialog.querySelector("[data-note-meaning]").textContent=current.meaning;
    if(typeof dialog.showModal==="function") dialog.showModal();
    else dialog.setAttribute("open","");
  }

  function getCardInfo(cardEl){
    const num=cardEl.querySelector(".num")?.textContent?.match(/(\d{2})/)?.[1];
    const card=num?deckByNo.get(num):null;
    if(!card) return null;
    return {card,reversed:cardEl.classList.contains("rev")};
  }

  function enhanceCards(){
    document.querySelectorAll("#cards .card").forEach(cardEl=>{
      if(cardEl.dataset.noteReady==="true") return;
      const info=getCardInfo(cardEl);
      if(!info) return;
      cardEl.dataset.noteReady="true";
      cardEl.setAttribute("role","button");
      cardEl.setAttribute("tabindex","0");
      cardEl.setAttribute("aria-label",`${info.card.name}，${info.reversed?"逆位":"正位"}，点击查看注解`);
    });
  }

  async function init(){
    try{
      await loadMeanings();
      if(!globalThis.XingyeTarotMeanings) throw new Error("塔罗牌义数据未加载");
      injectStyle();
      ensureDialog();
      const cards=document.getElementById("cards");
      if(!cards) return;
      enhanceCards();
      new MutationObserver(enhanceCards).observe(cards,{childList:true,subtree:true});
      cards.addEventListener("click",event=>{
        const cardEl=event.target.closest?.(".card");
        if(!cardEl||!cards.contains(cardEl)) return;
        const info=getCardInfo(cardEl);
        if(info) openCardNote(info.card,info.reversed);
      });
      cards.addEventListener("keydown",event=>{
        if(event.key!=="Enter"&&event.key!==" ") return;
        const cardEl=event.target.closest?.(".card");
        if(!cardEl||!cards.contains(cardEl)) return;
        event.preventDefault();
        const info=getCardInfo(cardEl);
        if(info) openCardNote(info.card,info.reversed);
      });
    }catch(error){
      console.error("tarot notes init failed",error);
    }
  }

  init();
})();
