export interface GameTransaction {
  id: string;
  type: "buy" | "sell";
  game_name: string;
  platform: string | null;
  amount: number;
  quantity?: number | null;
  transaction_date: string;
  note: string | null;
  related_buy_id: string | null;
  created_at: string;
}
