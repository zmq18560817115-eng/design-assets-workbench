"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  BusinessRequirement,
  HistoricalCaseCandidate,
  HistoricalCandidatesResponse,
} from "@/lib/api";

type Selection = {
  candidate: HistoricalCaseCandidate;
  page_role: string;
  sequence_index: number;
  adoption_reason: string;
};

export default function HistoricalLinkingPage() {
  const [requirements, setRequirements] = useState<BusinessRequirement[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [data, setData] = useState<HistoricalCandidatesResponse | null>(null);
  const [selected, setSelected] = useState<Record<number, Selection>>({});
  const [search, setSearch] = useState("");
  const [reviewer, setReviewer] = useState("张茗淇");
  const [confirmed, setConfirmed] = useState(false);
  const [overTenConfirmed, setOverTenConfirmed] = useState(false);
  const [zoom, setZoom] = useState<HistoricalCaseCandidate | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [projectId, setProjectId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.historicalLinkingRequirements().then((rows) => {
      setRequirements(rows);
      setActiveId((current) => current ?? rows[0]?.id ?? null);
    }).catch((cause) => setError(cause.message));
  }, []);

  useEffect(() => {
    if (!activeId) return;
    setData(null);
    setSelected({});
    setSearch("");
    setConfirmed(false);
    setOverTenConfirmed(false);
    setMessage("");
    setProjectId(null);
    api.historicalLinkingCandidates(activeId).then(setData).catch((cause) => setError(cause.message));
  }, [activeId]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data?.candidates ?? [];
    return (data?.candidates ?? []).filter((item) =>
      item.filename.toLowerCase().includes(term)
      || item.duplicate_case_ids.some((id) => String(id).includes(term))
    );
  }, [data, search]);
  const selections = Object.values(selected).sort((a, b) => a.sequence_index - b.sequence_index);

  function toggle(candidate: HistoricalCaseCandidate) {
    setSelected((current) => {
      const next = { ...current };
      if (next[candidate.canonical_case_id]) delete next[candidate.canonical_case_id];
      else if (Object.keys(next).length < 20) {
        next[candidate.canonical_case_id] = {
          candidate,
          page_role: candidate.page_role || data?.requirement.page_role || "",
          sequence_index: Object.keys(next).length + 1,
          adoption_reason: "",
        };
      }
      return next;
    });
    setConfirmed(false);
  }

  function update(caseId: number, patch: Partial<Selection>) {
    setSelected((current) => ({ ...current, [caseId]: { ...current[caseId], ...patch } }));
    setConfirmed(false);
  }

  async function submit() {
    if (!activeId || !confirmed || !reviewer.trim()) return;
    setError("");
    setMessage("");
    setSubmitting(true);
    try {
      const result = await api.submitHistoricalLinks(activeId, {
        reviewer,
        confirmation: confirmed,
        over_ten_confirmed: overTenConfirmed,
        items: selections.map((item) => ({
          case_id: item.candidate.canonical_case_id,
          page_role: item.page_role,
          sequence_index: item.sequence_index,
          adoption_reason: item.adoption_reason,
        })),
      });
      setMessage(result.idempotent ? "这些关系已经保存，本次没有重复写入。" : `已确认 ${result.created + result.updated} 张最终发布图片。`);
      setProjectId(result.project_id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  }

  return <div className="mx-auto max-w-[1500px] space-y-6">
    <header className="rounded-3xl bg-white p-7 shadow-sm">
      <p className="text-sm font-semibold text-accent">历史项目知识整理</p>
      <h1 className="mt-1 text-3xl font-bold">关联历史发布图片</h1>
      <p className="mt-2 text-gray-600">先看真实Brief，再从同品类公司案例中选择真正的最终发布稿。系统不会自动判断。</p>
      <Link href="/requirements" className="mt-4 inline-flex rounded-xl border border-line px-4 py-2">返回业务需求</Link>
    </header>

    <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
      <aside className="h-fit rounded-3xl bg-white p-4 shadow-sm lg:sticky lg:top-5">
        <h2 className="px-2 text-lg font-bold">已确认真实需求（{requirements.length}）</h2>
        <div className="mt-3 space-y-2">{requirements.map((item) => <button key={item.id} type="button" onClick={() => setActiveId(item.id)} className={`w-full rounded-2xl border p-4 text-left ${activeId === item.id ? "border-accent bg-accent/10" : "border-line"}`}><span className="text-xs text-gray-500">需求 {item.id} · {item.product_category}</span><strong className="mt-1 block">{item.title}</strong></button>)}</div>
      </aside>

      <main className="min-w-0 space-y-6">
        {data && <section className="rounded-3xl bg-white p-7 shadow-sm">
          <p className="text-sm text-gray-500">当前真实Brief</p>
          <h2 className="mt-1 text-2xl font-bold">{data.requirement.title}</h2>
          <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <span><b>产品品类：</b>{data.requirement.product_category || "待补充"}</span>
            <span><b>产品范围：</b>{data.requirement.product_name || "待补充"}</span>
            <span><b>内容用途：</b>{data.requirement.content_purpose || "待补充"}</span>
            <span><b>页面角色：</b>{data.requirement.page_role || "待补充"}</span>
          </div>
          <details className="mt-5 rounded-2xl bg-canvas p-4"><summary className="cursor-pointer font-semibold">查看原始Brief正文</summary><p className="mt-3 whitespace-pre-wrap leading-7">{data.requirement.raw_requirement || "暂无正文"}</p></details>
        </section>}

        <section className="rounded-3xl bg-white p-7 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-bold">选择最终发布图片</h2><p className="mt-1 text-gray-600">只显示同品类 company_published 案例；完全相同SHA只显示一次。</p></div><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索 Case ID 或文件名" className="w-full rounded-xl border border-line px-4 py-3 sm:w-80" /></div>
          {!data && <p className="py-16 text-center">正在读取公司案例…</p>}
          {data && visible.length === 0 && <div className="py-16 text-center"><h3 className="text-xl font-bold">素材库中没有这张图片</h3><p className="mt-2 text-gray-600">可以先导入公司成品，完成后返回这里重新选择。</p><Link href="/assets" className="mt-5 inline-flex rounded-xl bg-ink px-5 py-3 text-white">前往素材中心导入公司成品</Link></div>}
          <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{visible.map((item) => {
            const checked = Boolean(selected[item.canonical_case_id]);
            return <article key={`${item.sha256}-${item.canonical_case_id}`} className={`overflow-hidden rounded-2xl border-2 ${checked ? "border-accent" : "border-line"}`}>
              <button type="button" onClick={() => setZoom(item)} className="relative block h-64 w-full bg-gray-100">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.image_url} alt={item.name} className="h-full w-full object-contain"/><span className="absolute bottom-3 right-3 rounded-full bg-black/70 px-3 py-1.5 text-sm text-white">放大查看</span></button>
              <div className="p-4"><h3 className="font-bold">{item.name}</h3><p className="mt-1 break-all text-sm text-gray-600">{item.filename}</p><p className="mt-2 text-sm">规范 Case {item.canonical_case_id}</p>{item.duplicate_count > 1 && <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm"><b>存在 {item.duplicate_count} 条重复Case</b><p className="mt-1">Case ID：{item.duplicate_case_ids.join("、")}</p></div>}<button type="button" onClick={() => toggle(item)} className={`mt-4 w-full rounded-xl px-4 py-3 font-semibold ${checked ? "bg-accent text-white" : "border border-accent text-accent"}`}>{checked ? "✓ 已选择为最终发布稿" : "选择这张图片"}</button><details className="mt-3 text-xs text-gray-500"><summary>查看技术信息</summary><p className="mt-2 break-all">SHA256：{item.sha256 || "本地文件不可计算"}</p><p className="mt-1">规范Case依据：{item.canonical_reason}</p></details></div>
            </article>;
          })}</div>
        </section>

        {selections.length > 0 && <section className="rounded-3xl bg-white p-7 shadow-sm">
          <h2 className="text-2xl font-bold">提交前确认</h2><p className="mt-2">需求：<b>{data?.requirement.title}</b> · 已选 <b>{selections.length}</b> 张</p>
          {selections.length > 10 && <div className="mt-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4"><b>已选择超过10张图片，请再次核对是否全部属于这个Brief。</b><label className="mt-3 flex gap-3"><input type="checkbox" checked={overTenConfirmed} onChange={(event) => setOverTenConfirmed(event.target.checked)}/>我已再次核对这 {selections.length} 张图片</label></div>}
          <div className="mt-5 space-y-4">{selections.map((item) => <div key={item.candidate.canonical_case_id} className="grid gap-4 rounded-2xl border border-line p-4 md:grid-cols-[120px_1fr_140px_1fr]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.candidate.image_url} alt={item.candidate.name} className="h-28 w-full rounded-xl bg-gray-100 object-contain"/><div><b>{item.candidate.name}</b><p className="mt-1 text-sm">Case {item.candidate.canonical_case_id}</p>{item.candidate.duplicate_count > 1 && <p className="mt-1 text-xs text-amber-700">已从重复Case {item.candidate.duplicate_case_ids.join("、")} 中选择规范Case</p>}</div><div><label className="text-sm font-semibold">图片顺序</label><input type="number" min={1} value={item.sequence_index} onChange={(event) => update(item.candidate.canonical_case_id, { sequence_index: Number(event.target.value) })} className="mt-2 w-full rounded-xl border border-line px-3 py-2"/></div><div className="grid gap-3"><input value={item.page_role} onChange={(event) => update(item.candidate.canonical_case_id, { page_role: event.target.value })} placeholder="页面角色（必填）" className="rounded-xl border border-line px-3 py-2"/><input value={item.adoption_reason} onChange={(event) => update(item.candidate.canonical_case_id, { adoption_reason: event.target.value })} placeholder="采用原因（选填）" className="rounded-xl border border-line px-3 py-2"/></div></div>)}</div>
          <div className="mt-6 rounded-2xl bg-canvas p-5"><label className="block font-semibold">审核人</label><input value={reviewer} onChange={(event) => setReviewer(event.target.value)} className="mt-2 w-full rounded-xl border border-line px-4 py-3 sm:w-80"/><label className="mt-5 flex items-start gap-3 text-lg"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 h-5 w-5"/><span>我确认所选图片是该Brief对应的最终发布稿。</span></label></div>
          {error && <p className="mt-4 text-red-600">{error}</p>}{message && <p className="mt-4 text-emerald-700">{message}</p>}
          <div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={submit} disabled={submitting || !confirmed || !reviewer.trim() || selections.some((item) => !item.page_role.trim() || item.sequence_index < 1) || (selections.length > 10 && !overTenConfirmed)} className="rounded-xl bg-ink px-6 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{submitting ? "正在提交…" : "确认并保存最终发布图片"}</button>{projectId && <Link href={`/projects/${projectId}/knowledge`} className="rounded-xl border border-accent px-6 py-3 font-semibold text-accent">查看项目知识卡</Link>}</div>
        </section>}
      </main>
    </div>
    {zoom && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-6" onClick={() => setZoom(null)}><button type="button" className="absolute right-6 top-6 rounded-full bg-white px-4 py-2 font-bold" onClick={() => setZoom(null)}>关闭</button>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={zoom.image_url} alt={zoom.name} className="max-h-[90vh] max-w-[92vw] object-contain"/></div>}
  </div>;
}
