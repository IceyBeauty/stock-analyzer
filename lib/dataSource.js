// 数据源模块 - 双数据源：东方财富优先，失败降级到新浪财经
// 东方财富 push2/push2his 部分网络不可达时自动切换

const FETCH_TIMEOUT = 8000;
const PUSH2_TIMEOUT = 5000;  // push2 超时更短，快速降级

// ==================== 网络请求工具 ====================

async function fetchJSON(url, timeout = FETCH_TIMEOUT) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://quote.eastmoney.com/',
      },
    });
    const text = await resp.text();
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

// 新浪行情API返回GBK编码
async function fetchGBK(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { 'Referer': 'https://finance.sina.com.cn' },
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const buf = await resp.arrayBuffer();
    const decoder = new TextDecoder('gbk');
    return decoder.decode(buf);
  } finally {
    clearTimeout(timer);
  }
}

// ==================== 辅助函数 ====================

function buildSinaSymbol(code, market) {
  return (market === 'SH' ? 'sh' : 'sz') + code;
}

function buildEastMoneyCode(code, market) {
  return market + code;
}

// 东方财富 secid: SH股=1.code, SZ股=0.code
function buildSecid(code, market) {
  return (market === 'SH' ? '1.' : '0.') + code;
}

// ==================== 双数据源包装器 ====================

// 尝试多个数据源，返回第一个成功的结果
async function trySources(sources) {
  for (const source of sources) {
    try {
      return await source.fn();
    } catch (e) {
      // 继续尝试下一个
    }
  }
  throw new Error('所有数据源均不可用');
}

// ==================== 搜索（东方财富，始终可用） ====================

async function searchStocks(keyword) {
  const url = `https://searchapi.eastmoney.com/api/suggest/get?input=${encodeURIComponent(keyword)}&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=10`;
  const data = await fetchJSON(url);
  if (!data.QuotationCodeTable || !data.QuotationCodeTable.Data) return [];
  return data.QuotationCodeTable.Data
    .filter(item => /^(60|00|30|68|88)/.test(item.Code) && item.MktNum !== undefined)
    .map(item => ({
      code: item.Code,
      name: item.Name,
      market: parseInt(item.MktNum) === 1 ? 'SH' : 'SZ',
    }));
}

// ==================== 行情 - 东方财富 push2（优先，数据全） ====================

async function getQuoteFromPush2(code, market) {
  const secid = buildSecid(code, market);
  const fields = 'f43,f44,f45,f46,f47,f48,f50,f51,f52,f57,f58,f60,f116,f117,f162,f167,f168,f169,f170,f171';
  const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${secid}&fields=${fields}`;
  const data = await fetchJSON(url, PUSH2_TIMEOUT);

  if (!data || !data.data) throw new Error('push2 无数据');

  const d = data.data;
  const price = d.f43 / 100;
  const prevClose = d.f60 / 100;
  if (!price || !prevClose) throw new Error('push2 数据不完整');

  return {
    code,
    name: d.f58,
    price,
    prevClose,
    open: (d.f46 || 0) / 100,
    high: (d.f44 || 0) / 100,
    low: (d.f45 || 0) / 100,
    change: (d.f169 || 0) / 100,
    changePercent: d.f170 / 100,
    amplitude: d.f171 / 100,
    volume: d.f47 || 0,
    amount: d.f48 || 0,
    volumeRatio: d.f50 ? d.f50 / 100 : null,
    turnoverRate: d.f168 ? d.f168 / 100 : null,
    totalMarketCap: d.f116 || null,
    circulatingMarketCap: d.f117 || null,
    pe: d.f162 ? d.f162 / 100 : null,
    pb: d.f167 ? d.f167 / 100 : null,
    source: 'eastmoney',
  };
}

// ==================== 行情 - 新浪财经（备用，基本字段） ====================

async function getQuoteFromSina(code, market) {
  const symbol = buildSinaSymbol(code, market);
  const url = `https://hq.sinajs.cn/list=${symbol}`;
  const text = await fetchGBK(url);

  const match = text.match(/"([^"]*)"/);
  if (!match || !match[1]) throw new Error('新浪行情无数据');

  const f = match[1].split(',');
  if (f.length < 10) throw new Error('新浪行情数据不完整');

  const name = f[0];
  const open = parseFloat(f[1]) || 0;
  const prevClose = parseFloat(f[2]) || 0;
  const price = parseFloat(f[3]) || 0;
  const high = parseFloat(f[4]) || 0;
  const low = parseFloat(f[5]) || 0;
  const volume = parseInt(f[8]) || 0;
  const amount = parseFloat(f[9]) || 0;

  if (prevClose === 0) throw new Error('新浪行情昨收为0');

  const change = price - prevClose;
  const changePercent = (change / prevClose) * 100;
  const amplitude = ((high - low) / prevClose) * 100;

  return {
    code, name, price, prevClose, open, high, low,
    change: Math.round(change * 100) / 100,
    changePercent: Math.round(changePercent * 100) / 100,
    amplitude: Math.round(amplitude * 100) / 100,
    volume, amount,
    volumeRatio: null, turnoverRate: null,
    totalMarketCap: null, circulatingMarketCap: null,
    pe: null, pb: null,
    source: 'sina',
  };
}

async function getStockQuote(code, market) {
  return trySources([
    { fn: () => getQuoteFromPush2(code, market) },
    { fn: () => getQuoteFromSina(code, market) },
  ]);
}

// ==================== K线 - 东方财富 push2his（优先） ====================

async function getKLineFromPush2(code, market, limit = 120) {
  const secid = buildSecid(code, market);
  const fields1 = 'f1,f2,f3,f4,f5,f6';
  const fields2 = 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61';
  const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=${fields1}&fields2=${fields2}&klt=101&fqt=1&end=20500101&lmt=${limit}`;

  const data = await fetchJSON(url, PUSH2_TIMEOUT);
  if (!data || !data.data || !data.data.klines) {
    throw new Error('push2his K线无数据');
  }

  return data.data.klines.map(line => {
    // 格式: "日期,开盘,收盘,最高,最低,成交量,成交额,振幅,涨跌幅,涨跌额,换手率"
    const parts = line.split(',');
    return {
      date: parts[0],
      open: parseFloat(parts[1]),
      close: parseFloat(parts[2]),
      high: parseFloat(parts[3]),
      low: parseFloat(parts[4]),
      volume: parseFloat(parts[5]),
      amount: parseFloat(parts[6]),
    };
  });
}

// ==================== K线 - 新浪财经（备用） ====================

async function getKLineFromSina(code, market, limit = 120) {
  const symbol = buildSinaSymbol(code, market);
  const url = `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${symbol}&scale=240&ma=no&datalen=${limit}`;

  const data = await fetchJSON(url, FETCH_TIMEOUT);
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error('新浪K线无数据');
  }

  return data.map(item => ({
    date: item.day,
    open: parseFloat(item.open),
    close: parseFloat(item.close),
    high: parseFloat(item.high),
    low: parseFloat(item.low),
    volume: parseFloat(item.volume),
    amount: 0,
  }));
}

async function getKLineData(code, market, limit = 120) {
  return trySources([
    { fn: () => getKLineFromPush2(code, market, limit) },
    { fn: () => getKLineFromSina(code, market, limit) },
  ]);
}

// ==================== 资金流向 - push2his（优先） ====================

async function getCapitalFlowFromPush2(code, market) {
  const secid = buildSecid(code, market);
  const fields1 = 'f1,f2,f3,f7';
  const fields2 = 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65';
  const url = `https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?secid=${secid}&fields1=${fields1}&fields2=${fields2}&lmt=30`;

  const data = await fetchJSON(url, PUSH2_TIMEOUT);
  if (!data || !data.data || !data.data.klines) {
    throw new Error('push2his 资金流向无数据');
  }

  const klines = data.data.klines;
  const mainIn = { d1: 0, d5: 0, d20: 0 };
  const mainOut = { d1: 0, d5: 0, d20: 0 };

  klines.forEach((line, i) => {
    // 格式: 日期,主力净流入,... f62=超大单净流入, f63=超大单净流出, f64=大单净流入, f65=大单净流出
    const parts = line.split(',');
    const superIn = parseFloat(parts[11] || 0);   // 超大单流入
    const superOut = parseFloat(parts[12] || 0);  // 超大单流出
    const bigIn = parseFloat(parts[13] || 0);     // 大单流入
    const bigOut = parseFloat(parts[14] || 0);    // 大单流出
    const dayMainIn = superIn + bigIn;
    const dayMainOut = superOut + bigOut;

    if (i < 1) { mainIn.d1 += dayMainIn; mainOut.d1 += dayMainOut; }
    if (i < 5) { mainIn.d5 += dayMainIn; mainOut.d5 += dayMainOut; }
    if (i < 20) { mainIn.d20 += dayMainIn; mainOut.d20 += dayMainOut; }
  });

  const net1d = mainIn.d1 - mainOut.d1;
  const net5d = mainIn.d5 - mainOut.d5;
  const net20d = mainIn.d20 - mainOut.d20;

  return {
    mainNetIn1d: net1d > 0 ? Math.abs(net1d) : 0,
    mainNetOut1d: net1d < 0 ? Math.abs(net1d) : 0,
    mainNetIn5d: net5d > 0 ? Math.abs(net5d) : 0,
    mainNetOut5d: net5d < 0 ? Math.abs(net5d) : 0,
    mainNetIn20d: net20d > 0 ? Math.abs(net20d) : 0,
    mainNetOut20d: net20d < 0 ? Math.abs(net20d) : 0,
    netFlow1d: net1d,
    netFlow5d: net5d,
    netFlow20d: net20d,
  };
}

async function getCapitalFlow(code, market) {
  try {
    return await getCapitalFlowFromPush2(code, market);
  } catch (e) {
    return null;  // 资金流向可选，失败不影响主流程
  }
}

// ==================== 财务数据（东方财富 emweb，始终可用） ====================

async function getFinancialData(f10Code) {
  const url = `https://emweb.securities.eastmoney.com/PC_HSF10/NewFinanceAnalysis/ZyzbAjaxNew?type=0&code=${f10Code}`;
  try {
    const data = await fetchJSON(url);
    if (!data.data || data.data.length === 0) return null;
    const records = data.data.slice(0, 4);
    const latest = records[0];
    return {
      reportDate: latest.REPORT_DATE,
      reportType: latest.REPORT_DATE_NAME,
      totalRevenue: latest.TOTALOPERATEREVE,
      revenueYoy: latest.TOTALOPERATEREVETZ,
      netProfit: latest.PARENTNETPROFIT,
      profitYoy: latest.PARENTNETPROFITTZ,
      roe: latest.ROEJQ,
      grossMargin: latest.XSMLL,
      netMargin: latest.XSJLL,
      debtRatio: latest.ZCFZL,
      cashflowPerShare: latest.MGJYXJJE,
      records: records.map(r => ({
        date: r.REPORT_DATE,
        revenueYoy: r.TOTALOPERATEREVETZ,
        profitYoy: r.PARENTNETPROFITTZ,
        roe: r.ROEJQ,
        grossMargin: r.XSMLL,
        debtRatio: r.ZCFZL,
      })),
    };
  } catch (e) {
    return null;
  }
}

// ==================== 行业信息（push2 优先，失败降级） ====================

async function getIndustryInfo(code, market) {
  try {
    const secid = buildSecid(code, market);
    const url = `https://push2.eastmoney.com/api/qt/stock/get?secid=${secid}&fields=f100,f127,f128`;
    const data = await fetchJSON(url, PUSH2_TIMEOUT);
    if (data && data.data) {
      return {
        industry: data.data.f127 || null,
        sector: data.data.f128 || null,
      };
    }
    return null;
  } catch (e) {
    return null;
  }
}

// ==================== 汇总获取 ====================

async function getFullStockData(code, market) {
  const f10Code = buildEastMoneyCode(code, market);

  // quote 和 klines 是核心数据
  const [quote, klines] = await Promise.all([
    getStockQuote(code, market),
    getKLineData(code, market, 120),
  ]);

  // 财务、行业、资金流向是可选的
  const [financial, industry, capitalFlow] = await Promise.allSettled([
    getFinancialData(f10Code),
    getIndustryInfo(code, market),
    getCapitalFlow(code, market),
  ]);

  return {
    quote,
    klines,
    financial: financial.status === 'fulfilled' ? financial.value : null,
    industry: industry.status === 'fulfilled' ? industry.value : null,
    capitalFlow: capitalFlow.status === 'fulfilled' ? capitalFlow.value : null,
  };
}

module.exports = {
  searchStocks,
  getStockQuote,
  getKLineData,
  getFinancialData,
  getIndustryInfo,
  getCapitalFlow,
  getFullStockData,
};
