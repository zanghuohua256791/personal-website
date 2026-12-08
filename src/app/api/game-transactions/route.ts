import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";

export const dynamic = "force-dynamic";

type TxInput = {
  type: string;
  game_name: string;
  platform?: string | null;
  amount: number;
  transaction_date?: string;
  note?: string | null;
  related_buy_id?: string | null;
};

type NormalizedTx = {
  type: string;
  game_name: string;
  platform: string | null;
  amount: number;
  transaction_date: string;
  note: string | null;
  related_buy_id: string | null;
  remain?: number;
};

function normalize(input: TxInput): { value: NormalizedTx } | { error: string } {
  const type = input.type;
  const gameName = String(input.game_name || "").trim();
  const platform = input.platform ? String(input.platform).trim() : null;
  const amount = Number(input.amount);
  const transactionDate = input.transaction_date || new Date().toISOString().slice(0, 10);
  const relatedBuyId = input.related_buy_id || null;

  if (type !== "buy" && type !== "sell") return { error: "类型必须是 buy 或 sell" };
  if (!gameName) return { error: "游戏名称不能为空" };
  if (!Number.isFinite(amount) || amount < 0) return { error: "金额必须是非负数" };

  return {
    value: {
      type,
      game_name: gameName,
      platform,
      amount,
      transaction_date: transactionDate,
      note: input.note || null,
      related_buy_id: type === "sell" ? relatedBuyId : null,
    },
  };
}

export async function GET() {
  const { data, error } = await supabaseAdmin
    .from("game_transactions")
    .select("*")
    .order("transaction_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  const body = await request.json();
  const n = normalize(body as TxInput);
  if ("error" in n) return NextResponse.json({ error: n.error }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("game_transactions")
    .insert(n.value)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function PATCH(request: NextRequest) {
  const body = await request.json();
  const id = body.id;
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  const n = normalize(body as TxInput);
  if ("error" in n) return NextResponse.json({ error: n.error }, { status: 400 });

  const { data, error } = await supabaseAdmin
    .from("game_transactions")
    .update(n.value)
    .eq("id", id)
    .select()
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function PUT(request: NextRequest) {
  const body = await request.json();
  const items = body.items;
  if (!Array.isArray(items)) {
    return NextResponse.json({ error: "items 必须是数组" }, { status: 400 });
  }

  const values: NormalizedTx[] = [];
  for (const item of items) {
    const n = normalize(item as TxInput);
    if ("error" in n) return NextResponse.json({ error: n.error }, { status: 400 });
    values.push(n.value);
  }
  if (values.length === 0) return NextResponse.json({ inserted: 0 });

  const allValues = values;
  const buyValues = allValues.filter((v) => v.type === "buy");
  const sellValues = allValues.filter((v) => v.type === "sell");

  // 先插买入，拿到真实 id
  let insertedBuyRows: { id: string; game_name: string; amount: number; transaction_date: string }[] = [];
  if (buyValues.length > 0) {
    const { data, error } = await supabaseAdmin
      .from("game_transactions").insert(buyValues).select("id,game_name,amount,transaction_date");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    insertedBuyRows = data ?? [];
  }

  // 买入池 = 库里已有(排除已被关联的) + 本批新插，按游戏名 + 时间 FIFO 一对一关联卖出（用于算盈亏）
  if (sellValues.length > 0) {
    const { data: existingBuys } = await supabaseAdmin
      .from("game_transactions").select("id,game_name,amount,transaction_date")
      .eq("type", "buy")
      .order("transaction_date", { ascending: true });
    const { data: linkedSells } = await supabaseAdmin
      .from("game_transactions").select("related_buy_id").not("related_buy_id", "is", null);
    const usedIds = new Set((linkedSells ?? []).map((s) => s.related_buy_id).filter(Boolean));

    const seen = new Set<string>();
    const pool = [...(existingBuys ?? []), ...insertedBuyRows]
      .filter((b) => {
        if (usedIds.has(b.id) || seen.has(b.id)) return false;
        seen.add(b.id);
        return true;
      })
      .sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));
    const norm = (s: string) => s.trim().toLowerCase();
    const sells = [...sellValues].sort((a, b) => a.transaction_date.localeCompare(b.transaction_date));

    for (const sell of sells) {
      const match = pool.find((b) => norm(b.game_name) === norm(sell.game_name));
      if (match) {
        sell.related_buy_id = match.id;
        usedIds.add(match.id);
        pool.splice(pool.indexOf(match), 1);
      }
    }

    const { error } = await supabaseAdmin.from("game_transactions").insert(sellValues);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ inserted: allValues.length });
}

export async function DELETE(request: NextRequest) {
  const { id } = await request.json();
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const { error } = await supabaseAdmin
    .from("game_transactions")
    .delete()
    .eq("id", id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
