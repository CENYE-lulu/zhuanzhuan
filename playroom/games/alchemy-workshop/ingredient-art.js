'use strict';
// A2 · 仅用于展示的药材小图鉴。材料 id / 配方 / 概率 / 存档均保持原样。
// 矿石每种都有独立轮廓与调色；其余材料复用原有 emoji，针对重复项补区分图案。
const MINERAL_ART=Object.freeze({
  quartz:{body:'M12 1 21 9 17 22 7 23 2 11Z',facet:'M12 1 12 21 21 9Z',base:'#a8dce4',light:'#e6f9f5',edge:'#d7f4f7'},
  moonstone:{body:'M10 2 19 6 23 16 14 23 4 19 2 11Z',facet:'M10 2 12 18 23 16Z',base:'#c5d0e2',light:'#f5f3df',edge:'#e7e6ff'},
  obsidian:{body:'M12 1 22 7 19 21 9 24 2 14 6 5Z',facet:'M12 1 14 18 22 7Z',base:'#30334c',light:'#79718e',edge:'#9f97ab'},
  amber:{body:'M7 2 19 3 24 12 18 22 6 23 1 12Z',facet:'M7 2 11 17 24 12Z',base:'#c27827',light:'#f4ce79',edge:'#f0b661'},
  fluorite:{body:'M4 4 19 2 23 17 12 24 2 16Z',facet:'M4 4 14 9 12 24Z',base:'#7f6aaf',light:'#bca2e6',edge:'#c8acf2'},
  agate:{body:'M11 1 21 5 24 15 18 23 7 24 2 16 4 6Z',facet:'M5 15Q13 7 20 13M6 19Q13 11 21 17',base:'#a16f60',light:'#e4b69d',edge:'#f2cfad'},
  garnet:{body:'M12 1 22 10 18 22 6 22 2 10Z',facet:'M12 1 12 15 18 22M12 15 2 10 22 10',base:'#983c51',light:'#df7480',edge:'#f5a0a3'},
  aquamarine:{body:'M8 1 19 3 22 20 12 24 3 19Z',facet:'M8 1 13 18 22 20Z',base:'#469ab1',light:'#a7e5e6',edge:'#b5f0ec'},
  citrine:{body:'M11 0 21 8 20 19 11 24 4 18 3 7Z',facet:'M11 0 12 19 21 8Z',base:'#c49a32',light:'#fce8a0',edge:'#f8d46c'},
  amethyst:{body:'M8 1 17 1 23 14 17 23 5 23 1 13Z',facet:'M8 1 12 19 23 14Z',base:'#8061ad',light:'#c7a9e9',edge:'#dabdf3'},
  pearl:{body:'M12 2C18 2 23 7 23 13S18 24 12 24 1 19 1 13 6 2 12 2Z',facet:'M6 10Q8 5 12 6',base:'#cbd6d2',light:'#fffaf1',edge:'#f6f8ed'},
  'salt-crystal':{body:'M12 2 22 9 19 20 10 24 2 16 4 7Z',facet:'M12 2 12 15 19 20M12 15 4 7 22 9',base:'#bacfd2',light:'#f5ffff',edge:'#dff5ef'}
});
const DISTINCT_PLANTS=Object.freeze({
  rosemary:{kind:'needle',color:'#5d9c75'},
  sage:{kind:'oval',color:'#9eb69c'},
  mugwort:{kind:'cut',color:'#8aaf77'},
  moss:{kind:'moss',color:'#6d9465'},
  raspberry:{kind:'berry',color:'#ad4e68'},
  jasmine:{kind:'flower',color:'#f5e9cc',petals:5},
  chamomile:{kind:'flower',color:'#f9f5eb',petals:9},
  osmanthus:{kind:'flower',color:'#eabf61',petals:4}
});
function stoneSvg(id){
  const art=MINERAL_ART[id];
  if(!art)return null;
  const strokes=art.facet.startsWith('M')&&art.facet.includes('Q')?'none':art.edge;
  return '<svg class="ingredient-art mineral-art" viewBox="0 0 26 26" aria-hidden="true" focusable="false">'
    +'<path d="'+art.body+'" fill="'+art.base+'" stroke="'+art.edge+'" stroke-width="1.2" stroke-linejoin="round"/>'
    +'<path d="'+art.facet+'" fill="'+(art.facet.includes('Q')?'none':art.light)+'" stroke="'+strokes+'" stroke-width=".9" stroke-linejoin="round" stroke-linecap="round"/>'
    +'<path d="M7 6l2-1" fill="none" stroke="#fff" stroke-width="1.2" opacity=".55"/></svg>';
}
function plantSvg(id){
  const a=DISTINCT_PLANTS[id];
  if(!a)return null;
  let shapes='';
  if(a.kind==='needle'||a.kind==='oval'||a.kind==='cut'){
    shapes='<path d="M12 24Q10 13 14 2" fill="none" stroke="#a0b57a" stroke-width="1.6"/>';
    for(let i=0;i<4;i++){
      const y=4+i*4.6,x=12+(3-i)*.25;
      if(a.kind==='needle')shapes+='<path d="M'+x+' '+y+'l-7 -4 5 6M'+x+' '+(y+1)+'l7 -5 -5 7" fill="'+a.color+'" stroke="#315340" stroke-width=".6"/>';
      else if(a.kind==='oval')shapes+='<ellipse cx="'+(x-4)+'" cy="'+(y+1)+'" rx="5" ry="2.5" transform="rotate(28 '+(x-4)+' '+(y+1)+')" fill="'+a.color+'" stroke="#b7c4a1" stroke-width=".6"/><ellipse cx="'+(x+4)+'" cy="'+(y-1)+'" rx="5" ry="2.5" transform="rotate(-28 '+(x+4)+' '+(y-1)+')" fill="'+a.color+'" stroke="#b7c4a1" stroke-width=".6"/>';
      else shapes+='<path d="M'+x+' '+y+'l-7 -5 2 4-4 2 5 1-1 4 5-3M'+x+' '+y+'l7 -4-2 4 4 2-5 1 1 3-5-3Z" fill="'+a.color+'" stroke="#496849" stroke-width=".5"/>';
    }
  }else if(a.kind==='moss'){
    for(let i=0;i<5;i++){const x=5+i*4;shapes+='<path d="M'+x+' 22q-5 -6 0 -11q5 4 0 11Z" fill="'+(i%2?'#8eb88b':a.color)+'" stroke="#365c40" stroke-width=".65"/>';}
  }else if(a.kind==='berry'){
    shapes='<path d="M12 5l-4 -3 4 1 3-2 1 4" fill="#5f9b58"/>';
    for(let y=0;y<3;y++)for(let x=0;x<3-y;x++)shapes+='<circle cx="'+(6+x*6+y*3)+'" cy="'+(9+y*5)+'" r="3.2" fill="'+a.color+'" stroke="#e0a0a7" stroke-width=".55"/>';
  }else{
    for(let i=0;i<a.petals;i++){const angle=i*360/a.petals;shapes+='<ellipse cx="13" cy="6" rx="'+(a.petals>5?2.3:3.2)+'" ry="5" transform="rotate('+angle+' 13 13)" fill="'+a.color+'" stroke="#b9ab87" stroke-width=".45"/>';}
    shapes+='<circle cx="13" cy="13" r="3.5" fill="'+(a.petals===4?'#a66d2b':'#cda951')+'"/>';
  }
  return '<svg class="ingredient-art botanical-art" viewBox="0 0 26 26" aria-hidden="true" focusable="false">'+shapes+'</svg>';
}
function ingredientArtwork(item){
  if(!item)return '';
  if(item.categoryId==='crystal')return stoneSvg(item.id)||'<span aria-hidden="true">'+item.icon+'</span>';
  return plantSvg(item.id)||'<span aria-hidden="true">'+item.icon+'</span>';
}
