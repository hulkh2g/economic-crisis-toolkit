const daily='这是美国市场日收盘值，不是盘中报价；横轴日期不表示当天零点已经知道收盘值。休市和源表缺失不补值，事件与实际观测日分别显示。';
export const marketCatalog=[
 {id:'NASDAQCOM',sourceId:'NASDAQCOM',label:'纳斯达克综合指数（收盘）',group:'stress_flows',unit:'指数点',note:'Nasdaq, Inc.，经FRED取得。市值加权的纳斯达克综合指数，基准1971-02-05=100；不是纳斯达克100、总回报指数或经济危机概率。'+daily,readingNote:'1971-02-05=100的价格指数，不含再投资股息；不是纳斯达克100。日收盘，首次发布时刻未逐期核实；此版是后来取得的历史数据。原始出处：Nasdaq, Inc. / FRED。'},
 {id:'VIXCLS',sourceId:'VIXCLS',label:'VIX隐含波动率（收盘）',group:'stress_flows',unit:'指数点',note:'Cboe，经FRED取得。由标普500期权价格推算的未来约30天年化预期波动率；20点不等于20%的危机概率，也不是纳斯达克专属波动率。现行口径历史回溯至1990年；2003年前不是当时公布的同口径VIX，原先S&P100口径另称VXO。'+daily,readingNote:'Cboe / FRED；约30天预期波动的年化指标，数值不是危机概率。当前历史包括2003年方法更新前的回溯估计，不能当作当时已知版本，不与VXO拼接。日收盘，逐期首次发布时间未核实。'}
].map(s=>({provider:'fred',seasonal:'不季调',active:true,vintageCandidate:false,definitionStatus:'source_catalogued',role:'context_proxy',historyStart:'1994-01-01',region:'US',geography:'美国股票市场',frequency:'D',periodConvention:'市场日收盘',url:'https://fred.stlouisfed.org/series/'+s.id,...s}));
export const marketIds=marketCatalog.map(s=>s.id);
