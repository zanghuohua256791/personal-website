"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { InputNumber, Radio, Button, Card, Table, message } from "antd";
import { ArrowLeft, Download, Info } from "lucide-react";
import * as XLSX from "xlsx";

type RepaymentMethod = "equalPayment" | "equalPrincipal";

interface MonthRow {
  month: number;
  payment: number;
  principal: number;
  interest: number;
  remaining: number;
}

const formatMoney = (v: number) =>
  v.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// 等额本息：每月月供固定
function calcEqualPayment(
  principal: number,
  annualRate: number,
  months: number
): MonthRow[] {
  const monthlyRate = annualRate / 12;
  const rows: MonthRow[] = [];
  let remaining = principal;

  if (monthlyRate === 0) {
    const pay = principal / months;
    for (let i = 1; i <= months; i++) {
      const interest = 0;
      remaining = Math.max(0, remaining - pay);
      rows.push({ month: i, payment: pay, principal: pay, interest, remaining });
    }
    return rows;
  }

  const factor = Math.pow(1 + monthlyRate, months);
  const monthlyPayment = (principal * monthlyRate * factor) / (factor - 1);

  for (let i = 1; i <= months; i++) {
    const interest = remaining * monthlyRate;
    const principalPart = monthlyPayment - interest;
    remaining = Math.max(0, remaining - principalPart);
    rows.push({
      month: i,
      payment: monthlyPayment,
      principal: principalPart,
      interest,
      remaining,
    });
  }
  return rows;
}

// 等额本金：每月本金固定
function calcEqualPrincipal(
  principal: number,
  annualRate: number,
  months: number
): MonthRow[] {
  const monthlyRate = annualRate / 12;
  const monthlyPrincipal = principal / months;
  const rows: MonthRow[] = [];
  let remaining = principal;

  for (let i = 1; i <= months; i++) {
    const interest = remaining * monthlyRate;
    const payment = monthlyPrincipal + interest;
    remaining = Math.max(0, remaining - monthlyPrincipal);
    rows.push({
      month: i,
      payment,
      principal: monthlyPrincipal,
      interest,
      remaining,
    });
  }
  return rows;
}

export default function MortgagePage() {
  const [principal, setPrincipal] = useState<number | null>(1_000_000);
  const [annualRate, setAnnualRate] = useState<number | null>(3.1);
  const [years, setYears] = useState<number | null>(30);
  const [method, setMethod] = useState<RepaymentMethod>("equalPayment");

  const p = principal ?? 0;
  const ratePct = annualRate ?? 0;
  const m = (years ?? 0) * 12;

  const rows = useMemo(() => {
    if (p <= 0 || m <= 0) return [];
    const annual = ratePct / 100;
    return method === "equalPayment"
      ? calcEqualPayment(p, annual, m)
      : calcEqualPrincipal(p, annual, m);
  }, [p, ratePct, m, method]);

  const summary = useMemo(() => {
    if (rows.length === 0) return null;
    const totalPayment = rows.reduce((s, r) => s + r.payment, 0);
    const totalInterest = rows.reduce((s, r) => s + r.interest, 0);
    const firstPayment = rows[0].payment;
    const lastPayment = rows[rows.length - 1].payment;
    return { totalPayment, totalInterest, firstPayment, lastPayment };
  }, [rows]);

  const exportExcel = () => {
    if (rows.length === 0) {
      message.warning("请先输入有效的贷款金额和期限");
      return;
    }
    const methodName = method === "equalPayment" ? "等额本息" : "等额本金";
    const data = [
      { 项目: "贷款金额", 数值: p },
      { 项目: "年利率", 数值: ratePct + "%" },
      { 项目: "贷款期限", 数值: years + " 年" },
      { 项目: "还款方式", 数值: methodName },
      { 项目: "首月月供", 数值: summary?.firstPayment.toFixed(2) },
      { 项目: "末月月供", 数值: summary?.lastPayment.toFixed(2) },
      { 项目: "总还款额", 数值: summary?.totalPayment.toFixed(2) },
      { 项目: "总利息", 数值: summary?.totalInterest.toFixed(2) },
    ];
    const detailData = rows.map((r) => ({
      期数: r.month,
      月供: r.payment.toFixed(2),
      本金: r.principal.toFixed(2),
      利息: r.interest.toFixed(2),
      剩余本金: r.remaining.toFixed(2),
    }));

    const wb = XLSX.utils.book_new();
    const wsSummary = XLSX.utils.json_to_sheet(data);
    wsSummary["!cols"] = [{ wch: 12 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, wsSummary, "汇总");
    const wsDetail = XLSX.utils.json_to_sheet(detailData);
    wsDetail["!cols"] = [
      { wch: 8 },
      { wch: 14 },
      { wch: 14 },
      { wch: 14 },
      { wch: 16 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDetail, "还款明细");
    XLSX.writeFile(wb, `房贷计算_${methodName}.xlsx`);
  };

  const columns = [
    { title: "期数", dataIndex: "month", width: 70 },
    {
      title: "月供",
      dataIndex: "payment",
      render: (v: number) => formatMoney(v),
    },
    {
      title: "本金",
      dataIndex: "principal",
      render: (v: number) => formatMoney(v),
    },
    {
      title: "利息",
      dataIndex: "interest",
      render: (v: number) => formatMoney(v),
    },
    {
      title: "剩余本金",
      dataIndex: "remaining",
      render: (v: number) => formatMoney(v),
    },
  ];

  return (
    <div className="space-y-6">
      <Link
        href="/toolbox"
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700"
      >
        <ArrowLeft className="h-4 w-4" />
        返回工具箱
      </Link>

      <div>
        <h1 className="text-4xl font-bold tracking-tight text-[#1A1A1A]">房贷计算器</h1>
        <p className="mt-1 text-lg text-gray-500">等额本息 / 等额本金对比，可导出 Excel</p>
      </div>

      <Card className="shadow-sm">
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">贷款金额（元）</label>
            <InputNumber
              className="w-full"
              min={1}
              step={10000}
              value={principal}
              onChange={setPrincipal}
              placeholder="如 1000000"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">年利率（%）</label>
            <InputNumber
              className="w-full"
              min={0}
              max={36}
              step={0.1}
              value={annualRate}
              onChange={setAnnualRate}
              placeholder="如 3.1"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">贷款期限（年）</label>
            <InputNumber
              className="w-full"
              min={1}
              max={40}
              value={years}
              onChange={setYears}
              placeholder="如 30"
            />
          </div>
          <div className="space-y-1">
            <label className="text-sm font-medium text-gray-600">还款方式</label>
            <Radio.Group
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              optionType="button"
              buttonStyle="solid"
              className="w-full"
            >
              <Radio.Button value="equalPayment">等额本息</Radio.Button>
              <Radio.Button value="equalPrincipal">等额本金</Radio.Button>
            </Radio.Group>
          </div>
        </div>
      </Card>

      {summary && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="shadow-sm">
              <p className="text-sm text-gray-500">首月月供</p>
              <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
                ¥{formatMoney(summary.firstPayment)}
              </p>
            </Card>
            <Card className="shadow-sm">
              <p className="text-sm text-gray-500">末月月供</p>
              <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
                ¥{formatMoney(summary.lastPayment)}
              </p>
            </Card>
            <Card className="shadow-sm">
              <p className="text-sm text-gray-500">总还款额</p>
              <p className="mt-1 text-2xl font-bold text-[#1A1A1A]">
                ¥{formatMoney(summary.totalPayment)}
              </p>
            </Card>
            <Card className="shadow-sm">
              <p className="text-sm text-gray-500">总利息</p>
              <p className="mt-1 text-2xl font-bold text-accent-500">
                ¥{formatMoney(summary.totalInterest)}
              </p>
            </Card>
          </div>

          <div className="flex items-center justify-between">
            <p className="flex items-center gap-1 text-sm text-gray-400">
              <Info className="h-4 w-4" />
              共 {m} 期（{years} 年），按 {ratePct}% 年利率计算
            </p>
            <Button icon={<Download className="h-4 w-4" />} onClick={exportExcel}>
              导出 Excel
            </Button>
          </div>

          <Card className="shadow-sm">
            <Table
              rowKey="month"
              columns={columns}
              dataSource={rows}
              size="small"
              pagination={{ pageSize: 24, showSizeChanger: false }}
              scroll={{ y: 480 }}
            />
          </Card>
        </>
      )}
    </div>
  );
}
