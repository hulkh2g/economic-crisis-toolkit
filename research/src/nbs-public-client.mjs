export const NBS_DATABASE_BASE='https://data.stats.gov.cn/dg/website';
// Public, anonymous site requests only. Cookies remain in memory for ordinary redirects.
export function createNbsPublicClient({fetcher=fetch}={}){
 const cookies=new Map();
 return async function request(path,body){
  const url=new URL(path,NBS_DATABASE_BASE+'/');
  if(url.origin!=='https://data.stats.gov.cn'||!url.pathname.startsWith('/dg/website/publicrelease/web/external/'))throw Error('非统计局公开查询地址');
  for(let hop=0;hop<3;hop++){
   const headers={Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})};if(cookies.size)headers.Cookie=[...cookies].map(([k,v])=>k+'='+v).join('; ');
   const response=await fetcher(url.href,{method:body?'POST':'GET',headers,...(body?{body:JSON.stringify(body)}:{}),redirect:'manual',signal:AbortSignal.timeout(18000)});
   const saved=response.headers.getSetCookie?.()||[];for(const value of saved){const pair=value.split(';')[0],equal=pair.indexOf('=');if(equal>0)cookies.set(pair.slice(0,equal),pair.slice(equal+1));}
   if(response.status===302){if(!saved.length||new URL(response.headers.get('location')||'',url).href!==url.href)throw Error('公开查询转向其他页面；未执行访问校验脚本');continue;}
   if(!response.ok)throw Error('统计局公开查询 HTTP '+response.status);
   const raw=await response.text();if(raw.length>20_000_000)throw Error('统计局查询响应过大');
   let data;try{data=JSON.parse(raw);}catch{throw Error('统计局返回非数据页面；已保留有效档案，未执行校验代码');}
   if(data.success!==true)throw Error('统计局公开查询失败：'+String(data.message||data.state||'unknown').slice(0,200));
   return{url:url.href,body:body||null,raw,data};
  }
  throw Error('统计局公开查询重定向未结束；未执行访问校验脚本');
 };
}
