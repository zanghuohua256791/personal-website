import Link from "next/link";

const tools = [
  {
    href: "/toolbox/mortgage",
    icon: "🏠",
    title: "房贷计算器",
    description: "等额本息 / 等额本金对比，还款明细一键导出 Excel",
  },
  {
    href: "/toolbox/weight",
    icon: "⚖️",
    title: "体重记录",
    description: "记录每日体重，追踪变化趋势",
  },
  {
    href: "/toolbox/game-release",
    icon: "🎮",
    title: "游戏发售表",
    description: "Steam 即将发售的游戏列表",
  },
  {
    href: "/toolbox/game-ledger",
    icon: "💰",
    title: "游戏收支账本",
    description: "记录游戏买卖流水，追踪投入与盈亏",
  },
];

export default function ToolboxPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-4xl font-bold tracking-tight text-[#1A1A1A]">工具箱</h1>
      <p className="text-lg text-gray-500">实用小工具，提升日常效率</p>

      <div className="grid gap-6 pt-4 sm:grid-cols-2 lg:grid-cols-3">
        {tools.map((tool) => (
          <Link
            key={tool.href}
            href={tool.href}
            className="group rounded-xl bg-white p-6 shadow-sm ring-1 ring-black/5 transition-shadow hover:shadow-md"
          >
            <div className="mb-3 text-3xl">{tool.icon}</div>
            <h3 className="text-lg font-semibold text-[#1A1A1A]">{tool.title}</h3>
            <p className="mt-1 text-sm text-gray-400">{tool.description}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
