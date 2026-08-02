// 浏览器端数据源 - JSONP方式绕CORS，纯静态站即可独立运行
window.StockData = (function() {
  const TIMEOUT = 12000;

  // JSONP: 通过<script>标签加载，不受CORS限制
  function jsonp(url, callbackParam) {
    return new Promise((resolve, reject) => {
      const name = '_jsonp_' + Math.random().toString(36).slice(2, 10) + Date.now();
      const sep = url.includes('?') ? '&' : '?';
      const fullUrl = url + sep + (callbackParam || 'cb') + '=' + name;

      const script = document.createElement('script');
      script.src = fullUrl;
      script.async = true;

      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('请求超时'));
      }, TIMEOUT);

      function cleanup() {
        clearTimeout(timer);
        delete window[name];
        if (script.parentNode) script.parentNode.removeChild(script);
      }

      window[name] = function(data) {
        cleanup();
        resolve(data);
      };

      script.onerror = function() {
        cleanup();
        reject(new Error('网络请求失败'));
      };

      document.head.appendChild(script);
    });
  }

  function buildSecId(code, market) {
    if (market === 'SH' || market === '1') return '1.' + code;
    return '0.' + code;
  }

  // ====== 搜索 ======
  async function searchStocks(keyword) {
    const url = 'https://searchapi.eastmoney.com/api/suggest/get?input=' +
      encodeURIComponent(keyword) + '&type=14&token=D43BF722C8E33BDC906FB84D85E326E8&count=10';
    const data = await jsonp(url);
    if (!data.QuotationCodeTable || !data.QuotationCodeTable.Data) return [];
    return data.QuotationCodeTable.Data
      .filter(item => /^(60|00|30|68|88)/.test(item.Code) && item.MktNum !== undefined)
      .map(item => {
        const mkt = parseInt(item.MktNum);
        return {
          code: item.Code, name: item.Name,
          market: mkt === 1 ? 'SH' : 'SZ',
          secid: item.QuoteID || buildSecId(item.Code, mkt === 1 ? 'SH' : 'SZ'),
        };
      });
  }

  // ====== 行情（含基本面数据） ======
  async function getStockQuote(secid) {
    const fields = [
      'f43','f44','f45','f46','f47','f48','f50','f55','f57','f58','f60',
      'f116','f117','f162','f167','f168','f169','f170','f171',
      'f9','f20','f21','f23','f37','f38','f39','f40','f41','f42','f115',
      'f100','f127','f128'
    ].join(',');
    const url = 'https://push2.eastmoney.com/api/qt/stock/get?secid=' + secid + '&fields=' + fields;
    const data = await jsonp(url);
    if (!data.data) throw new Error('未获取到行情');
    const d = data.data;
    const dv = v => (v !== undefined && v !== null && v !== '-') ? (v / 100) : null;
    const raw = v => (v !== undefined && v !== null && v !== '-') ? v : null;
    return {
      code: d.f57, name: d.f58, price: dv(d.f43), prevClose: dv(d.f60),
      open: dv(d.f46), high: dv(d.f44), low: dv(d.f45),
      change: dv(d.f169), changePercent: dv(d.f170), amplitude: dv(d.f171),
      volume: d.f47, amount: d.f48, volumeRatio: dv(d.f50),
      turnoverRate: dv(d.f168) || dv(d.f55),
      totalMarketCap: d.f116, circulatingMarketCap: d.f117,
      // 基本面数据
      pe: dv(d.f162) || dv(d.f9), peStatic: dv(d.f115),
      pb: dv(d.f167) || dv(d.f23),
      totalMv: d.f20 || d.f116, circMv: d.f21 || d.f117,
      roe: dv(d.f37), eps: dv(d.f38),
      netProfit: d.f39, profitYoy: dv(d.f40),
      revenue: d.f41, revenueYoy: dv(d.f42),
      industry: d.f100 || d.f127 || '未知',
    };
  }

  // ====== K线 ======
  async function getKLineData(secid, limit) {
    limit = limit || 120;
    const url = 'https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=' + secid +
      '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57&klt=101&fqt=1&end=20500101&lmt=' + limit;
    const data = await jsonp(url);
    if (!data.data || !data.data.klines) throw new Error('未获取到K线');
    return data.data.klines.map(function(line) {
      var p = line.split(',');
      return {
        date: p[0], open: parseFloat(p[1]), close: parseFloat(p[2]),
        high: parseFloat(p[3]), low: parseFloat(p[4]),
        volume: parseFloat(p[5]), amount: parseFloat(p[6]),
      };
    });
  }

  // ====== 行业信息 ======
  async function getIndustryInfo(secid) {
    const url = 'https://push2.eastmoney.com/api/qt/stock/get?secid=' + secid +
      '&fields=f127,f128,f129';
    try {
      const data = await jsonp(url);
      if (!data.data) return null;
      return {
        industry: data.data.f127 || '未知',
        region: data.data.f128 || '',
        concepts: data.data.f129 || ''
      };
    } catch(e) { return null; }
  }

  // ====== 资金流向 ======
  async function getCapitalFlow(secid, limit) {
    limit = limit || 10;
    const url = 'https://push2his.eastmoney.com/api/qt/stock/fflow/daykline/get?secid=' + secid +
      '&lmt=' + limit + '&klt=101&fields1=f1,f2,f3,f7&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63,f64,f65';
    try {
      const data = await jsonp(url);
      if (!data.data || !data.data.klines) return null;
      return data.data.klines.map(function(line) {
        var p = line.split(',');
        return {
          date: p[0], mainNet: parseFloat(p[1]), smallNet: parseFloat(p[2]),
          mediumNet: parseFloat(p[3]), largeNet: parseFloat(p[4]), superLargeNet: parseFloat(p[5]),
          mainPct: parseFloat(p[6]), smallPct: parseFloat(p[7]), mediumPct: parseFloat(p[8]),
          largePct: parseFloat(p[9]), superLargePct: parseFloat(p[10]),
          close: parseFloat(p[11]), changePct: parseFloat(p[12]),
        };
      });
    } catch(e) { return null; }
  }

  // ====== 聚合 ======
  async function getFullStockData(code, market) {
    var secid = buildSecId(code, market);
    var results = await Promise.all([
      getStockQuote(secid),
      getKLineData(secid, 120),
      getIndustryInfo(secid),
      getCapitalFlow(secid, 10),
    ]);
    return {
      quote: results[0],
      klines: results[1],
      financial: null, // 财务数据已整合在quote中
      industry: results[2],
      capitalFlow: results[3],
    };
  }

  return {
    searchStocks: searchStocks,
    getStockQuote: getStockQuote,
    getKLineData: getKLineData,
    getIndustryInfo: getIndustryInfo,
    getCapitalFlow: getCapitalFlow,
    getFullStockData: getFullStockData,
    buildSecId: buildSecId,
  };
})();
