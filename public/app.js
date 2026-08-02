// 前端逻辑 - 搜索 / 渲染报告 / K线图 / 持仓分析

// 注册 Service Worker（PWA 离线支持）
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js');
}

const searchInput = document.getElementById('searchInput');
const searchResults = document.getElementById('searchResults');
const loading = document.getElementById('loading');
const errorDiv = document.getElementById('error');
const reportDiv = document.getElementById('report');

let currentData = null;
let searchTimer = null;

// === 页面初始化 ===
loadRecommendations();

searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  const q = searchInput.value.trim();
  if (!q || q.length < 1) {
    searchResults.classList.remove('active');
    return;
  }
  searchTimer = setTimeout(() => doSearch(q), 300);
});

searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    clearTimeout(searchTimer);
    const q = searchInput.value.trim();
    if (q) doSearch(q);
  }
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.search-box')) {
    searchResults.classList.remove('active');
  }
});

document.getElementById('posCalcBtn').addEventListener('click', calcPosition);
document.getElementById('posClearBtn').addEventListener('click', clearPosition);

async function doSearch(q) {
  try {
    const resp = await fetch('/api/search?q=' + encodeURIComponent(q));
    const data = await resp.json();
    if (data.error) { searchResults.classList.remove('active'); return; }
    const results = data.results || [];
    if (results.length === 0) {
      searchResults.innerHTML = '<div class="search-item"><span>未找到匹配的股票</span></div>';
      searchResults.classList.add('active');
      return;
    }
    searchResults.innerHTML = results.map(r => `
      <div class="search-item" data-code="${r.code}" data-market="${r.market}" data-name="${r.name}">
        <div>
          <span class="si-name">${r.name}</span>
          <span class="si-code">${r.code}</span>
        </div>
        <span class="si-market">${r.market}</span>
      </div>
    `).join('');
    searchResults.classList.add('active');
    searchResults.querySelectorAll('.search-item').forEach(item => {
      item.addEventListener('click', () => {
        const code = item.dataset.code;
        const market = item.dataset.market;
        const name = item.dataset.name;
        searchInput.value = `${name} (${code})`;
        searchResults.classList.remove('active');
        analyze(code, market);
      });
    });
  } catch (e) {
    searchResults.classList.remove('active');
  }
}

async function analyze(code, market) {
  loading.style.display = 'block';
  errorDiv.style.display = 'none';
  reportDiv.style.display = 'none';
  document.getElementById('positionResult').classList.remove('active');
  try {
    const resp = await fetch('/api/analyze?code=' + code + '&market=' + market);
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    currentData = data;
    renderReport(data);
    loading.style.display = 'none';
    reportDiv.style.display = 'block';
  } catch (e) {
    loading.style.display = 'none';
    errorDiv.textContent = '分析失败: ' + e.message;
    errorDiv.style.display = 'block';
  }
}

function fmtMarketCap(v) {
  if (!v) return '--';
  if (v >= 1e12) return (v / 1e12).toFixed(2) + '万亿';
  if (v >= 1e8) return (v / 1e8).toFixed(2) + '亿';
  if (v >= 1e4) return (v / 1e4).toFixed(2) + '万';
  return v.toString();
}

function fmtNum(v, suffix = '') {
  if (v === null || v === undefined || isNaN(v)) return '--';
  return v.toFixed(2) + suffix;
}

function fmtMoney(v) {
  const abs = Math.abs(v);
  if (abs >= 1e8) return (v / 1e8).toFixed(2) + '亿';
  if (abs >= 1e4) return (v / 1e4).toFixed(2) + '万';
  return v.toFixed(2);
}

function statusText(s) {
  if (s >= 7) return 'good';
  if (s >= 5) return 'neutral';
  return 'bad';
}

function renderReport(data) {
  const { stock, fundamental, technical, capitalFlow, risk, score, recommendation } = data;

  document.getElementById('stockName').textContent = stock.name;
  document.getElementById('stockCode').textContent = stock.code;
  document.getElementById('stockIndustry').textContent = stock.industry || '未知行业';

  const isUp = stock.changePercent >= 0;
  document.getElementById('stockPrice').textContent = fmtNum(stock.price);
  document.getElementById('stockPrice').style.color = isUp ? '#e24b4a' : '#639922';
  const changeEl = document.getElementById('stockChange');
  changeEl.textContent = `${isUp ? '+' : ''}${fmtNum(stock.change)} (${isUp ? '+' : ''}${fmtNum(stock.changePercent, '%')})`;
  changeEl.className = 'change ' + (isUp ? 'up' : 'down');

  const scoreEl = document.getElementById('scoreCircle');
  document.getElementById('scoreValue').textContent = score.toFixed(1);
  scoreEl.className = 'score-circle ' + statusText(score);

  const recLevel = document.getElementById('recLevel');
  recLevel.textContent = recommendation.level;
  recLevel.className = 'rec-level ' + recommendation.color;
  document.getElementById('recDesc').textContent = recommendation.desc;

  document.getElementById('metricPE').textContent = fmtNum(stock.pe);
  document.getElementById('metricPB').textContent = fmtNum(stock.pb);
  document.getElementById('metricCap').textContent = fmtMarketCap(stock.totalMarketCap);
  document.getElementById('metricVR').textContent = fmtNum(stock.volumeRatio);

  renderItems('fundItems', fundamental.items);
  document.getElementById('fundScore').textContent = fundamental.score.toFixed(1);
  document.getElementById('fundDesc').textContent = fundamental.desc;

  renderItems('techItems', technical.items);
  document.getElementById('techScore').textContent = technical.score.toFixed(1);
  document.getElementById('techDesc').textContent = technical.desc;

  if (capitalFlow) {
    renderItems('cfItems', capitalFlow.items);
    document.getElementById('cfScore').textContent = capitalFlow.score.toFixed(1);
    document.getElementById('cfDesc').textContent = capitalFlow.desc;
  }

  document.getElementById('riskPosition').textContent = risk.position || '--';
  document.getElementById('riskStopLoss').textContent = risk.stopLoss ? '¥' + risk.stopLoss : '--';
  document.getElementById('riskTP1').textContent = risk.takeProfit1 ? '¥' + risk.takeProfit1 : '--';
  document.getElementById('riskTP2').textContent = risk.takeProfit2 ? '¥' + risk.takeProfit2 : '--';
  document.getElementById('riskRR').textContent = risk.riskReward ? risk.riskReward + ' : 1' : '--';
  document.getElementById('riskDesc').textContent = risk.desc || '';

  // 自动显示买入建议
  showBuyAdvice(score, stock, risk, capitalFlow, fundamental, technical);

  // 显示三把锁信号面板
  if (data.signal) {
    renderSignal(data.signal, score, stock);
  }

  setTimeout(() => {
    drawKLineChart(technical.chartData, stock.price);
    if (capitalFlow && capitalFlow.chartData) {
      drawCapitalFlowChart(capitalFlow.chartData);
    }
  }, 50);
}

// === 三把锁信号面板 ===
function renderSignal(signal, score, stock, pnlPct) {
  const { locks, bandPosition, action, openCount, closedCount } = signal;

  // 操作信号：如果有持仓盈亏，更新为持仓操作信号
  let actionType = action.type;
  let actionText = action.text;
  let actionColor = action.color;
  let actionDesc = '';

  if (pnlPct !== null && pnlPct !== undefined) {
    const hasProfit = pnlPct > 5;
    const bigProfit = pnlPct > 20;
    const smallLoss = pnlPct >= -5 && pnlPct <= 5;
    const mediumLoss = pnlPct < -5 && pnlPct >= -10;
    const bigLoss = pnlPct < -10;

    if (openCount >= 2 && score >= 7 && (smallLoss || mediumLoss)) {
      actionType = 'add'; actionText = '可以加仓'; actionColor = 'green';
      actionDesc = '三把锁大多开启 + 股票质地好 + 持仓有亏损，适合补仓拉低成本';
    } else if (openCount >= 2 && score >= 7 && hasProfit && !bigProfit) {
      actionType = 'hold'; actionText = '持有等涨'; actionColor = 'green';
      actionDesc = '趋势和资金都配合，继续拿着等止盈';
    } else if (bigProfit && (closedCount >= 1 || score < 7)) {
      actionType = 'reduce'; actionText = '减仓锁利'; actionColor = 'yellow';
      actionDesc = '已赚较多但信号开始转弱，先卖一半把利润拿到手';
    } else if (bigProfit && score >= 7) {
      actionType = 'hold'; actionText = '持有'; actionColor = 'green';
      actionDesc = '赚了很多但趋势仍然向好，可以继续持有';
    } else if (closedCount >= 2 || (score < 5 && hasProfit)) {
      actionType = 'reduce'; actionText = '建议减仓'; actionColor = 'yellow';
      actionDesc = '多把锁关闭或评分低，风险增加，趁还有利润先减仓';
    } else if (bigLoss || (score < 5 && mediumLoss)) {
      actionType = 'clear'; actionText = '建议清仓'; actionColor = 'red';
      actionDesc = '亏损较大且股票偏弱，止损离场比硬扛好';
    } else if (closedCount >= 2 && smallLoss) {
      actionType = 'clear'; actionText = '建议止损'; actionColor = 'red';
      actionDesc = '三把锁大多关闭，趋势转坏，趁亏损不大先出来';
    } else {
      actionType = 'wait'; actionText = '持有观望'; actionColor = 'yellow';
      actionDesc = '信号不明朗，先拿着不动，等方向明确了再说';
    }
  } else {
    // 无持仓时的描述
    if (actionType === 'open') {
      actionDesc = `${openCount}把锁已开，条件满足，可以考虑买入`;
    } else if (actionType === 'avoid') {
      actionDesc = `${closedCount}把锁关闭，条件不满足，现在别买`;
    } else {
      actionDesc = '锁还没全开，再等等看';
    }
  }

  // 渲染Banner
  const banner = document.getElementById('spBanner');
  banner.className = 'sp-banner ' + actionColor;

  const iconMap = { green: '\u2191', yellow: '\u25CF', red: '\u2193' };
  document.getElementById('spbIcon').textContent = iconMap[actionColor] || '?';
  document.getElementById('spbAction').textContent = actionText;
  document.getElementById('spbDesc').textContent = actionDesc;

  // Banner右侧小锁标志
  const locksBadge = document.getElementById('spbLocks');
  const lockIcons = { open: '\u2713', half: '?', closed: '\u2717' };
  locksBadge.innerHTML = ['trend', 'capital', 'volume'].map(k => {
    const lk = locks[k];
    return `<div class="spb-lock-badge ${lk.status}" title="${lk.name}: ${lk.desc}">${lockIcons[lk.status]}</div>`;
  }).join('');

  // 渲染三把锁卡片
  ['trend', 'capital', 'volume'].forEach(key => {
    const lk = locks[key];
    const el = document.getElementById('lock' + key.charAt(0).toUpperCase() + key.slice(1));
    el.className = 'sp-lock ' + lk.status;
    el.querySelector('.spl-icon').textContent = lockIcons[lk.status];
    el.querySelector('.spl-desc').textContent = lk.desc;
  });

  // 渲染波段位置
  const bandStops = document.querySelectorAll('.spb-stop');
  bandStops.forEach(stop => stop.classList.remove('active'));
  const activeStop = document.querySelector(`.spb-stop[data-pos="${bandPosition.status}"]`);
  if (activeStop) activeStop.classList.add('active');
  document.getElementById('spbBandDesc').textContent = bandPosition.desc;
}

function renderItems(containerId, items) {
  const container = document.getElementById(containerId);
  container.innerHTML = items.map(item => `
    <div class="analysis-item ${item.status}">
      <div class="ai-dot ${item.status}"></div>
      <div class="ai-content">
        <div class="ai-row">
          <span class="ai-label">${item.label}</span>
          ${item.label2 ? `<span class="ai-label2">${item.label2}</span>` : ''}
        </div>
        ${item.value ? `<div class="ai-value-line">${item.value}</div>` : ''}
        <div class="ai-desc">${item.desc}</div>
      </div>
      <span class="ai-score ${item.status}">${item.score.toFixed(1)}</span>
    </div>
  `).join('');
}

// === 持仓分析 ===
function calcPosition() {
  if (!currentData) return;
  const volume = parseFloat(document.getElementById('posVolume').value);
  const cost = parseFloat(document.getElementById('posCost').value);
  if (!volume || volume <= 0 || !cost || cost <= 0) {
    alert('请输入有效的持仓数量和成本价');
    return;
  }

  const { stock, score, risk, fundamental, technical, capitalFlow } = currentData;
  const currentPrice = stock.price;
  const prevClose = stock.prevClose || (currentPrice - stock.change);

  const positionValue = volume * currentPrice;
  const costValue = volume * cost;
  const totalPnL = positionValue - costValue;
  const totalPnLPct = (totalPnL / costValue) * 100;
  const dailyPnL = volume * (currentPrice - prevClose);
  const dailyPnLPct = ((currentPrice - prevClose) / prevClose) * 100;

  const isProfit = totalPnL >= 0;
  const isDailyProfit = dailyPnL >= 0;

  const summary = document.getElementById('posSummary');
  summary.innerHTML = `
    <div class="pos-card">
      <span class="pos-label">持仓市值</span>
      <span class="pos-value">¥${fmtMoney(positionValue)}</span>
    </div>
    <div class="pos-card">
      <span class="pos-label">持仓盈亏</span>
      <span class="pos-value ${isProfit ? 'profit' : 'loss'}">${isProfit ? '+' : ''}¥${fmtMoney(totalPnL)}</span>
    </div>
    <div class="pos-card">
      <span class="pos-label">盈亏比例</span>
      <span class="pos-value ${isProfit ? 'profit' : 'loss'}">${isProfit ? '+' : ''}${totalPnLPct.toFixed(2)}%</span>
    </div>
    <div class="pos-card">
      <span class="pos-label">当日盈亏</span>
      <span class="pos-value ${isDailyProfit ? 'profit' : 'loss'}">${isDailyProfit ? '+' : ''}¥${fmtMoney(dailyPnL)}</span>
    </div>
    <div class="pos-card">
      <span class="pos-label">当日盈亏%</span>
      <span class="pos-value ${isDailyProfit ? 'profit' : 'loss'}">${isDailyProfit ? '+' : ''}${dailyPnLPct.toFixed(2)}%</span>
    </div>
  `;

  const advice = generatePositionAdvice(score, totalPnLPct, risk, stock, fundamental, technical, capitalFlow, dailyPnLPct);
  const adviceEl = document.getElementById('posAdvice');
  adviceEl.className = 'advice-plain ' + advice.cls;
  adviceEl.innerHTML = advice.html;

  // 更新信号面板为持仓操作模式
  if (currentData.signal) {
    renderSignal(currentData.signal, score, stock, totalPnLPct);
  }

  document.getElementById('positionResult').classList.add('active');
}

function clearPosition() {
  document.getElementById('posVolume').value = '';
  document.getElementById('posCost').value = '';
  document.getElementById('positionResult').classList.remove('active');
  // 恢复信号面板为无持仓状态
  if (currentData && currentData.signal) {
    renderSignal(currentData.signal, currentData.score, currentData.stock);
  }
}

// === 自动显示的买入建议（Q1+Q2）===
function showBuyAdvice(score, stock, risk, capitalFlow, fundamental, technical) {
  const changePct = stock.changePercent || 0;
  const price = stock.price;
  const stopLoss = parseFloat(risk.stopLoss) || 0;
  const tp1 = parseFloat(risk.takeProfit1) || 0;
  const tp2 = parseFloat(risk.takeProfit2) || 0;

  // --- Q1: 现在这个价格能买吗？ ---
  let buyVerdict, buyClass, buyDetail;
  if (score >= 7) {
    buyVerdict = '可以买';
    buyClass = 'buy';
    let parts = [`这只股各方面都不错（综合${score.toFixed(1)}分）`];
    if (fundamental && fundamental.score >= 7) parts.push(`公司基本面好（${fundamental.score.toFixed(1)}分）`);
    if (technical && technical.score >= 7) parts.push(`技术走势也向上（${technical.score.toFixed(1)}分）`);
    if (capitalFlow && capitalFlow.score >= 7) parts.push(`主力资金也在买（${capitalFlow.score.toFixed(1)}分）`);
    buyDetail = parts.join('，') + '。现在买进去赢面比较大。';
  } else if (score >= 5) {
    buyVerdict = '再等等';
    buyClass = 'wait';
    buyDetail = `这只股表现一般（综合${score.toFixed(1)}分），好和坏的因素差不多各一半。`;
    if (fundamental && fundamental.score < 5) buyDetail += `公司基本面偏弱（${fundamental.score.toFixed(1)}分），`;
    if (technical && technical.score < 5) buyDetail += `技术走势不太明朗（${technical.score.toFixed(1)}分），`;
    if (capitalFlow && capitalFlow.score < 5) buyDetail += `主力资金在流出（${capitalFlow.score.toFixed(1)}分），`;
    buyDetail += '现在买进去有赌的成分。建议等它走势更清晰了再动手。';
  } else {
    buyVerdict = '别买';
    buyClass = 'dont';
    buyDetail = `这只股目前风险偏高（综合${score.toFixed(1)}分），多个指标都不太好。`;
    if (fundamental && fundamental.score < 5) buyDetail += `公司赚钱能力不行（基本面${fundamental.score.toFixed(1)}分），`;
    if (technical && technical.score < 5) buyDetail += `股价走势在往下走（技术面${technical.score.toFixed(1)}分），`;
    if (capitalFlow && capitalFlow.score < 5) buyDetail += `大资金也在跑（资金面${capitalFlow.score.toFixed(1)}分），`;
    buyDetail += '现在买进去大概率要亏钱，别跟钱过不去。';
  }

  // --- Q2: 今天适合买进吗？ ---
  let todayVerdict, todayDetail;
  const isBigUp = changePct > 3;
  const isBigDown = changePct < -3;
  const cfToday = capitalFlow && capitalFlow.chartData && capitalFlow.chartData.today;
  const mainTodayInflow = cfToday ? cfToday.mainNet > 0 : null;

  if (buyClass === 'dont') {
    todayVerdict = '不建议';
    todayDetail = `这只股本身就不太好，不管今天涨跌都不建议买。`;
  } else if (isBigUp) {
    todayVerdict = '今天别追';
    todayDetail = `今天已经涨了${changePct.toFixed(1)}%，涨太多了。追高容易被套——就是买在高点然后跌下来亏钱。等它回调一点（比如跌个1-2%）再买更安全。`;
  } else if (isBigDown) {
    todayVerdict = '等企稳再买';
    todayDetail = `今天跌了${Math.abs(changePct).toFixed(1)}%，跌得比较猛。这种时候别急着抄底，因为不知道还会不会继续跌。等它止跌了（比如连续2天不再创新低）再买。`;
  } else if (buyClass === 'buy') {
    if (mainTodayInflow === true) {
      todayVerdict = '今天可以买';
      todayDetail = `今天涨跌幅不大（${changePct.toFixed(1)}%），主力资金也在流入，可以考虑买入。买的时候别一次全买，先买一半，剩下的等明天看看再说。`;
    } else if (mainTodayInflow === false) {
      todayVerdict = '可以买，但少买点';
      todayDetail = `今天涨跌幅不大（${changePct.toFixed(1)}%），但主力资金今天在流出。可以先买一小部分（比如计划买的1/3），等主力重新流入再加仓。`;
    } else {
      todayVerdict = '今天可以买';
      todayDetail = `今天涨跌幅${changePct.toFixed(1)}%，量价正常，可以考虑买入。`;
    }
  } else {
    if (mainTodayInflow === true) {
      todayVerdict = '可以关注';
      todayDetail = `今天涨跌幅${changePct.toFixed(1)}%，但主力资金在流入。虽然整体评分一般，但主力在买是个好信号。可以先加自选观察，等评分上来了再买。`;
    } else {
      todayVerdict = '继续等';
      todayDetail = `今天涨跌幅${changePct.toFixed(1)}%，${mainTodayInflow === false ? '主力资金也在流出' : '没什么特别信号'}。继续观望，别急着动手。`;
    }
  }

  const buyAdviceEl = document.getElementById('buyAdvice');
  buyAdviceEl.className = 'advice-plain ' + buyClass;
  buyAdviceEl.style.display = 'block';
  buyAdviceEl.innerHTML = `
    <div class="ap-headline">
      <span class="badge ${buyClass}">${buyVerdict}</span>
      <span>综合评分 ${score.toFixed(1)} / 10</span>
    </div>
    <div class="ap-qa">
      <div class="ap-q">这个价格能买吗？</div>
      <div class="ap-a">${buyDetail}</div>
    </div>
    <div class="ap-qa">
      <div class="ap-q">今天适合买进吗？</div>
      <div class="ap-a"><span class="em-bold">${todayVerdict}。</span> ${todayDetail}</div>
    </div>
    <div class="ap-qa" style="background:#f8f7f3;">
      <div class="ap-q">如果买了，关键价格记一下</div>
      <div class="ap-a">
        现价：<span class="em-bold">¥${price.toFixed(2)}</span> ｜
        止损价：<span class="em-red">¥${stopLoss.toFixed(2)}</span>（跌到这个价必须卖，别犹豫） ｜
        目标价1：<span class="em-green">¥${tp1.toFixed(2)}</span>（涨到这可以卖一半） ｜
        目标价2：<span class="em-green">¥${tp2.toFixed(2)}</span>（涨到这再卖一半）
      </div>
    </div>
    <div class="ap-qa" style="background:#fffbe6;border:1px solid #f0e0a0;">
      <div class="ap-q">💡 已经持仓了？</div>
      <div class="ap-a">在下方输入你的持仓数量和成本价，我帮你算具体怎么操作才能赚钱。</div>
    </div>
  `;
}

// === 持仓建议（Q3+关键价格）===
function generatePositionAdvice(score, pnlPct, risk, stock, fundamental, technical, capitalFlow, dailyPct) {
  const price = stock.price;
  const stopLoss = parseFloat(risk.stopLoss) || 0;
  const tp1 = parseFloat(risk.takeProfit1) || 0;
  const tp2 = parseFloat(risk.takeProfit2) || 0;

  let posVerdict, posDetail;
  let cls = 'wait';

  if (pnlPct > 20) {
    if (score >= 7) {
      posVerdict = '赚大了，卖一半锁利润';
      posDetail = `你已经赚了${pnlPct.toFixed(1)}%，股票本身也不错。建议卖掉一半把赚的钱拿到手，剩下的继续拿着等涨。如果后面跌到${tp1.toFixed(2)}附近就再卖一些。`;
      cls = 'buy';
    } else {
      posVerdict = '赶紧卖一半落袋为安';
      posDetail = `你已经赚了${pnlPct.toFixed(1)}%，但股票评分只有${score.toFixed(1)}分，随时可能跌回去。赚了的钱不卖就只是数字，建议至少卖掉一半。`;
      cls = 'sell';
    }
  } else if (pnlPct > 5) {
    if (score >= 7) {
      posVerdict = '继续拿着等涨';
      posDetail = `你赚了${pnlPct.toFixed(1)}%，股票也不错，别急着卖。等涨到${tp1.toFixed(2)}（+8%）卖一半，涨到${tp2.toFixed(2)}（+15%）再卖一半。这样既锁了利润，又留了后手。`;
      cls = 'buy';
    } else {
      posVerdict = '考虑先卖一半';
      posDetail = `你赚了${pnlPct.toFixed(1)}%，但股票评分一般（${score.toFixed(1)}分），随时可能跌回去。建议先卖一半锁定利润，剩下的如果跌破${stopLoss.toFixed(2)}就卖掉。`;
      cls = 'sell';
    }
  } else if (pnlPct >= -5 && pnlPct <= 5) {
    if (score >= 7) {
      posVerdict = '拿着，想加仓就少加一点';
      posDetail = `你现在基本不赚不亏，股票评分不错（${score.toFixed(1)}分）。可以继续拿着，如果想加仓就小量加（先加1/3），别一次买太多。记住跌到${stopLoss.toFixed(2)}必须卖。`;
      cls = 'buy';
    } else if (score >= 5) {
      posVerdict = '先拿着别动';
      posDetail = `你现在基本不赚不亏，股票表现一般（${score.toFixed(1)}分）。先拿着观望，但如果跌破${stopLoss.toFixed(2)}（止损价）一定要卖，别扛着不认错。`;
      cls = 'wait';
    } else {
      posVerdict = '趁没亏多少先出来';
      posDetail = `你现在基本不赚不亏，但股票评分只有${score.toFixed(1)}分，后面跌的概率比涨大。趁现在没亏多少先出来，比等着亏好。钱出来后可以等更好的股票。`;
      cls = 'sell';
    }
  } else if (pnlPct >= -10) {
    if (score >= 7) {
      posVerdict = '可以补仓拉低成本';
      posDetail = `你亏了${Math.abs(pnlPct).toFixed(1)}%，但股票本身不错（${score.toFixed(1)}分）。如果手里有闲钱，可以买一点拉低平均成本——成本降下来了，回本就更容易。但先只买1/3，别一次梭哈。跌破${stopLoss.toFixed(2)}还是要止损。`;
      cls = 'buy';
    } else if (score >= 5) {
      posVerdict = '拿着，但做好止损准备';
      posDetail = `你亏了${Math.abs(pnlPct).toFixed(1)}%，股票一般（${score.toFixed(1)}分）。先拿着，但如果跌到${stopLoss.toFixed(2)}一定要卖。很多人就是舍不得止损，结果小亏变大亏。`;
      cls = 'wait';
    } else {
      posVerdict = '建议止损';
      posDetail = `你亏了${Math.abs(pnlPct).toFixed(1)}%，股票评分也低（${score.toFixed(1)}分），两个都不好。趁亏损还在-10%以内，卖掉比硬扛好。等它跌到-20%你再卖就更心疼了。`;
      cls = 'sell';
    }
  } else {
    posVerdict = '建议止损离场';
    posDetail = `你已经亏了${Math.abs(pnlPct).toFixed(1)}%，超过止损线了。我知道亏了不想卖，但继续拿着很可能亏更多。投资最重要的就是学会认错——亏了就跑，留着本金等下次好机会。止损价${stopLoss.toFixed(2)}。`;
    cls = 'sell';
  }

  const html = `
    <div class="ap-headline">
      <span class="badge ${cls}">${posVerdict}</span>
      <span>持仓盈亏 ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%</span>
    </div>
    <div class="ap-qa">
      <div class="ap-q">你的持仓应该怎么办？</div>
      <div class="ap-a">${posDetail}</div>
    </div>
    <div class="ap-qa" style="background:#f8f7f3;">
      <div class="ap-q">📌 记住这几个价格</div>
      <div class="ap-a">
        现价：<span class="em-bold">¥${price.toFixed(2)}</span> ｜
        止损价：<span class="em-red">¥${stopLoss.toFixed(2)}</span>（跌到这必须卖） ｜
        目标价1：<span class="em-green">¥${tp1.toFixed(2)}</span>（涨到这卖一半） ｜
        目标价2：<span class="em-green">¥${tp2.toFixed(2)}</span>（涨到这再卖一半）
      </div>
    </div>
  `;

  return { cls, html };
}

// === K线图 ===
function drawKLineChart(chartData, currentPrice) {
  if (!chartData) return;
  const canvas = document.getElementById('klineChart');
  const ctx = canvas.getContext('2d');
  const klines = chartData.klines;
  if (!klines || klines.length === 0) return;

  const dpr = window.devicePixelRatio || 1;
  const containerW = canvas.parentElement.clientWidth - 48;
  const cssW = Math.max(400, containerW);
  const cssH = 360;
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const padLeft = 10, padRight = 62, padTop = 28, padBottom = 28;
  const chartW = cssW - padLeft - padRight;
  const chartH = cssH - padTop - padBottom;
  const volH = 50;
  const priceH = chartH - volH - 10;

  ctx.clearRect(0, 0, cssW, cssH);

  let allHigh = -Infinity, allLow = Infinity;
  klines.forEach(k => { if (k.high > allHigh) allHigh = k.high; if (k.low < allLow) allLow = k.low; });
  const ma5Data = chartData.ma.ma5.slice(-klines.length);
  const ma10Data = chartData.ma.ma10.slice(-klines.length);
  const ma20Data = chartData.ma.ma20.slice(-klines.length);
  const ma60Data = chartData.ma.ma60.slice(-klines.length);
  [ma5Data, ma10Data, ma20Data, ma60Data].forEach(arr => {
    arr.forEach(v => { if (v) { if (v > allHigh) allHigh = v; if (v < allLow) allLow = v; } });
  });
  const range = allHigh - allLow || 1;
  allHigh += range * 0.06;
  allLow -= range * 0.06;

  const xStep = chartW / klines.length;
  const candleW = Math.max(3, xStep * 0.65);
  const yScale = priceH / (allHigh - allLow);
  const yPrice = (p) => padTop + (allHigh - p) * yScale;

  const volMax = Math.max(...klines.map(k => k.volume));
  const volBaseY = padTop + priceH + 10;
  const yVol = (v) => volBaseY + (1 - v / volMax) * volH;

  // 网格线
  ctx.strokeStyle = '#ebe9e2';
  ctx.lineWidth = 0.5;
  ctx.font = '11px sans-serif';
  ctx.fillStyle = '#999590';
  for (let i = 0; i <= 4; i++) {
    const y = padTop + (priceH * i / 4);
    ctx.beginPath(); ctx.moveTo(padLeft, y); ctx.lineTo(padLeft + chartW, y); ctx.stroke();
    const priceLabel = allHigh - (allHigh - allLow) * i / 4;
    ctx.textAlign = 'left';
    ctx.fillText(priceLabel.toFixed(2), padLeft + chartW + 6, y + 4);
  }

  // 成交量底线
  ctx.strokeStyle = '#ebe9e2';
  ctx.beginPath();
  ctx.moveTo(padLeft, volBaseY + volH);
  ctx.lineTo(padLeft + chartW, volBaseY + volH);
  ctx.stroke();

  // K线
  klines.forEach((k, i) => {
    const x = padLeft + i * xStep + xStep / 2;
    const isUp = k.close >= k.open;
    const color = isUp ? '#e24b4a' : '#639922';

    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, yPrice(k.high));
    ctx.lineTo(x, yPrice(k.low));
    ctx.stroke();

    ctx.fillStyle = color;
    const bodyTop = yPrice(Math.max(k.open, k.close));
    const bodyBot = yPrice(Math.min(k.open, k.close));
    const bodyH = Math.max(1, bodyBot - bodyTop);
    ctx.fillRect(x - candleW / 2, bodyTop, candleW, bodyH);

    const volY = yVol(k.volume);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(x - candleW / 2, volY, candleW, volBaseY + volH - volY);
    ctx.globalAlpha = 1;
  });

  // 均线
  function drawMA(arr, color, label) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    let started = false;
    arr.forEach((v, i) => {
      if (v === null || v === undefined) return;
      const x = padLeft + i * xStep + xStep / 2;
      const y = yPrice(v);
      if (!started) { ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
  drawMA(ma5Data, '#e8a317', 'MA5');
  drawMA(ma10Data, '#185fa5', 'MA10');
  drawMA(ma20Data, '#c43d3d', 'MA20');
  drawMA(ma60Data, '#7f77dd', 'MA60');

  // 图例
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  let legendX = padLeft + 4;
  const legends = [
    { color: '#e8a317', text: 'MA5' },
    { color: '#185fa5', text: 'MA10' },
    { color: '#c43d3d', text: 'MA20' },
    { color: '#7f77dd', text: 'MA60' },
  ];
  legends.forEach(l => {
    ctx.fillStyle = l.color;
    ctx.fillRect(legendX, padTop - 14, 10, 3);
    ctx.fillStyle = '#666460';
    ctx.fillText(l.text, legendX + 14, padTop - 8);
    legendX += 14 + l.text.length * 7 + 10;
  });

  // 支撑/压力位
  const sr = chartData.supportResistance;
  if (sr) {
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 3]);
    ctx.strokeStyle = '#0f6e56';
    ctx.beginPath(); ctx.moveTo(padLeft, yPrice(sr.support)); ctx.lineTo(padLeft + chartW, yPrice(sr.support)); ctx.stroke();
    ctx.fillStyle = '#0f6e56'; ctx.font = '10px sans-serif';
    ctx.fillText('支撑 ' + sr.support.toFixed(2), padLeft + chartW + 6, yPrice(sr.support) + 4);

    ctx.strokeStyle = '#a32d2d';
    ctx.beginPath(); ctx.moveTo(padLeft, yPrice(sr.resistance)); ctx.lineTo(padLeft + chartW, yPrice(sr.resistance)); ctx.stroke();
    ctx.fillStyle = '#a32d2d';
    ctx.fillText('压力 ' + sr.resistance.toFixed(2), padLeft + chartW + 6, yPrice(sr.resistance) + 4);
    ctx.setLineDash([]);
  }

  // 日期标签
  if (klines.length > 0) {
    ctx.fillStyle = '#999590';
    ctx.font = '10px sans-serif';
    ctx.textAlign = 'center';
    const lastK = klines[klines.length - 1];
    ctx.fillText(lastK.date.slice(5), padLeft + (klines.length - 1) * xStep + xStep / 2, cssH - 10);
    if (klines.length > 30) {
      const midK = klines[Math.floor(klines.length / 2)];
      ctx.fillText(midK.date.slice(5), padLeft + Math.floor(klines.length / 2) * xStep + xStep / 2, cssH - 10);
    }
    ctx.fillText(klines[0].date.slice(5), padLeft + xStep / 2, cssH - 10);
  }

  // 成交量标签
  ctx.fillStyle = '#999590';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('成交量', padLeft + 4, volBaseY + 10);
}

// === 资金流向图 ===
function drawCapitalFlowChart(chartData) {
  const canvas = document.getElementById('capitalFlowChart');
  if (!canvas || !chartData || !chartData.recent5) return;
  const ctx = canvas.getContext('2d');
  const data = chartData.recent5;

  const dpr = window.devicePixelRatio || 1;
  const containerW = canvas.parentElement.clientWidth - 48;
  const cssW = Math.max(400, containerW);
  const cssH = 220;
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  canvas.style.width = cssW + 'px';
  canvas.style.height = cssH + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.clearRect(0, 0, cssW, cssH);

  const padLeft = 56, padRight = 20, padTop = 28, padBottom = 36;
  const chartW = cssW - padLeft - padRight;
  const chartH = cssH - padTop - padBottom;

  const allValues = data.flatMap(d => [d.mainNet, d.superLargeNet, d.largeNet, d.mediumNet, d.smallNet]);
  const maxAbs = Math.max(...allValues.map(Math.abs), 0.01);
  const yScale = (chartH / 2) / maxAbs * 0.85;
  const zeroY = padTop + chartH / 2;

  const barGroupW = chartW / data.length;
  const barW = Math.max(6, Math.min(16, barGroupW * 0.13));
  const barGap = 2;

  // 零线
  ctx.strokeStyle = '#c8c6c0';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(padLeft, zeroY);
  ctx.lineTo(padLeft + chartW, zeroY);
  ctx.stroke();

  // Y轴标签
  ctx.font = '10px sans-serif';
  ctx.fillStyle = '#999590';
  ctx.textAlign = 'right';
  ctx.fillText('+' + maxAbs.toFixed(1) + '亿', padLeft - 6, padTop + 4);
  ctx.fillText('0', padLeft - 6, zeroY + 4);
  ctx.fillText('-' + maxAbs.toFixed(1) + '亿', padLeft - 6, padTop + chartH);

  const keys = ['superLargeNet', 'largeNet', 'mediumNet', 'smallNet'];
  const inflowColors = ['#e24b4a', '#f0928e', '#c4c2bc', '#d8d6d0'];
  const outflowColor = '#639922';

  // 柱子
  data.forEach((d, i) => {
    const groupX = padLeft + i * barGroupW + barGroupW / 2;
    keys.forEach((key, j) => {
      const val = d[key];
      const barX = groupX - barW * 2 + j * (barW + barGap);
      if (val >= 0) {
        ctx.fillStyle = inflowColors[j];
        const barH = val * yScale;
        ctx.fillRect(barX, zeroY - barH, barW, Math.max(0.5, barH));
      } else {
        ctx.fillStyle = outflowColor;
        const barH = Math.abs(val) * yScale;
        ctx.fillRect(barX, zeroY, barW, Math.max(0.5, barH));
      }
    });

    // 主力净额标注
    const mainVal = d.mainNet;
    const mainColor = mainVal >= 0 ? '#e24b4a' : '#639922';
    ctx.fillStyle = mainColor;
    ctx.font = 'bold 10px sans-serif';
    ctx.textAlign = 'center';
    const labelY = mainVal >= 0 ? zeroY - mainVal * yScale - 6 : zeroY + Math.abs(mainVal) * yScale + 12;
    ctx.fillText((mainVal >= 0 ? '+' : '') + mainVal.toFixed(2), groupX, labelY);

    // 日期
    ctx.fillStyle = '#999590';
    ctx.font = '10px sans-serif';
    ctx.fillText(d.date.slice(5), groupX, cssH - 18);

    // 涨跌幅
    const pctColor = d.changePct >= 0 ? '#e24b4a' : '#639922';
    ctx.fillStyle = pctColor;
    ctx.font = '10px sans-serif';
    ctx.fillText((d.changePct >= 0 ? '+' : '') + d.changePct.toFixed(1) + '%', groupX, cssH - 4);
  });

  // 图例
  ctx.textAlign = 'left';
  ctx.font = '10px sans-serif';
  const labels = ['超大单', '大单', '中单', '小单'];
  const labelColors = ['#e24b4a', '#f0928e', '#888780', '#b0aea8'];
  let legendX = padLeft;
  labels.forEach((label, i) => {
    ctx.fillStyle = labelColors[i];
    ctx.fillRect(legendX, padTop - 16, 8, 8);
    ctx.fillStyle = '#666460';
    ctx.fillText(label, legendX + 12, padTop - 9);
    legendX += 12 + label.length * 7 + 10;
  });
}

// === 智能推荐 ===
async function loadRecommendations() {
  const content = document.getElementById('recContent');
  content.innerHTML = '<div class="rec-loading">正在分析全市场优质标的...</div>';

  try {
    const resp = await fetch('/api/recommend');
    const data = await resp.json();
    if (data.error) throw new Error(data.error);
    renderRecommendations(data);
  } catch (e) {
    content.innerHTML = `<div class="rec-empty">推荐数据加载失败，请刷新重试</div>`;
  }
}

function renderRecommendations(data) {
  const content = document.getElementById('recContent');
  const keys = ['topScore', 'highDividend', 'buffet', 'majorForce'];

  const catDescs = {
    topScore: '全市场四维综合评分最高，基本面+技术+资金+风险都不错的股票',
    highDividend: '分红稳定、股息率高的股票，波动小，适合稳健持有',
    buffet: '符合巴菲特价值投资标准的标的，低估值、好公司、安全边际高',
    majorForce: '大资金（主力）近期正在买入的股票，短期可能有行情',
  };

  let html = '';
  keys.forEach(key => {
    const cat = data[key];
    if (!cat || !cat.stocks || cat.stocks.length === 0) return;

    const stockCards = cat.stocks.map(s => `
      <div class="rec-stock" data-code="${s.code}" data-market="${s.market}" data-name="${s.name}" onclick="pickRecommend(this)">
        <span class="rec-stock-name">${s.name}</span>
        <span class="rec-stock-code">${s.code}</span>
        ${s.extra ? `<span class="rec-stock-extra">${s.extra}</span>` : ''}
      </div>
    `).join('');

    html += `
      <div class="rec-category">
        <div class="rec-cat-header">
          <span class="rec-cat-icon">${cat.icon}</span>
          <span class="rec-cat-name">${cat.label}</span>
          <span class="rec-cat-count">${cat.stocks.length}只</span>
        </div>
        <div class="rec-cat-desc">${catDescs[key] || ''}</div>
        <div class="rec-stocks">${stockCards}</div>
      </div>
    `;
  });

  content.innerHTML = html || '<div class="rec-empty">暂无推荐数据</div>';

  const now = new Date();
  document.getElementById('recUpdateTime').textContent =
    `更新于 ${now.getHours().toString().padStart(2,'0')}:${now.getMinutes().toString().padStart(2,'0')}`;
}

function pickRecommend(el) {
  const code = el.dataset.code;
  const market = el.dataset.market;
  const name = el.dataset.name;
  searchInput.value = `${name} (${code})`;
  analyze(code, market);
  // 滚动到顶部
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
