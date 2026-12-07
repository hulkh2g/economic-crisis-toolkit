"""Inference only: fixed model coefficients, no fitting and no outcome-label access."""
from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP
import sys,json,math,bisect

def month(s):
    y,m=map(int,s[:7].split('-'));assert 1<=m<=12
    return y*12+m-1
def ym(m):return f'{m//12:04d}-{m%12+1:02d}'
def sigmoid(x):return 1/(1+math.exp(-x)) if x>=0 else math.exp(x)/(1+math.exp(x))
def dot(a,b):return sum(x*y for x,y in zip(a,b))
def score(values,model):
    timing=model['timing'];family=timing['family']
    keys=['term_spread','ebp','real_policy'] if family=='modern_ebp' else ['term_spread','credit_spread','industrial_3m','payroll_3m']
    required=keys+model['type']['keys']
    missing=[k for k in required if not isinstance(values.get(k),(int,float)) or not math.isfinite(values[k])]
    if missing:return {'available':False,'missing':missing}
    raw=[values[k]*(-1 if i==0 or family!='modern_ebp' and i>=2 else 1) for i,k in enumerate(keys)]
    z=[max(-5,min(5,(x-u)/s)) for x,u,s in zip(raw,timing['means'],timing['scales'])]
    if family=='long_interaction':z.append(max(z[0],0)*sum(max(v,0) for v in z[1:])/3)
    q=[sigmoid(timing['coefficients'][i]+dot(timing['coefficients'][3:],z)) for i in range(3)]
    ty=model['type'];tz=[max(-5,min(5,(values[k]-u)/s)) for k,u,s in zip(ty['keys'],ty['means'],ty['scales'])]
    r=sigmoid(ty['coefficients'][0]+dot(ty['coefficients'][1:],tz));E,R,S=1.,0.,0.;prob={}
    for step in range(1,25):
        hazard=q[0 if step<=6 else 1 if step<=12 else 2];recovery=model['recovery']
        E,R,S=E*(1-hazard)+R*recovery,R*(1-recovery)+E*hazard*(1-r),S+E*hazard*r
        if step in (6,12,24):prob[str(step)]=S
    return {'available':True,'probabilities':prob,'typeResearchValue':r,'timingHazards':q}

def shiller(path):
    sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'vendor'))
    import xlrd
    b=xlrd.open_workbook(path);s=b.sheet_by_name('Data')
    if s.cell_value(7,0)!='Date' or s.cell_value(7,12)!='CAPE':raise ValueError('Shiller表结构发生变化，停止使用新文件')
    rows=[]
    for i in range(8,s.nrows):
        d=s.cell_value(i,0)
        if not isinstance(d,(int,float)):continue
        d=Decimal(str(d)).quantize(Decimal('.01'),rounding=ROUND_HALF_UP);year=int(d);mo=int((d-year)*100)
        if not 1<=mo<=12:raise ValueError('Shiller月份解析失败')
        def v(k):
            a=s.cell_value(i,k);return float(a) if isinstance(a,(int,float)) and math.isfinite(a) else None
        # Do not read any future-return columns.
        rows.append({'m':year*12+mo-1,'price':v(1),'cpi':v(4),'realPrice':v(7),'realEarnings':v(10),'cape':v(12)})
    if len(rows)<120 or any(b['m']!=a['m']+1 for a,b in zip(rows,rows[1:])):raise ValueError('Shiller日期不连续或历史不完整')
    checked=0
    for i,r in enumerate(rows):
        prior=rows[i-120:i]
        if len(prior)==120 and all(x['realEarnings'] is not None for x in prior) and r['cape'] is not None:
            expected=r['realPrice']/(sum(x['realEarnings'] for x in prior)/120)
            if abs(expected-r['cape'])>1e-6:raise ValueError('Shiller CAPE与过去120月盈利重算不一致')
            checked+=1
    last=rows[-1]['m'];eligible=[r for r in rows if r['m']<=last-2 and r['price'] and r['cpi']]
    return {'CAPE':{r['m']:r['cape'] for r in eligible if r['cape'] is not None},'REAL_STOCK':{r['m']:r['price']/r['cpi'] for r in eligible}}, {'lastWorkbookMonth':ym(last),'lastAcceptedMonth':ym(last-2),'qualityRule':'conservatively exclude latest two workbook months; CAPE checked against prior120 earnings; no forward returns read','capeValuesChecked':checked}

def build_features(roots):
    entries={}
    def change(v,n,log=True):return {m:100*math.log(x/v[m-n]) if log else x-v[m-n] for m,x in v.items() if m-n in v and (not log or x>0 and v[m-n]>0)}
    def add(k,values,lag=2,quarter=False):
        records=[{'observationMonth':ym(m),'m':m,'end':m+2 if quarter else m,'available':m+2+lag if quarter else m+lag,'maximumAge':12 if quarter else lag+2,'value':v} for m,v in sorted(values.items()) if v is not None]
        entries[k]=(records,[r['available'] for r in records])
    def difference(a,b):return {m:x-b[m] for m,x in a.items() if m in b}
    add('term_spread',difference(roots['GS10'],roots['TB3MS']))
    add('credit_spread',difference(roots['BAA'],roots['AAA']))
    add('industrial_3m',change(roots['INDPRO'],3))
    add('payroll_3m',change(roots['PAYEMS'],3))
    add('unemployment_3m',change(roots['UNRATE'],3,False))
    add('ebp',roots['US_EBP'])
    add('real_policy',difference(roots['FEDFUNDS'],change(roots['CPI'],12)))
    add('mortgage_delinquency',roots['MORTGAGE'],3,True)
    add('equity_cape',roots['CAPE'],6)
    add('equity_real_36m',change(roots['REAL_STOCK'],36))
    def at(k,m):
        records,dates=entries[k];i=bisect.bisect_right(dates,m)-1
        if i<0:return None,{'reason':'no_available_observation'}
        r=records[i];age=m-r['end'];trace={**r,'availableMonth':ym(r['available']),'ageMonths':age}
        if age>r['maximumAge']:return None,{**trace,'reason':'observation_expired'}
        return r['value'],trace
    def row(m):
        vals={};traces={}
        for key in entries:vals[key],traces[key]=at(key,m)
        c6,ct=at('credit_spread',m-6);p6,pt=at('payroll_3m',m-6);h12,ht=at('mortgage_delinquency',m-12)
        vals['credit_change6']=vals['credit_spread']-c6 if vals['credit_spread'] is not None and c6 is not None else None
        metrics={'credit_change6':vals['credit_change6'],'ebp':vals['ebp'],'mortgage_level':vals['mortgage_delinquency'],'mortgage_change12':vals['mortgage_delinquency']-h12 if vals['mortgage_delinquency'] is not None and h12 is not None else None,'unemployment_3m':vals['unemployment_3m'],'payroll_slowdown6':p6-vals['payroll_3m'] if p6 is not None and vals['payroll_3m'] is not None else None}
        traces.update({'credit_lag6':ct,'payroll_lag6':pt,'mortgage_lag12':ht})
        return vals,metrics,traces
    return row

def main(data):
    pack=data['pack'];models={m['year']:m for m in pack['models']}
    if data.get('mode')=='score_audit':return [score(r['values'],models[int(r['month'][:4])]) for r in data['rows']]
    stock,quality=shiller(data['shillerPath']);cutoff=month(data['asof'])
    roots={k:{month(d):v for d,v in rows if v is not None and math.isfinite(v) and month(d)<=cutoff} for k,rows in data['roots'].items()};roots.update(stock)
    features=build_features(roots);rows=[]
    for mo in data['months']:
        m=month(mo);year=m//12
        if year not in pack['validModelYears']:rows.append({'month':mo,'available':False,'reason':'model_year_not_verified'});continue
        values,metrics,traces=features(m);sc=score(values,models[year])
        rows.append({'month':mo,'fitYear':year,**sc,'watchThreshold12':models[year]['watchThreshold12'],'metrics':metrics,'values':values,'observations':traces,'conditionalOnExpansion':True,'probabilityCalibrated':False})
    return {'rows':rows,'shillerQuality':quality}

if __name__=='__main__':
    try:print(json.dumps(main(json.load(sys.stdin)),ensure_ascii=False,allow_nan=False,separators=(',',':')))
    except Exception as e:print(str(e),file=sys.stderr);sys.exit(1)
