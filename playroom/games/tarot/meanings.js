(function(root,factory){
  const isNode=typeof module!=="undefined"&&module.exports;
  const data=factory(
    isNode?require("./meanings-major.js"):root.XingyeTarotMeaningsMajor,
    isNode?require("./meanings-wands.js"):root.XingyeTarotMeaningsWands,
    isNode?require("./meanings-cups.js"):root.XingyeTarotMeaningsCups,
    isNode?require("./meanings-swords.js"):root.XingyeTarotMeaningsSwords,
    isNode?require("./meanings-pentacles.js"):root.XingyeTarotMeaningsPentacles
  );
  if(root) root.XingyeTarotMeanings=data;
  if(isNode) module.exports=data;
})(typeof globalThis!=="undefined"?globalThis:this,function(...parts){
  const data=Object.assign({},...parts);
  for(const entry of Object.values(data)){
    Object.freeze(entry.upright);
    Object.freeze(entry.reversed);
    Object.freeze(entry);
  }
  return Object.freeze(data);
});
