// 浏览器端推荐 - JSONP方式绕CORS
window.Recommend = (function() {
  var BASE = 'https://push2.eastmoney.com/api/qt/clist/get';

  function jsonp(url) {
    return new Promise(function(resolve, reject) {
      var name = '_rp_' + Math.random().toString(36).slice(2, 10) + Date.now();
      var fullUrl = url + '&cb=' + name;
      var script = document.createElement('script');
      script.src = fullUrl;
      script.async = true;
      var timer = setTimeout(function() { cleanup(); reject(new Error('超时')); }, 12000);
      function cleanup() {
        clearTimeout(timer);
        delete window[name];
        if (script.parentNode) script.parentNode.removeChild(script);
      }
      window[name] = function(data) { cleanup(); resolve(data); };
      script.onerror = function() { cleanup(); reject(new Error('网络错误')); };
      document.head.appendChild(script);
    });
  }

  function fetchList(params) {
    var parts = [];
    for (var k in params) { parts.push(k + '=' + encodeURIComponent(params[k])); }
    var url = BASE + '?' + parts.join('&');
    return jsonp(url).then(function(data) {
      if (!data.data || !data.data.diff) return [];
      return data.data.diff.map(function(item) {
        var code = item.f12, mkt = item.f13;
        return {
          code: code, name: item.f14,
          market: mkt === 1 ? 'SH' : 'SZ',
          changePct: item.f3, price: item.f2,
          extra: getExtra(item),
        };
      });
    }).catch(function() { return []; });
  }

  function getExtra(item) {
    if (item.f184) return '股息率 ' + item.f184.toFixed(1) + '%';
    if (item.f9) return 'PE ' + item.f9.toFixed(1);
    if (item.f20) return '总市值 ' + (item.f20 / 1e8).toFixed(0) + '亿';
    return '';
  }

  function loadAll() {
    var hotP = fetchList({
      pn: 1, pz: 8, po: 1, np: 1, fltt: 2, invt: 2,
      fid: 'f3', fs: 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23',
      fields: 'f2,f3,f12,f14,f20',
    }).then(function(stocks) {
      return stocks.slice(0, 5).map(function(s) {
        return { code: s.code, name: s.name, market: s.market, extra: (s.changePct >= 0 ? '+' : '') + s.changePct.toFixed(1) + '%' };
      });
    });

    var divP = fetchList({
      pn: 1, pz: 8, po: 1, np: 1, fltt: 2, invt: 2,
      fid: 'f184', fs: 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23',
      fields: 'f2,f3,f12,f14,f184',
    }).then(function(stocks) {
      return stocks.sort(function(a, b) { return parseFloat(b.extra) - parseFloat(a.extra); }).slice(0, 5);
    });

    var valueP = fetchList({
      pn: 1, pz: 8, po: 0, np: 1, fltt: 2, invt: 2,
      fid: 'f9', fs: 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23',
      fields: 'f2,f3,f9,f12,f14,f20',
    }).then(function(stocks) {
      return stocks.filter(function(s) { return s.extra > 0; }).slice(0, 5).map(function(s) { return { code: s.code, name: s.name, market: s.market, extra: 'PE ' + s.extra }; });
    });

    var forceP = fetchList({
      pn: 1, pz: 8, po: 1, np: 1, fltt: 2, invt: 2,
      fid: 'f62', fs: 'm:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23',
      fields: 'f2,f3,f12,f14,f62',
    }).then(function(stocks) {
      return stocks.filter(function(s) { return s.changePct > 1; }).slice(0, 5).map(function(s) { return { code: s.code, name: s.name, market: s.market, extra: '主力净流入' }; });
    });

    return Promise.all([hotP, divP, valueP, forceP]).then(function(results) {
      return {
        topScore: { label: '综合评分最高', icon: '🏆', stocks: results[0] },
        highDividend: { label: '高股息', icon: '💰', stocks: results[1] },
        buffet: { label: '巴菲特价值', icon: '🧠', stocks: results[2] },
        majorForce: { label: '主力抢筹', icon: '🔥', stocks: results[3] },
      };
    });
  }

  return { loadAll: loadAll };
})();
