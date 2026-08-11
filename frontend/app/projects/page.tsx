"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export default function ProjectsPage() {
  const [items, setItems] = useState<Array<{ id: number; name: string; description?: string }>>([]);
  const [error, setError] = useState("");
  useEffect(() => { api.knowledgeProjects().then(setItems).catch((e) => setError(e.message)); }, []);
  return <div><header><p className="text-sm font-semibold text-accent">真实需求＋最终发布图片</p><h1 className="mt-2 text-3xl font-bold">项目知识</h1><p className="mt-2 text-gray-600">这里只展示来源可追溯、且已人工确认采用公司最终发布图片的业务项目。</p></header>{error && <p className="mt-5 rounded-xl bg-red-50 p-4 text-red-700">加载失败：{error}</p>}<div className="mt-6 grid gap-4 md:grid-cols-2">{items.map((item) => <Link key={item.id} href={`/projects/${item.id}/knowledge`} className="rounded-2xl border border-line bg-white p-5 hover:border-accent"><h2 className="text-xl font-bold">{item.name}</h2><p className="mt-2 text-sm text-gray-600">{item.description || "查看真实需求和最终发布图片"}</p><p className="mt-4 text-sm font-semibold text-accent">打开知识卡 →</p></Link>)}</div><details className="mt-8 rounded-2xl border border-line bg-white p-4 text-sm text-gray-600"><summary className="cursor-pointer font-semibold text-gray-800">技术说明</summary><p className="mt-2">素材导入项目、测试项目、空项目和未形成有效最终图片关系的项目不会进入此日常入口。</p></details></div>;
}
