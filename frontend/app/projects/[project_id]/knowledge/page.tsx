"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ProjectKnowledge } from "@/lib/api";

const PAGE_ROLE_LABELS: Record<string, string> = {
  cover_hook: "封面引导", problem_statement: "问题提出", product_display: "产品展示",
  function_explanation: "功能说明", parameter_comparison: "参数对比", usage_step: "使用步骤",
  service_assurance: "服务保障", conclusion: "总结", call_to_action: "行动引导", other: "其他",
};

export default function ProjectKnowledgePage() {
  const { project_id } = useParams<{ project_id: string }>();
  const [data, setData] = useState<ProjectKnowledge | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.projectKnowledge(project_id).then(setData).catch((e) => setError(e.message)); }, [project_id]);
  if (error) return <p className="text-red-600">{error}</p>;
  if (!data) return <p>正在读取项目知识…</p>;
  return <div className="mx-auto max-w-6xl space-y-6"><header className="rounded-3xl bg-white p-7 shadow-sm"><p className="text-sm font-semibold text-accent">项目知识卡</p><h1 className="mt-2 text-3xl font-bold">{data.project.name}</h1><div className="mt-5 flex gap-3"><a href={`/api/projects/${project_id}/knowledge.md`} className="rounded-xl bg-ink px-5 py-3 text-white">导出 Obsidian Markdown</a><Link href="/projects" className="rounded-xl border border-line px-5 py-3">返回项目</Link></div></header>
    <section className="rounded-3xl bg-white p-7 shadow-sm"><h2 className="text-2xl font-bold">原始业务需求</h2><div className="mt-4 space-y-4">{data.requirements.length ? data.requirements.map((row) => <article key={row.id} className="rounded-2xl bg-canvas p-5"><Link href={`/requirements/${row.id}`} className="font-bold text-accent">{row.title}</Link><p className="mt-2 whitespace-pre-wrap text-sm">{row.raw_requirement || "待补充"}</p><p className="mt-2 text-sm text-gray-600">{row.product_name || "待补充产品"}｜{row.channel || "待补充渠道"}｜{row.content_purpose || "待补充用途"}</p></article>) : <p>待补充</p>}</div></section>
    <section className="rounded-3xl bg-white p-7 shadow-sm"><h2 className="text-2xl font-bold">已确认发布图片</h2>{!data.published_cases.length && <p className="mt-3 text-gray-600">待补充：尚无 verified 的最终发布图片关系。</p>}<div className="mt-5 grid gap-5 md:grid-cols-2">{data.published_cases.map((row) => <article key={row.link.id} className="overflow-hidden rounded-2xl border border-line"><a href={row.case.image?.url} target="_blank" rel="noreferrer" className="block bg-gray-100">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={row.case.image?.url} alt={row.case.name} className="h-96 w-full object-contain" /></a><div className="p-5"><h3 className="font-bold">{row.link.sequence_index ?? "—"}. {row.case.name}</h3><p className="mt-2 text-sm">页面角色：{PAGE_ROLE_LABELS[row.link.page_role] || row.link.page_role || "待补充"}</p><p className="mt-1 text-sm">采用原因：{row.link.adoption_reason || "待补充"}</p><p className="mt-1 text-sm">审核人：{row.link.reviewer || "待补充"}</p><details className="mt-3 text-sm"><summary>查看结构与来源</summary><pre className="mt-2 overflow-auto whitespace-pre-wrap">{JSON.stringify({ blueprint: row.blueprint, context: row.context, keep: row.keep_methods, avoid: row.avoid_issues }, null, 2)}</pre></details></div></article>)}</div></section>
    <section className="rounded-3xl bg-white p-7 shadow-sm"><h2 className="text-2xl font-bold">参考与修改前后关系</h2><div className="mt-4 space-y-3">{data.case_relations.filter((row) => row.link.relation_type !== "final_output").map((row) => <div key={row.link.id} className="rounded-xl bg-canvas p-4"><b>{row.link.relation_type} · Case {row.case.id}</b><p className="mt-1 text-sm">{row.link.adoption_reason || "待补充"}</p></div>)}</div></section>
  </div>;
}
