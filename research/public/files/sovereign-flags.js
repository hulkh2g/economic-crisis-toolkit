export function sovereignValueState(value,flags={}){
 if(flags.positiveBelowHalfMillion)return 'positive_below_half_million';
 if(flags.unknownReported)return 'source_unknown';if(flags.negativeSourceValue||value<0)return 'negative_source_value';
 if(value===null||value===undefined)return 'source_missing';return value>0?'positive_balance':'reported_zero';
}
export function sovereignFlagText(value,flags={}){
 const words=[];if(flags.positiveBelowHalfMillion)words.push('原表红色0：正余额小于0.5百万美元，精确量未知');
 else if(flags.unknownReported)words.push('原表星号：数额未知');else if(value===null||value===undefined)words.push('原表空白：未提供数值');
 if(flags.negativeSourceValue||value<0)words.push('原表负数：保留待核验，不作正常负例');
 if(flags.redSourceMark&&!flags.positiveBelowHalfMillion)words.push('保留原表红色标记');if(flags.provisional)words.push('初步估计');if(flags.cachedFormula)words.push('工作簿缓存公式结果');return words.join('；');
}
export const sovereignGraphValue=(value,flags={})=>flags.positiveBelowHalfMillion?null:value;
