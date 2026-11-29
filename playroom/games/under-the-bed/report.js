const UnderTheBedReport = (() => {
  'use strict';

  const HISTORY_KEY='xingye-playroom-preview:under-the-bed:history:v1';
  const REPORT_KEYS=Object.freeze([
    'id','outcome','floor','cause','endedAt','gameTimeMs','tilesDug','kills'
  ]);
  const OUTCOMES=new Set(['dead','cleared','abandoned']);
  const CAUSES=new Set(['monster','boss','hazard']);
  const HAZARD_EVENTS=new Set(['boss:pit:trigger','boss:rock:hit']);
  const BOSS_EVENTS=new Set(['boss:charge:hit','boss:sigh:hit']);
  const MONSTER_EVENTS=new Set(['entity:attack','projectile:hit']);

  function deathCause(events){
    const types=new Set((events||[]).map(event=>event&&event.type).filter(Boolean));
    for(const type of types) if(HAZARD_EVENTS.has(type)) return 'hazard';
    for(const type of types) if(BOSS_EVENTS.has(type)) return 'boss';
    for(const type of types) if(MONSTER_EVENTS.has(type)) return 'monster';
    return null;
  }

  async function reportId(runSeed){
    if(typeof runSeed!=='string'||!runSeed) throw new TypeError('runSeed required');
    if(!globalThis.crypto||!globalThis.crypto.subtle) throw new Error('Web Crypto unavailable');
    const bytes=new TextEncoder().encode(runSeed);
    const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').slice(0,32);
  }

  function validReport(value){
    if(!value||typeof value!=='object'||Array.isArray(value)) return false;
    const keys=Object.keys(value).sort();
    const allowed=[...REPORT_KEYS].sort();
    if(keys.length!==allowed.length||!keys.every((key,i)=>key===allowed[i])) return false;
    if(typeof value.id!=='string'||!/^[0-9a-f]{32}$/.test(value.id)) return false;
    if(!OUTCOMES.has(value.outcome)) return false;
    if(!Number.isInteger(value.floor)||value.floor<1||value.floor>10) return false;
    if(value.cause!==null&&!CAUSES.has(value.cause)) return false;
    if(value.outcome!=='dead'&&value.cause!==null) return false;
    if(typeof value.endedAt!=='string'||!Number.isFinite(Date.parse(value.endedAt))) return false;
    for(const key of ['gameTimeMs','tilesDug','kills']){
      if(!Number.isInteger(value[key])||value[key]<0) return false;
    }
    return true;
  }

  async function buildTerminalReport({state,outcome,events=[],endedAt=new Date().toISOString(),tickMs,id=null}){
    if(!state||typeof state!=='object') throw new TypeError('state required');
    const report={
      id:id||await reportId(state.runSeed),
      outcome,
      floor:state.floor,
      cause:outcome==='dead'?deathCause(events):null,
      endedAt:new Date(endedAt).toISOString(),
      gameTimeMs:Math.max(0,Math.trunc((state.tick||0)*tickMs)),
      tilesDug:Math.max(0,Math.trunc(state.stats?.tilesDug||0)),
      kills:Math.max(0,Math.trunc(state.stats?.kills||0))
    };
    if(!validReport(report)) throw new Error('terminal report invalid');
    return report;
  }

  function parseOutbox(raw){
    if(!raw) return [];
    let value;
    try{value=JSON.parse(raw);}
    catch{return [];}
    if(!Array.isArray(value)||value.length>100||value.some(item=>!validReport(item))) return [];
    const seen=new Set(),out=[];
    for(const item of value){
      if(seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  function serializeOutbox(reports){
    if(!Array.isArray(reports)||reports.some(item=>!validReport(item))) throw new Error('outbox invalid');
    return JSON.stringify(reports);
  }

  return Object.freeze({
    HISTORY_KEY,
    REPORT_KEYS,
    deathCause,
    reportId,
    validReport,
    buildTerminalReport,
    parseOutbox,
    serializeOutbox
  });
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = UnderTheBedReport; }
