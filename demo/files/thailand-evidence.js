(()=>{
 const source='https://www.bot.or.th/content/dam/bot/documents/th/research-and-publications/reports/financial-institutions/SupervisionReport2000.pdf';
 const cases=(date,policy)=>[{id:'banking-thailand-1997',relationship:policy?'policy_response':'event_within_episode',note:'泰国1997银行危机过程中的节点；不据此改写原银行危机起始标签。'},{id:'currency-thailand-1998',relationship:date<'1998-01-01'?'preceding_context':'policy_response',note:'早于或晚于LV2020的1998-01阈值标签，不能把标签月与具体政策日期混同。'}];
 const metrics={quote:{relationship:'background',explanation:'机构风险与处置提供汇率背景；月末报价不等于该日价格，未识别净因果影响。'},thaiGrossReserves:{relationship:'background',explanation:'机构处置或担保不等于同额外汇到账；总储备仍按原月末值定位。'},thaiForward:{relationship:'background',explanation:'这是金融体系风险/应对节点，不是该月远期头寸全部变动的证明。'},thaiNetReserves:{relationship:'background',explanation:'来源净额为总储备加远期净头寸。机构处置本身不等于该净额立即改善。'}};
 const entries=[
 {id:'th-finance-suspend16-1997',date:'1997-06-27',title:'泰国16家金融公司暂停营业',short:'16家金融公司停业',kind:'风险处置',fact:'央行事后报告以6月27日为16家金融公司停业日；等待重组方案，不等于当天完成清算。',dateBasis:'此处沿用BOT停业日期。其他资料可能记录6月26日命令签发日，二者不合并。',page:'16（印刷9）',mechanism:'机构流动性和资产质量问题先于处置；该节点既反映风险，也属于处置措施。'},
 {id:'th-finance-suspend42-1997',date:'1997-08-05',title:'泰国再暂停42家金融公司营业',short:'再暂停42家营业',kind:'风险处置',fact:'另42家金融公司被暂停营业，与6月的16家合计58家；不是58家全部在此日完成关闭。',page:'16（印刷9）',mechanism:'暂停决定发生在机构问题加剧之后，不把处置日期认定为风险最初出现日。'},
 {id:'th-blanket-guarantee-1997',date:'1997-08-05',title:'泰国宣布扩大金融机构存款与债权保障',short:'存款及债权保障',kind:'政策公告',fact:'政府宣布以本币计的存款和债权保障，由FIDF实施；适用于未被关闭且未停止支付的机构，并非无条件覆盖全部58家停业公司。',page:'18（印刷11）',mechanism:'保障是挤兑和信心压力后的政策应对；本币保障不等于外汇储备注入。'},
 {id:'th-finance-close56-1997',date:'1997-12-08',title:'泰国宣布仅2家恢复营业，其余56家关闭清算',short:'56家关闭清算',kind:'风险处置',fact:'58家停业公司中仅2家获准恢复，其余56家进入FRA监督的关闭和清算；资产处置在随后期间展开。',page:'17（印刷10）',mechanism:'宣布关闭与随后资产处置分开，损失确认和处置可能滞后于更早的融资压力。'},
 {id:'th-restructuring-package-1998',date:'1998-08-14',title:'泰国宣布金融体系重组方案',short:'金融体系重组方案',kind:'政策公告',fact:'政府宣布重组方案，涵盖机构整合、吸引私人投资、对可持续机构提供资本支持及私人资产管理公司框架。',page:'19（印刷12）',mechanism:'这是后续修复政策，宣布不等于资金当天全部落实或危机已经结束。'}
 ];
 window.TIMELINE_EVENTS.push(...entries.map(e=>({...e,evidenceVersion:1,verifiedAt:'2026-11-26',regions:[],metrics:[],caseCountryCode:'TH',geography:'泰国本国案例，金融公司与商业银行分别理解',source,sourceCheck:'%PDF',sourceName:'泰国央行 · Supervision Report 2000，PDF第'+e.page+'页',sourceTiming:'retrospective',caseMetricLinks:metrics,crisisLinks:cases(e.date,e.kind==='政策公告')})));
})();
