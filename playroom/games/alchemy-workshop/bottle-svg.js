(function(root,factory){
  const api=factory();
  if(root) root.XingyeBottleSvg=api;
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';

  // 统一画布。y=0 在瓶口上方，留出封口与香气的空间；瓶底固定落在 y≈188。
  const VIEW_W=120, VIEW_H=200;

  // 七种瓶型。每一种都独立定义轮廓、液面高度、瓶颈锚点与挂签锚点 ——
  // 刻意不共用一条「基础瓶」再缩放，否则九只瓶子会看起来像同一只被拉长压扁。
  //
  //   outer   瓶壁外轮廓（含瓶口与瓶颈）
  //   inner   瓶内腔，液体被裁进这里
  //   lip     瓶口唇缘，单独画，决定「口」的识别度
  //   neck    {x,y,w} 瓶颈中点，封口与挂签绳子都从这里起
  //   full    液面在 100% 时的 y
  //   floor   瓶内底 y
  //   shine   玻璃高光路径
  const SHAPES=Object.freeze({
    // 圆肚：短颈 + 饱满圆肩 + 球形肚，最宽在中部偏上
    round:{
      lip:'M43 9h34a3 3 0 0 1 0 6H43a3 3 0 0 1 0-6z',
      outer:'M46 15h28v26c0 6 4 9 11 15 12 10 19 24 19 42 0 27-19 45-44 45S16 125 16 98c0-18 7-32 19-42 7-6 11-9 11-15V15z',
      inner:'M50 19h20v22c0 8 5 12 12 18 10 9 16 21 16 39 0 24-17 40-38 40S22 122 22 98c0-18 6-30 16-39 7-6 12-10 12-18V19z',
      neck:{x:60,y:30,w:24},mouth:{y:12,w:34},halfW:38,full:62,floor:134,
      shine:'M38 66c-6 9-9 19-9 31 0 9 2 17 6 24'
    },
    // 细长：很长的直颈 + 极短陡肩 + 直筒身，整体瘦高
    slender:{
      lip:'M47 6h26a3 3 0 0 1 0 6H47a3 3 0 0 1 0-6z',
      outer:'M51 12h18v62c0 5 3 7 8 12 5 5 7 10 7 17v72a8 8 0 0 1-8 8H44a8 8 0 0 1-8-8v-72c0-7 2-12 7-17 5-5 8-7 8-12V12z',
      inner:'M55 16h10v58c0 7 4 10 9 15 4 4 5 8 5 14v68a5 5 0 0 1-5 5H46a5 5 0 0 1-5-5v-68c0-6 1-10 5-14 5-5 9-8 9-15V16z',
      neck:{x:60,y:44,w:18},mouth:{y:9,w:26},halfW:21,full:110,floor:176,
      shine:'M47 104v52'
    },
    // 烧瓶：无圆肩，从颈部直接斜线张开成锥形，平底
    flask:{
      lip:'M44 10h32a3 3 0 0 1 0 6H44a3 3 0 0 1 0-6z',
      outer:'M48 16h24v42L104 172a8 8 0 0 1-7 12H23a8 8 0 0 1-7-12L48 58V16z',
      inner:'M52 20h16v40l31 111a4 4 0 0 1-4 6H25a4 4 0 0 1-4-6L52 60V20z',
      neck:{x:60,y:36,w:20},mouth:{y:13,w:32},halfW:38,full:100,floor:174,
      shine:'M46 92 33 150'
    },
    // 水滴：没有折角，最宽处偏下，底部浑圆，重心低
    drop:{
      lip:'M46 12h28a3 3 0 0 1 0 6H46a3 3 0 0 1 0-6z',
      outer:'M50 18h20v18c0 7 6 12 13 22 13 18 21 40 21 61 0 28-20 47-44 47S16 147 16 119c0-21 8-43 21-61 7-10 13-15 13-22V18z',
      inner:'M54 22h12v14c0 9 7 15 14 25 11 16 18 36 18 58 0 24-17 41-38 41s-38-17-38-41c0-22 7-42 18-58 7-10 14-16 14-25V22z',
      neck:{x:60,y:30,w:20},mouth:{y:15,w:28},halfW:38,full:70,floor:156,
      shine:'M40 80c-8 13-12 27-12 40 0 8 1 15 4 21'
    },
    // 六角：全直线与折角，肩部是斜切棱，瓶身两侧垂直，中间一道棱线
    hex:{
      lip:'M43 8h34v7H43z',
      outer:'M47 15h26v30l25 25v100l-14 14H36L22 170V70l25-25V15z',
      inner:'M51 19h18v28l25 25v94l-11 11H37L26 166V72l25-25V19z',
      neck:{x:60,y:30,w:22},mouth:{y:11,w:34},halfW:34,full:86,floor:174,
      shine:'M60 72v100',
      edge:true
    },
    // 小胖：粗口 + 几乎没有颈 + 又宽又矮的肚子
    chubby:{
      lip:'M40 20h40a4 4 0 0 1 0 8H40a4 4 0 0 1 0-8z',
      outer:'M44 28h32v14c0 5 5 8 13 14 13 9 21 23 21 40v46c0 17-19 30-46 30S18 159 18 142V96c0-17 8-31 21-40 8-6 13-9 13-14V28z',
      inner:'M48 32h24v10c0 7 6 11 14 17 11 8 18 20 18 35v44c0 14-17 25-42 25S22 152 22 138V94c0-15 7-27 18-35 8-6 14-10 14-17V32z',
      neck:{x:60,y:40,w:30},mouth:{y:24,w:40},halfW:40,full:82,floor:159,
      shine:'M40 84c-6 8-9 17-9 26v28'
    },
    // 旅行瓶：方肩方底 + 扁身 + 颈部一个真实的挂绳环
    traveler:{
      lip:'M46 10h28a3 3 0 0 1 0 6H46a3 3 0 0 1 0-6z',
      outer:'M50 16h20v24l16 12a6 6 0 0 1 3 5v122a6 6 0 0 1-6 6H37a6 6 0 0 1-6-6V57a6 6 0 0 1 3-5l16-12V16z',
      inner:'M54 20h12v22l16 12a3 3 0 0 1 2 3v118a3 3 0 0 1-3 3H39a3 3 0 0 1-3-3V57a3 3 0 0 1 2-3l16-12V20z',
      neck:{x:60,y:30,w:20},mouth:{y:13,w:28},halfW:24,full:86,floor:174,
      shine:'M46 82v76',
      ring:true
    }
  });

  const TAG_ANCHOR_POINTS=Object.freeze({
    'neck-left':{dx:-1,dy:0},'neck-right':{dx:1,dy:0},
    'body-left':{dx:-1,dy:1},'body-right':{dx:1,dy:1}
  });

  const SIZES=Object.freeze({lg:{w:240,detail:'full'},md:{w:132,detail:'mid'},sm:{w:64,detail:'min'}});

  let uidSeq=0;
  function nextUid(){ uidSeq+=1; return 'b'+uidSeq; }
  function resetUid(){ uidSeq=0; }

  function esc(text){
    return String(text==null?'':text).replace(/[&<>"']/g,ch=>(
      {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]
    ));
  }

  function shapeOf(bottle){
    const shape=SHAPES[bottle&&bottle.shape];
    if(!shape) throw new Error(`未知瓶型: ${bottle&&bottle.shape}`);
    return shape;
  }

  // 液面高度：0..1。默认八成满，留出瓶肩的空气，视觉上才像「装了药」而不是「灌满」。
  function liquidRect(shape,fill){
    const level=Math.max(0,Math.min(1,fill==null?0.82:fill));
    const top=shape.full+(shape.floor-shape.full)*(1-level);
    return {y:top,h:shape.floor-top};
  }

  // 封口骑在【瓶口】上，不是瓶颈中点 —— 否则细长瓶的塞子会跑到脖子中间去。
  function sealMarkup(seal,shape,detail){
    if(!seal||seal.kind!=='seal') return '';
    const x=shape.neck.x;
    const mouth=shape.mouth;
    const tone=seal.id==='wax-seal'?{fill:'#8e3a37',edge:'#5d2321'}
      :seal.id==='silver-cap'?{fill:'#c9cfd2',edge:'#8b9498'}
      :seal.id==='glass-stopper'?{fill:'#b9e2db',edge:'#f2fff8'}
      :seal.id==='cloth-seal'?{fill:'#d3bc93',edge:'#947951'}
      :{fill:'#9a6f3f',edge:'#6b4a26'};
    const capW=mouth.w+3;                   // 塞头：略宽于瓶口，盖住唇缘
    const shaftW=mouth.w-7;                 // 塞体：插进瓶口里
    const capH=seal.id==='silver-cap'?9:11;
    const capTop=mouth.y-capH+2;
    const grain=detail==='min'||seal.id!=='cork'?'':
      `<path d="M${x-capW/2+4} ${capTop+4}h${capW-8}M${x-capW/2+4} ${capTop+7.5}h${capW-8}" stroke="${tone.edge}" stroke-width=".7" opacity=".45"/>`;
    const drip=seal.id==='wax-seal'&&detail!=='min'
      ? `<path d="M${x-capW/2} ${capTop+capH}q${capW*0.3} 7 ${capW*0.5} 1q${capW*0.22} 6 ${capW*0.5} -1z" fill="${tone.fill}"/>` : '';
    return `<g class="bottle-seal">`
      +`<rect class="seal-shaft" x="${x-shaftW/2}" y="${mouth.y}" width="${shaftW}" height="12" rx="2" fill="${tone.fill}" opacity=".92"/>`
      +`<rect class="seal-cap" x="${x-capW/2}" y="${capTop}" width="${capW}" height="${capH}" rx="3" fill="${tone.fill}" stroke="${tone.edge}" stroke-width="1.3"/>`
      +grain+drip
      +(seal.id==='glass-stopper'?`<path d="M${x-9} ${capTop+7}a9 9 0 1 1 18 0z" fill="#d0eee9" fill-opacity=".8" stroke="#f5ffff"/>`:'')
      +(seal.id==='cloth-seal'?`<path d="M${x-capW/2-2} ${capTop+2}q${capW/2+2} -12 ${capW+4} 0l-3 17q-5 4-9-1q-6 4-11 0q-4 5-9 0z" fill="#d4bd97" stroke="#987d55"/><path d="M${x-capW/2-2} ${mouth.y+7}q${capW/2+2} 4 ${capW+4} 0" fill="none" stroke="#9a734b" stroke-width="2"/>`:'')
      +`</g>`;
  }

  function tieMarkup(items,shape,detail){
    const {x,y,w}=shape.neck;
    return items.map((item,i)=>{
      const yy=y+14+i*5,ink=item.id==='red-ribbon'?'#b65b69':item.id==='vine-wrap'?'#7aa279':'#b8a17b';
      let art=`<path d="M${x-w/2-2} ${yy}q${w/2+2} 4 ${w+4} 0" fill="none" stroke="${ink}" stroke-width="2.5"/>`;
      if(detail!=='min'){
        if(item.id==='red-ribbon')art+=`<path d="M${x} ${yy}c-14-13-19 4 0 3c19 1 14-16 0-3zM${x} ${yy+2}q-6 14-11 23l8-3 3 4 4-22m-2 0q5 15 11 22l-7-3-3 4-3-23" fill="#b65b69" stroke="#f3a0ad" stroke-width=".8"/><circle cx="${x}" cy="${yy}" r="2.5" fill="#f4b1ad"/>`;
        else if(item.id==='vine-wrap')art+=`<path d="M${x-w/2-5} ${yy}q17 7 30-5q12-8 20 3M${x-4} ${yy-5}q-9-13-14-5q5 9 14 5m13-6q8-12 13-4q-3 9-13 4" fill="#79a276" stroke="#b8d5ac" stroke-width="1"/>`;
        else art+=`<path d="M${x} ${yy}q-10-12-9 1q6 6 9-1q2 10 9 1q2-11-9-1m-1 3-8 20m11-20 9 20" fill="none" stroke="#c1a67f" stroke-width="1.5"/>`;
      }
      return `<g class="bottle-tie" data-tie="${esc(item.id)}">`+art+`</g>`;
    }).join('');
  }
  function charmMarkup(items,shape,detail,taken){
    const {x,y,w}=shape.neck;
    const slots=[{id:'neck-right',cx:x+w/2+12,cy:y+8},{id:'body-right',cx:x+w/2+18,cy:y+40},
      {id:'neck-left',cx:x-w/2-12,cy:y+8},{id:'body-left',cx:x-w/2-18,cy:y+40}].filter(p=>!taken.has(p.id));
    return items.slice(0,slots.length).map((item,i)=>{
      const {cx,cy}=slots[i];
      const from=`M${x+(cx>x?w/2-2:-w/2+2)} ${y}Q${(cx+x)/2} ${y+6} ${cx} ${cy-7}`;
      let art='';
      if(detail==='min')art=`<circle cx="${cx}" cy="${cy}" r="4" fill="#d7bd82"/>`;
      else if(item.id==='star-charm')art=`<polygon points="${Array.from({length:10},(_,n)=>{const a=-Math.PI/2+n*Math.PI/5,r=n%2?3.2:7;return (cx+r*Math.cos(a)).toFixed(1)+','+(cy+r*Math.sin(a)).toFixed(1);}).join(' ')}" fill="#dab45d" stroke="#f4e2b0" stroke-width=".8"/>`;
      else if(item.id==='moon-charm')art=`<path d="M${cx+3} ${cy-7}a7 7 0 1 0 0 14a6 6 0 1 1 0-14z" fill="#e0dfc9" stroke="#f9eed1"/>`;
      else if(item.id==='bell-charm')art=`<path d="M${cx-5} ${cy+4}q2-4 2-8a3 3 0 0 1 6 0q0 4 2 8z" fill="#c6a05a" stroke="#f2d993"/><circle cx="${cx}" cy="${cy+6}" r="1.7" fill="#f2d993"/>`;
      else if(item.id==='silver-leaf-wreath')art=`<path d="M${cx} ${cy+7}q-12-10 0-17q12 7 0 17M${cx-1} ${cy-1}q-8-8-9 0q5 6 9 0m2-1q8-8 9 0q-5 6-9 0" fill="#9bbd9b" stroke="#dcebd5"/>`;
      else art=`<path d="M${cx-6} ${cy-7}h12l3 6-3 8h-12l-3-8z" fill="#ae762f" stroke="#f1ce91"/>`;
      return `<g class="bottle-charm" data-charm="${esc(item.id)}"><path class="charm-string" d="${from}" fill="none" stroke="#c5af86" stroke-width="1.4"/>`+art+`</g>`;
    }).join('');
  }
  function bodyLabelMarkup(items,shape,detail){
    if(!items.length)return '';
    const y=Math.min(shape.floor-27,Math.max(shape.full+16,102));
    return `<g class="bottle-body-label" data-label="paper-label"><rect x="43" y="${y}" width="34" height="21" rx="2" fill="#e0cda7" stroke="#937a55"/>`+
      (detail==='min'?'':`<path d="M48 ${y+7}h24M48 ${y+12}h19M48 ${y+17}h16" stroke="#937a55" stroke-width=".8"/>`)+`</g>`;
  }

  // 绳挂便签：必须同时画出绳子、签体与文字三件实体，不能只有一个文字框。
  // 字号下限。长句不靠缩字号硬塞 —— 塞不下就如实截断并报 overflow，
  // 由 A3 装瓶交互去提示用户「缩短文字」或「换一张更大的挂牌」。
  const MIN_FONT_SIZE=6.2;
  // 省略号比一个汉字窄，按这个比例给它预留位置，避免明明差一个字却砍掉两个。
  const ELLIPSIS_RATIO=0.42;
  // 每一行文字左右各要留出的空白。书写区「不溢出」还不够 ——
  // 贴着边写出来就是岑野说的「拥挤」。
  const MIN_SIDE_MARGIN=4;

  /**
   * 签体在局部坐标 y 处的横向宽度。异形签必须按真实轮廓算：
   * 叶片是两段三次贝塞尔（x(t)=3*(w/2)*t*(1-t) 的两倍），星星是五角多边形，
   * 它们在【不同行的 y 上宽度完全不同】—— 只看「书写带最窄处」会漏掉这一点。
   */
  function tagBodyWidthAt(style,y){
    if(style.id==='leaf'){
      const t=y/style.h;
      return t<=0||t>=1?0:3*style.w*t*(1-t);
    }
    if(style.id==='star'){
      const r=style.h/2;
      const pts=[];
      for(let i=0;i<10;i+=1){
        const rr=i%2?r*0.46:r;
        const a=-Math.PI/2+i*Math.PI/5;
        pts.push([rr*Math.cos(a),r+rr*Math.sin(a)]);
      }
      const xs=[];
      for(let i=0;i<pts.length;i+=1){
        const [x1,y1]=pts[i],[x2,y2]=pts[(i+1)%pts.length];
        if((y1-y)*(y2-y)<=0&&y1!==y2) xs.push(x1+(x2-x1)*(y-y1)/(y2-y1));
      }
      return xs.length?2*Math.min(Math.max(...xs),-Math.min(...xs)):0;
    }
    // 矩形类签体：扣掉描边
    return (y>=0&&y<=style.h)?style.w-2:0;
  }

  // 每一行的基线位置、墨迹宽度与该行真实可用宽度 —— 排版与校验共用同一套算法。
  function tagRowMetrics(style,cap){
    const box=style.text;
    const fs=cap.fontSize;
    const rows=[];
    for(let i=0;i<cap.lines;i+=1){
      const by=box.cy-((cap.lines-1)*(fs+1.4))/2+fs*0.36+i*(fs+1.4);
      // 末行可能要带省略号，按最坏情况校验
      const ink=(i===cap.lines-1)?cap.lastLine*fs+fs*ELLIPSIS_RATIO:cap.perLine*fs;
      const avail=Math.min(
        tagBodyWidthAt(style,by-fs*0.88),
        tagBodyWidthAt(style,by),
        tagBodyWidthAt(style,by+fs*0.12));
      rows.push({by,ink,avail,slack:avail-ink});
    }
    return rows;
  }

  /**
   * 一张挂牌到底能写几个字 —— 供渲染层与 A3 交互层共用同一套口径。
   * @param {object} style BASE_TAG_STYLES 条目（必须带 text 书写区）
   * @param {string} detail 'full' | 'mid' | 'min'
   * @returns {{fontSize:number,perLine:number,lines:number,max:number}}
   */
  function tagCapacity(style,detail){
    const box=style&&style.text;
    if(!box) throw new Error('tag style missing text box: '+(style&&style.id));
    if(box.size<MIN_FONT_SIZE){
      throw new Error(`tag style ${style.id} font ${box.size} < MIN_FONT_SIZE ${MIN_FONT_SIZE}`);
    }
    const fontSize=box.size;
    const perLine=Math.max(1,Math.floor(box.w/fontSize));
    // 省略号比整字窄，所以末行不是简单地「少写一个字」——
    // 按书写区真实宽度算：整字用满之后若还塞得下一个省略号，就不砍字。
    const lastLine=Math.max(1,Math.min(perLine,
      Math.floor((box.w-fontSize*ELLIPSIS_RATIO)/fontSize)));
    // 行数同时受书写区高度与 detail 约束：小尺寸不画字，中尺寸只画一行。
    const fits=Math.max(1,Math.floor((box.h+1.4)/(fontSize+1.4)));
    const lines=detail==='min'?0
      :detail==='mid'?1
      :Math.max(1,Math.min(box.lines,fits));
    const cap={fontSize,perLine,lastLine,lines,max:perLine*lines};
    // 逐行校验左右留白。异形签在不同行的宽度不一样，只看「书写带最窄处」会漏。
    for(const row of tagRowMetrics(style,cap)){
      if(row.slack<MIN_SIDE_MARGIN){
        throw new Error(`tag style ${style.id} row at y=${row.by.toFixed(1)}: `
          +`墨迹 ${row.ink.toFixed(1)} / 可用 ${row.avail.toFixed(1)}，`
          +`左右留白 ${row.slack.toFixed(1)} < MIN_SIDE_MARGIN ${MIN_SIDE_MARGIN}`);
      }
    }
    return cap;
  }

  // 按容量切行；放不下时只在【最后一行】收省略号，前面的行写满。
  function layoutTagLines(chars,cap){
    if(cap.lines<=0) return {rows:[],truncated:chars.length>0};
    if(chars.length<=cap.max){
      const rows=[];
      for(let i=0;i<chars.length;i+=cap.perLine) rows.push(chars.slice(i,i+cap.perLine).join(''));
      return {rows,truncated:false};
    }
    const rows=[];
    for(let i=0;i<cap.lines-1;i+=1) rows.push(chars.slice(i*cap.perLine,(i+1)*cap.perLine).join(''));
    const start=(cap.lines-1)*cap.perLine;
    rows.push(chars.slice(start,start+cap.lastLine).join('')+'…');
    return {rows,truncated:true};
  }

  // 绳子起点固定在瓶颈锚点，终点是签体挂孔，带自然下垂弧度。
  // 绳挂便签：必须同时画出绳子、签体与文字三件实体，不能只有一个文字框。
  // 绳子系在【瓶颈上端】（瓶塞正下方），签体自然垂在瓶颈旁并略微倾斜 ——
  // 目标是「挂在瓶子上的一件小东西」，不是「贴在瓶子旁边的第二张卡片」。
  function tagMarkup(tag,style,shape,detail){
    if(!tag||!style) return '';
    const anchor=TAG_ANCHOR_POINTS[tag.anchor]||TAG_ANCHOR_POINTS['neck-right'];
    const {x,w}=shape.neck;
    const side=anchor.dx;
    // 绳结紧贴瓶塞下沿，绳子才像系上去的
    const knotX=x+side*(w/2-1);
    const knotY=shape.mouth.y+13;
    // 签体垂在瓶颈外侧：横向只离开瓶颈一点点，纵向往下垂
    const holeX=x+side*(w/2+6+style.w*0.42);
    const holeY=knotY+(anchor.dy?34:16);
    const ctrlX=knotX+side*3;
    const ctrlY=(knotY+holeY)/2+5;              // 绳子自然下垂
    const tilt=side*4;                          // 挂件轻微倾斜
    const bodyTop=holeY+4;

    const box=style.text;
    const bandTop=box.cy-box.h/2;
    const bandBottom=box.cy+box.h/2;

    let body;
    if(style.id==='leaf'){
      const h=style.h,wd=style.w;
      body=`<path class="tag-body" d="M0 0c${wd/2} ${h*0.28} ${wd/2} ${h*0.7} 0 ${h}`
        +`c-${wd/2} -${h*0.3} -${wd/2} -${h*0.72} 0 -${h}z"`
        +` fill="${style.paper}" stroke="${style.edge}" stroke-width="1.2"/>`;
      // 叶脉断成上下两截，中间那段正好是书写带 —— 字不会压在脉线上。
      body+=`<path class="tag-vein" d="M0 3V${bandTop.toFixed(1)}" stroke="${style.edge}" stroke-width=".8" opacity=".7" fill="none"/>`
        +`<path class="tag-vein" d="M0 ${bandBottom.toFixed(1)}V${h-3}" stroke="${style.edge}" stroke-width=".8" opacity=".7" fill="none"/>`;
    }else if(style.id==='star'){
      const r=style.h/2;
      const pts=[];
      for(let i=0;i<10;i+=1){
        const rr=i%2?r*0.46:r;
        const a=-Math.PI/2+i*Math.PI/5;
        pts.push(`${(rr*Math.cos(a)).toFixed(1)},${(r+rr*Math.sin(a)).toFixed(1)}`);
      }
      body=`<polygon class="tag-body" points="${pts.join(' ')}" fill="${style.paper}" stroke="${style.edge}" stroke-width="1.2"/>`;
    }else{
      const rx=style.id==='card'?6:style.id==='cream'?5:2;
      body=`<rect class="tag-body" x="${-style.w/2}" y="0" width="${style.w}" height="${style.h}" rx="${rx}"`
        +` fill="${style.paper}" stroke="${style.edge}" stroke-width="1.2"/>`;
      if(style.id==='card') body+=`<rect x="${-style.w/2}" y="0" width="4" height="${style.h}" rx="2" fill="${style.edge}"/>`;
    }

    // 文字容量来自 style.text（实测的内嵌书写区），不是外接矩形，也不写死字数。
    const cap=tagCapacity(style,detail);
    const chars=[...String(tag.text||'')];
    let overflow=false;
    let text='';
    if(detail!=='min'&&chars.length){
      const fs=cap.fontSize;
      const lines=layoutTagLines(chars,cap);
      overflow=lines.truncated;
      const n=lines.rows.length;
      // 多行整体垂直居中于书写带
      const firstY=box.cy-((n-1)*(fs+1.4))/2+fs*0.36;
      const rows=lines.rows.map((row,i)=>i===0
        ? esc(row)
        : `<tspan x="0" dy="${(fs+1.4).toFixed(1)}">${esc(row)}</tspan>`).join('');
      text=`<text class="tag-text" x="0" y="${firstY.toFixed(1)}" text-anchor="middle"`
        +` font-size="${fs}" font-family="KaiTi,STKaiti,Noto Serif SC,cursive" fill="${style.ink}">${rows}</text>`;
    }

    return `<g class="bottle-tag" data-tag-style="${esc(style.id)}" data-tag-anchor="${esc(tag.anchor||'neck-right')}"`
      +` data-tag-capacity="${cap.max}"${overflow?' data-tag-overflow="1"':''}>`
      +`<path class="tag-string" d="M${knotX} ${knotY}Q${ctrlX} ${ctrlY} ${holeX} ${holeY}" fill="none" stroke="#c8b489" stroke-width="1.5" stroke-linecap="round"/>`
      +`<circle class="tag-knot" cx="${knotX}" cy="${knotY}" r="1.6" fill="#c8b489"/>`
      +`<circle class="tag-hole" cx="${holeX}" cy="${holeY}" r="1.7" fill="none" stroke="${style.edge}" stroke-width="1"/>`
      +`<g class="tag-body-wrap" transform="translate(${holeX} ${bodyTop}) rotate(${tilt})">${body}${text}</g>`
      +`</g>`;
  }

  function scentMarkup(scent,shape,detail){
    if(!scent||detail==='min') return '';
    const {x,y,w}=shape.neck;
    const top=y-18;
    const d=scent.wisp==='wave'
      ? `M${x-6} ${top}c4 -6 8 -6 12 -12`
      : scent.wisp==='star'
      ? `M${x} ${top-4}v-8M${x-5} ${top-8}h10`
      : `M${x} ${top}c-7 -6 7 -12 0 -18`;
    return `<g class="bottle-scent" aria-hidden="true">`
      +`<path d="${d}" fill="none" stroke="${scent.hue}" stroke-width="1.6" stroke-linecap="round" opacity=".75"/>`
      +`</g>`;
  }

  /**
   * 渲染一只药瓶。
   * @param {object} spec
   *   bottle  BASE_BOTTLES 条目（必填）
   *   glass   GLASS_TONES 条目
   *   liquid  LIQUID_TONES 条目
   *   fill    0..1 液面高度
   *   seal    BASE_DECORATIONS 里 kind==='seal' 的一件
   *   charms  BASE_DECORATIONS 数组（tie / charm / label）
   *   tag     {styleId,text,anchor}
   *   tagStyle BASE_TAG_STYLES 条目
   *   scent   BASE_SCENTS 条目
   *   size    'lg' | 'md' | 'sm'
   *   label   无障碍标签
   */
  function renderBottle(spec){
    const bottle=spec&&spec.bottle;
    if(!bottle) throw new Error('renderBottle 需要 bottle');
    const shape=shapeOf(bottle);
    const size=SIZES[spec.size]||SIZES.lg;
    const detail=size.detail;
    const uid=nextUid();
    const glass=spec.glass||{tint:'#dbe8df',alpha:0.1};
    const liquid=spec.liquid||{top:'#9fc07f',bottom:'#4f6d4e'};
    const rect=liquidRect(shape,spec.fill);

    const taken=new Set();
    if(spec.tag&&spec.tagStyle) taken.add(spec.tag.anchor||'neck-right');

    // 旅行瓶的挂绳环：皮颈箍 + 穿出来的金属吊环。
    // 原先只有一个和瓶颈同心的细圆环，被瓶颈轮廓吃掉了，看不出是个「环」。
    // 现在环心移到瓶颈【左外侧】，完全在瓶身轮廓之外，并且有孔有厚度 ——
    // 不动瓶身主体路径，只加挂环本身。右侧留给默认的 neck-right 挂签，互不打架。
    const ring=shape.ring
      ? (()=>{
          const cy=shape.neck.y-2.7;
          const left=shape.neck.x-shape.neck.w/2;
          return `<g class="bottle-ring">`
            +`<rect class="ring-collar" x="${left-3}" y="${cy-3.8}" width="${shape.neck.w+6}" height="7.6" rx="2.6"`
            +` fill="#6f5a38" stroke="#4a3b23" stroke-width=".8"/>`
            +(detail!=='min'
              ? `<path class="ring-stitch" d="M${left-1} ${cy}h${shape.neck.w+2}" stroke="#a48c58" stroke-width=".7" opacity=".75" fill="none"/>`
              : '')
            +`<rect class="ring-lug" x="${left-10}" y="${cy-1.8}" width="8" height="3.6" rx="1.4" fill="#8a7448" stroke="#4a3b23" stroke-width=".6"/>`
            +`<circle class="ring-loop" cx="${left-13}" cy="${cy}" r="4.4" fill="none" stroke="#b79a5c" stroke-width="2.4"/>`
            +(detail!=='min'
              ? `<circle class="ring-loop-shine" cx="${left-13}" cy="${cy}" r="4.4" fill="none" stroke="#f2dfaa" stroke-width=".8" opacity=".85"/>`
              : '')
            +`</g>`;
        })()
      : '';
    const edge=shape.edge&&detail==='full'
      ? `<path d="${shape.shine}" stroke="#ffffff" stroke-width="1" opacity=".055" fill="none"/>`
      : '';

    return ''
      +`<svg class="potion-svg size-${spec.size||'lg'}" viewBox="0 0 ${VIEW_W} ${VIEW_H}" width="${size.w}"`
      +` role="img" aria-label="${esc(spec.label||bottle.name)}" xmlns="http://www.w3.org/2000/svg">`
      +`<defs>`
        +`<clipPath id="clip-${uid}"><path d="${shape.inner}"/></clipPath>`
        +`<linearGradient id="liq-${uid}" x1="0" y1="0" x2="0" y2="1">`
          +`<stop offset="0" stop-color="${liquid.top}" stop-opacity=".95"/>`
          +`<stop offset="1" stop-color="${liquid.bottom}" stop-opacity="1"/>`
        +`</linearGradient>`
      +`</defs>`
      // 瓶内腔底色：没有它，深色背景会直接透过来，液面看不出「在瓶子里」
      +`<path class="bottle-cavity" d="${shape.inner}" fill="${glass.tint}" fill-opacity=".14"/>`
      // 液体层 —— 独立节点，被裁进瓶内腔
      +`<g clip-path="url(#clip-${uid})">`
        +`<rect class="bottle-liquid" x="0" y="${rect.y}" width="${VIEW_W}" height="${rect.h}" fill="url(#liq-${uid})"/>`
        +(detail==='min'?'':`<ellipse class="liquid-surface" cx="60" cy="${rect.y}" rx="${VIEW_W/2}" ry="3.5" fill="${liquid.top}" opacity=".85"/>`)
        // 液体内高光：深色玻璃下靠它保住明暗对比，让药液仍然可辨认
        +(detail==='min'?'':`<path class="liquid-hilight" d="M${60-shape.halfW*0.58} ${rect.y+12}q${shape.halfW*0.22} -7 ${shape.halfW*0.5} -8" stroke="#ffffff" stroke-width="3.4" opacity=".22" fill="none" stroke-linecap="round"/>`)
      +`</g>`
      // 玻璃层：半透明叠加，画在液体【之上】而不是把液体换色
      +`<path class="bottle-glass" d="${shape.outer}" fill="${glass.tint}" fill-opacity="${glass.alpha}"/>`
      +`<path class="bottle-outline" d="${shape.outer}" fill="none" stroke="#dbe8df" stroke-opacity=".62" stroke-width="2.4" stroke-linejoin="round"/>`
      +`<path class="bottle-lip" d="${shape.lip}" fill="${glass.tint}" fill-opacity="${Math.min(0.55,glass.alpha+0.18)}" stroke="#dbe8df" stroke-opacity=".7" stroke-width="2"/>`
      +ring+edge
      +(detail==='min'?'':`<path class="bottle-shine" d="${shape.shine}" stroke="#ffffff" stroke-width="4" stroke-opacity=".20" fill="none" stroke-linecap="round"/>`)
      +sealMarkup(spec.seal,shape,detail)
      +tieMarkup((spec.charms||[]).filter(d=>d.kind==='tie'),shape,detail)
      +bodyLabelMarkup((spec.charms||[]).filter(d=>d.kind==='label'),shape,detail)
      +charmMarkup((spec.charms||[]).filter(d=>d.kind==='charm'),shape,detail,taken)
      +tagMarkup(spec.tag,spec.tagStyle,shape,detail)
      +scentMarkup(spec.scent,shape,detail)
      +`</svg>`;
  }

  return Object.freeze({
    VIEW_W,VIEW_H,SHAPES,SIZES,TAG_ANCHOR_POINTS,MIN_FONT_SIZE,MIN_SIDE_MARGIN,
    renderBottle,liquidRect,resetUid,tagCapacity,layoutTagLines,
    tagBodyWidthAt,tagRowMetrics,
    shapeIds:()=>Object.keys(SHAPES)
  });
});
