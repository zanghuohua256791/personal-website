// Steam key 售卖交易导出 JSON → game_transactions 行
// 前端预览与服务端写入共用这一份解析，保证两边算出来的条数/金额一致
export type SaleImportRow = {
  type: "sell";
  game_name: string;
  platform: "Steam";
  amount: number;
  transaction_date: string;
  note: string;
  txid: string;
};

type RawSale = {
  id?: string;
  payTxId?: string;
  txTime?: string;
  txPrice?: number | string;
  oriPrice?: number | string;
  payType?: string;
  pyWallet?: number | string;
  fee?: number | string;
  itemDesc?: string;
  steamGame?: {
    gameName?: string;
    gameNameCn?: string;
    steamApp?: { gameName?: string };
  };
};

export function unwrapSaleList(raw: unknown): RawSale[] | null {
  if (Array.isArray(raw)) return raw as RawSale[];
  if (raw && typeof raw === "object") {
    const r = raw as Record<string, unknown>;
    for (const key of ["result", "data"]) {
      const nested = r[key];
      if (nested && typeof nested === "object") {
        const n = nested as Record<string, unknown>;
        if (Array.isArray(n.content)) return n.content as RawSale[];
      }
    }
    if (Array.isArray(r.content)) return r.content as RawSale[];
  }
  return null;
}

export function parseSaleExport(raw: unknown): { rows: SaleImportRow[]; error?: string } {
  const list = unwrapSaleList(raw);
  if (!list || !list.length) return { rows: [], error: "文件里没找到交易数组" };
  if (list[0]?.txTime === undefined) return { rows: [], error: "这不像售卖交易数据（缺 txTime 字段）" };

  const rows: SaleImportRow[] = [];
  for (const x of list) {
    const txid = String(x.payTxId || x.id || "");
    const amount = Number(x.txPrice || x.oriPrice || 0);
    if (!Number.isFinite(amount) || amount < 0 || !x.txTime) continue;
    const bits = [x.itemDesc, `订单 ${txid}`];
    if (x.payType && x.payType !== "AA") bits.push(`支付 ${x.payType}`);
    if (Number(x.pyWallet) > 0) bits.push(`钱包 ${x.pyWallet}`);
    bits.push(`手续费 ${x.fee}`);
    rows.push({
      type: "sell",
      game_name:
        x.steamGame?.gameNameCn ||
        x.steamGame?.gameName ||
        x.steamGame?.steamApp?.gameName ||
        x.itemDesc ||
        "未知游戏",
      platform: "Steam",
      amount: Number(amount.toFixed(2)),
      transaction_date: String(x.txTime).slice(0, 10),
      note: bits.join(" | "),
      txid,
    });
  }
  if (!rows.length) return { rows, error: "没有可导入的有效交易" };
  return { rows };
}

export function orderIdFromNote(note: string | null): string | null {
  const m = /订单 (\d+)/.exec(note || "");
  return m ? m[1] : null;
}
