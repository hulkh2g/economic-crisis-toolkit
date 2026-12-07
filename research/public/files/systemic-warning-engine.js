(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SystemicWarningEngine=factory();})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const names=['credit_change6','ebp','mortgage_level','mortgage_change12','unemployment_3m','payroll_slowdown6'],epsilon=1e-10;
  const month=s=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(s||''))throw new Error('信息月份无效');return Number(s.slice(0,4))*12+Number(s.slice(5,7))-1;};
  function replay(rows,thresholdFits){
    const fits=new Map(thresholdFits.map(f=>[f.year,f])),out=[];let previous=null,active=false,entry=0,exit=0;
    for(const row of rows){
      const m=month(row.month),year=Math.floor(m/12),fit=fits.get(row.fitYear);
      if(!fit||row.fitYear>year)throw new Error('预测使用了不可用的训练记录');
      if(previous!==null&&m<=previous)throw new Error('信息月份必须严格递增');
      const probabilities=row.probabilities,watchThreshold=row.watchThreshold12;
      if(!probabilities||![6,12,24].every(h=>Number.isFinite(probabilities[h])&&probabilities[h]>=0&&probabilities[h]<=1)||probabilities[6]>probabilities[12]||probabilities[12]>probabilities[24]||!Number.isFinite(watchThreshold)||watchThreshold<0||watchThreshold>1)throw new Error('概率或观察线无效');
      const values=row.metrics||{},limits=fit.limits;
      for(const k of names){if(values[k]!==null&&values[k]!==undefined&&!Number.isFinite(values[k]))throw new Error('指标值无效');const f=limits[k];if(!f||!Number.isInteger(f.n)||f.n<0||f.threshold!==null&&!Number.isFinite(f.threshold))throw new Error('历史门槛无效');}
      const test=k=>Number.isFinite(values[k])&&limits[k].n>=24&&Number.isFinite(limits[k].threshold)?values[k]>Math.max(0,limits[k].threshold)+epsilon:null;
      const credit=test('credit_change6'),ebp=test('ebp'),housingRise=test('mortgage_change12'),housingLevel=Number.isFinite(values.mortgage_level)&&limits.mortgage_level.n>=24&&Number.isFinite(limits.mortgage_level.threshold)?values.mortgage_level>limits.mortgage_level.threshold+epsilon:null;
      const housing=housingRise===null||housingLevel===null?null:housingRise&&housingLevel,unemployment=test('unemployment_3m'),payrollSlowdown=test('payroll_slowdown6');
      const financeTests={credit,ebp,housing},labourTests={unemployment,payrollSlowdown},financeAvailable=Object.values(financeTests).some(v=>v!==null),labourAvailable=Object.values(labourTests).some(v=>v!==null);
      const gap=previous!==null&&m!==previous+1;
      if(gap){active=false;entry=exit=0;}
      const watch=probabilities[12]>=watchThreshold,financeConfirmed=Object.values(financeTests).some(v=>v===true),labourConfirmed=Object.values(labourTests).some(v=>v===true);
      if(!financeAvailable||!labourAvailable){active=false;entry=exit=0;out.push({...row,financeTests,labourTests,watch,financeConfirmed:null,labourConfirmed:null,activeAlert:null,status:'insufficient_evidence',gap});previous=m;continue;}
      const joint=watch&&financeConfirmed&&labourConfirmed;entry=joint?entry+1:0;exit=financeConfirmed&&labourConfirmed?0:exit+1;
      if(!active&&entry>=2)active=true;else if(active&&exit>=2)active=false;
      out.push({...row,financeTests,labourTests,watch,financeConfirmed,labourConfirmed,activeAlert:active,entryRun:entry,exitRun:exit,gap,status:active?'confirmed_research_alert':watch?'watch_without_confirmation':'below_model_watch_line'});previous=m;
    }
    return out;
  }
  return Object.freeze({replay,month,version:'us-finance-labour-confirmed-research-alert-1.0',epsilon});
});
