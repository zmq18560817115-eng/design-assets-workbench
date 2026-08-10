"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export default function ProjectsPage() {
  const [items, setItems] = useState<Array<{ id: number; name: string; description?: string }>>([]);
  const [error, setError] = useState("");
  useEffect(() => { api.projects().then(setItems).catch((e) => setError(e.message)); }, []);
  return <div><header><p className="text-sm font-semibold text-accent">真实需求＋最终发布图片</p><h1 className="mt-2 text-3xl font-bold">项目知识</h1><p className="mt-2 text-gray-600">知识卡由已确认关系动态生成，未确认内容会明确显示待补充。</p></header>{error && <p className="mt-5 text-red-600">{error}</p>}<div className="mt-6 grid gap-4 md:grid-cols-2">{items.map((item) => <Link key={item.id} href={`/projects/${item.id}/knowledge`} className="rounded-2xl border border-line bg-white p-5 hover:border-accent"><h2 className="text-xl font-bold">{item.name}</h2><p className="mt-2 text-sm text-gray-600">{item.description || "查看真实需求和最终发布图片"}</p></Link>)}</div></div>;
}
