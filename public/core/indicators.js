// 浏览器端技术指标计算
window.Indicators = (function() {
  function sma(data, period) {
    const r = [];
    for (let i = 0; i < data.length; i++) {
      if (i < period - 1) { r.push(null); continue; }
      let sum = 0;
      for (let j = 0; j < period; j++) sum += data[i - j];
      r.push(sum / period);
    }
    return r;
  }

  function ema(data, period) {
    const r = [];
    const k = 2 / (period + 1);
    let prev = data[0];
    r.push(prev);
    for (let i = 1; i < data.length; i++) {
      prev = data[i] * k + prev * (1 - k);
      r.push(prev);
    }
    return r;
  }

  function calcMA(closes) {
    return { ma5: sma(closes, 5), ma10: sma(closes, 10), ma20: sma(closes, 20), ma60: sma(closes, 60) };
  }

  function calcMACD(closes, s = 12, l = 26, sig = 9) {
    const emaS = ema(closes, s), emaL = ema(closes, l);
    const dif = closes.map((_, i) => emaS[i] - emaL[i]);
    const dea = ema(dif, sig);
    return { dif, dea, macd: dif.map((v, i) => 2 * (v - dea[i])) };
  }

  function calcKDJ(klines, n = 9) {
    const k = [], d = [], j = [];
    let pk = 50, pd = 50;
    for (let i = 0; i < klines.length; i++) {
      if (i < n - 1) { k.push(null); d.push(null); j.push(null); continue; }
      let hi = -Infinity, lo = Infinity;
      for (let m = 0; m < n; m++) {
        if (klines[i - m].high > hi) hi = klines[i - m].high;
        if (klines[i - m].low < lo) lo = klines[i - m].low;
      }
      const rsv = hi === lo ? 50 : ((klines[i].close - lo) / (hi - lo)) * 100;
      const ck = (2/3) * pk + (1/3) * rsv;
      const cd = (2/3) * pd + (1/3) * ck;
      k.push(ck); d.push(cd); j.push(3 * ck - 2 * cd);
      pk = ck; pd = cd;
    }
    return { k, d, j };
  }

  function calcRSI(closes, period = 14) {
    const r = [];
    for (let i = 0; i < closes.length; i++) {
      if (i < period) { r.push(null); continue; }
      let g = 0, l = 0;
      for (let j = i - period + 1; j <= i; j++) {
        const diff = closes[j] - closes[j - 1];
        if (diff > 0) g += diff; else l -= diff;
      }
      r.push(l === 0 ? 100 : 100 - 100 / (1 + g / period / (l / period)));
    }
    return r;
  }

  function findSupportResistance(klines) {
    const r20 = klines.slice(-20), r60 = klines.slice(-60);
    return {
      support: Math.min(...r20.map(k => k.low)),
      resistance: Math.max(...r60.map(k => k.high)),
      strongSupport: Math.min(...r60.map(k => k.low)),
      strongResistance: Math.max(...r60.map(k => k.high)),
    };
  }

  return { sma, ema, calcMA, calcMACD, calcKDJ, calcRSI, findSupportResistance };
})();
