// 分析逻辑模块 - 按"基本面→技术面→风控"框架打分生成报告

const { calculateMA, calculateMACD, calculateKDJ, findSupportResistance } = require('./indicators');

function scoreFundamental(quote, financial) {
  const items = [];

  if (!financial) {
    items.push({ label: '盈利能力', label2: '营收/利润增长', value: null, score: 5, status: 'neutral', desc: '暂无财务数据，无法判断' });
    items.push({ label: '净资产收益率', label2: 'ROE', value: null, score: 5, status: 'neutral', desc: '暂无财务数据' });
    items.push({ label: '毛利率', label2: 'Gross Margin', value: null, score: 5, status: 'neutral', desc: '暂无财务数据' });
    items.push({ label: '资产负债率', label2: 'Debt Ratio', value: null, score: 5, status: 'neutral', desc: '暂无财务数据' });
    items.push({ label: '现金流', label2: 'Operating CF', value: null, score: 5, status: 'neutral', desc: '暂无财务数据' });
    return { items, score: 5, desc: '财务数据不足，仅参考技术面' };
  }

  const revYoy = financial.revenueYoy;
  const profitYoy = financial.profitYoy;
  if (revYoy !== null && revYoy !== undefined && profitYoy !== null && profitYoy !== undefined) {
    const avgGrowth = (revYoy + profitYoy) / 2;
    let s, st;
    if (avgGrowth > 20) { s = 9; st = 'good'; }
    else if (avgGrowth > 10) { s = 7; st = 'good'; }
    else if (avgGrowth > 0) { s = 5; st = 'neutral'; }
    else if (avgGrowth > -10) { s = 3; st = 'bad'; }
    else { s = 1; st = 'bad'; }
    items.push({
      label: '盈利能力',
      label2: '营收/利润增长',
      value: `营收${revYoy ? revYoy.toFixed(1) : '?'}% / 利润${profitYoy ? profitYoy.toFixed(1) : '?'}%`,
      score: s, status: st,
      desc: avgGrowth > 10 ? '增长稳健，盈利能力较强' : avgGrowth > 0 ? '正增长但增速放缓' : '业绩下滑，需警惕',
    });
  }

  const roe = financial.roe;
  if (roe !== null && roe !== undefined) {
    let s, st;
    if (roe > 20) { s = 9; st = 'good'; }
    else if (roe > 15) { s = 7; st = 'good'; }
    else if (roe > 10) { s = 5; st = 'neutral'; }
    else if (roe > 5) { s = 3; st = 'bad'; }
    else { s = 1; st = 'bad'; }
    items.push({
      label: '净资产收益率',
      label2: 'ROE',
      value: roe.toFixed(2) + '%',
      score: s, status: st,
      desc: roe > 15 ? 'ROE优秀，赚钱效率高' : roe > 10 ? 'ROE尚可' : 'ROE偏低，资金效率不高',
    });
  }

  const grossMargin = financial.grossMargin;
  if (grossMargin !== null && grossMargin !== undefined) {
    let s, st;
    if (grossMargin > 60) { s = 9; st = 'good'; }
    else if (grossMargin > 40) { s = 7; st = 'good'; }
    else if (grossMargin > 20) { s = 5; st = 'neutral'; }
    else { s = 3; st = 'bad'; }
    items.push({
      label: '毛利率',
      label2: 'Gross Margin',
      value: grossMargin.toFixed(1) + '%',
      score: s, status: st,
      desc: grossMargin > 40 ? '毛利率高，有定价权/护城河' : grossMargin > 20 ? '毛利率中等' : '毛利率低，竞争激烈',
    });
  }

  const debtRatio = financial.debtRatio;
  if (debtRatio !== null && debtRatio !== undefined) {
    let s, st;
    if (debtRatio < 30) { s = 9; st = 'good'; }
    else if (debtRatio < 50) { s = 7; st = 'good'; }
    else if (debtRatio < 65) { s = 5; st = 'neutral'; }
    else if (debtRatio < 80) { s = 3; st = 'bad'; }
    else { s = 1; st = 'bad'; }
    items.push({
      label: '资产负债率',
      label2: 'Debt Ratio',
      value: debtRatio.toFixed(1) + '%',
      score: s, status: st,
      desc: debtRatio < 50 ? '负债率低，财务健康' : debtRatio < 65 ? '负债率中等' : '负债率高，有偿债风险',
    });
  }

  const cashflow = financial.cashflowPerShare;
  if (cashflow !== null && cashflow !== undefined) {
    const isPositive = cashflow > 0;
    let s, st;
    if (isPositive && cashflow > 1) { s = 9; st = 'good'; }
    else if (isPositive && cashflow > 0.3) { s = 7; st = 'good'; }
    else if (isPositive) { s = 6; st = 'good'; }
    else { s = 2; st = 'bad'; }
    items.push({
      label: '现金流',
      label2: '每股经营CF',
      value: isPositive ? '+' + cashflow.toFixed(2) + '元/股' : cashflow.toFixed(2) + '元/股',
      score: s, status: st,
      desc: isPositive ? '经营现金流为正，有真金白银进账' : '现金流为负，需警惕',
    });
  }

  const totalScore = items.length > 0
    ? items.reduce((sum, item) => sum + item.score, 0) / items.length
    : 5;

  return { items, score: totalScore, desc: getFundamentalDesc(totalScore) };
}

function getFundamentalDesc(score) {
  if (score >= 7) return '基本面优秀，公司质地良好';
  if (score >= 5) return '基本面中等，中规中矩';
  return '基本面偏弱，需谨慎';
}

function scoreTechnical(quote, klines) {
  const items = [];
  if (!klines || klines.length < 30) {
    return { items: [{ label: '技术面', label2: '', value: null, score: 5, status: 'neutral', desc: 'K线数据不足' }], score: 5, desc: '数据不足' };
  }

  const closes = klines.map(k => k.close);
  const ma = calculateMA(closes);
  const macd = calculateMACD(closes);
  const kdj = calculateKDJ(klines);
  const sr = findSupportResistance(klines);

  const lastIdx = klines.length - 1;
  const currentPrice = closes[lastIdx];
  const ma5 = ma.ma5[lastIdx];
  const ma10 = ma.ma10[lastIdx];
  const ma20 = ma.ma20[lastIdx];
  const ma60 = ma.ma60[lastIdx];

  let trendScore, trendStatus;
  if (ma5 && ma10 && ma20) {
    if (ma5 > ma10 && ma10 > ma20) {
      if (ma60 && ma20 > ma60) { trendScore = 9; trendStatus = 'good'; }
      else { trendScore = 7; trendStatus = 'good'; }
      items.push({
        label: '均线趋势',
        label2: 'MA排列',
        value: '多头排列',
        score: trendScore, status: trendStatus,
        desc: 'MA5>MA10>MA20，趋势向上，适合做多',
      });
    } else if (ma5 < ma10 && ma10 < ma20) {
      trendScore = 2; trendStatus = 'bad';
      items.push({
        label: '均线趋势',
        label2: 'MA排列',
        value: '空头排列',
        score: trendScore, status: trendStatus,
        desc: 'MA5<MA10<MA20，趋势向下，不宜追多',
      });
    } else {
      trendScore = 5; trendStatus = 'neutral';
      items.push({
        label: '均线趋势',
        label2: 'MA排列',
        value: '交叉缠绕',
        score: trendScore, status: trendStatus,
        desc: '均线纠缠，趋势不明朗，观望为主',
      });
    }
  }

  const distToSupport = sr.support > 0 ? (currentPrice - sr.support) / sr.support * 100 : 999;
  const distToResistance = sr.resistance > 0 ? (sr.resistance - currentPrice) / currentPrice * 100 : 999;
  let posScore, posStatus;
  if (distToResistance < 0) {
    posScore = 8; posStatus = 'good';
    items.push({
      label: '价格位置',
      label2: '支撑/压力位',
      value: `已突破压力位`,
      score: posScore, status: posStatus,
      desc: `股价站上近期压力位${sr.resistance.toFixed(2)}，上方打开空间。支撑位: ${sr.support.toFixed(2)}`,
    });
  } else if (distToSupport < 0) {
    posScore = 2; posStatus = 'bad';
    items.push({
      label: '价格位置',
      label2: '支撑/压力位',
      value: `已跌破支撑位`,
      score: posScore, status: posStatus,
      desc: `股价跌破近期支撑位${sr.support.toFixed(2)}，注意风险。压力位: ${sr.resistance.toFixed(2)}`,
    });
  } else if (distToSupport < 5) {
    posScore = 8; posStatus = 'good';
    items.push({
      label: '价格位置',
      label2: '支撑/压力位',
      value: `接近支撑位(+${distToSupport.toFixed(1)}%)`,
      score: posScore, status: posStatus,
      desc: `股价在支撑位附近，下方空间有限。支撑位: ${sr.support.toFixed(2)}，压力位: ${sr.resistance.toFixed(2)}`,
    });
  } else if (distToResistance < 5) {
    posScore = 3; posStatus = 'bad';
    items.push({
      label: '价格位置',
      label2: '支撑/压力位',
      value: `接近压力位(-${distToResistance.toFixed(1)}%)`,
      score: posScore, status: posStatus,
      desc: `股价在压力位附近，上方空间有限。支撑位: ${sr.support.toFixed(2)}，压力位: ${sr.resistance.toFixed(2)}`,
    });
  } else {
    posScore = 5; posStatus = 'neutral';
    items.push({
      label: '价格位置',
      label2: '支撑/压力位',
      value: `区间内(支撑上方${distToSupport.toFixed(1)}%)`,
      score: posScore, status: posStatus,
      desc: `支撑位: ${sr.support.toFixed(2)}，压力位: ${sr.resistance.toFixed(2)}`,
    });
  }

  const volRatio = quote.volumeRatio;
  if (volRatio !== null && volRatio !== undefined) {
    let s, st;
    if (volRatio > 2) { s = 8; st = 'good'; }
    else if (volRatio > 1) { s = 6; st = 'good'; }
    else if (volRatio > 0.5) { s = 5; st = 'neutral'; }
    else { s = 4; st = 'neutral'; }
    items.push({
      label: '成交量',
      label2: '量比',
      value: volRatio.toFixed(2),
      score: s, status: st,
      desc: volRatio > 1.5 ? '放量，资金关注度高' : volRatio < 0.5 ? '缩量，关注度低' : '量能正常',
    });
  }

  const dif = macd.dif[lastIdx];
  const dea = macd.dea[lastIdx];
  const prevDif = macd.dif[lastIdx - 1];
  const prevDea = macd.dea[lastIdx - 1];
  let macdScore, macdStatus;
  const isGoldenCross = prevDif < prevDea && dif > dea;
  const isDeathCross = prevDif > prevDea && dif < dea;
  if (isGoldenCross && dif > 0) {
    macdScore = 9; macdStatus = 'good';
    items.push({
      label: 'MACD',
      label2: 'DIF/DEA',
      value: '零轴上方金叉',
      score: macdScore, status: macdStatus,
      desc: '强势金叉信号，多头加速',
    });
  } else if (isGoldenCross && dif <= 0) {
    macdScore = 7; macdStatus = 'good';
    items.push({
      label: 'MACD',
      label2: 'DIF/DEA',
      value: '零轴下方金叉',
      score: macdScore, status: macdStatus,
      desc: '金叉但仍在零轴下方，反弹信号',
    });
  } else if (isDeathCross) {
    macdScore = 2; macdStatus = 'bad';
    items.push({
      label: 'MACD',
      label2: 'DIF/DEA',
      value: '死叉',
      score: macdScore, status: macdStatus,
      desc: '死叉信号，注意风险',
    });
  } else if (dif > dea && dif > 0) {
    macdScore = 7; macdStatus = 'good';
    items.push({
      label: 'MACD',
      label2: 'DIF/DEA',
      value: 'DIF>DEA，零轴上方',
      score: macdScore, status: macdStatus,
      desc: '多头趋势，DIF在零轴上方运行',
    });
  } else if (dif < dea && dif < 0) {
    macdScore = 3; macdStatus = 'bad';
    items.push({
      label: 'MACD',
      label2: 'DIF/DEA',
      value: 'DIF<DEA，零轴下方',
      score: macdScore, status: macdStatus,
      desc: '空头趋势，DIF在零轴下方运行',
    });
  } else {
    macdScore = 5; macdStatus = 'neutral';
    items.push({
      label: 'MACD',
      label2: 'DIF/DEA',
      value: '方向不明',
      score: macdScore, status: macdStatus,
      desc: 'MACD信号不明确',
    });
  }

  const kVal = kdj.k[lastIdx];
  const dVal = kdj.d[lastIdx];
  const jVal = kdj.j[lastIdx];
  const prevK = kdj.k[lastIdx - 1];
  const prevD = kdj.d[lastIdx - 1];
  const kdjGoldenCross = prevK < prevD && kVal > dVal;
  const kdjDeathCross = prevK > prevD && kVal < dVal;
  let kdjScore, kdjStatus;
  if (kdjGoldenCross && (kVal < 30 || dVal < 30)) {
    kdjScore = 9; kdjStatus = 'good';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} 低位金叉`,
      score: kdjScore, status: kdjStatus,
      desc: '低位金叉，超卖反弹信号',
    });
  } else if (kdjGoldenCross) {
    kdjScore = 6; kdjStatus = 'good';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} 金叉`,
      score: kdjScore, status: kdjStatus,
      desc: '金叉信号，短期偏多',
    });
  } else if (kdjDeathCross && (kVal > 70 || dVal > 70)) {
    kdjScore = 2; kdjStatus = 'bad';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} 高位死叉`,
      score: kdjScore, status: kdjStatus,
      desc: '高位死叉，超买回落信号',
    });
  } else if (kdjDeathCross) {
    kdjScore = 4; kdjStatus = 'bad';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} 死叉`,
      score: kdjScore, status: kdjStatus,
      desc: '死叉信号，短期偏空',
    });
  } else if (kVal > 80 || dVal > 80) {
    kdjScore = 3; kdjStatus = 'bad';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} 超买`,
      score: kdjScore, status: kdjStatus,
      desc: 'KDJ超买区，注意回调风险',
    });
  } else if (kVal < 20 || dVal < 20) {
    kdjScore = 7; kdjStatus = 'good';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} 超卖`,
      score: kdjScore, status: kdjStatus,
      desc: 'KDJ超卖区，可能有反弹机会',
    });
  } else {
    kdjScore = 5; kdjStatus = 'neutral';
    items.push({
      label: 'KDJ',
      label2: 'K/D/J',
      value: `K:${kVal.toFixed(1)} D:${dVal.toFixed(1)} J:${jVal.toFixed(1)}`,
      score: kdjScore, status: kdjStatus,
      desc: 'KDJ中性区域',
    });
  }

  const totalScore = items.reduce((sum, item) => sum + item.score, 0) / items.length;
  return {
    items,
    score: totalScore,
    desc: getTechnicalDesc(totalScore),
    chartData: {
      ma, macd, kdj, supportResistance: sr, klines: klines.slice(-60),
    },
  };
}

function getTechnicalDesc(score) {
  if (score >= 7) return '技术面偏多，短期有上涨动能';
  if (score >= 5) return '技术面中性，方向不明';
  return '技术面偏空，短期有回调压力';
}

function analyzeRisk(quote, klines, technicalScore) {
  const currentPrice = quote.price;
  if (!currentPrice || !klines || klines.length < 20) {
    return { stopLoss: null, takeProfit1: null, takeProfit2: null, position: '建议轻仓', desc: '数据不足' };
  }

  const closes = klines.map(k => k.close);
  const ma20 = closes.slice(-20).reduce((a, b) => a + b, 0) / 20;
  const recent20 = klines.slice(-20);
  const avgVol = recent20.reduce((sum, k) => sum + (k.close - k.open) ** 2, 0) / 20;
  const volatility = Math.sqrt(avgVol) / currentPrice;

  const stopLossPrice = currentPrice * 0.93;
  const takeProfit1 = currentPrice * 1.08;
  const takeProfit2 = currentPrice * 1.15;

  let position;
  if (technicalScore >= 7) position = '可考虑3-4成仓位';
  else if (technicalScore >= 5) position = '建议2成仓位，分批建仓';
  else position = '建议观望或极轻仓';

  const riskReward = ((takeProfit1 - currentPrice) / (currentPrice - stopLossPrice)).toFixed(2);

  return {
    stopLoss: stopLossPrice.toFixed(2),
    takeProfit1: takeProfit1.toFixed(2),
    takeProfit2: takeProfit2.toFixed(2),
    position,
    riskReward,
    volatility: (volatility * 100).toFixed(2),
    desc: `止损价 ${stopLossPrice.toFixed(2)}（-7%），止盈目标 ${takeProfit1.toFixed(2)}~${takeProfit2.toFixed(2)}（+8%~+15%），盈亏比 ${riskReward}:1`,
  };
}

function scoreCapitalFlow(capitalFlow, quote) {
  if (!capitalFlow || capitalFlow.length === 0) {
    return {
      items: [{ label: '主力资金', label2: 'Capital Flow', value: null, score: 5, status: 'neutral', desc: '暂无资金流向数据' }],
      score: 5,
      desc: '资金流向数据不足',
      chartData: null,
    };
  }

  const items = [];
  const today = capitalFlow[capitalFlow.length - 1];
  const recent5 = capitalFlow.slice(-5);
  const mainNet5 = recent5.reduce((sum, d) => sum + d.mainNet, 0);
  const inflowDays = recent5.filter(d => d.mainNet > 0).length;
  const priceChange5 = ((today.close - recent5[0].close) / recent5[0].close) * 100;

  // 1. 今日主力资金
  const mainNetToday = today.mainNet;
  const mainNetYi = mainNetToday / 1e8;
  let todayScore, todayStatus;
  if (mainNetYi > 1) { todayScore = 8; todayStatus = 'good'; }
  else if (mainNetYi > 0) { todayScore = 6; todayStatus = 'good'; }
  else if (mainNetYi > -1) { todayScore = 4; todayStatus = 'bad'; }
  else { todayScore = 2; todayStatus = 'bad'; }
  items.push({
    label: '今日主力',
    label2: 'Main Net Flow',
    value: (mainNetYi >= 0 ? '+' : '') + mainNetYi.toFixed(2) + '亿',
    score: todayScore, status: todayStatus,
    desc: mainNetYi >= 0
      ? `主力净流入${mainNetYi.toFixed(2)}亿，占比${today.mainPct.toFixed(1)}%`
      : `主力净流出${Math.abs(mainNetYi).toFixed(2)}亿，占比${today.mainPct.toFixed(1)}%`,
  });

  // 2. 5日趋势
  const mainNet5Yi = mainNet5 / 1e8;
  let trendScore, trendStatus, trendDesc;
  if (mainNet5Yi > 3 && inflowDays >= 3) {
    trendScore = 8; trendStatus = 'good';
    trendDesc = `近5日主力累计净流入${mainNet5Yi.toFixed(2)}亿（${inflowDays}/5天流入），持续吸筹`;
  } else if (mainNet5Yi > 0 && inflowDays >= 3) {
    trendScore = 7; trendStatus = 'good';
    trendDesc = `近5日主力累计净流入${mainNet5Yi.toFixed(2)}亿（${inflowDays}/5天流入），偏多`;
  } else if (mainNet5Yi > 0) {
    trendScore = 5; trendStatus = 'neutral';
    trendDesc = `近5日主力累计净流入${mainNet5Yi.toFixed(2)}亿，但仅${inflowDays}/5天流入，不够稳定`;
  } else if (mainNet5Yi > -3 && inflowDays <= 2) {
    trendScore = 3; trendStatus = 'bad';
    trendDesc = `近5日主力累计净流出${Math.abs(mainNet5Yi).toFixed(2)}亿（${inflowDays}/5天流入），偏空`;
  } else {
    trendScore = 2; trendStatus = 'bad';
    trendDesc = `近5日主力累计净流出${Math.abs(mainNet5Yi).toFixed(2)}亿（仅${inflowDays}/5天流入），持续出逃`;
  }
  items.push({
    label: '5日趋势',
    label2: '5-Day Trend',
    value: (mainNet5Yi >= 0 ? '+' : '') + mainNet5Yi.toFixed(2) + '亿',
    score: trendScore, status: trendStatus,
    desc: trendDesc,
  });

  // 3. 量价背离检测
  let divScore, divStatus, divDesc;
  const flowPositive = mainNet5Yi > 0;
  const pricePositive = priceChange5 > 0;
  if (flowPositive && pricePositive) {
    divScore = 8; divStatus = 'good';
    divDesc = `主力流入+股价上涨(${priceChange5.toFixed(1)}%)，资金与走势一致，信号可信`;
  } else if (!flowPositive && !pricePositive) {
    divScore = 3; divStatus = 'bad';
    divDesc = `主力流出+股价下跌(${priceChange5.toFixed(1)}%)，资金与走势一致，下跌趋势确认`;
  } else if (flowPositive && !pricePositive) {
    divScore = 6; divStatus = 'good';
    divDesc = `⚠️ 背离信号：主力在流入但股价在跌(${priceChange5.toFixed(1)}%)，可能主力在暗中吸筹，关注后续是否企稳`;
  } else {
    divScore = 3; divStatus = 'bad';
    divDesc = `⚠️ 背离信号：主力在流出但股价在涨(${priceChange5.toFixed(1)}%)，可能主力在暗中出货，追高需谨慎`;
  }
  items.push({
    label: '量价背离',
    label2: 'Divergence',
    value: (flowPositive ? '主力流入' : '主力流出') + ' / ' + (pricePositive ? '股价涨' : '股价跌'),
    score: divScore, status: divStatus,
    desc: divDesc,
  });

  // 4. 今日资金结构
  const superLarge = today.superLargeNet / 1e8;
  const large = today.largeNet / 1e8;
  const medium = today.mediumNet / 1e8;
  const small = today.smallNet / 1e8;
  const structurePositive = (superLarge + large) > 0;
  let structScore, structStatus;
  if (structurePositive && superLarge > 0) {
    structScore = 7; structStatus = 'good';
  } else if (structurePositive) {
    structScore = 6; structStatus = 'good';
  } else if (superLarge < -1) {
    structScore = 3; structStatus = 'bad';
  } else {
    structScore = 4; structStatus = 'bad';
  }
  items.push({
    label: '资金结构',
    label2: 'Order Breakdown',
    value: `超大单${superLarge >= 0 ? '+' : ''}${superLarge.toFixed(2)} / 大单${large >= 0 ? '+' : ''}${large.toFixed(2)}亿`,
    score: structScore, status: structStatus,
    desc: `中单${medium >= 0 ? '+' : ''}${medium.toFixed(2)}亿，小单${small >= 0 ? '+' : ''}${small.toFixed(2)}亿。${structurePositive ? '大资金偏多' : '大资金偏空'}`,
  });

  const totalScore = items.reduce((sum, item) => sum + item.score, 0) / items.length;

  return {
    items,
    score: totalScore,
    desc: getCapitalFlowDesc(totalScore),
    chartData: {
      recent5: recent5.map(d => ({
        date: d.date,
        mainNet: d.mainNet / 1e8,
        superLargeNet: d.superLargeNet / 1e8,
        largeNet: d.largeNet / 1e8,
        mediumNet: d.mediumNet / 1e8,
        smallNet: d.smallNet / 1e8,
        close: d.close,
        changePct: d.changePct,
      })),
      today: {
        superLargeNet: today.superLargeNet / 1e8,
        largeNet: today.largeNet / 1e8,
        mediumNet: today.mediumNet / 1e8,
        smallNet: today.smallNet / 1e8,
        mainNet: today.mainNet / 1e8,
        mainPct: today.mainPct,
      },
    },
  };
}

function getCapitalFlowDesc(score) {
  if (score >= 7) return '资金面偏多，主力持续流入';
  if (score >= 5) return '资金面中性，主力动向不明';
  return '资金面偏空，主力持续流出';
}

function analyzeSignal(technical, capitalFlowResult, score, quote) {
  const items = technical.items;
  const chartData = technical.chartData;

  const trendItem = items.find(i => i.label === '均线趋势');
  const macdItem = items.find(i => i.label === 'MACD');
  const posItem = items.find(i => i.label === '价格位置');
  const volItem = items.find(i => i.label === '成交量');
  const kdjItem = items.find(i => i.label === 'KDJ');

  const isBullTrend = trendItem && trendItem.value === '多头排列';
  const isBearTrend = trendItem && trendItem.value === '空头排列';
  const macdGolden = macdItem && macdItem.value.includes('金叉');
  const macdAboveZero = macdItem && (macdItem.value.includes('金叉') || macdItem.value.includes('零轴上方'));
  const macdBelowZero = macdItem && (macdItem.value.includes('死叉') || macdItem.value.includes('零轴下方'));

  // === Lock 1: 趋势锁 ===
  let trendLock, trendLockDesc;
  if (isBullTrend && macdAboveZero) {
    trendLock = 'open';
    trendLockDesc = '均线多头排列 + MACD多头，趋势向上';
  } else if (isBearTrend && macdBelowZero) {
    trendLock = 'closed';
    trendLockDesc = '均线空头排列 + MACD空头，趋势向下';
  } else if (isBullTrend || macdGolden) {
    trendLock = 'half';
    trendLockDesc = '趋势有转好迹象，但还没完全确认';
  } else if (isBearTrend || macdBelowZero) {
    trendLock = 'closed';
    trendLockDesc = '趋势偏空，不宜做多';
  } else {
    trendLock = 'half';
    trendLockDesc = '趋势不明朗，均线纠缠';
  }

  // === Lock 2: 资金锁 ===
  let capitalLock, capitalLockDesc;
  if (capitalFlowResult && capitalFlowResult.chartData) {
    const today = capitalFlowResult.chartData.today;
    const recent5 = capitalFlowResult.chartData.recent5;
    const mainTodayInflow = today.mainNet > 0;
    const inflowDays = recent5.filter(d => d.mainNet > 0).length;
    const main5Net = recent5.reduce((sum, d) => sum + d.mainNet, 0);

    if (mainTodayInflow && inflowDays >= 3 && main5Net > 0) {
      capitalLock = 'open';
      capitalLockDesc = `今日主力流入，近5日${inflowDays}天流入，资金持续进场`;
    } else if (!mainTodayInflow && inflowDays <= 2 && main5Net < 0) {
      capitalLock = 'closed';
      capitalLockDesc = `今日主力流出，近5日仅${inflowDays}天流入，资金持续出逃`;
    } else if (mainTodayInflow || (main5Net > 0 && inflowDays >= 2)) {
      capitalLock = 'half';
      capitalLockDesc = '资金方向不完全一致，需继续观察';
    } else {
      capitalLock = 'closed';
      capitalLockDesc = '资金面偏空，主力在撤';
    }
  } else {
    capitalLock = 'half';
    capitalLockDesc = '无资金流向数据';
  }

  // === Lock 3: 量价锁 ===
  let volumeLock, volumeLockDesc;
  const volRatio = quote.volumeRatio;
  const kdjK = kdjItem ? parseFloat(kdjItem.value.match(/K:([\d.]+)/)?.[1] || '50') : 50;
  const isOverbought = kdjK > 80;
  const isOversold = kdjK < 20;
  const nearSupport = posItem && (posItem.value.includes('接近支撑') || posItem.value.includes('已突破'));
  const nearResistance = posItem && posItem.value.includes('接近压力');
  const brokeSupport = posItem && posItem.value.includes('跌破支撑');
  const volNormal = volRatio && volRatio > 0.5 && volRatio < 3;

  if (volNormal && !isOverbought && (nearSupport || isOversold)) {
    volumeLock = 'open';
    volumeLockDesc = '量能正常 + 未超买 + 价位在支撑附近，适合进场';
  } else if (isOverbought && nearResistance) {
    volumeLock = 'closed';
    volumeLockDesc = 'KDJ超买 + 接近压力位，追高风险大';
  } else if (brokeSupport) {
    volumeLock = 'closed';
    volumeLockDesc = '股价跌破支撑位，技术面破位';
  } else if (volNormal && !isOverbought) {
    volumeLock = 'half';
    volumeLockDesc = '量价条件一般，不是最佳进场点';
  } else {
    volumeLock = 'closed';
    volumeLockDesc = '量价配合不佳';
  }

  // === 波段位置 ===
  let bandPosition, bandDesc, bandIndex;
  if (isOversold && (nearSupport || isBullTrend === false)) {
    bandPosition = 'bottom';
    bandDesc = '波段底部区域，KDJ超卖，可能存在反弹机会';
    bandIndex = 0;
  } else if (isBullTrend && macdAboveZero && !isOverbought) {
    bandPosition = 'rising';
    bandDesc = '上升趋势中，趋势还在发展，可以持有';
    bandIndex = 1;
  } else if (isOverbought && (nearResistance || !isBullTrend)) {
    bandPosition = 'top';
    bandDesc = '波段顶部区域，KDJ超买，注意回调风险';
    bandIndex = 3;
  } else if (isBearTrend && macdBelowZero) {
    bandPosition = 'falling';
    bandDesc = '下降趋势中，不宜追多，等企稳再说';
    bandIndex = 4;
  } else {
    bandPosition = 'range';
    bandDesc = '震荡区间，方向不明，观望为主';
    bandIndex = 2;
  }

  // === 操作信号（无持仓时） ===
  const openCount = [trendLock, capitalLock, volumeLock].filter(l => l === 'open').length;
  const closedCount = [trendLock, capitalLock, volumeLock].filter(l => l === 'closed').length;

  let action, actionText, actionColor;
  if (openCount >= 2 && score >= 7) {
    action = 'open';
    actionText = '可以开仓';
    actionColor = 'green';
  } else if (closedCount >= 2 || score < 5) {
    action = 'avoid';
    actionText = '不宜介入';
    actionColor = 'red';
  } else {
    action = 'wait';
    actionText = '观望等待';
    actionColor = 'yellow';
  }

  return {
    locks: {
      trend: { status: trendLock, desc: trendLockDesc, name: '趋势锁', sub: 'MA均线+MACD' },
      capital: { status: capitalLock, desc: capitalLockDesc, name: '资金锁', sub: '主力资金流向' },
      volume: { status: volumeLock, desc: volumeLockDesc, name: '量价锁', sub: '量比+KDJ+位置' },
    },
    bandPosition: { status: bandPosition, desc: bandDesc, index: bandIndex },
    action: { type: action, text: actionText, color: actionColor },
    openCount,
    closedCount,
  };
}

function analyzeStock(data) {
  const { quote, klines, financial, industry, capitalFlow } = data;

  const fundamental = scoreFundamental(quote, financial);
  const technical = scoreTechnical(quote, klines);
  const capitalFlowResult = scoreCapitalFlow(capitalFlow, quote);
  const risk = analyzeRisk(quote, klines, technical.score);

  const totalScore = (fundamental.score * 0.40 + technical.score * 0.40 + capitalFlowResult.score * 0.20);
  const signal = analyzeSignal(technical, capitalFlowResult, totalScore, quote);
  let recommendation;
  if (totalScore >= 7) recommendation = { level: '值得关注', color: 'good', desc: '基本面、技术面和资金面配合较好，可考虑分批建仓，严格执行止损' };
  else if (totalScore >= 5) recommendation = { level: '中性观望', color: 'neutral', desc: '信号不明朗，建议继续观察，等待更明确的买入信号' };
  else recommendation = { level: '谨慎对待', color: 'bad', desc: '当前风险较高，不建议追入，耐心等待趋势好转' };

  return {
    stock: {
      code: quote.code,
      name: quote.name,
      price: quote.price,
      changePercent: quote.changePercent,
      change: quote.change,
      pe: quote.pe,
      pb: quote.pb,
      totalMarketCap: quote.totalMarketCap,
      industry: industry ? industry.industry : '未知',
      prevClose: quote.prevClose,
      high: quote.high,
      low: quote.low,
      open: quote.open,
      volumeRatio: quote.volumeRatio,
      turnoverRate: quote.turnoverRate,
    },
    fundamental,
    technical,
    capitalFlow: capitalFlowResult,
    risk,
    score: totalScore,
    recommendation,
    signal,
  };
}

module.exports = { analyzeStock };
