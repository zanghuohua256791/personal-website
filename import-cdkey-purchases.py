import json, os, re, urllib.parse, urllib.request
import pandas as pd

ROOT = r"D:\work\self\personal-website"
SRC = r"C:\Users\智慧交通04\Downloads\686707965964587008-CnKeyTx-20231208--20241206-his-1.xlsx"

# --- 读取 .env.local ---
env = {}
for line in open(os.path.join(ROOT, ".env.local"), encoding="utf-8"):
    m = re.match(r"\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$", line)
    if m:
        env[m.group(1)] = m.group(2).strip('"').strip("'")
base = env["NEXT_PUBLIC_SUPABASE_URL"].rstrip("/")
key = env["SUPABASE_SERVICE_ROLE_KEY"]

def api(path, payload=None, method=None):
    data = json.dumps(payload).encode() if payload is not None else None
    path = urllib.parse.quote(path, safe="/?=&.*,")
    req = urllib.request.Request(base + "/rest/v1/" + path, data=data, method=method or ("POST" if payload is not None else "GET"), headers={
        "apikey": key, "Authorization": "Bearer " + key,
        "Content-Type": "application/json", "Prefer": "return=representation",
    })
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())

# --- 解析 Excel：只保留「已完成」，金额用「销售额」（用户支出） ---
df = pd.read_excel(SRC, sheet_name="CDK订单明细", dtype=str)
df = df[df["交易状态"] == "已完成"].copy()
rows = []
for _, r in df.iterrows():
    game = str(r["游戏"]).strip()
    amt = pd.to_numeric(r["销售额"], errors="coerce")
    if not game or game == "nan" or pd.isna(amt) or amt <= 0:
        continue
    rows.append({
        "type": "buy", "game_name": game, "platform": "Steam",
        "amount": round(float(amt), 2),
        "transaction_date": str(r["下单时间"])[:10],
        "note": "CDKEY购买 | 订单 %s" % r["订单ID"],
        "quantity": 1,
    })
print(f"已完成记录: {len(df)}，有效待导入: {len(rows)}，销售额合计: {sum(x['amount'] for x in rows):.2f}")

# --- 以 订单ID 去重（note 含订单号） ---
existing = api("game_transactions?select=id,note&note=like.*CDKEY购买*")
existing_ids = set()
for e in existing:
    m = re.search(r"订单 (\d+)", e.get("note") or "")
    if m:
        existing_ids.add(m.group(1))
new = [r for r in rows if not re.search(r"订单 (\d+)", r["note"]).group(1) in existing_ids]
print(f"库里已有 CDKEY 订单: {len(existing_ids)}，本次新增: {len(new)}")
if not new:
    print("无新增，退出")
    raise SystemExit

# --- 写入（quantity 列若不存在则剔除，兼容未执行迁移） ---
try:
    api("game_transactions?select=quantity&limit=1")
    has_qty = True
except Exception:
    has_qty = False
if not has_qty:
    for r in new:
        r.pop("quantity", None)
    print("数据库尚无 quantity 列，已剔除该字段")
inserted = api("game_transactions", new)
print(f"实际插入: {len(inserted)} 条")
print("前3条:", json.dumps(inserted[:3], ensure_ascii=False))
print("金额合计: %.2f" % sum(x["amount"] for x in inserted))
