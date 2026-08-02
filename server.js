// HTTP服务器 - 零依赖，使用Node内置模块

const http = require('http');
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { searchStocks, getFullStockData } = require('./lib/dataSource');
const { analyzeStock } = require('./lib/analyzer');

const PORT = process.env.PORT || 3007;
const PUBLIC_DIR = path.join(__dirname, 'public');

// westock-tool 脚本路径
const WESTOOL_SCRIPT = 'C:\\Program Files\\WorkBuddy\\resources\\app.asar.unpacked\\resources\\builtin-skills\\westock-tool\\scripts\\index.js';
const WESTOOL_CWD = 'C:\\Program Files\\WorkBuddy\\resources\\app.asar.unpacked\\resources\\builtin-skills\\westock-tool\\scripts';
const NODE_PATH = 'C:\\Users\\ASUS\\.workbuddy\\binaries\\node\\versions\\22.22.2\\node.exe';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJSON(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(JSON.stringify(data));
}

function sendStatic(req, res, data, ext) {
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(data);
}

function serveStatic(req, res) {
  let url = req.url === '/' ? '/index.html' : req.url;
  if (url.includes('?')) url = url.split('?')[0];
  const filePath = path.join(PUBLIC_DIR, url);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
      res.end('<h1>404 Not Found</h1>');
      return;
    }
    const ext = path.extname(filePath);
    sendStatic(req, res, data, ext);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = url.pathname;

  // CORS 预检
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (pathname === '/api/search') {
    const q = url.searchParams.get('q');
    if (!q) return sendJSON(res, { error: '请输入搜索关键词' }, 400);
    try {
      const results = await searchStocks(q);
      return sendJSON(res, { results });
    } catch (e) {
      return sendJSON(res, { error: e.message }, 500);
    }
  }

  if (pathname === '/api/recommend') {
    try {
      const data = await getRecommendations();
      return sendJSON(res, data);
    } catch (e) {
      return sendJSON(res, { error: e.message }, 500);
    }
  }

  if (pathname === '/health') {
    return sendJSON(res, { status: 'ok' });
  }

  if (pathname === '/api/analyze') {
    const code = url.searchParams.get('code');
    const market = url.searchParams.get('market') || 'SH';
    if (!code) return sendJSON(res, { error: '缺少股票代码' }, 400);
    try {
      const data = await getFullStockData(code, market);
      const report = analyzeStock(data);
      return sendJSON(res, report);
    } catch (e) {
      return sendJSON(res, { error: e.message }, 500);
    }
  }

  serveStatic(req, res);
});

function runWestool(args) {
  return new Promise((resolve, reject) => {
    execFile(NODE_PATH, [WESTOOL_SCRIPT, ...args], {
      cwd: WESTOOL_CWD,
      timeout: 25000,
      maxBuffer: 1024 * 1024,
    }, (err, stdout, stderr) => {
      if (err) return reject(err);
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error('解析推荐数据失败: ' + e.message));
      }
    });
  });
}

// 云部署环境下 westock-tool 不可用时的降级包装
async function safeRunWestool(args) {
  try {
    return await runWestool(args);
  } catch (e) {
    return null;
  }
}

async function getRecommendations() {
  const categories = [
    { key: 'topScore',     label: '综合评分最高', icon: '🏆', query: ['ranking', 'CompScore', '--limit', '8', '--raw'] },
    { key: 'highDividend', label: '高股息',       icon: '💰', query: ['strategy', 'high_dividend', '--limit', '6', '--raw'] },
    { key: 'buffet',       label: '巴菲特价值',   icon: '🧠', query: ['strategy', 'buffet', '--limit', '6', '--raw'] },
    { key: 'majorForce',   label: '主力抢筹',     icon: '🔥', query: ['strategy', 'major_force', '--limit', '6', '--raw'] },
  ];

  const results = await Promise.allSettled(
    categories.map(cat => safeRunWestool(cat.query))
  );

  const output = {};
  const seen = new Set();

  results.forEach((result, i) => {
    const cat = categories[i];
    const stocks = [];

    if (result.status === 'fulfilled') {
      let raw = result.value;

      // ranking 返回对象数组 [{代码, 名称, 综合评分, ...}]
      if (cat.key === 'topScore' && Array.isArray(raw)) {
        raw.forEach(item => {
          const codeRaw = item['代码'] || item.code || '';
          const name = item['名称'] || item.name || '';
          const market = codeRaw.startsWith('sh') ? 'SH' : codeRaw.startsWith('sz') ? 'SZ' : '';
          const code = codeRaw.replace(/^(sh|sz)/, '');
          if (!seen.has(codeRaw)) {
            seen.add(codeRaw);
            stocks.push({
              code, market, name,
              extra: '综合' + (item['综合评分'] || 0).toFixed(0) + '分',
            });
          }
        });
      } else if (raw && raw.sections && Array.isArray(raw.sections)) {
        // 多策略查询: {sections: [[...buffet], [...high_dividend], [...pb_roe]]}
        const sIdx = cat.key === 'highDividend' ? 1 : cat.key === 'buffet' ? 0 : 2;
        const items = raw.sections[sIdx] || [];
        items.forEach(item => {
          const codeRaw = item.code || '';
          const name = item.name || '';
          const market = codeRaw.startsWith('sh') ? 'SH' : codeRaw.startsWith('sz') ? 'SZ' : '';
          const code = codeRaw.replace(/^(sh|sz)/, '');
          if (!seen.has(codeRaw) && name) {
            seen.add(codeRaw);
            stocks.push({ code, market, name, extra: '' });
          }
        });
      } else if (Array.isArray(raw)) {
        // 单策略查询: [{code, name}, ...]
        raw.forEach(item => {
          const codeRaw = item.code || '';
          const name = item.name || '';
          const market = codeRaw.startsWith('sh') ? 'SH' : codeRaw.startsWith('sz') ? 'SZ' : '';
          const code = codeRaw.replace(/^(sh|sz)/, '');
          if (!seen.has(codeRaw) && name) {
            seen.add(codeRaw);
            stocks.push({ code, market, name, extra: '' });
          }
        });
      }
    }

    output[cat.key] = {
      label: cat.label,
      icon: cat.icon,
      stocks: stocks.slice(0, 5),
    };
  });

  return output;
}

server.listen(PORT, () => {
  console.log(`\n  股票分析工具已启动`);
  console.log(`  打开浏览器访问: http://localhost:${PORT}\n`);
});
