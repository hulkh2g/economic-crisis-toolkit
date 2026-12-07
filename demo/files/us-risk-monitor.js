(() => {
  'use strict';

  const dataUrl = '/files/us-risk-monitor-data.js';
  const group = { id: 'us-risk-monitor', label: '新版风险监测' };
  const inputGroup = { id: 'us-risk-model-inputs', label: '风险模型的 8 条原始数据' };
  const changeId = 'US_MONITOR_CHANGE';
  const color = '#ff8294';
  const week = 7 * 86400000;
  const fields = [
    { id: changeId, key: 'mechanismChange', label: '新版风险变化', unit: '点', change: true,
      hint: '成因模型的三个月压力变化。同一比较尺度上，正值表示压力上升。' },
    { id: 'US_MONITOR_LEVEL', key: 'mechanismLevel', label: '成因压力水平', unit: '分',
      hint: '成因模型的历史相对压力水平，尺度为 0–100 分。' },
    { id: 'US_MONITOR_WEI', key: 'weiChange', label: '周度经济指数变化（WEI）', unit: '指数点', change: true, indexId: 'WEI',
      hint: '最近 13 周均值减去此前 13 周均值。正值表示活动走强。研究观察。' },
    { id: 'US_MONITOR_ADS', key: 'adsChange', label: '商业状况指数变化（ADS）', unit: '指数点', change: true, indexId: 'ADS',
      hint: '最近 13 周均值减去此前 13 周均值。正值表示商业状况走强。研究观察。' },
  ];
  const asText = value => typeof value === 'string' ? value : '';
  const number = value => Number.isFinite(value) ? value.toFixed(2) : '—';
  const signed = value => Number.isFinite(value) && value > 0 ? `+${number(value)}` : number(value);

  function currentNotes(snapshot, field) {
    const index = snapshot.research.highFrequency.find(item => item.id === field.indexId);
    if (index) {
      return [
        `最新观测周 ${index.latestWeek || '待公布'}`,
        `档案版本 ${index.release || '待公布'}`,
        '高频研究观察，仍待跨时期验证',
      ];
    }
    const { activity, financing, mechanism } = snapshot;
    const counts = Number.isInteger(activity.slowingCount) && Number.isInteger(activity.contractingCount);
    const published = mechanism.capturedAtSingapore || snapshot.capturedAtSingapore;
    const notes = [`本期留存 ${asText(published).slice(0, 10)}`];
    if (counts) notes.push(`${activity.measurementMonth} 实体活动：${activity.slowingCount} 项放缓，${activity.contractingCount} 项收缩`);
    if (Number.isFinite(financing.nfci?.change)) {
      const change = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 4, maximumFractionDigits: 4, signDisplay: 'exceptZero' }).format(financing.nfci.change);
      notes.push(`全国金融状况截至 ${financing.nfci.measurementMonth}，两期三个月均值相差 ${change}`);
    }
    return notes;
  }

  function monitorSeries(snapshot, field, visible) {
    const points = visible.map(row => [row.cutoff, Number.isFinite(row[field.key]) ? row[field.key] : null]);
    if (!points.some(([, value]) => value !== null)) return null;
    const notes = currentNotes(snapshot, field);
    const monitorReadings = Object.fromEntries(visible.map(row => {
      const actual = row.provenance === 'published_snapshot' && row.cutoff === snapshot.informationDate;
      return [row.cutoff, {
        actual,
        status: actual ? '本期留存' : '历史档案回放',
        note: actual ? notes.join('；') : '月末档案回放，按该月末可见资料计算。',
      }];
    }));
    return { ...field, records: points, geography: '美国', group: group.id, frequency: '月度',
      periodConvention: '月末监测快照', dataIdentity: '美国风险监测', source: dataUrl, monitorReadings,
      readingNote: field.hint + ' 横轴是信息截止日，缺档留空。' };
  }

  async function load() {
    const snapshot = (await import(dataUrl)).default;
    if (snapshot.schemaVersion !== 1 || !Array.isArray(snapshot.history) || !snapshot.activity || !snapshot.financing
        || !snapshot.mechanism || !Array.isArray(snapshot.research?.highFrequency)
        || !/^\d{4}-\d{2}-\d{2}$/.test(snapshot.informationDate)) throw new Error('新版监测档案格式不符');
    return snapshot;
  }

  function attach(snapshot, data, catalog, active) {
    if (active) {
      const raw = snapshot?.modelInputs || [];
      data.series = Object.fromEntries(raw.map(input => {
        const hint = input.versionDate
          ? `使用 ${input.informationDate} 信息截止时保存的 ${input.versionDate} 档案版。横轴为原始观测期。`
          : '本期没有可用的原始档案。';
        return [input.id, { ...input, source: input.sourceUrl, group: inputGroup.id, geography: '美国',
          dataIdentity: '模型原始数据', modelInput: true, hint, readingNote: hint }];
      }));
      data.defaultIds = raw.map(input => input.id);
      data.unavailable = [];
      data.monitorInputCutoff = raw.length ? snapshot.informationDate : null;
      catalog.groups = [inputGroup];
    }
    if (!snapshot) return;
    const visible = snapshot.history.filter(row => /^\d{4}-\d{2}-\d{2}$/.test(row.cutoff) && row.cutoff <= data.asof);
    const candidates = (active ? fields.slice(0, 1) : fields).map(field => monitorSeries(snapshot, field, visible)).filter(Boolean);
    if (!candidates.length) return false;
    for (const item of candidates) data.series[item.id] = active && item.id === changeId ? { ...item, group: 'us-risk-upper-rail', color } : item;
    if (!active) catalog.groups = [...catalog.groups, group];
    if (active && data.series[changeId]) {
      const end = snapshot.informationDate <= data.asof ? snapshot.informationDate : data.asof;
      if (!data.viewRange) data.viewRange = [`${Number(end.slice(0, 4)) - 4}-01-01`, data.asof];
    }
  }

  function valueText(series, value) {
    return `${series.change ? signed(value) : number(value)} ${series.unit}`;
  }

  function sample(points, time) {
    return points?.findLast(point => point.t <= time && time - point.t < 5 * week) || null;
  }

  function createRail(host, indicator, points = []) {
    const header = document.createElement('div');
    header.className = 'main-probability-head';
    header.setAttribute('aria-label', '新版风险变化图例');
    header.setAttribute('role', 'group');
    const heading = document.createElement('div');
    heading.className = 'main-probability-heading';
    const title = document.createElement('strong');
    title.textContent = '美国经济风险变化';
    const status = document.createElement('small');
    status.textContent = '成因压力近三个月变化（点）· 研究读数';
    heading.append(title, status);
    const key = document.createElement('div');
    key.className = 'main-probability-key';
    const entry = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.style.background = color;
    const label = document.createElement('span');
    const value = document.createElement('b');
    entry.append(swatch, label, value);
    key.append(entry);
    header.append(heading, key);
    host.append(header);

    let pane, latest = null;
    const fmt = reading => Number.isFinite(reading?.value) ? valueText(indicator, reading.value) : '—';
    const clear = () => {
      label.textContent = latest?.date || '月末读数';
      value.textContent = fmt(latest);
    };
    return {
      activeId: changeId,
      get pane() { return pane; },
      clear,
      setContext(from, to) {
        latest = points.findLast(point => point.t >= from && point.t <= to && Number.isFinite(point.value)) || null;
        clear();
      },
      layout(bounds) {
        pane = bounds;
        header.style.left = `${bounds.left}px`;
        header.style.width = `${bounds.width - bounds.left - bounds.right}px`;
        header.style.top = `${bounds.top - (innerWidth < 560 ? 52 : 40)}px`;
      },
      series(axisIndex, markArea) {
        const live = latest && indicator?.monitorReadings[latest.date]?.actual;
        const markPoint = live ? { silent: true, symbol: 'circle', symbolSize: 7, label: { show: false },
          itemStyle: { color }, data: [{ coord: [latest.t, latest.value] }] } : undefined;
        return [{ id: changeId, name: '新版风险变化', type: 'line', xAxisIndex: axisIndex, yAxisIndex: axisIndex,
          data: points.map(point => [point.t, point.value]), connectNulls: false, showSymbol: false,
          tooltip: { show: false }, lineStyle: { color, width: 2 }, itemStyle: { color }, markArea, markPoint,
          markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: '#788da6', type: 'dashed' }, data: [{ yAxis: 0 }] },
        }];
      },
      emptyMessage() {
        if (!indicator) return '新版监测档案暂未载入';
        return latest ? '' : '此区间无可用的新版风险变化';
      },
      inspect(time, chart, geometry) {
        const row = sample(points, time);
        const raw = Number.isFinite(row?.value) ? row.value : null;
        const info = indicator?.monitorReadings[row?.date];
        const [x, y] = raw === null ? [NaN, NaN] : chart.convertToPixel({ xAxisIndex: pane.axisIndex, yAxisIndex: pane.axisIndex }, [row.t, raw]);
        label.textContent = row?.date || '月末读数';
        value.textContent = fmt(row);
        return [{ id: changeId, label: '新版风险变化', color, unit: '点', value: raw, plotY: raw, row: pane.row,
          axisMode: 'tracks', x, y, visible: raw !== null && x >= geometry.left - 1 && x <= geometry.width - geometry.right + 1 && y >= pane.top - 1 && y <= pane.top + pane.height + 1,
          recordDate: row?.date || '', period: row ? `${row.date} 月末 · ${info.status}` : '', formattedValue: raw === null ? '无观测' : fmt(row),
          axisLabel: fmt(row), missingNote: '该月未取得完整监测资料', valueNote: info?.note,
        }];
      },
    };
  }

  window.US_RISK_MONITOR = Object.freeze({ load, attach, valueText, changeId, sample, createRail });
})();
