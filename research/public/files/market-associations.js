// Supplementary associations preserve the originally reviewed event records.
export const marketAssociations={
 'us-fed-cut-2001':Object.fromEntries(['NASDAQCOM','VIXCLS'].map(id=>[id,{relationship:'background',explanation:'降息是对经济走弱的政策应对；与股票收盘和波动率对照只作背景，不证明政策净效果。'}])),
 'us-september-11-2001':Object.fromEntries(['NASDAQCOM','VIXCLS'].map(id=>[id,{relationship:'background',explanation:'袭击冲击金融基础设施；休市日没有收盘值，不借9月10日或9月17日冒充当天观测。事件与实际交易日分别显示。'}]))
};
export const additionalMarketMetrics=event=>Object.keys(marketAssociations[event.id]||{});
