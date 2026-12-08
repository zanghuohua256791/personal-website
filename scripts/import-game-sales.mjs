// 售卖交易 JSON → Supabase game_transactions（按订单号自动去重）
// 用法：node scripts/import-game-sales.mjs <售卖交易.json> [--dry-run]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , inputArg, ...flags] = process.argv;
const dryRun = flags.includes('--dry-run');

if (!inputArg) {
  console.error('用法: node scripts/import-game-sales.mjs <售卖交易.json> [--dry-run]');
  process.exit(1);
}

const env = Object.fromEntries(
  fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8').split(/\r?\n/)
    .filter((l) => l.trim() && !l.trim().startsWith('#') && l.includes('='))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);
const url = (env.NEXT_PUBLIC_SUPABASE_URL || 'https://opndrvrfoqdknlwutosk.supabase.co').replace(/\/$/, '');
const key = env.SUPABASE_SERVICE_ROLE_KEY; // anon key 会被 RLS 拦，必须 service_role
if (!key) { console.error('.env.local 缺少 SUPABASE_SERVICE_ROLE_KEY'); process.exit(1); }

const headers = { apikey: key, Authorization: `Bearer ${key}` };
const rest = `${url}/rest/v1/game_transactions`;

const raw = JSON.parse(fs.readFileSync(path.resolve(inputArg), 'utf8'));
const list = Array.isArray(raw) ? raw : (raw.result?.content || raw.data || raw.content || []);
if (!Array.isArray(list) || !list.length) { console.error('没找到交易数组'); process.exit(1); }
if (list[0].txTime === undefined) { console.error('这不像售卖交易数据（缺 txTime），确认导出的文件'); process.exit(1); }

// 分页拉取库里已有的 sell 订单号，避免重复导入
async function existingTxIds() {
  const ids = new Set();
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${rest}?select=note&type=eq.sell&limit=1000&offset=${offset}`, { headers });
    if (!res.ok) throw new Error(`读取失败 ${res.status}: ${await res.text()}`);
    const rows = await res.json();
    for (const r of rows) {
      const m = /订单 (\d+)/.exec(r.note || '');
      if (m) ids.add(m[1]);
    }
    if (rows.length < 1000) break;
  }
  return ids;
}

const existing = await existingTxIds();
const items = [];
let skipped = 0;
for (const x of list) {
  const txid = String(x.payTxId || x.id || '');
  if (txid && existing.has(txid)) { skipped++; continue; }
  // txPrice = 买家实付总额；payPrice 只是其中一部分（19 条混合支付对不上）
  const amount = Number(x.txPrice || x.oriPrice || 0).toFixed(2);
  const bits = [x.itemDesc, `订单 ${txid}`];
  if (x.payType && x.payType !== 'AA') bits.push(`支付 ${x.payType}`);
  if (Number(x.pyWallet) > 0) bits.push(`钱包 ${x.pyWallet}`);
  bits.push(`手续费 ${x.fee}`);
  items.push({
    type: 'sell',
    game_name: x.steamGame?.gameNameCn || x.steamGame?.gameName || x.steamGame?.steamApp?.gameName || x.itemDesc || '未知游戏',
    platform: 'Steam',
    amount: Number(amount),
    transaction_date: String(x.txTime || '').slice(0, 10),
    note: bits.join(' | '),
  });
}

const total = items.reduce((s, r) => s + r.amount, 0).toFixed(2);
console.log(`源 ${list.length} 条｜已存在跳过 ${skipped} 条｜待导入 ${items.length} 条｜合计 ${total}`);
if (dryRun) { console.log('dry-run，不写库。样例：', items.slice(0, 2)); process.exit(0); }
if (!items.length) { console.log('没有新记录，退出'); process.exit(0); }

const res = await fetch(rest, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
  body: JSON.stringify(items),
});
const text = await res.text();
if (!res.ok) { console.error(`写入失败 ${res.status}: ${text}`); process.exit(1); }
console.log(`写入成功 ${items.length} 条 (HTTP ${res.status})`);

const after = await existingTxIds();
console.log(`库中 sell 订单号 ${after.size} 个（导入前 ${existing.size}）`);
