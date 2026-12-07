(function(root){
  'use strict';
  const validProbability=p=>Number.isFinite(p)&&p>=0&&p<=1;
  const monthIndex=date=>/^\d{4}-\d{2}/.test(date||'')?Number(date.slice(0,4))*12+Number(date.slice(5,7))-1:NaN;
  const monthString=m=>Math.floor(m/12)+'-'+String(m%12+1).padStart(2,'0');
  const monthEnd=m=>new Date(Date.UTC(Math.floor(m/12),m%12+1,0)).toISOString().slice(0,10);
  const quarterly=report=>report?.spec?.frequency==='Q'||report?.spec?.region==='EA';
  const originMonth=(report,row)=>quarterly(report)?Math.floor(monthIndex(row.date)/3)*3+2:monthIndex(row.date);
  const sigmoid=x=>x>=0?1/(1+Math.exp(-x)):Math.exp(x)/(1+Math.exp(x));
  const no=reason=>({available:false,probability:null,reason});
  const family=report=>({
    'us-onset-hazard-research-1.2':'monthly',
    'us-multisignal-hazard-research-1.1':'monthly',
    'us-vintage-input-hazard-research-1.0':'monthly',
    'us-vintage-label-hazard-research-1.0':'monthly',
    'us-constant-hazard-research-1.0':'constant',
    'cn-growth-downturn-hazard-research-1.0':'monthly',
    'ea-esi-quarter-hazard-research-1.0':'quarterly'
  })[report?.spec?.id]||null;

  function modelAt(report,row){
    if(!family(report)||!Array.isArray(row?.values))return null;
    if(row.date===report.asof&&report.current?.model){
      const m=report.current.model;
      if(!m.fitDate||m.fitDate<=row.date)return m;
    }
    const q=quarterly(report),field=q?'fitQuarter':'fitMonth',wanted=row[field];
    if(!Number.isInteger(wanted))return null;
    const matches=(report.models||[]).map(entry=>entry.candidate||entry.model||entry).filter(m=>m&&m[field]===wanted&&(!m.fitDate||m.fitDate<=row.date));
    return matches.sort((a,b)=>(b.fitDate||'').localeCompare(a.fitDate||''))[0]||null;
  }

  function cumulative(model,values,count,type){
    if(!model||!Array.isArray(values)||!values.every(Number.isFinite)||!Array.isArray(model.coefficients)||!Array.isArray(model.means)||!Array.isArray(model.scales))return null;
    const n=values.length,dimension=type==='constant'?n:2*n+1;
    if(model.means.length!==dimension||model.scales.length!==dimension||model.coefficients.length!==dimension+1||!model.scales.every(v=>Number.isFinite(v)&&v>0)||!model.means.every(Number.isFinite)||!model.coefficients.every(Number.isFinite))return null;
    let survival=1;
    for(let k=1;k<=count;k++){
      const trend=type==='quarterly'?(k-4.5)/4:(k-12.5)/12;
      const x=type==='constant'?values:[...values,trend,...values.map(v=>v*trend)];
      const z=model.coefficients[0]+x.reduce((sum,v,i)=>sum+(v-model.means[i])/model.scales[i]*model.coefficients[i+1],0);
      survival*=1-sigmoid(z);
    }
    const p=1-survival;return validProbability(p)?p:null;
  }

  function probability(report,row,horizonMonths){
    if(!row||row.gap||!row.probabilities||row.date>report.asof)return no('该信息期暂停估计');
    if(!Number.isInteger(horizonMonths)||horizonMonths<1||horizonMonths>24)return no('超出1至24个月的研究范围');
    const type=family(report),step=quarterly(report)?3:1;
    if(horizonMonths%step)return no('季度模型仅支持完整季度');
    if(validProbability(row.probabilities[horizonMonths]))return {available:true,probability:row.probabilities[horizonMonths],horizonMonths,source:'saved'};
    if(!type)return no('该模型尚不支持固定截止日');
    const model=modelAt(report,row);
    if(!model)return no('该信息点缺少对应的原始拟合记录');
    // Verify the formula against the saved report before deriving another horizon.
    for(const h of [6,12,24]){
      if(!validProbability(row.probabilities[h]))continue;
      const reconstructed=cumulative(model,row.values,h/step,type);
      if(reconstructed===null||Math.abs(reconstructed-row.probabilities[h])>1e-7)return no('原拟合与已保存概率不一致，暂停换算');
    }
    const p=cumulative(model,row.values,horizonMonths/step,type);
    return p===null?no('该信息点无法按原模型计算'): {available:true,probability:p,horizonMonths,source:'archived_fit'};
  }

  function fixed(report,row,targetMonth){
    if(!row)return no('该日期及此前无有效研究点');
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(targetMonth||''))return no('请选择截止月份');
    const target=monthIndex(targetMonth);
    if(quarterly(report)&&(target+1)%3)return no('欧元区请选择3、6、9或12月底');
    const remaining=target-originMonth(report,row);
    if(!Number.isFinite(remaining))return no('该信息日期无效');
    if(remaining<=0)return no('已到截止月，结束本次跟踪');
    return {...probability(report,row,remaining),deadline:monthEnd(target),horizonMonths:remaining};
  }

  function project(report,points,{mode='rolling',horizon=6,targetMonth=''}={}){
    return points.map(row=>({...row,risk:mode==='fixed'?fixed(report,row,targetMonth):probability(report,row,horizon)}));
  }

  function episodes(report,points,options={}){
    const rows=project(report,points,options),step=quarterly(report)?3:1,phases=[];let active=null,previousMonth=null;
    const close=(status,endedAt)=>{if(active){active.status=status;active.endedAt=endedAt||null;active=null;}};
    for(const row of rows){
      const m=originMonth(report,row),p=row.risk.probability;
      if(previousMonth!==null&&m-previousMonth>step)close('资料中断',row.date);
      previousMonth=m;
      if(!row.risk.available){close(row.risk.reason==='已到截止月，结束本次跟踪'?'截止日已到':'资料中断',row.date);continue;}
      if(p<.3){close('已回落',row.date);continue;}
      const phasePoint={date:row.date,probability:p,horizonMonths:row.risk.horizonMonths,actual:options.mode==='fixed'?null:row.actual?.[options.horizon||6]??null};
      if(!active){active={start:row.date,startOriginMonth:m,last:row.date,peakDate:row.date,peakProbability:p,status:'持续跟踪',endedAt:null,highPeriods:0,highMonths:0,stages:[],points:[]};phases.push(active);}
      const prior=active.points.at(-1),direction=!prior?'首次提示':p>prior.probability+1e-10?'升级':p<prior.probability-1e-10?'缓解':'持平';
      active.points.push(phasePoint);active.highPeriods++;active.highMonths=originMonth(report,row)-active.startOriginMonth+step;active.last=row.date;
      if(p>active.peakProbability){active.peakProbability=p;active.peakDate=row.date;}
      if(!active.stages.length||active.stages.at(-1).type!==direction)active.stages.push({date:row.date,type:direction,probability:p});
    }
    for(const phase of phases){
      const results=phase.points.map(p=>p.actual);
      phase.outcome=options.mode==='fixed'?'固定截止日结果待核验':results.includes(1)?'至少一个完整窗口出现新起始':phase.status!=='持续跟踪'&&results.every(v=>v===0)?'完整窗口内未见新起始（暂记）':'结果待观察';
      phase.transitions=phase.stages.filter(p=>p.type==='升级'||p.type==='缓解');
    }
    return phases;
  }

  root.RiskCurves=Object.freeze({monthIndex,monthString,monthEnd,originMonth,modelAt,probability,fixed,project,episodes,supportsFixed:report=>Boolean(family(report)),isQuarterly:quarterly});
})(globalThis);
