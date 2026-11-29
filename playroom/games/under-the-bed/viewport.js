// 真机可视高度修正：Android 浏览器工具栏占掉的区域不应把方向键推到屏幕之外。
// 仅影响 CSS 布局；不读写游戏状态、存档或触控事件。
(()=>{
  'use strict';
  const root=document.documentElement;
  let pending=false;
  const update=()=>{
    pending=false;
    const visual=window.visualViewport?.height;
    const inner=window.innerHeight;
    const heights=[visual,inner].filter(v=>Number.isFinite(v)&&v>0);
    if(!heights.length)return;
    const available=Math.floor(Math.min(...heights));
    root.style.setProperty('--utb-viewport-height',available+'px');
  };
  const schedule=()=>{
    if(pending)return;
    pending=true;
    if(typeof window.requestAnimationFrame==='function')window.requestAnimationFrame(update);
    else update();
  };
  update();
  window.addEventListener('resize',schedule,{passive:true});
  window.addEventListener('orientationchange',schedule,{passive:true});
  window.visualViewport?.addEventListener('resize',schedule,{passive:true});
  window.visualViewport?.addEventListener('scroll',schedule,{passive:true});
})();
