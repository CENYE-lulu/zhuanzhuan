// 《床底下有什么》确定性随机（design spec §5.1、§5.2）
// 纯函数。不接触系统随机源、时钟、DOM、存储。
// 全局唯一熵源是 runSeed；一切随机都由 runSeed + key 派生。

const UnderTheBedRng = (function(){
  // FNV-1a 32 变体
  function hash32(str){
    const text = String(str);
    let h = 0x811c9dc5;
    for(let i = 0; i < text.length; i += 1){
      h ^= text.charCodeAt(i);
      // h *= 16777619，用移位避免 32 位溢出丢精度
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return h >>> 0;
  }

  function mulberry32(seed){
    let a = seed >>> 0;
    return function(){
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // spec §5.2：键控派生。结果只取决于 runSeed 与 keys，与调用顺序无关。
  function derive(runSeed, ...keys){
    return mulberry32(hash32(`${runSeed}:${keys.join(':')}`));
  }

  function makeRngFactory(runSeed){
    return function(...keys){ return derive(runSeed, ...keys); };
  }

  function intBelow(rngFn, max){
    if(!Number.isInteger(max) || max <= 0) throw new RangeError('max 必须是正整数');
    return Math.floor(rngFn() * max) % max;
  }

  function pick(rngFn, array){
    if(!Array.isArray(array) || array.length === 0) throw new RangeError('pick 需要非空数组');
    return array[intBelow(rngFn, array.length)];
  }

  function weightedPick(rngFn, entries){
    if(!Array.isArray(entries) || entries.length === 0) throw new RangeError('weightedPick 需要非空数组');
    let total = 0;
    for(const entry of entries){
      if(!(entry.weight >= 0)) throw new RangeError('weight 必须是非负数');
      total += entry.weight;
    }
    if(total <= 0) throw new RangeError('权重总和必须为正');
    let roll = rngFn() * total;
    for(const entry of entries){
      roll -= entry.weight;
      if(roll < 0) return entry.value;
    }
    return entries[entries.length - 1].value;
  }

  // Fisher-Yates，不修改入参
  function shuffle(rngFn, array){
    const out = array.slice();
    for(let i = out.length - 1; i > 0; i -= 1){
      const j = intBelow(rngFn, i + 1);
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  return Object.freeze({
    hash32, mulberry32, derive, makeRngFactory,
    intBelow, pick, weightedPick, shuffle
  });
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = UnderTheBedRng; }
