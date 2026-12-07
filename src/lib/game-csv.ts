export interface ParsedCsvRow {
  gameName: string;
  platform: string | null;
  amount: number | null;
  date: string | null;
  type: "buy" | "sell";
  raw: Record<string, string>;
}

export interface CsvParseResult {
  rows: ParsedCsvRow[];
  headers: string[];
  mapping: CsvMapping;
  skipped: number;
}

export interface CsvMapping {
  gameName: string | null;
  platform: string | null;
  amount: string | null;
  date: string | null;
  type: string | null;
}

const FIELD_ALIASES: Record<keyof CsvMapping, string[]> = {
  gameName: ["game name", "game", "item name", "item", "product name", "product", "title", "名称", "游戏名称", "游戏"],
  platform: ["platform", "store", "shop", "平台", "商店"],
  amount: ["price", "amount", "total", "cost", "spend", "金额", "价格", "总价", "消费金额"],
  date: ["date", "purchase date", "transaction date", "order date", "time", "日期", "购买时间", "交易时间", "时间"],
  type: ["type", "transaction type", "buy/sell", "direction", "类型", "交易类型", "买卖", "收支"],
};

const SELL_VALUES = ["sell", "sale", "sold", "卖出", "售出", "出售", "卖", "收入", "income", "refund", "退款"];

function parseType(raw: string | undefined): "buy" | "sell" {
  if (!raw) return "buy";
  const v = raw.trim().toLowerCase();
  return SELL_VALUES.some((s) => v === s || v.includes(s)) ? "sell" : "buy";
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        quoted = !quoted;
      }
    } else if (c === "," && !quoted) {
      cells.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  cells.push(cur);
  return cells.map((c) => c.trim());
}

function matchHeader(header: string, aliases: string[]): boolean {
  const h = header.toLowerCase().trim();
  return aliases.some((a) => h === a || h.includes(a));
}

function guessMapping(headers: string[]): CsvMapping {
  const pick = (aliases: string[]) => headers.find((h) => matchHeader(h, aliases)) ?? null;
  return {
    gameName: pick(FIELD_ALIASES.gameName),
    platform: pick(FIELD_ALIASES.platform),
    amount: pick(FIELD_ALIASES.amount),
    date: pick(FIELD_ALIASES.date),
    type: pick(FIELD_ALIASES.type),
  };
}

export function parseGameCsv(text: string, override?: CsvMapping): CsvParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { rows: [], headers: [], mapping: guessMapping([]), skipped: 0 };

  const headers = splitCsvLine(lines[0]);
  const mapping = override ?? guessMapping(headers);

  const rows: ParsedCsvRow[] = [];
  let skipped = 0;
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const raw: Record<string, string> = {};
    headers.forEach((h, i) => (raw[h] = cells[i] ?? ""));

    const gameName = mapping.gameName ? raw[mapping.gameName]?.trim() || "" : "";
    const amountRaw = mapping.amount ? raw[mapping.amount]?.replace(/[¥$,]/g, "").trim() : "";
    const amount = amountRaw ? Number(amountRaw) : null;

    if (!gameName || amount === null || !Number.isFinite(amount)) {
      skipped++;
      continue;
    }

    let date: string | null = null;
    if (mapping.date && raw[mapping.date]) {
      const d = raw[mapping.date].trim().slice(0, 10).replace(/\//g, "-");
      if (/^\d{4}-\d{2}-\d{2}$/.test(d)) date = d;
      else {
        const parsed = new Date(raw[mapping.date]);
        if (!isNaN(parsed.getTime())) date = parsed.toISOString().slice(0, 10);
      }
    }

    const type = parseType(mapping.type ? raw[mapping.type] : undefined);
    rows.push({ gameName, platform: mapping.platform ? raw[mapping.platform]?.trim() || null : null, amount, date, type, raw });
  }

  return { rows, headers, mapping, skipped };
}
