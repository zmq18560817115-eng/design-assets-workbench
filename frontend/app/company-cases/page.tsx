"use client";

import { useEffect, useMemo, useState } from "react";
import { api, CaseOut } from "@/lib/api";
import { CaseCard } from "@/components/ui";

export default function CompanyCasesPage() {
  const [items, setItems] = useState<CaseOut[]>([]);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [message, setMessage] = useState("正在读取公司案例…");
  useEffect(() => {
    api.companyAssets().then((rows) => { setItems(rows); setMessage(""); }).catch((error) => setMessage(error.message));
  }, []);
  const categories = useMemo(() => Array.from(new Set(items.map((item) => item.product_category).filter(Boolean))).sort(), [items]);
  const visible = items.filter((item) => (!category || item.product_category === category) && (!query || `${item.name} ${item.product_category} ${item.content_purpose}`.toLowerCase().includes(query.toLowerCase())));
  return <div className="space-y-7"><header><p className="text-sm font-semibold text-accent">公司成品素材</p><h1 className="mt-1 text-3xl font-bold">公司案例</h1><p className="mt-2 text-gray-600">这里展示全部已入库的公司成品；正式案例推荐仍只使用已确认蓝图和业务信息的素材。</p></header>
    <div className="grid gap-3 rounded-2xl border border-line bg-white p-4 sm:grid-cols-[1fr_220px]"><input className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索案例"/><select className="field" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">全部品类</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></div>
    {message && <p>{message}</p>}<p className="text-sm text-gray-500">共 {visible.length} 个案例</p><div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{visible.map((item) => <CaseCard key={item.id} c={item}/>)}</div>
  </div>;
}
