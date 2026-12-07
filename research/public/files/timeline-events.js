window.TIMELINE_EVENTS = [
  { id:'bear', date:'2008-03-16', title:'贝尔斯登救助安排', short:'贝尔斯登', kind:'金融机构', metrics:['STLFSI4','T10Y3M'], fact:'美联储批准与摩根大通收购贝尔斯登相关的融资安排，并宣布设立一级交易商信贷便利。', sourceName:'美联储 · 当日公告', source:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20080316a.htm', mechanism:'交易商融资困难及救助安排可同时改变流动性压力和政策预期。图中变化反映多种因素的共同作用。' },
  { id:'lehman', regions:['US','CN','EA'], date:'2008-09-15', title:'雷曼兄弟申请破产', short:'雷曼破产', kind:'金融机构', metrics:['STLFSI4','T10Y3M','UNRATE','INDPRO','CN_CISS','EA_CISS'], fact:'雷曼兄弟控股公司于这一天申请破产。FDIC 的后续研究记录了破产日期及其处置问题。', sourceName:'FDIC · 雷曼处置研究', source:'https://www.fdic.gov/analysis/2011-01/orderly-liquidation-lehman-brothers-holdings-inc-under-dodd-frank-act', mechanism:'金融机构破产可能通过交易对手风险与融资收紧影响金融压力，再逐步传到生产和就业。这里是机制解释，不能把整段波动归因于这一个事件。', mechanismSource:'https://www.federalreservehistory.org/essays/great-recession-and-its-aftermath' },
  { id:'aig', date:'2008-09-16', title:'美联储批准 AIG 紧急贷款', short:'AIG 救助', kind:'政策应对', metrics:['STLFSI4','T10Y3M'], fact:'美联储授权纽约联储向 AIG 提供最高 850 亿美元贷款，以协助其履约并避免无序倒闭进一步冲击金融体系。', sourceName:'美联储 · 当日公告', source:'https://www.federalreserve.gov/newsevents/pressreleases/other20080916a.htm', mechanism:'救助政策是对市场压力的应对，也可能改变后续风险预期；不能因救助与压力上升同期就认定救助导致压力。' },
  { id:'cut', date:'2008-10-08', title:'多家央行协调降息', short:'协调降息', kind:'政策应对', metrics:['STLFSI4','T10Y3M','UNRATE','INDPRO'], fact:'美联储将联邦基金利率目标下调 50 个基点至 1.5%。当日声明同时指出，金融市场动荡会进一步限制信贷和支出。', sourceName:'美联储 · 当日声明（FRASER）', source:'https://fraser.stlouisfed.org/files/docs/historical/FOMC/meetingdocuments/20081008statement.pdf', mechanism:'降息改变短端利率，避险与增长预期也会影响长端利率。长短利差由两端共同决定，不能直接等同于风险下降。' },
  { id:'nber', date:'2008-12-01', title:'NBER 公布衰退起点认定', short:'衰退认定公布', kind:'事后认定', metrics:['UNRATE','INDPRO'], fact:'NBER 在这一天宣布，经济周期峰值位于 2007 年 12 月。公告日与衰退所对应的历史月份相差近一年。', sourceName:'NBER · 周期认定公告目录', source:'https://www.nber.org/research/business-cycle-dating/business-cycle-dating-committee-announcements', mechanism:'这属于对已有经济活动的事后识别，不是当天引发衰退的冲击。背景阴影同样使用事后认定结果。' },
  { id:'zero', date:'2008-12-16', title:'联邦基金利率目标降至 0—0.25%', short:'零利率政策', kind:'政策应对', metrics:['STLFSI4','T10Y3M','UNRATE','INDPRO'], fact:'美联储将联邦基金利率目标设为 0—0.25%，并指出就业状况恶化，消费、投资与工业生产下降。', sourceName:'美联储 · 当日声明', source:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20081216b.htm', mechanism:'就业与生产变化已有当时官方叙述支持；降息是对恶化局面的应对。政策落地和实体经济恢复之间可能存在时滞。' },
  { id:'qe', date:'2009-03-18', title:'扩大资产购买并购买长期国债', short:'扩大资产购买', kind:'政策应对', metrics:['STLFSI4','T10Y3M','UNRATE','INDPRO'], fact:'美联储决定额外购买最多 7500 亿美元机构 MBS，并在随后六个月购买最多 3000 亿美元长期国债。', sourceName:'美联储 · 当日声明', source:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20090318a.htm', mechanism:'资产购买会影响长期利率和融资条件；当时就业及需求仍然疲弱。观察政策前后走势有助于研究传导，仍需排除同期其他因素。' },
  { id:'covidrate', date:'2020-03-15', title:'疫情期间紧急降息与资产购买', short:'紧急降息', kind:'政策应对', metrics:['STLFSI4','T10Y3M','UNRATE','INDPRO'], fact:'美联储宣布利率目标降至 0—0.25%，并安排至少 5000 亿美元国债与 2000 亿美元机构 MBS 购买。', sourceName:'美联储 · 当日实施说明', source:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20200315a1.htm', mechanism:'该政策发生于疫情冲击期间，属于危机应对。就业与生产下降还受到防疫限制、需求和供给冲击的共同影响。' },
  { id:'stayhome', date:'2020-03-19', title:'加州实施全州居家令', short:'加州居家令', kind:'公共卫生限制', metrics:['UNRATE','INDPRO'], contextPeriods:{UNRATE:['2020-03','2020-04'],INDPRO:['2020-03','2020-04']}, fact:'加州州长在这一天发布全州居家令，以限制疫情传播。这是疫情期间活动限制的一个具体节点，适用范围为加州。', sourceName:'加州州政府 · 当日公告', source:'https://www.gov.ca.gov/2020/03/19/governor-gavin-newsom-issues-stay-at-home-order/', mechanism:'疫情及防控措施会影响营业、出行和就业。BLS 将全国 4 月就业下降与疫情及防控联系起来；单一州的命令不足以解释全国全部变化。3—4月关联用于呈现复盘背景，并不是对该命令净因果效应的估计。', mechanismSource:'https://www.bls.gov/news.release/archives/empsit_05082020.htm' },
  { id:'jobs2020', date:'2020-05-08', title:'公布 2020 年 4 月就业报告', short:'4月就业报告公布', kind:'数据发布', metrics:['UNRATE'], metricPeriod:{ UNRATE:'2020-04' }, fact:'BLS 在这一天公布 4 月就业报告，报告将就业骤降与新冠疫情及防控措施联系起来。公告中的首发失业率为 14.7%；图中最新修订的 4 月值为 14.8%。', sourceName:'BLS · 2020年4月就业报告', source:'https://www.bls.gov/news.release/archives/empsit_05082020.htm', mechanism:'这份报告披露的是已发生的就业变化，不是4月失业上升的原因。其发布日期仅用于核对信息何时可知；本页面还标有后续更正说明。' },
  { id:'svb', date:'2023-03-10', title:'硅谷银行被关闭并接管', short:'硅谷银行被接管', kind:'金融机构', metrics:['STLFSI4','T10Y3M'], fact:'加州金融保护和创新部关闭硅谷银行，并指定 FDIC 为接管人。', sourceName:'加州金融监管部门 · 当日公告', source:'https://dfpi.ca.gov/press_release/california-financial-regulator-takes-possession-of-silicon-valley-bank/', mechanism:'银行倒闭可能改变存款安全、流动性及政策路径预期。局部银行危机不自动等于整个经济已进入衰退。' },
  { id:'btfp', date:'2023-03-12', title:'设立银行定期融资计划 BTFP', short:'BTFP 融资支持', kind:'政策应对', metrics:['STLFSI4','T10Y3M'], fact:'美联储宣布设立 BTFP，向合资格机构提供最长一年的贷款，并按面值评估合资格抵押品。', sourceName:'美联储 · 当日公告', source:'https://www.federalreserve.gov/newsevents/pressreleases/monetary20230312a.htm', mechanism:'流动性支持意在减少机构被迫迅速出售证券的需要。政策目的与实际效果需要结合后续数据分别判断。' }
];

window.TIMELINE_EVENTS.push(...[
  {
    "id": "cn-stimulus-2008",
    "date": "2008-11-09",
    "title": "公布扩大内需十项措施与投资安排",
    "short": "扩大内需安排",
    "kind": "政策应对",
    "regions": [
      "CN"
    ],
    "metrics": [
      "CN_CISS",
      "QCNPAM770A"
    ],
    "contextPeriods": {
      "QCNPAM770A": [
        "2008-10",
        "2009-01",
        "2009-04"
      ]
    },
    "fact": "11月9日公布的安排提出积极财政政策、适度宽松货币政策及到2010年底约4万亿元投资规模。该投资规模包含多种资金来源，不是中央财政在当日支出4万亿元。",
    "sourceName": "青岛政务网 · 转载新华社2008年11月9日电",
    "source": "https://www.qingdao.gov.cn/lslm/zt/jdxx/sjbs/202111/t20211119_3845831.shtml",
    "mechanism": "财政投资与配套融资可能支撑需求并改变后续信贷路径。这里只把政策作为2008年末至2009年信贷变化的背景，不把全部新增信贷归因于单一安排，也不把应对政策当作危机起因。",
    "mechanismSource": "https://www.ndrc.gov.cn/fzggw/pzjg/zwjjjcz/sjdt/200812/t20081223_1216496.html"
  },
  {
    "id": "cn-fx-2015",
    "date": "2015-08-11",
    "title": "完善人民币兑美元中间价报价机制",
    "short": "人民币报价机制调整",
    "kind": "制度调整",
    "regions": [
      "CN"
    ],
    "metrics": [
      "DEXCHUS",
      "CN_CISS"
    ],
    "fact": "人民银行在8月11日调整中间价报价机制，要求做市商参考前一日收盘汇率，并考虑外汇供求及主要货币变化。人民银行2015年第三季度报告记录了这次改革。",
    "sourceName": "中国人民银行 · 2015年第三季度货币政策执行报告，印刷第19页",
    "source": "https://www.pbc.gov.cn/zhengcehuobisi/125207/125227/125957/2161441/4e34b7dafed8490d8612a70b893f479f/2015110619161324598.pdf",
    "mechanism": "报价制度改变会影响中间价与市场汇率之间的关系。图中DEXCHUS是纽约中午买入汇率口径，并不是中间价本身；附近波动还受预期和资金流影响。制度变化不能直接等同于发生系统性危机。"
  },
  {
    "id": "cn-wuhan-2020",
    "date": "2020-01-23",
    "title": "武汉暂停公共交通并关闭部分离汉通道",
    "short": "武汉交通限制",
    "kind": "公共卫生限制",
    "regions": [
      "CN"
    ],
    "metrics": [
      "CN_CISS",
      "DEXCHUS"
    ],
    "contextPeriods": {
      "CN_CISS": [
        "2020-01",
        "2020-02",
        "2020-03"
      ]
    },
    "fact": "武汉市疫情防控指挥部通告规定，当日10时起暂停城市公交、地铁、轮渡和长途客运，机场和火车站离汉通道暂时关闭。适用地域为武汉。",
    "sourceName": "武汉市黄陂区政府 · 防控指挥部通告",
    "source": "https://www.huangpi.gov.cn/ywdt/hpyw/202004/t20200420_1036249.html",
    "mechanism": "疫情、防控措施和由此产生的不确定性可能影响活动与市场压力。2020年一季度的关联用于提供复盘背景，不是对单一城市通告净影响的估计；春节休市造成的空白也不会被补成日值。"
  },
  {
    "id": "ea-greece-2010",
    "date": "2010-05-09",
    "title": "IMF批准希腊备用安排",
    "short": "希腊援助安排",
    "kind": "政策应对",
    "regions": [
      "EA"
    ],
    "metrics": [
      "EA_CISS",
      "DEXUSEU",
      "EA21_UNRATE"
    ],
    "fact": "IMF董事会批准为期三年、约300亿欧元的希腊备用安排，属于与欧盟共同组成的约1100亿欧元融资计划。",
    "sourceName": "IMF · 2010年5月9日新闻稿10/187",
    "source": "https://www.imf.org/external/np/sec/pr/2010/pr10187.htm",
    "mechanism": "援助是对融资困难的政策应对，可能改变违约和传染预期；它不是债务危机的最初冲击。图中CISS及失业率是欧元区总量，不能直接当作希腊自身指标或该计划的净效果。"
  },
  {
    "id": "ea-draghi-2012",
    "date": "2012-07-26",
    "title": "德拉吉表示将依授权维护欧元",
    "short": "维护欧元讲话",
    "kind": "政策沟通",
    "regions": [
      "EA"
    ],
    "metrics": [
      "EA_CISS",
      "DEXUSEU"
    ],
    "fact": "欧洲央行行长德拉吉在伦敦发表讲话，说明ECB会在授权范围内采取行动维护欧元，并讨论金融市场分割和主权融资溢价问题。",
    "sourceName": "欧洲央行 · 当日讲话实录",
    "source": "https://www.ecb.europa.eu/press/key/date/2012/html/sp120726.en.html",
    "mechanism": "政策沟通可能改变市场对欧元可逆性和政策反应的预期。讲话不是当日已经实施的债券购买，后续OMT制度安排另列为事件；同期CISS变动不能全部归因于一句表态。"
  },
  {
    "id": "ea-omt-2012",
    "date": "2012-09-06",
    "title": "ECB公布直接货币交易OMT技术框架",
    "short": "OMT框架公布",
    "kind": "政策应对",
    "regions": [
      "EA"
    ],
    "metrics": [
      "EA_CISS",
      "DEXUSEU"
    ],
    "fact": "ECB公布OMT技术条件，包括与合适的EFSF/ESM计划相联系的条件约束，以及以一至三年期主权债券为重点的交易范围。",
    "sourceName": "欧洲央行 · 2012年9月6日公告",
    "source": "https://www.ecb.europa.eu/press/pr/date/2012/html/pr120906_1.en.html",
    "mechanism": "条件性政策框架可能影响主权风险与货币政策传导预期。公布框架不等于已经发生对应规模的购债；不能把预期效果当作已观测净因果效应。"
  },
  {
    "id": "ea-pepp-2020",
    "date": "2020-03-18",
    "title": "ECB宣布7500亿欧元疫情紧急购债计划",
    "short": "PEPP疫情购债计划",
    "kind": "政策应对",
    "regions": [
      "EA"
    ],
    "metrics": [
      "EA_CISS",
      "DEXUSEU",
      "EA21_UNRATE"
    ],
    "fact": "ECB宣布初始额度7500亿欧元的PEPP临时资产购买计划，以应对疫情对政策传导和欧元区前景的风险。这里保留最初公告额度，不把后续扩容提前到当日。",
    "sourceName": "欧洲央行 · 2020年3月18日公告",
    "source": "https://www.ecb.europa.eu/press/pr/date/2020/html/ecb.pr200318_1~3949d6f266.en.html",
    "mechanism": "资产购买是疫情冲击期间的政策应对，可能影响风险溢价和融资条件。失业变化存在统计和传导时滞，不能把该公告当作当月就业下降的原因。"
  },
  {
    "id": "ea-rate-decision-2022",
    "date": "2022-07-21",
    "title": "ECB决定加息50个基点并批准TPI",
    "short": "ECB加息决定",
    "kind": "政策调整",
    "regions": [
      "EA"
    ],
    "metrics": [
      "EA_CISS",
      "ECBDFR",
      "DEXUSEU"
    ],
    "fact": "ECB宣布三项关键利率提高50个基点，并批准传导保护工具TPI；公告明确新的利率从7月27日起生效。",
    "sourceName": "欧洲央行 · 2022年7月21日货币政策决定",
    "source": "https://www.ecb.europa.eu/press/pr/date/2022/html/ecb.mp220721~53e5bdd317.en.html",
    "mechanism": "公告日与生效日不同，市场可能提前对决定和预期作出反应，而政策利率序列按生效日变化。此举针对通胀风险，不能仅凭加息就认定经济已发生危机。"
  },
  {
    "id": "ea-rate-effective-2022",
    "date": "2022-07-27",
    "title": "ECB新利率生效，存款便利利率升至0%",
    "short": "ECB加息生效",
    "kind": "政策实施",
    "regions": [
      "EA"
    ],
    "metrics": [
      "ECBDFR"
    ],
    "fact": "根据7月21日的决定，ECB存款便利利率从7月27日起为0%，较此前提高50个基点。",
    "sourceName": "欧洲央行 · 利率生效条款",
    "source": "https://www.ecb.europa.eu/press/pr/date/2022/html/ecb.mp220721~53e5bdd317.en.html",
    "mechanism": "ECBDFR台阶变化直接对应政策利率的实施日期。这个对应关系解释该利率数值的变动，不说明同日其他市场指标的全部变化由它造成。"
  }
]);
for(const event of window.TIMELINE_EVENTS){if((event.regions||['US']).includes('US')&&event.metrics.includes('STLFSI4')&&!event.metrics.includes('US_CISS'))event.metrics.push('US_CISS');}
