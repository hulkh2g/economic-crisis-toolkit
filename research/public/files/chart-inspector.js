// Draw inspection guides without changing economic observations or chart scales.
window.createChartInspector = function (host) {
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const layer=document.createElement('div');layer.className='inspection-layer';layer.setAttribute('aria-hidden','true');
  const tip=document.createElement('div');tip.className='cursor-tooltip';tip.setAttribute('role','tooltip');tip.hidden=true;
  host.append(layer,tip);
  function clear(){layer.replaceChildren();tip.hidden=true;}
  function render(model){
    const {geometry:g,points,mode,activeId,locked,event,timeLabel}=model;
    const valid=points.filter(p=>p.visible);
    const x=Math.max(g.left,Math.min(g.width-g.right,model.cursorX));
    const plotTop=Math.min(...g.rows.map(row=>row.top)),plotBottom=Math.max(...g.rows.map(row=>row.bottom));
    const fragments=[`<div class="inspection-vline ${event?'event-line':''}" style="left:${x}px;top:${plotTop}px;height:${plotBottom-plotTop}px"></div>`];
    const labelGroups=new Map();
    for(const p of valid){
      const row=g.rows[p.row];
      fragments.push(`<div class="inspection-hline" data-series="${p.id}" data-plot-y="${p.plotY}" style="left:${g.left}px;top:${p.y}px;width:${g.width-g.left-g.right}px;border-color:${p.color}"></div>`);
      if(Math.abs(p.x-x)>2)fragments.push(`<div class="inspection-source-vline" data-series="${p.id}" data-record-date="${esc(p.recordDate)}" style="left:${p.x}px;top:${p.y}px;height:${row.bottom-p.y}px;border-color:${p.color}"></div>`);
      fragments.push(`<div class="inspection-dot" data-series="${p.id}" data-record-date="${esc(p.recordDate)}" style="left:${p.x}px;top:${p.y}px;background:${p.color}"></div>`);
      if(!labelGroups.has(p.row))labelGroups.set(p.row,[]);
      labelGroups.get(p.row).push({...p,labelY:Math.max(row.top+8,Math.min(row.bottom-8,p.y))});
    }
    for(const [rowIndex,group] of labelGroups){
      const row=g.rows[rowIndex];group.sort((a,b)=>a.y-b.y);
      group.forEach((p,i)=>{if(i)p.labelY=Math.max(p.labelY,group[i-1].labelY+18);});
      const overflow=group.at(-1).labelY-(row.bottom-8);
      if(overflow>0)group.forEach(p=>p.labelY-=overflow);
      for(const p of group){
        const text=((p.axisMode||mode)==='overlay'?'Z ':'')+(p.axisLabel??p.plotY.toFixed(Math.abs(p.plotY)>0&&Math.abs(p.plotY)<.01?4:2));
        fragments.push(`<span class="inspection-y-label" data-series="${p.id}" data-y="${p.plotY}" title="${esc(p.label)}：纵轴 ${esc(text)}" style="left:0;top:${p.labelY-8}px;width:${g.left-7}px;color:${p.color}">${esc(text)}</span>`);
        fragments.push(`<svg class="inspection-connector" width="${g.left}" height="${g.height}" viewBox="0 0 ${g.left} ${g.height}"><path d="M ${g.left-7} ${p.labelY} L ${g.left-3} ${p.y} L ${g.left} ${p.y}" fill="none" stroke="${p.color}" stroke-width=".8"/></svg>`);
      }
    }
    const xTagWidth=90;
    fragments.push(`<span class="inspection-x-label" data-time="${model.time}" style="left:${Math.max(0,Math.min(g.width-xTagWidth,x-xTagWidth/2))}px;top:${plotBottom+5}px">${esc(timeLabel)}</span>`);
    layer.innerHTML=fragments.join('');
    tip.innerHTML=`<div class="tip multi-tip"><time>${event?'事件日期':esc(model.timeTitle||'查看时间')} · ${esc(timeLabel)}</time>${event?`<strong>${esc(event.title)}</strong>`:''}<div class="inspection-values">${points.map(p=>`<div class="inspection-value-row ${p.id===activeId?'active':''}" data-series="${p.id}" data-record-date="${esc(p.recordDate||'')}"><div><i style="background:${p.color}"></i><span>${esc(p.label)}</span><b>${p.formattedValue?esc(p.formattedValue):p.value===null?'无观测':p.value.toFixed(2)+' '+esc(p.unit)}</b></div><small>${p.value===null?esc(p.missingNote||'该时段无可用观测'):`X：${esc(p.period)}${(p.axisMode||mode)==='overlay'?` · 图上 Y：${p.plotY.toFixed(2)} Z`:''}`}</small></div>`).join('')}</div>${model.eventNote?`<div class="tip-events">${esc(model.eventNote)}</div>`:model.events.length?`<div class="tip-events">${model.events.slice(0,3).map(e=>`${esc(e.date)} · ${esc(e.role)} · ${esc(e.title)}`).join('<br>')}</div>`:event?'':'<div class="tip-events">尚无已核实事件</div>'}<small>${esc(model.footerLabel||(locked?'已固定 · Esc 取消 · 详情查看证据':'点击固定 · 详情查看证据'))}</small></div>`;
    for(const p of points.filter(p=>p.valueNote)){const row=tip.querySelector(`[data-series="${p.id}"]`),note=document.createElement('small');note.className='inspection-value-note';note.textContent=p.valueNote;note.title=p.valueNote;row.append(note);}
    for(const p of points.filter(p=>p.publicationDate)){const row=tip.querySelector(`[data-series="${p.id}"]`),note=document.createElement('small');note.textContent='此版发布：'+p.publicationDate;row.append(note);}
    tip.hidden=false;
    const anchor=model.anchor||{x,y:valid.find(p=>p.id===activeId)?.y||plotTop+30};
    const left=anchor.x>g.width/2?anchor.x-tip.offsetWidth-14:anchor.x+14;
    tip.style.left=Math.max(4,Math.min(left,g.width-tip.offsetWidth-4))+'px';
    tip.style.top=Math.max(4,Math.min(anchor.y+14,g.height-tip.offsetHeight-4))+'px';
  }
  return {render,clear};
};
