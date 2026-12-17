"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AutoComplete,
  Button,
  Card,
  DatePicker,
  Input,
  InputNumber,
  Modal,
  Select,
  Table,
  Tag,
  Upload as AntdUpload,
  message,
} from "antd";
import dayjs, { Dayjs } from "dayjs";
import * as XLSX from "xlsx";
import {
  ArrowLeft,
  Download,
  FileJson2,
  FileUp,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { GameTransaction } from "@/lib/game-transactions";
import { aggregateByGame } from "@/lib/game-aggregate";
import { parseGameCsv, type CsvMapping, type CsvParseResult } from "@/lib/game-csv";
import { parseSaleExport, type SaleImportRow } from "@/lib/game-sales-import";
import GameLedgerChart from "@/components/game-ledger/GameLedgerChart";

const PLATFORMS = ["Steam", "Epic", "Xbox", "Humble", "PS5", "Switch", "亚马逊", "其他"];

const fmtMoney = (v: number) =>
  `¥${v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// 数量缺省为 1；单价 = 总价 ÷ 数量
const qtyOf = (r: GameTransaction) => (r.quantity && r.quantity >= 1 ? r.quantity : 1);
const unitPriceOf = (r: GameTransaction) => r.amount / qtyOf(r);

type FilterType = "all" | "buy" | "sell";
type SortKey = "date" | "amount" | "profit";
type ViewMode = "flow" | "aggregate";

const CSV_FIELD_LABELS: { key: keyof CsvMapping; label: string }[] = [
  { key: "gameName", label: "游戏名称" },
  { key: "platform", label: "平台" },
  { key: "amount", label: "金额" },
  { key: "date", label: "日期" },
  { key: "type", label: "类型" },
];

export default function GameLedgerPage() {
  const [records, setRecords] = useState<GameTransaction[]>([]);
  const [games, setGames] = useState<{ title: string; platform: string[] }[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [type, setType] = useState<"buy" | "sell">("buy");
  const [gameName, setGameName] = useState("");
  const [platform, setPlatform] = useState<string | undefined>(undefined);
  const [amount, setAmount] = useState<number | null>(null);
  const [quantity, setQuantity] = useState<number | null>(1);
  const [date, setDate] = useState<Dayjs>(dayjs());
  const [note, setNote] = useState("");
  const [relatedBuyId, setRelatedBuyId] = useState<string | undefined>(undefined);

  const [filterType, setFilterType] = useState<FilterType>("all");
  const [filterPlatform, setFilterPlatform] = useState<string | undefined>(undefined);
  const [filterYear, setFilterYear] = useState<string | undefined>(undefined);
  const [keyword, setKeyword] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [viewMode, setViewMode] = useState<ViewMode>("flow");

  const [importOpen, setImportOpen] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvParseResult | null>(null);
  const [csvMapping, setCsvMapping] = useState<CsvMapping>({ gameName: null, platform: null, amount: null, date: null, type: null });
  const [csvFileName, setCsvFileName] = useState("");
  const [csvSource, setCsvSource] = useState("");
  const [importing, setImporting] = useState(false);

  const [salesOpen, setSalesOpen] = useState(false);
  const [salesRows, setSalesRows] = useState<SaleImportRow[] | null>(null);
  const [salesFileName, setSalesFileName] = useState("");
  const [salesError, setSalesError] = useState("");
  const [salesImporting, setSalesImporting] = useState(false);

  const load = useCallback(() => {
    Promise.all([fetch("/api/game-transactions"), fetch("/api/games")])
      .then(async ([txRes, gameRes]) => {
        const txData = await txRes.json();
        if (Array.isArray(txData)) setRecords(txData);
        else if (txData?.error) message.error(txData.error);
        const gameData = await gameRes.json();
        if (Array.isArray(gameData)) setGames(gameData);
      })
      .catch(() => message.error("加载失败"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const buys = useMemo(
    () => records.filter((r) => r.type === "buy").sort((a, b) => b.transaction_date.localeCompare(a.transaction_date)),
    [records]
  );

  const years = useMemo(() => {
    const ys = new Set(records.map((r) => r.transaction_date.slice(0, 4)));
    return Array.from(ys).sort((a, b) => b.localeCompare(a));
  }, [records]);

  const profitOf = useCallback(
    (r: GameTransaction) => {
      if (r.type !== "sell" || !r.related_buy_id) return null;
      const buy = records.find((b) => b.id === r.related_buy_id);
      if (!buy) return null;
      const pnl = r.amount - buy.amount;
      const pct = buy.amount > 0 ? (pnl / buy.amount) * 100 : 0;
      const days = dayjs(r.transaction_date).diff(dayjs(buy.transaction_date), "day");
      return { pnl, pct, days };
    },
    [records]
  );

  const yearRecords = useMemo(
    () => (filterYear ? records.filter((r) => r.transaction_date.startsWith(filterYear)) : records),
    [records, filterYear]
  );

  const summary = useMemo(() => {
    const spend = yearRecords.filter((r) => r.type === "buy").reduce((s, r) => s + r.amount, 0);
    const income = yearRecords.filter((r) => r.type === "sell").reduce((s, r) => s + r.amount, 0);
    return { spend, income, net: spend - income, count: yearRecords.length };
  }, [yearRecords]);

  const platformStats = useMemo(() => {
    const map = new Map<string, number>();
    yearRecords.filter((r) => r.type === "buy").forEach((r) => {
      const p = r.platform || "未标注";
      map.set(p, (map.get(p) || 0) + r.amount);
    });
    const total = Array.from(map.values()).reduce((s, v) => s + v, 0);
    return Array.from(map.entries())
      .map(([name, amount]) => ({ name, amount, pct: total > 0 ? (amount / total) * 100 : 0 }))
      .sort((a, b) => b.amount - a.amount);
  }, [yearRecords]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const list = records.filter((r) => {
      if (filterType !== "all" && r.type !== filterType) return false;
      if (filterPlatform && r.platform !== filterPlatform) return false;
      if (filterYear && !r.transaction_date.startsWith(filterYear)) return false;
      if (kw && ![r.game_name, r.platform || "", r.note || "", r.transaction_date].some((v) => v.toLowerCase().includes(kw))) return false;
      return true;
    });
    list.sort((a, b) => {
      if (sortKey === "amount") return b.amount - a.amount;
      if (sortKey === "profit") {
        const pa = profitOf(a)?.pnl ?? (a.type === "buy" ? -a.amount : -Infinity);
        const pb = profitOf(b)?.pnl ?? (b.type === "buy" ? -b.amount : -Infinity);
        return pb - pa;
      }
      return b.transaction_date.localeCompare(a.transaction_date);
    });
    return list;
  }, [records, filterType, filterPlatform, filterYear, keyword, sortKey, profitOf]);

  const aggregates = useMemo(() => aggregateByGame(filtered), [filtered]);

  const buyOptions = useMemo(
    () => buys.map((b) => ({ value: b.id, label: `${b.game_name} · ${fmtMoney(b.amount)} · ${b.transaction_date}` })),
    [buys]
  );

  const gameSuggestions = useMemo(() => {
    const names = Array.from(new Set(games.map((g) => g.title)));
    return names.map((v) => ({ value: v }));
  }, [games]);

  const gamePlatformMap = useMemo(() => {
    const map = new Map<string, string>();
    games.forEach((g) => {
      if (g.platform?.length && !map.has(g.title)) map.set(g.title, g.platform[0]);
    });
    return map;
  }, [games]);

  const openModal = () => {
    setEditingId(null);
    setType("buy");
    setGameName("");
    setPlatform(undefined);
    setAmount(null);
    setQuantity(1);
    setDate(dayjs());
    setNote("");
    setRelatedBuyId(undefined);
    setModalOpen(true);
  };

  const openEdit = (r: GameTransaction) => {
    setEditingId(r.id);
    setType(r.type);
    setGameName(r.game_name);
    setPlatform(r.platform ?? undefined);
    setAmount(r.amount);
    setQuantity(qtyOf(r));
    setDate(dayjs(r.transaction_date));
    setNote(r.note || "");
    setRelatedBuyId(r.related_buy_id ?? undefined);
    setModalOpen(true);
  };

  const save = async () => {
    if (!gameName.trim()) { message.warning("请输入游戏名称"); return; }
    if (amount === null || amount < 0) { message.warning("请输入有效金额"); return; }
    setSaving(true);
    try {
      const res = await fetch("/api/game-transactions", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingId || undefined,
          type,
          game_name: gameName.trim(),
          platform: platform || null,
          amount,
          quantity: quantity && quantity >= 1 ? Math.floor(quantity) : 1,
          transaction_date: date.format("YYYY-MM-DD"),
          note: note || null,
          related_buy_id: type === "sell" ? relatedBuyId : null,
        }),
      });
      const data = await res.json();
      if (!res.ok) { message.error(data.error || "保存失败"); return; }
      message.success(editingId ? "已更新" : "已记录");
      setModalOpen(false);
      load();
    } catch {
      message.error("保存失败");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const res = await fetch("/api/game-transactions", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) { message.error("删除失败"); return; }
      setRecords((prev) => prev.filter((r) => r.id !== id));
      message.success("已删除");
    } catch {
      message.error("删除失败");
    }
  };

  const exportExcel = () => {
    const data = filtered.map((r) => {
      const p = profitOf(r);
      return {
        "类型": r.type === "buy" ? "买入" : "卖出",
        "游戏名称": r.game_name,
        "平台": r.platform || "",
        "金额（总价）": r.amount,
        "数量": qtyOf(r),
        "单价": unitPriceOf(r),
        "时间": r.transaction_date,
        "关联买入": r.related_buy_id ? buys.find((b) => b.id === r.related_buy_id)?.game_name || "" : "",
        "盈亏": p ? p.pnl.toFixed(2) : "",
        "盈亏率": p ? `${p.pct.toFixed(1)}%` : "",
        "持有天数": p ? p.days : "",
        "备注": r.note || "",
      };
    });
    const ws = XLSX.utils.json_to_sheet(data);
    ws["!cols"] = [{ wch: 6 }, { wch: 28 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 28 }, { wch: 12 }, { wch: 10 }, { wch: 10 }, { wch: 30 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "游戏收支");
    XLSX.writeFile(wb, `游戏收支_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const openImport = () => {
    setCsvResult(null);
    setCsvMapping({ gameName: null, platform: null, amount: null, date: null, type: null });
    setCsvFileName("");
    setImportOpen(true);
  };

  const readCsv = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "").replace(/^\uFEFF/, "");
      setCsvSource(text);
      const result = parseGameCsv(text);
      setCsvResult(result);
      setCsvMapping(result.mapping);
      setCsvFileName(file.name);
    };
    reader.readAsText(file, "UTF-8");
    return false;
  };

  const changeMapping = (key: keyof CsvMapping, value: string | undefined) => {
    const next = { ...csvMapping, [key]: value || null };
    setCsvMapping(next);
    if (csvSource) setCsvResult(parseGameCsv(csvSource, next));
  };

  const doImport = async () => {
    if (!csvResult || !csvMapping.gameName || !csvMapping.amount) {
      message.warning("请先在下方映射「游戏名称」和「金额」列");
      return;
    }
    if (csvResult.rows.length === 0) { message.warning("没有可导入的有效行"); return; }
    setImporting(true);
    try {
      const items = csvResult.rows.map((r) => ({
        type: r.type,
        game_name: r.gameName,
        platform: r.platform,
        amount: r.amount,
        transaction_date: r.date || dayjs().format("YYYY-MM-DD"),
        note: r.type === "sell" ? "CSV 导入 · 卖出" : "CSV 导入 · 买入",
      }));
      const res = await fetch("/api/game-transactions", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const data = await res.json();
      if (!res.ok) { message.error(data.error || "导入失败"); return; }
      message.success(`已导入 ${data.inserted ?? items.length} 笔`);
      setImportOpen(false);
      load();
    } catch {
      message.error("导入失败");
    } finally {
      setImporting(false);
    }
  };

  const readSaleJson = (file: File) => {
    setSalesError("");
    setSalesRows(null);
    setSalesFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = parseSaleExport(JSON.parse(String(reader.result || "").replace(/^\uFEFF/, "")));
        if (parsed.error) setSalesError(parsed.error);
        else setSalesRows(parsed.rows);
      } catch {
        setSalesError("JSON 解析失败，确认文件格式");
      }
    };
    reader.onerror = () => setSalesError("读取文件失败");
    reader.readAsText(file, "UTF-8");
    return false;
  };

  const doImportSales = async () => {
    if (!salesRows?.length) { message.warning("请先上传售卖交易 JSON"); return; }
    setSalesImporting(true);
    try {
      const res = await fetch("/api/game-transactions/import-sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: salesRows }),
      });
      const data = await res.json();
      if (!res.ok) { message.error(data.error || "导入失败"); return; }
      message.success(`导入完成：新增 ${data.inserted} 笔，跳过重复 ${data.skipped} 笔`);
      setSalesOpen(false);
      load();
    } catch {
      message.error("导入失败");
    } finally {
      setSalesImporting(false);
    }
  };

  const detailColumns = [
    {
      title: "类型", dataIndex: "type", width: 60,
      render: (v: string) => <Tag color={v === "buy" ? "red" : "green"}>{v === "buy" ? "买入" : "卖出"}</Tag>,
    },
    { title: "金额", dataIndex: "amount", width: 100, render: (v: number) => fmtMoney(v) },
    { title: "数量", key: "quantity", width: 70, align: "right" as const, render: (_: unknown, r: GameTransaction) => qtyOf(r) },
    { title: "单价", key: "unitPrice", width: 100, align: "right" as const, render: (_: unknown, r: GameTransaction) => fmtMoney(unitPriceOf(r)) },
    { title: "时间", dataIndex: "transaction_date", width: 110 },
    {
      title: "盈亏", key: "profit", width: 120,
      render: (_: unknown, r: GameTransaction) => {
        const p = profitOf(r);
        return p ? <span className={p.pnl >= 0 ? "text-emerald-600" : "text-rose-500"}>{p.pnl >= 0 ? "+" : ""}{fmtMoney(p.pnl)}</span> : <span className="text-gray-300">-</span>;
      },
    },
    { title: "备注", dataIndex: "note", render: (v: string | null) => v || <span className="text-gray-300">-</span> },
  ];

  const columns = [
    {
      title: "类型", dataIndex: "type", width: 70,
      render: (v: string) => <Tag color={v === "buy" ? "red" : "green"}>{v === "buy" ? "买入" : "卖出"}</Tag>,
    },
    { title: "游戏名称", dataIndex: "game_name", ellipsis: true },
    { title: "平台", dataIndex: "platform", width: 90, render: (v: string | null) => v || <span className="text-gray-300">-</span> },
    { title: "金额", dataIndex: "amount", width: 110, align: "right" as const, render: (v: number) => <span className="font-medium">{fmtMoney(v)}</span> },
    { title: "数量", key: "quantity", width: 70, align: "right" as const, render: (_: unknown, r: GameTransaction) => qtyOf(r) },
    { title: "单价", key: "unitPrice", width: 100, align: "right" as const, render: (_: unknown, r: GameTransaction) => fmtMoney(unitPriceOf(r)) },
    { title: "时间", dataIndex: "transaction_date", width: 110 },
    {
      title: "盈亏", key: "profit", width: 130, align: "right" as const,
      render: (_: unknown, r: GameTransaction) => {
        const p = profitOf(r);
        if (!p) return <span className="text-gray-300">-</span>;
        return (
          <div className={`text-xs ${p.pnl >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
            <div className="font-medium">{p.pnl >= 0 ? "+" : ""}{fmtMoney(p.pnl)}</div>
            <div>{p.pct >= 0 ? "+" : ""}{p.pct.toFixed(1)}% · {p.days}天</div>
          </div>
        );
      },
    },
    { title: "备注", dataIndex: "note", ellipsis: true, render: (v: string | null) => v || <span className="text-gray-300">-</span> },
    {
      title: "操作", key: "action", width: 88,
      render: (_: unknown, r: GameTransaction) => (
        <div className="flex items-center gap-2">
          <button onClick={() => openEdit(r)} className="text-gray-300 transition-colors hover:text-blue-500" aria-label="编辑">
            <Pencil className="h-4 w-4" />
          </button>
          <button onClick={() => remove(r.id)} className="text-gray-300 transition-colors hover:text-red-500" aria-label="删除">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  const aggregateColumns = [
    { title: "游戏名称", dataIndex: "gameName", ellipsis: true, sorter: (a: { gameName: string }, b: { gameName: string }) => a.gameName.localeCompare(b.gameName) },
    { title: "平台", dataIndex: "platform", width: 90, render: (v: string | null) => v || <span className="text-gray-300">-</span> },
    { title: "买/卖", key: "counts", width: 90, render: (_: unknown, g: { buyCount: number; sellCount: number }) => <span className="text-xs text-gray-500">{g.buyCount} / {g.sellCount}</span> },
    { title: "总投入", dataIndex: "totalSpend", width: 110, align: "right" as const, sorter: (a: { totalSpend: number }, b: { totalSpend: number }) => a.totalSpend - b.totalSpend, render: (v: number) => <span className="text-rose-500">{fmtMoney(v)}</span> },
    { title: "总回收", dataIndex: "totalIncome", width: 110, align: "right" as const, sorter: (a: { totalIncome: number }, b: { totalIncome: number }) => a.totalIncome - b.totalIncome, render: (v: number) => <span className="text-emerald-600">{fmtMoney(v)}</span> },
    { title: "净投入", dataIndex: "net", width: 110, align: "right" as const, sorter: (a: { net: number }, b: { net: number }) => a.net - b.net, render: (v: number) => <span className="font-medium">{fmtMoney(v)}</span> },
    {
      title: "已实现盈亏", dataIndex: "realizedPnl", width: 120, align: "right" as const,
      sorter: (a: { realizedPnl: number | null }, b: { realizedPnl: number | null }) => (a.realizedPnl ?? -Infinity) - (b.realizedPnl ?? -Infinity),
      render: (v: number | null) => v === null ? <span className="text-gray-300">-</span> : <span className={v >= 0 ? "text-emerald-600" : "text-rose-500"}>{v >= 0 ? "+" : ""}{fmtMoney(v)}</span>,
    },
    { title: "最近交易", dataIndex: "lastDate", width: 110, sorter: (a: { lastDate: string }, b: { lastDate: string }) => a.lastDate.localeCompare(b.lastDate) },
  ];

  return (
    <div className="space-y-6">
      <Link href="/toolbox" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
        <ArrowLeft className="h-4 w-4" />返回工具箱
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-[#1A1A1A]">游戏收支账本</h1>
          <p className="mt-1 text-lg text-gray-500">记录游戏买卖流水，追踪投入与盈亏</p>
        </div>
        <div className="flex items-center gap-2">
          <Button icon={<FileUp className="h-4 w-4" />} onClick={openImport}>导入 CSV</Button>
          <Button icon={<FileJson2 className="h-4 w-4" />} onClick={() => { setSalesRows(null); setSalesError(""); setSalesFileName(""); setSalesOpen(true); }}>
            导入售卖 JSON
          </Button>
          <Button icon={<Download className="h-4 w-4" />} onClick={exportExcel} disabled={filtered.length === 0}>
            导出 Excel
          </Button>
          <Button type="primary" icon={<Plus className="h-4 w-4" />} onClick={openModal}>
            记一笔
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-white p-3 shadow-sm ring-1 ring-black/5">
        <div className="flex items-center gap-1">
          {(["flow", "aggregate"] as ViewMode[]).map((v) => (
            <button key={v} onClick={() => setViewMode(v)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${viewMode === v ? "bg-[#1A1A1A] text-white" : "bg-gray-100 text-gray-500 hover:bg-gray-200"}`}>
              {v === "flow" ? "流水" : "按游戏汇总"}
            </button>
          ))}
        </div>
        <span className="h-4 w-px bg-gray-200" />
        <div className="flex items-center gap-1">
          {(["all", "buy", "sell"] as FilterType[]).map((t) => (
            <button key={t} onClick={() => setFilterType(t)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${filterType === t ? "bg-gray-200 text-gray-800" : "bg-gray-50 text-gray-400 hover:bg-gray-100"}`}>
              {t === "all" ? "全部" : t === "buy" ? "买入" : "卖出"}
            </button>
          ))}
        </div>
        <Select
          value={filterPlatform}
          onChange={setFilterPlatform}
          placeholder="全部平台"
          allowClear
          style={{ width: 120 }}
          options={PLATFORMS.map((p) => ({ value: p, label: p }))}
        />
        <Select
          value={filterYear}
          onChange={setFilterYear}
          placeholder="全部年份"
          allowClear
          style={{ width: 110 }}
          options={years.map((y) => ({ value: y, label: `${y}年` }))}
        />
        <Input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="搜索游戏名/平台/备注/日期"
          allowClear
          prefix={<Search className="h-3.5 w-3.5 text-gray-400" />}
          style={{ width: 220 }}
        />
        {viewMode === "flow" && (
          <Select
            value={sortKey}
            onChange={setSortKey}
            style={{ width: 120 }}
            options={[
              { value: "date", label: "按时间" },
              { value: "amount", label: "按金额" },
              { value: "profit", label: "按盈亏" },
            ]}
          />
        )}
        <span className="ml-auto text-xs text-gray-400">
          {viewMode === "flow" ? `${filtered.length} 笔记录` : `${aggregates.length} 款游戏`}
        </span>
      </div>

      {summary.count > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">总支出{filterYear ? `（${filterYear}）` : ""}</p>
            <p className="mt-1 text-2xl font-bold text-rose-500">{fmtMoney(summary.spend)}</p>
          </Card>
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">总收入{filterYear ? `（${filterYear}）` : ""}</p>
            <p className="mt-1 text-2xl font-bold text-emerald-600">{fmtMoney(summary.income)}</p>
          </Card>
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">净投入</p>
            <p className="mt-1 flex items-center gap-1 text-2xl font-bold text-[#1A1A1A]">
              <Wallet className="h-5 w-5 text-gray-400" />{fmtMoney(summary.net)}
            </p>
          </Card>
          <Card className="shadow-sm">
            <p className="text-sm text-gray-500">记录笔数</p>
            <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">{summary.count}</p>
          </Card>
        </div>
      )}

      {yearRecords.length >= 2 && (
        <div className="grid gap-6 lg:grid-cols-3">
          <Card className="shadow-sm lg:col-span-2">
            <GameLedgerChart records={yearRecords} />
          </Card>
          <Card className="shadow-sm">
            <p className="mb-4 flex items-center gap-1.5 text-sm font-medium text-gray-600">
              <TrendingUp className="h-4 w-4" />平台支出分布
            </p>
            {platformStats.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-400">暂无买入数据</p>
            ) : (
              <div className="space-y-4">
                {platformStats.map((s) => (
                  <div key={s.name}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="text-gray-700">{s.name}</span>
                      <span className="font-medium text-gray-700">{fmtMoney(s.amount)}</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                      <div className="h-full rounded-full bg-[#1A1A1A]" style={{ width: `${s.pct}%` }} />
                    </div>
                    <p className="mt-0.5 text-right text-xs text-gray-400">{s.pct.toFixed(1)}%</p>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      <Card className="shadow-sm">
        {loading ? (
          <div className="flex justify-center py-16">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-gray-300 border-t-[#1A1A1A]" />
          </div>
        ) : viewMode === "flow" ? (
          filtered.length === 0 ? (
            <div className="py-16 text-center text-gray-400">还没有记录，点击右上角「记一笔」开始</div>
          ) : (
            <Table rowKey="id" columns={columns} dataSource={filtered} size="small" pagination={{ pageSize: 20, showSizeChanger: false }} scroll={{ x: 900 }} />
          )
        ) : aggregates.length === 0 ? (
          <div className="py-16 text-center text-gray-400">还没有记录，点击右上角「记一笔」开始</div>
        ) : (
          <Table
            rowKey="gameName"
            columns={aggregateColumns}
            dataSource={aggregates}
            size="small"
            pagination={{ pageSize: 20, showSizeChanger: false }}
            scroll={{ x: 1000 }}
            expandable={{
              expandedRowRender: (g) => (
                <div className="py-2">
                  <p className="mb-2 text-xs font-medium text-gray-500">{g.gameName} · 明细</p>
                  <Table rowKey="id" columns={detailColumns} dataSource={g.records} size="small" pagination={false} />
                </div>
              ),
            }}
          />
        )}
      </Card>

      <Modal
        title="导入 Steam 消费记录 CSV"
        open={importOpen}
        onOk={doImport}
        onCancel={() => setImportOpen(false)}
        confirmLoading={importing}
        okText="确认导入"
        cancelText="取消"
        width={720}
        destroyOnHidden
      >
        <div className="space-y-4 py-2">
          <AntdUpload.Dragger accept=".csv,text/csv" beforeUpload={readCsv} showUploadList={false} maxCount={1}>
            <p className="mb-1"><FileUp className="mx-auto h-7 w-7 text-gray-400" /></p>
            <p className="text-sm text-gray-600">{csvFileName || "点击或拖拽 CSV 文件到这里"}</p>
            <p className="mt-1 text-xs text-gray-400">支持 Steam / Steam 家庭共享 / 常见交易记录 CSV，GBK 编码请先另存为 UTF-8</p>
          </AntdUpload.Dragger>

          {csvResult && (
            <>
              <div>
                <p className="mb-2 text-sm font-medium text-gray-600">列映射（自动识别，可手动修正）</p>
                <div className="grid grid-cols-2 gap-3">
                  {CSV_FIELD_LABELS.map(({ key, label }) => (
                    <div key={key} className="flex items-center gap-2">
                      <span className="w-16 shrink-0 text-xs text-gray-500">{label}</span>
                      <Select
                        className="min-w-0 flex-1"
                        value={csvMapping[key]}
                        onChange={(v) => changeMapping(key, v)}
                        allowClear
                        placeholder="不导入"
                        options={csvResult.headers.map((h) => ({ value: h, label: h }))}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-500">
                共 {csvResult.rows.length} 行可导入（买入 {csvResult.rows.filter((r) => r.type === "buy").length} / 卖出 {csvResult.rows.filter((r) => r.type === "sell").length}）
                {csvResult.skipped > 0 && `，跳过 ${csvResult.skipped} 行（缺游戏名或金额）`}
                ；总金额 {fmtMoney(csvResult.rows.reduce((s, r) => s + (r.amount ?? 0), 0))}
                ；未映射「类型」列时默认买入，日期为空的行记为今天，导入的卖出会按游戏名 FIFO 自动关联买入记录算盈亏。
              </div>

              <div className="max-h-56 overflow-auto rounded-lg border border-gray-100">
                <Table
                  columns={[
                    { title: "类型", dataIndex: "type", width: 60, render: (v: "buy" | "sell") => <Tag color={v === "buy" ? "red" : "green"}>{v === "buy" ? "买入" : "卖出"}</Tag> },
                    { title: "游戏名称", dataIndex: "gameName" },
                    { title: "平台", dataIndex: "platform", render: (v: string | null) => v || "-" },
                    { title: "金额", dataIndex: "amount", render: (v: number | null) => fmtMoney(v ?? 0) },
                    { title: "日期", dataIndex: "date", render: (v: string | null) => v || "今天" },
                  ]}
                  dataSource={csvResult.rows.slice(0, 20).map((r, i) => ({ ...r, __key: `${r.gameName}-${r.date ?? "today"}-${i}` }))}
                  rowKey="__key"
                  size="small"
                  pagination={false}
                />
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal
        title="导入 Steam 售卖交易 JSON"
        open={salesOpen}
        onOk={doImportSales}
        onCancel={() => setSalesOpen(false)}
        confirmLoading={salesImporting}
        okText="确认导入"
        cancelText="取消"
        okButtonProps={{ disabled: !salesRows?.length }}
        width={720}
        destroyOnHidden
      >
        <div className="space-y-4 py-2">
          <AntdUpload.Dragger accept=".json,application/json" beforeUpload={readSaleJson} showUploadList={false} maxCount={1}>
            <p className="mb-1"><FileJson2 className="mx-auto h-7 w-7 text-gray-400" /></p>
            <p className="text-sm text-gray-600">{salesFileName || "点击或拖拽售卖交易 JSON 到这里"}</p>
            <p className="mt-1 text-xs text-gray-400">Steam key 后台导出的售卖记录，支持数组或 {"{result:{content:[...]}}"} 格式</p>
          </AntdUpload.Dragger>

          {salesError && <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-600">{salesError}</p>}

          {salesRows && (
            <>
              <div className="rounded-lg bg-gray-50 p-3 text-xs text-gray-500">
                共 {salesRows.length} 笔卖出，合计 <span className="font-medium text-gray-700">{fmtMoney(salesRows.reduce((s, r) => s + r.amount, 0))}</span>
                ；日期 {salesRows.reduce((a, r) => r.transaction_date < a ? r.transaction_date : a, salesRows[0].transaction_date)}
                ~ {salesRows.reduce((a, r) => r.transaction_date > a ? r.transaction_date : a, salesRows[0].transaction_date)}
                ；按订单号自动去重，已导入的会跳过。
              </div>
              <div className="max-h-56 overflow-auto rounded-lg border border-gray-100">
                <Table
                  columns={[
                    { title: "游戏名称", dataIndex: "game_name", ellipsis: true },
                    { title: "金额", dataIndex: "amount", width: 100, align: "right" as const, render: (v: number) => fmtMoney(v) },
                    { title: "日期", dataIndex: "transaction_date", width: 110 },
                    { title: "订单号", dataIndex: "txid", width: 150, ellipsis: true },
                  ]}
                  dataSource={salesRows.slice(0, 20).map((r) => ({ ...r, __key: r.txid || r.game_name + r.transaction_date }))}
                  rowKey="__key"
                  size="small"
                  pagination={false}
                />
              </div>
            </>
          )}
        </div>
      </Modal>

      <Modal
        title={editingId ? "编辑记录" : "记一笔"}
        open={modalOpen}
        onOk={save}
        onCancel={() => setModalOpen(false)}
        confirmLoading={saving}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
        width={520}
      >
        <div className="space-y-4 py-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-600">类型</span>
            <div className="flex items-center gap-1">
              {(["buy", "sell"] as const).map((t) => (
                <button key={t} onClick={() => { setType(t); setRelatedBuyId(undefined); }}
                  className={`rounded-full px-4 py-1 text-sm font-medium transition-colors ${type === t ? (t === "buy" ? "bg-rose-500 text-white" : "bg-emerald-600 text-white") : "bg-gray-100 text-gray-500 hover:bg-gray-200"}`}>
                  {t === "buy" ? "买入" : "卖出"}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">游戏名称</label>
            <AutoComplete
              className="w-full"
              value={gameName}
              onChange={(v) => {
                setGameName(v);
                const p = gamePlatformMap.get(v);
                if (p) setPlatform(p);
              }}
              options={gameSuggestions}
              placeholder="输入或从游戏库选择"
              filterOption
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-600">平台</label>
              <Select
                className="w-full"
                value={platform}
                onChange={setPlatform}
                allowClear
                placeholder="选择平台"
                options={PLATFORMS.map((p) => ({ value: p, label: p }))}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-600">金额（总价，元）</label>
              <InputNumber className="w-full" min={0} step={1} precision={2} value={amount} onChange={setAmount} placeholder="如 298" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-600">数量</label>
              <InputNumber className="w-full" min={1} step={1} precision={0} value={quantity} onChange={(v) => setQuantity(v)} placeholder="默认 1" />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-600">单价（自动）</label>
              <div className="flex h-8 items-center rounded-md border border-gray-200 bg-gray-50 px-3 text-sm text-gray-500">
                {fmtMoney(amount != null && quantity && quantity >= 1 ? amount / Math.floor(quantity) : 0)}
              </div>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">{type === "buy" ? "购买时间" : "出售时间"}</label>
            <DatePicker className="w-full" value={date} onChange={(d) => d && setDate(d)} allowClear={false} />
          </div>
          {type === "sell" && (
            <div className="space-y-1">
              <label className="text-sm font-medium text-gray-600">关联买入记录（选填，用于算盈亏）</label>
              <Select
                className="w-full"
                value={relatedBuyId}
                onChange={setRelatedBuyId}
                placeholder="赠送或不记得成本可跳过"
                options={buyOptions}
                allowClear
                showSearch
                optionFilterProp="label"
              />
            </div>
          )}
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">备注（可选）</label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="如 打折入手 / 闲鱼出掉" />
          </div>
        </div>
      </Modal>
    </div>
  );
}
