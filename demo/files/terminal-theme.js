window.MACRO_THEME=Object.freeze({
  background:'#0d131c',surface:'#141e2a',text:'#d9e3ef',muted:'#a1b0c3',axis:'#91a2b8',grid:'#243243',line:'#344557',zero:'#4b6076',event:'#7f92aa',eventActive:'#f0b779',band:'#dca05c38',bandEdge:'#d5a26a9c',bandText:'#f0cb99',bandLabel:'#202832ed',slider:'#111c29',sliderFill:'#6daaf326',
  maxIndicators:10,
  palette:Object.freeze(['#ff9f1c','#4da3ff','#32d583','#ffe04a','#ff4d62','#f263d8','#00dae0','#a28aff','#b6e635','#f3f5f7']),
  assignColors(ids,previous={}){
    if(ids.length>this.maxIndicators)throw new RangeError('最多同时显示 '+this.maxIndicators+' 个指标');
    const used=new Set(),chosen={},preferred={STLFSI4:0,T10Y3M:1,UNRATE:2,INDPRO_YOY:3,CN_CISS:0,QCNPAM770A:1,QCNR628BIS:2,DEXCHUS:3,EA_CISS:0,EA21_UNRATE:1,ECBDFR:2,QXMR628BIS:3};
    // Reserve surviving colours before assigning free colours to new indicators.
    for(const id of ids){const color=previous[id];if(this.palette.includes(color)&&!used.has(color)){chosen[id]=color;used.add(color);}}
    for(const id of ids){if(chosen[id])continue;const preferredColor=this.palette[preferred[id]],color=preferredColor&&!used.has(preferredColor)?preferredColor:this.palette.find(c=>!used.has(c));chosen[id]=color;used.add(color);}
    return chosen;
  }
});
