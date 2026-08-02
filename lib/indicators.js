// 技术指标计算模块 - MA均线 / MACD / KDJ / RSI

function sma(data, period) {
  const result = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      result.push(null);
    } else {
      let sum = 0;
      for (let j = 0; j < period; j++) sum += data[i - j];
      result.push(sum / period);
    }
  }
  return result;
}

function ema(data, period) {
  const result = [];
  const k = 2 / (period + 1);
  let prev = null;
  for (let i = 0; i < data.length; i++) {
    if (i === 0) {
      prev = data[0];
      result.push(prev);
    } else {
      prev = data[i] * k + prev * (1 - k);
      result.push(prev);
    }
  }
  return result;
}

function calculateMA(closes) {
  return {
    ma5: sma(closes, 5),
    ma10: sma(closes, 10),
    ma20: sma(closes, 20),
    ma60: sma(closes, 60),
  };
}

function calculateMACD(closes, short = 12, long = 26, signal = 9) {
  const emaShort = ema(closes, short);
  const emaLong = ema(closes, long);
  const dif = closes.map((_, i) => emaShort[i] - emaLong[i]);
  const dea = ema(dif, signal);
  const macd = dif.map((v, i) => 2 * (v - dea[i]));
  return { dif, dea, macd };
}

function calculateKDJ(klines, n = 9) {
  const k = [];
  const d = [];
  const j = [];
  let prevK = 50;
  let prevD = 50;
  for (let i = 0; i < klines.length; i++) {
    if (i < n - 1) {
      k.push(null);
      d.push(null);
      j.push(null);
      continue;
    }
    let highest = -Infinity;
    let lowest = Infinity;
    for (let m = 0; m < n; m++) {
      const idx = i - m;
      if (klines[idx].high > highest) highest = klines[idx].high;
      if (klines[idx].low < lowest) lowest = klines[idx].low;
    }
    const rsv = highest === lowest ? 50 : ((klines[i].close - lowest) / (highest - lowest)) * 100;
    const curK = (2 / 3) * prevK + (1 / 3) * rsv;
    const curD = (2 / 3) * prevD + (1 / 3) * curK;
    const curJ = 3 * curK - 2 * curD;
    k.push(curK);
    d.push(curD);
    j.push(curJ);
    prevK = curK;
    prevD = curD;
  }
  return { k, d, j };
}

function calculateRSI(closes, period = 14) {
  const rsi = [];
  for (let i = 0; i < closes.length; i++) {
    if (i < period) {
      rsi.push(null);
      continue;
    }
    let gainSum = 0;
    let lossSum = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = closes[j] - closes[j - 1];
      if (diff > 0) gainSum += diff;
      else lossSum -= diff;
    }
    const avgGain = gainSum / period;
    const avgLoss = lossSum / period;
    if (avgLoss === 0) rsi.push(100);
    else rsi.push(100 - 100 / (1 + avgGain / avgLoss));
  }
  return rsi;
}

function findSupportResistance(klines) {
  const recent60 = klines.slice(-60);
  const recent20 = klines.slice(-20);
  const support = Math.min(...recent20.map(k => k.low));
  const resistance = Math.max(...recent60.map(k => k.high));
  const strongSupport = Math.min(...recent60.map(k => k.low));
  const strongResistance = Math.max(...recent60.map(k => k.high));
  return { support, resistance, strongSupport, strongResistance };
}

module.exports = { sma, ema, calculateMA, calculateMACD, calculateKDJ, calculateRSI, findSupportResistance };
