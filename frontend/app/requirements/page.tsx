"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, BusinessRequirement } from "@/lib/api";

export default function RequirementsPage() {
  const [items, setItems] = useState<BusinessRequirement[]>([]);
  const [error, setError] = useState("");
  useEffect(() => { api.dailyBusinessRequirements().then(setItems).catch((e)=>setError(e.message)); }, []);
  const statusLabel = (status: string) => status === "confirmed" ? "已确认" : status === "draft" ? "待检查" : "处理中";
  return <div>
    <div className="flex items-end justify-between">
      <div><div className="text-xs uppercase tracking-[.2em] text-gray-400">Business requirements</div><h1 className="mt-2 text-3xl font-bold">业务需求</h1><p className="mt-2 text-gray-600">从真实Brief开始，检查并确认后进入公司案例检索。</p></div>
      <div className="flex flex-wrap gap-3"><Link href="/requirements/historical-linking" className="rounded-xl border border-accent bg-white px-5 py-3 text-sm font-semibold text-accent">关联历史发布图片</Link><Link href="/requirements/import" className="rounded-xl border border-line bg-white px-5 py-3 text-sm">导入需求文件</Link><Link href="/requirements/new" className="rounded-xl bg-ink px-5 py-3 text-sm text-white">创建需求</Link></div>
    </div>
    {error && <p className="mt-5 text-red-500">{error}</p>}
    <div className="mt-6 space-y-3">{items.map((item)=>
      <Link key={item.id} href={`/requirements/${item.id}`} className="block rounded-2xl border border-line bg-white p-5 hover:border-accent">
        <div className="flex justify-between gap-4"><div><div className="font-semibold">{item.title}</div><div className="mt-2 text-sm text-gray-500">{item.product_category || "未填品类"} · {item.channel || "未填渠道"} · {item.content_purpose || "未填目的"}</div><div className="mt-3 text-sm font-semibold text-accent">{item.status === "draft" ? "下一步：检查并确认需求 →" : "下一步：查看公司案例 →"}</div></div><span className="h-fit rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-700">{statusLabel(item.status)}</span></div>
      </Link>
    )}</div>
  </div>;
}
