(function(root){
  'use strict';

  function randInt(max) {
    if (!Number.isInteger(max) || max <= 0) {
      throw new RangeError('max 必须是正整数');
    }
    const arr = new Uint32Array(1);
    const limit = Math.floor(0x100000000 / max) * max;
    let value;
    do {
      crypto.getRandomValues(arr);
      value = arr[0];
    } while (value >= limit);
    return value % max;
  }

  function shuffle(array) {
    const copy = Array.from(array);
    for (let i = copy.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function sampleWithoutReplacement(array, count) {
    if (!Number.isInteger(count) || count < 0) {
      throw new RangeError('count 必须是非负整数');
    }
    if (count > array.length) {
      throw new RangeError('候选不足，无法完成无放回抽取');
    }
    return shuffle(array).slice(0, count);
  }

  root.XingyeRandom = Object.freeze({ randInt, shuffle, sampleWithoutReplacement });
})(globalThis);
