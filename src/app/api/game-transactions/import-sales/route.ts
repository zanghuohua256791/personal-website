import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { orderIdFromNote, type SaleImportRow } from "@/lib/game-sales-import";

export const dynamic = "force-dynamic";

// 库里已有的订单号（从 note 的「订单 xxx」提取），按 1000 一页拉全
async function existingOrderIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabaseAdmin
      .from("game_transactions")
      .select("note")
      .eq("type", "sell")
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    for (const r of data ?? []) {
      const id = orderIdFromNote(r.note);
      if (id) ids.add(id);
    }
    if (!data || data.length < pageSize) break;
  }
  return ids;
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const items = body.items as SaleImportRow[] | undefined;
  if (!Array.isArray(items)) {
    return NextResponse.json({ error: "items 必须是数组" }, { status: 400 });
  }
  if (items.length === 0) return NextResponse.json({ inserted: 0, skipped: 0 });

  // 服务端重新校验 + 规范化，不信任前端传来的字段；txid 一路保留用于对账去重
  type Clean = { row: { type: "sell"; game_name: string; platform: "Steam"; amount: number; transaction_date: string; note: string | null }; txid: string };
  const clean: Clean[] = [];
  for (const x of items) {
    if (!x || x.type !== "sell" || !x.game_name || !Number.isFinite(Number(x.amount)) || Number(x.amount) < 0 || !x.transaction_date) continue;
    clean.push({
      row: {
        type: "sell",
        game_name: String(x.game_name).trim(),
        platform: "Steam",
        amount: Number(Number(x.amount).toFixed(2)),
        transaction_date: String(x.transaction_date).slice(0, 10),
        note: x.note || null,
      },
      txid: x.txid || "",
    });
  }
  if (clean.length === 0) return NextResponse.json({ error: "没有有效记录" }, { status: 400 });

  try {
    const existing = await existingOrderIds();
    const fresh = clean.filter((c) => !c.txid || !existing.has(c.txid)).map((c) => c.row);
    const skipped = clean.length - fresh.length;

    if (fresh.length > 0) {
      const { error } = await supabaseAdmin.from("game_transactions").insert(fresh);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ inserted: fresh.length, skipped, existing: existing.size });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
