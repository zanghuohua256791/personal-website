import fs from 'node:fs'

const envText = fs.readFileSync('D:/work/self/personal-website/.env.local', 'utf8')
const env = {}
for (const line of envText.split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/)
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
}
const base = `${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/game_transactions`
const key = env.SUPABASE_SERVICE_ROLE_KEY
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }

// ---- 从 CSV 重建期望值 ----
const csv = fs.readFileSync('C:/Users/智慧交通04/Downloads/steam消费汇总.csv', 'utf8')
const lines = csv.split(/\r?\n/).filter((l) => l.trim()).slice(1) // 跳表头
const expected = new Map() // key = `${type}|${amount}` -> {game_name, note}
for (const line of lines) {
  const cols = line.split(',')
  const [cat, , item, amtRaw, typeRaw, remarkRaw] = cols
  const remark = (cols.slice(5).join(',') ?? '').trim()
  const amt = Number(amtRaw)
  if (!Number.isFinite(amt)) continue // 跳过充值兑换(金额非数字)等

  if (cat === '重点消费') {
    const note = `steam消费汇总-重点消费:${typeRaw.trim()}${remark && !/^\d{4}-\d{2}-\d{2}$/.test(remark) ? ',' + remark : ''}`
    expected.set(`buy|${amt}`, { game_name: item.trim(), note })
  } else if (cat === '退款') {
    expected.set(`sell|${amt}`, { game_name: item.trim(), note: 'steam消费汇总-退款' })
  } else if (cat === '市场大额回款') {
    expected.set(`sell|${amt}`, { game_name: `Steam市场回款 ${item.trim()}`, note: 'steam消费汇总-市场大额回款' })
  }
}
console.log(`EXPECTED entries=${expected.size}`)

// ---- 拉库、匹配、PATCH ----
const res = await fetch(`${base}?select=id,type,game_name,amount,note&limit=1000`, { headers })
const all = await res.json()
const dirty = all.filter((r) => `${r.game_name}${r.note ?? ''}`.includes('?'))
console.log(`DAMAGED rows=${dirty.length}`)

const DRY = process.argv.includes('--dry')
let fixed = 0
const miss = []
for (const r of dirty) {
  const exp = expected.get(`${r.type}|${r.amount}`)
  if (!exp) { miss.push(`${r.type}|${r.amount} ${r.game_name}`); continue }
  if (DRY) { console.log(`DRY ${r.type}|${r.amount}: ${r.game_name}/${r.note}  ->  ${exp.game_name}/${exp.note}`); fixed++; continue }
  const patch = await fetch(`${base}?id=eq.${r.id}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ game_name: exp.game_name, note: exp.note }),
  })
  if (!patch.ok) { console.error('PATCH failed', r.id, patch.status, await patch.text()); process.exit(1) }
  fixed++
}
if (miss.length) console.log('UNMATCHED:', miss)

// ---- 复查 ----
const res2 = await fetch(`${base}?select=id,type,game_name,amount,transaction_date,note&limit=1000`, { headers })
const after = await res2.json()
const still = after.filter((r) => `${r.game_name}${r.note ?? ''}`.includes('?'))
console.log(`FIXED=${fixed} still_dirty=${still.length} total=${after.length}`)
for (const r of after.filter((r) => (r.note ?? '').startsWith('steam消费汇总'))) {
  console.log(`${r.type} ${r.transaction_date} ${r.game_name} ${r.amount} | ${r.note}`)
}
