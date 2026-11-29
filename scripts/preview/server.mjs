// Stub of the engine's HTTP API around the REAL ThreePiggyPots engine class (bundled from C:\Projects\engine).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ThreePiggyPots } from '../../.preview/engine.bundle.mjs';
const eng = new ThreePiggyPots();
const cfg = eng.getConfig();
const v = cfg.variants?.[cfg.defaultRtp] ?? cfg;
let state = eng.init(100000);
const rounds = [];
const STATIC = process.argv[2];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.ttf': 'font/ttf', '.xml': 'text/xml', '.m4a': 'audio/mp4' };
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }); res.end(body); };
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '');
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname === '/init') {
        state = eng.init(100000);
        return send(res, 200, JSON.stringify({ gameId: '3-piggy-pots', playerId: 'p', balance: state.balance, bet: 1, bets: [0.2, 0.5, 1, 2, 5, 10], state: 'MAIN', currencyCode: 'EUR', maxWin: cfg.maxWin, panel: cfg.initPanel || [], panelNew: cfg.initPanel || [], rigData: cfg.rigData, wildSymbol: cfg.wildSymbol, paylines: cfg.paylines ?? v.paylines, paytable: cfg.paytable ?? v.paytable }));
      }
      if (url.pathname === '/spin') {
        const { bet, rig } = JSON.parse(body || '{}');
        const before = state.balance;
        const { response, newState } = eng.spin(state, bet, rig);
        state = newState;
        const id = 'r' + rounds.length;
        response.roundId = id;
        rounds.unshift({ id, gameId: '3-piggy-pots', bet, balanceBefore: before, balanceAfter: state.balance, roundWin: response.roundWin, state: response.state, createdAt: Date.now() / 1000, roundData: response });
        return send(res, 200, JSON.stringify(response));
      }
      if (url.pathname.startsWith('/history')) return send(res, 200, JSON.stringify({ playerId: 'p', rounds: rounds.slice(0, 100).map(({ roundData, ...r }) => r), total: rounds.length }));
      if (url.pathname.startsWith('/round/')) return send(res, 200, JSON.stringify(rounds.find((r) => r.id === url.pathname.split('/')[2])));
      // static client
      let p = path.join(STATIC, decodeURIComponent(url.pathname));
      if (url.pathname === '/' ) p = path.join(STATIC, 'index.html');
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return send(res, 200, fs.readFileSync(p), mime[path.extname(p)] || 'application/octet-stream');
      send(res, 404, 'nf', 'text/plain');
    } catch (e) { console.error(e); send(res, 500, String(e), 'text/plain'); }
  });
}).listen(5199, () => console.log('listening 5199'));
