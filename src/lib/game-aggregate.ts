import type { GameTransaction } from "./game-transactions";

export interface GameAggregate {
  gameName: string;
  platform: string | null;
  buyCount: number;
  sellCount: number;
  totalSpend: number;
  totalIncome: number;
  net: number;
  realizedPnl: number | null;
  lastDate: string;
  records: GameTransaction[];
}

export function aggregateByGame(records: GameTransaction[]): GameAggregate[] {
  const groups = new Map<string, GameTransaction[]>();
  records.forEach((r) => {
    const key = r.game_name.trim();
    if (!key) return;
    const arr = groups.get(key) || [];
    arr.push(r);
    groups.set(key, arr);
  });

  const byId = new Map(records.map((r) => [r.id, r]));

  return Array.from(groups.entries())
    .map(([gameName, rs]) => {
      const buys = rs.filter((r) => r.type === "buy");
      const sells = rs.filter((r) => r.type === "sell");
      const totalSpend = buys.reduce((s, r) => s + r.amount, 0);
      const totalIncome = sells.reduce((s, r) => s + r.amount, 0);

      const matched = sells
        .filter((r) => r.related_buy_id && byId.has(r.related_buy_id))
        .map((r) => ({ sellAmount: r.amount, buyAmount: byId.get(r.related_buy_id!)!.amount }));
      const realizedPnl = matched.length
        ? matched.reduce((s, r) => s + (r.sellAmount - r.buyAmount), 0)
        : null;

      const platformCounts = new Map<string, number>();
      rs.forEach((r) => {
        if (r.platform) platformCounts.set(r.platform, (platformCounts.get(r.platform) || 0) + 1);
      });
      const platform =
        Array.from(platformCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

      const lastDate = rs.reduce(
        (max, r) => (r.transaction_date > max ? r.transaction_date : max),
        rs[0].transaction_date
      );

      return {
        gameName,
        platform,
        buyCount: buys.length,
        sellCount: sells.length,
        totalSpend,
        totalIncome,
        net: totalSpend - totalIncome,
        realizedPnl,
        lastDate,
        records: rs.slice().sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)),
      };
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate));
}
