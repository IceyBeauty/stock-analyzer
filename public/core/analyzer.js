// 浏览器端分析引擎
window.Analyzer = (function() {
  const { calcMA, calcMACD, calcKDJ, findSupportResistance } = window.Indicators;

  function analyzeStock(data) {
    const { quote, klines, industry, capitalFlow } = data;
    const fundamental = scoreFundamental(quote);
    const technical = scoreTechnical(quote, klines);
    const capitalFlowResult = scoreCapitalFlow(capitalFlow, quote);
    const risk = analyzeRisk(quote, klines, technical.score);
    const totalScore = fundamental.score * 0.40 + technical.score * 0.40 + capitalFlowResult.score * 0.20;
    const signal = analyzeSignal(technical, capitalFlowResult, totalScore, quote);

    let recommendation;
    if (totalScore >= 7) recommendation = { level: '值得关注', color: 'good', desc: '基本面、技术面和资金面配合较好，可考虑分批建仓，严格执行止损' };
    else if (totalScore >= 5) recommendation = { level: '中性观望', color: 'neutral', desc: '信号不明朗，建议继续观察，等待更明确的买入信号' };
    else recommendation = { level: '谨慎对待', color: 'bad', desc: '当前风险较高，不建议追入，耐心等待趋势好转' };

    return {
      stock: {
        code: quote.code, name: quote.name, price: quote.price,
        changePercent: quote.changePercent, change: quote.change,
        pe: quote.pe, pb: quote.pb, totalMarketCap: quote.totalMarketCap,
        industry: (industry && industry.industry) ? industry.industry : (quote.industry || '未知'),
        prevClose: quote.prevClose, high: quote.high, low: quote.low,
        open: quote.open, volumeRatio: quote.volumeRatio, turnoverRate: quote.turnoverRate,
      },
      fundamental, technical, capitalFlow: capitalFlowResult, risk,
      score: totalScore, recommendation, signal,
    };
  }

  // 基本面评分 —— 数据来自行情API（PE/PB/ROE/营收增速等）
  function scoreFundamental(quote) {
    var items = [];
    var hasData = false;

    // 1. 估值水平 PE
    var pe = quote.pe;
    if (pe != null && pe > 0) {
      hasData = true;
      var s, st;
      if (pe < 0) { s = 2; st = 'bad'; }
      else if (pe < 15) { s = 9; st = 'good'; }
      else if (pe < 25) { s = 7; st = 'good'; }
      else if (pe < 40) { s = 5; st = 'neutral'; }
      else if (pe < 80) { s = 3; st = 'bad'; }
      else { s = 1; st = 'bad'; }
      items.push({ label: '市盈率', label2: 'PE', value: pe.toFixed(1) + '倍', score: s, status: st,
        desc: pe < 15 ? '估值偏低，有安全边际' : pe < 25 ? '估值合理' : pe < 40 ? '估值偏高' : '估值很高，注意泡沫风险' });
    }

    // 2. 市净率 PB
    var pb = quote.pb;
    if (pb != null && pb > 0) {
      hasData = true;
      var s, st;
      if (pb < 1) { s = 9; st = 'good'; }
      else if (pb < 2) { s = 7; st = 'good'; }
      else if (pb < 4) { s = 5; st = 'neutral'; }
      else if (pb < 8) { s = 3; st = 'bad'; }
      else { s = 1; st = 'bad'; }
      items.push({ label: '市净率', label2: 'PB', value: pb.toFixed(2) + '倍', score: s, status: st,
        desc: pb < 1 ? '破净，资产价值被低估' : pb < 2 ? '市净率合理' : pb < 4 ? '市净率偏高' : '市净率极高' });
    }

    // 3. 净资产收益率 ROE
    var roe = quote.roe;
    if (roe != null && roe !== 0) {
      hasData = true;
      var s, st;
      if (roe > 20) { s = 9; st = 'good'; }
      else if (roe > 15) { s = 7; st = 'good'; }
      else if (roe > 10) { s = 5; st = 'neutral'; }
      else if (roe > 5) { s = 3; st = 'bad'; }
      else { s = 1; st = 'bad'; }
      items.push({ label: '净资产收益率', label2: 'ROE', value: roe.toFixed(2) + '%', score: s, status: st,
        desc: roe > 15 ? 'ROE优秀，赚钱效率高' : roe > 10 ? 'ROE尚可' : 'ROE偏低，资金效率不高' });
    }

    // 4. 营收/利润增长
    var revYoy = quote.revenueYoy, proYoy = quote.profitYoy;
    if (revYoy != null || proYoy != null) {
      hasData = true;
      var avgG = ((revYoy || 0) + (proYoy || 0)) / (revYoy != null && proYoy != null ? 2 : 1);
      var s, st;
      if (avgG > 20) { s = 9; st = 'good'; }
      else if (avgG > 10) { s = 7; st = 'good'; }
      else if (avgG > 0) { s = 5; st = 'neutral'; }
      else if (avgG > -10) { s = 3; st = 'bad'; }
      else { s = 1; st = 'bad'; }
      var valStr = '';
      if (revYoy != null) valStr += '营收' + (revYoy >= 0 ? '+' : '') + revYoy.toFixed(1) + '%';
      if (proYoy != null) valStr += (valStr ? ' / ' : '') + '利润' + (proYoy >= 0 ? '+' : '') + proYoy.toFixed(1) + '%';
      items.push({ label: '业绩增长', label2: 'Growth', value: valStr, score: s, status: st,
        desc: avgG > 10 ? '增长稳健，盈利能力强' : avgG > 0 ? '正增长但增速一般' : '业绩下滑，需警惕' });
    }

    // 5. 市值规模（辅助判断）
    var tmv = quote.totalMv || quote.totalMarketCap;
    if (tmv != null && tmv > 0) {
      var mvY = (tmv / 1e8).toFixed(0);
      var s = mvY > 500 ? 7 : mvY > 100 ? 6 : 5;
      items.push({ label: '总市值', label2: 'Market Cap', value: mvY + '亿', score: s, status: 'neutral',
        desc: mvY > 1000 ? '大盘蓝筹，波动较小' : mvY > 100 ? '中盘股，有一定弹性' : '小盘股，弹性大但风险也大' });
    }

    if (items.length === 0) {
      items.push({ label: '基本面', label2: '', value: '数据不足', score: 5, status: 'neutral', desc: '暂无足够财务数据，仅参考技术面' });
    }

    var total = items.reduce(function(a, b) { return a + b.score; }, 0) / items.length;
    return { items: items, score: total,
      desc: total >= 7 ? '基本面优秀，公司质地良好' : total >= 5 ? '基本面中等，中规中矩' : '基本面偏弱，需谨慎' };
  }

  function scoreTechnical(quote, klines) {
    const items = [];
    if (!klines || klines.length < 30) {
      return { items: [{ label: '技术面', label2: '', value: null, score: 5, status: 'neutral', desc: 'K线数据不足' }], score: 5, desc: '数据不足', chartData: null };
    }

    const closes = klines.map(k => k.close);
    const ma = calcMA(closes);
    const macd = calcMACD(closes);
    const kdj = calcKDJ(klines);
    const sr = findSupportResistance(klines);
    const li = klines.length - 1;
    const cp = closes[li];
    const ma5 = ma.ma5[li], ma10 = ma.ma10[li], ma20 = ma.ma20[li], ma60 = ma.ma60[li];

    if (ma5 && ma10 && ma20) {
      if (ma5 > ma10 && ma10 > ma20) {
        const s = (ma60 && ma20 > ma60) ? 9 : 7;
        items.push({ label: '均线趋势', label2: 'MA排列', value: '多头排列', score: s, status: 'good', desc: 'MA5>MA10>MA20，趋势向上，适合做多' });
      } else if (ma5 < ma10 && ma10 < ma20) {
        items.push({ label: '均线趋势', label2: 'MA排列', value: '空头排列', score: 2, status: 'bad', desc: 'MA5<MA10<MA20，趋势向下，不宜追多' });
      } else {
        items.push({ label: '均线趋势', label2: 'MA排列', value: '交叉缠绕', score: 5, status: 'neutral', desc: '均线纠缠，趋势不明朗，观望为主' });
      }
    }

    const dts = sr.support > 0 ? (cp - sr.support) / sr.support * 100 : 999;
    const dtr = sr.resistance > 0 ? (sr.resistance - cp) / cp * 100 : 999;
    if (dtr < 0) {
      items.push({ label: '价格位置', label2: '支撑/压力位', value: '已突破压力位', score: 8, status: 'good', desc: `股价站上近期压力位${sr.resistance.toFixed(2)}，上方打开空间。支撑: ${sr.support.toFixed(2)}` });
    } else if (dts < 0) {
      items.push({ label: '价格位置', label2: '支撑/压力位', value: '已跌破支撑位', score: 2, status: 'bad', desc: `股价跌破支撑位${sr.support.toFixed(2)}，注意风险。压力: ${sr.resistance.toFixed(2)}` });
    } else if (dts < 5) {
      items.push({ label: '价格位置', label2: '支撑/压力位', value: `接近支撑位(+${dts.toFixed(1)}%)`, score: 8, status: 'good', desc: `股价在支撑位附近。支撑: ${sr.support.toFixed(2)}，压力: ${sr.resistance.toFixed(2)}` });
    } else if (dtr < 5) {
      items.push({ label: '价格位置', label2: '支撑/压力位', value: `接近压力位(-${dtr.toFixed(1)}%)`, score: 3, status: 'bad', desc: `股价在压力位附近。支撑: ${sr.support.toFixed(2)}，压力: ${sr.resistance.toFixed(2)}` });
    } else {
      items.push({ label: '价格位置', label2: '支撑/压力位', value: `区间内`, score: 5, status: 'neutral', desc: `支撑: ${sr.support.toFixed(2)}，压力: ${sr.resistance.toFixed(2)}` });
    }

    const vr = quote.volumeRatio;
    if (vr != null) {
      let s, st;
      if (vr > 2) { s = 8; st = 'good'; } else if (vr > 1) { s = 6; st = 'good'; }
      else if (vr > 0.5) { s = 5; st = 'neutral'; } else { s = 4; st = 'neutral'; }
      items.push({ label: '成交量', label2: '量比', value: vr.toFixed(2), score: s, status: st, desc: vr > 1.5 ? '放量，资金关注度高' : vr < 0.5 ? '缩量，关注度低' : '量能正常' });
    }

    const dif = macd.dif[li], dea = macd.dea[li], pdif = macd.dif[li - 1], pdea = macd.dea[li - 1];
    const gc = pdif < pdea && dif > dea, dc = pdif > pdea && dif < dea;
    if (gc && dif > 0) { items.push({ label: 'MACD', label2: 'DIF/DEA', value: '零轴上方金叉', score: 9, status: 'good', desc: '强势金叉信号，多头加速' }); }
    else if (gc && dif <= 0) { items.push({ label: 'MACD', label2: 'DIF/DEA', value: '零轴下方金叉', score: 7, status: 'good', desc: '金叉但仍在零轴下方，反弹信号' }); }
    else if (dc) { items.push({ label: 'MACD', label2: 'DIF/DEA', value: '死叉', score: 2, status: 'bad', desc: '死叉信号，注意风险' }); }
    else if (dif > dea && dif > 0) { items.push({ label: 'MACD', label2: 'DIF/DEA', value: 'DIF>DEA，零轴上方', score: 7, status: 'good', desc: '多头趋势，DIF在零轴上方运行' }); }
    else if (dif < dea && dif < 0) { items.push({ label: 'MACD', label2: 'DIF/DEA', value: 'DIF<DEA，零轴下方', score: 3, status: 'bad', desc: '空头趋势，DIF在零轴下方运行' }); }
    else { items.push({ label: 'MACD', label2: 'DIF/DEA', value: '方向不明', score: 5, status: 'neutral', desc: 'MACD信号不明确' }); }

    const kv = kdj.k[li], dv = kdj.d[li], jv = kdj.j[li], pkv = kdj.k[li - 1], pdv = kdj.d[li - 1];
    const kgc = pkv < pdv && kv > dv, kdc = pkv > pdv && kv < dv;
    if (kgc && (kv < 30 || dv < 30)) { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} 低位金叉`, score: 9, status: 'good', desc: '低位金叉，超卖反弹信号' }); }
    else if (kgc) { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} 金叉`, score: 6, status: 'good', desc: '金叉信号，短期偏多' }); }
    else if (kdc && (kv > 70 || dv > 70)) { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} 高位死叉`, score: 2, status: 'bad', desc: '高位死叉，超买回落信号' }); }
    else if (kdc) { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} 死叉`, score: 4, status: 'bad', desc: '死叉信号，短期偏空' }); }
    else if (kv > 80 || dv > 80) { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} 超买`, score: 3, status: 'bad', desc: 'KDJ超买区，注意回调风险' }); }
    else if (kv < 20 || dv < 20) { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} 超卖`, score: 7, status: 'good', desc: 'KDJ超卖区，可能有反弹机会' }); }
    else { items.push({ label: 'KDJ', label2: 'K/D/J', value: `K:${kv.toFixed(1)} D:${dv.toFixed(1)} J:${jv.toFixed(1)}`, score: 5, status: 'neutral', desc: 'KDJ中性区域' }); }

    const total = items.reduce((a, b) => a + b.score, 0) / items.length;
    return { items, score: total, desc: total >= 7 ? '技术面偏多，短期有上涨动能' : total >= 5 ? '技术面中性，方向不明' : '技术面偏空，短期有回调压力', chartData: { ma, macd, kdj, supportResistance: sr, klines: klines.slice(-60) } };
  }

  function scoreCapitalFlow(capitalFlow, quote) {
    if (!capitalFlow || capitalFlow.length === 0) {
      return { items: [{ label: '主力资金', label2: 'Capital Flow', value: null, score: 5, status: 'neutral', desc: '暂无资金流向数据' }], score: 5, desc: '资金流向数据不足', chartData: null };
    }
    const items = [];
    const td = capitalFlow[capitalFlow.length - 1];
    const r5 = capitalFlow.slice(-5);
    const mn5 = r5.reduce((s, d) => s + d.mainNet, 0);
    const id = r5.filter(d => d.mainNet > 0).length;
    const pc5 = ((td.close - r5[0].close) / r5[0].close) * 100;

    const my = td.mainNet / 1e8;
    items.push({ label: '今日主力', label2: 'Main Net Flow', value: (my >= 0 ? '+' : '') + my.toFixed(2) + '亿', score: my > 1 ? 8 : my > 0 ? 6 : my > -1 ? 4 : 2, status: my > 0 ? 'good' : 'bad', desc: my >= 0 ? `主力净流入${my.toFixed(2)}亿，占比${td.mainPct.toFixed(1)}%` : `主力净流出${Math.abs(my).toFixed(2)}亿，占比${td.mainPct.toFixed(1)}%` });

    const m5y = mn5 / 1e8;
    let trd;
    if (m5y > 3 && id >= 3) trd = [8, 'good', `近5日累计净流入${m5y.toFixed(2)}亿（${id}/5天流入），持续吸筹`];
    else if (m5y > 0 && id >= 3) trd = [7, 'good', `近5日累计净流入${m5y.toFixed(2)}亿（${id}/5天流入），偏多`];
    else if (m5y > 0) trd = [5, 'neutral', `近5日累计净流入${m5y.toFixed(2)}亿，但仅${id}/5天流入，不够稳定`];
    else if (m5y > -3 && id <= 2) trd = [3, 'bad', `近5日累计净流出${Math.abs(m5y).toFixed(2)}亿（${id}/5天流入），偏空`];
    else trd = [2, 'bad', `近5日累计净流出${Math.abs(m5y).toFixed(2)}亿（仅${id}/5天流入），持续出逃`];
    items.push({ label: '5日趋势', label2: '5-Day Trend', value: (m5y >= 0 ? '+' : '') + m5y.toFixed(2) + '亿', score: trd[0], status: trd[1], desc: trd[2] });

    const fp = m5y > 0, pp = pc5 > 0;
    const divS = fp && pp ? 8 : !fp && !pp ? 3 : fp && !pp ? 6 : 3;
    const divSt = divS >= 6 ? 'good' : 'bad';
    const divDesc = fp && pp ? `主力流入+股价上涨(${pc5.toFixed(1)}%)，资金与走势一致` : !fp && !pp ? `主力流出+股价下跌(${pc5.toFixed(1)}%)，下跌趋势确认` : fp && !pp ? `⚠️背离：主力流入但股价跌(${pc5.toFixed(1)}%)，可能在暗中吸筹` : `⚠️背离：主力流出但股价涨(${pc5.toFixed(1)}%)，可能在暗中出货`;
    items.push({ label: '量价背离', label2: 'Divergence', value: `${fp ? '主力流入' : '主力流出'} / ${pp ? '股价涨' : '股价跌'}`, score: divS, status: divSt, desc: divDesc });

    const sl = td.superLargeNet / 1e8, lg = td.largeNet / 1e8, md = td.mediumNet / 1e8, sm = td.smallNet / 1e8;
    const sp = (sl + lg) > 0;
    items.push({ label: '资金结构', label2: 'Order Breakdown', value: `超大单${sl >= 0 ? '+' : ''}${sl.toFixed(2)} / 大单${lg >= 0 ? '+' : ''}${lg.toFixed(2)}亿`, score: sp && sl > 0 ? 7 : sp ? 6 : sl < -1 ? 3 : 4, status: sp ? 'good' : 'bad', desc: `中单${md >= 0 ? '+' : ''}${md.toFixed(2)}亿，小单${sm >= 0 ? '+' : ''}${sm.toFixed(2)}亿。${sp ? '大资金偏多' : '大资金偏空'}` });

    const total = items.reduce((a, b) => a + b.score, 0) / items.length;
    return { items, score: total, desc: total >= 7 ? '资金面偏多，主力持续流入' : total >= 5 ? '资金面中性，主力动向不明' : '资金面偏空，主力持续流出', chartData: { recent5: r5.map(d => ({ date: d.date, mainNet: d.mainNet / 1e8, superLargeNet: d.superLargeNet / 1e8, largeNet: d.largeNet / 1e8, mediumNet: d.mediumNet / 1e8, smallNet: d.smallNet / 1e8, close: d.close, changePct: d.changePct })), today: { superLargeNet: sl, largeNet: lg, mediumNet: md, smallNet: sm, mainNet: my, mainPct: td.mainPct } } };
  }

  function analyzeRisk(quote, klines, techScore) {
    const cp = quote.price;
    if (!cp || !klines || klines.length < 20) return { stopLoss: null, takeProfit1: null, takeProfit2: null, position: '建议轻仓', desc: '数据不足' };
    const sl = cp * 0.93, tp1 = cp * 1.08, tp2 = cp * 1.15;
    const position = techScore >= 7 ? '可考虑3-4成仓位' : techScore >= 5 ? '建议2成仓位，分批建仓' : '建议观望或极轻仓';
    return { stopLoss: sl.toFixed(2), takeProfit1: tp1.toFixed(2), takeProfit2: tp2.toFixed(2), position, riskReward: ((tp1 - cp) / (cp - sl)).toFixed(2), desc: `止损价 ${sl.toFixed(2)}（-7%），止盈目标 ${tp1.toFixed(2)}~${tp2.toFixed(2)}（+8%~+15%），盈亏比 ${((tp1 - cp) / (cp - sl)).toFixed(2)}:1` };
  }

  function analyzeSignal(technical, capitalFlowResult, score, quote) {
    const items = technical.items;
    const trendItem = items.find(i => i.label === '均线趋势');
    const macdItem = items.find(i => i.label === 'MACD');
    const posItem = items.find(i => i.label === '价格位置');
    const kdjItem = items.find(i => i.label === 'KDJ');
    const isBT = trendItem && trendItem.value === '多头排列';
    const isBrT = trendItem && trendItem.value === '空头排列';
    const mg = macdItem && macdItem.value.includes('金叉');
    const maz = macdItem && (macdItem.value.includes('金叉') || macdItem.value.includes('零轴上方'));
    const mbz = macdItem && (macdItem.value.includes('死叉') || macdItem.value.includes('零轴下方'));

    let tl, tld;
    if (isBT && maz) { tl = 'open'; tld = '均线多头排列 + MACD多头，趋势向上'; }
    else if (isBrT && mbz) { tl = 'closed'; tld = '均线空头排列 + MACD空头，趋势向下'; }
    else if (isBT || mg) { tl = 'half'; tld = '趋势有转好迹象，但还没完全确认'; }
    else if (isBrT || mbz) { tl = 'closed'; tld = '趋势偏空，不宜做多'; }
    else { tl = 'half'; tld = '趋势不明朗，均线纠缠'; }

    let cl, cld;
    if (capitalFlowResult && capitalFlowResult.chartData) {
      const td = capitalFlowResult.chartData.today, r5 = capitalFlowResult.chartData.recent5;
      const mti = td.mainNet > 0, id = r5.filter(d => d.mainNet > 0).length, m5n = r5.reduce((s, d) => s + d.mainNet, 0);
      if (mti && id >= 3 && m5n > 0) { cl = 'open'; cld = `今日主力流入，近5日${id}天流入，资金持续进场`; }
      else if (!mti && id <= 2 && m5n < 0) { cl = 'closed'; cld = `今日主力流出，近5日仅${id}天流入，资金持续出逃`; }
      else if (mti || (m5n > 0 && id >= 2)) { cl = 'half'; cld = '资金方向不完全一致，需继续观察'; }
      else { cl = 'closed'; cld = '资金面偏空，主力在撤'; }
    } else { cl = 'half'; cld = '无资金流向数据'; }

    let vl, vld;
    const vr = quote.volumeRatio, kv = kdjItem ? parseFloat((kdjItem.value.match(/K:([\d.]+)/) || ['', '50'])[1]) : 50;
    const ob = kv > 80, os = kv < 20;
    const ns = posItem && (posItem.value.includes('接近支撑') || posItem.value.includes('已突破'));
    const nr = posItem && posItem.value.includes('接近压力');
    const bs = posItem && posItem.value.includes('跌破支撑');
    const vn = vr && vr > 0.5 && vr < 3;
    if (vn && !ob && (ns || os)) { vl = 'open'; vld = '量能正常 + 未超买 + 价位在支撑附近，适合进场'; }
    else if (ob && nr) { vl = 'closed'; vld = 'KDJ超买 + 接近压力位，追高风险大'; }
    else if (bs) { vl = 'closed'; vld = '股价跌破支撑位，技术面破位'; }
    else if (vn && !ob) { vl = 'half'; vld = '量价条件一般，不是最佳进场点'; }
    else { vl = 'closed'; vld = '量价配合不佳'; }

    let bp, bd;
    if (os && (ns || !isBT)) { bp = 'bottom'; bd = '波段底部区域，KDJ超卖，可能存在反弹机会'; }
    else if (isBT && maz && !ob) { bp = 'rising'; bd = '上升趋势中，趋势还在发展，可以持有'; }
    else if (ob && (nr || !isBT)) { bp = 'top'; bd = '波段顶部区域，KDJ超买，注意回调风险'; }
    else if (isBrT && mbz) { bp = 'falling'; bd = '下降趋势中，不宜追多，等企稳再说'; }
    else { bp = 'range'; bd = '震荡区间，方向不明，观望为主'; }

    const oc = [tl, cl, vl].filter(l => l === 'open').length;
    const cc = [tl, cl, vl].filter(l => l === 'closed').length;
    let act, actT, actC;
    if (oc >= 2 && score >= 7) { act = 'open'; actT = '可以开仓'; actC = 'green'; }
    else if (cc >= 2 || score < 5) { act = 'avoid'; actT = '不宜介入'; actC = 'red'; }
    else { act = 'wait'; actT = '观望等待'; actC = 'yellow'; }

    return {
      locks: {
        trend: { status: tl, desc: tld, name: '趋势锁', sub: 'MA均线+MACD' },
        capital: { status: cl, desc: cld, name: '资金锁', sub: '主力资金流向' },
        volume: { status: vl, desc: vld, name: '量价锁', sub: '量比+KDJ+位置' },
      },
      bandPosition: { status: bp, desc: bd, index: { bottom: 0, rising: 1, range: 2, top: 3, falling: 4 }[bp] },
      action: { type: act, text: actT, color: actC }, openCount: oc, closedCount: cc,
    };
  }

  return { analyzeStock };
})();
