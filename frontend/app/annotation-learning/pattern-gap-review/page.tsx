"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useMemo, useState } from "react";

type Region = { id: string; type: "layout_block" | "product_image" | "main_text"; x: number; y: number; width: number; height: number };
type ReviewItem = {
  case_id: number; case_name: string; filename: string; product_category: string; role: "primary" | "fallback";
  similarity: number; image_url: string; image_exists: boolean; image_readable: boolean; source_type: string; traceable: boolean;
  annotation: null | { id: number; status: string; annotation_verified: boolean; structure_review_status: string; warnings: string[]; regions: Region[]; match_method: string };
  blueprint: null | { id: number; version: number; status: string; reading_flow: string; modules: Region[] };
  business_context_status: string; company_recommended: boolean; owner_confirmed: boolean; has_abnormal_boxes: boolean;
  blockers: string[]; can_confirm: boolean; system_suggestion: string; references: { case_id: number; name: string; image_url: string }[];
  formal_review_url: string;
};
type Decision = "evidence" | "mismatch" | "revise" | "";
type Draft = { checks: boolean[]; decision: Decision };

const colors: Record<string, string> = { layout_block: "#ef4444", product_image: "#1687ff", main_text: "#2fad38" };
const checkLabels = [
  "原图和案例对应正确",
  "产品区、文字区和排版区正确",
  "页面角色和阅读顺序正确",
  "确实属于多品选购或测评结构",
  "可以作为公司正式排版模式证据",
];

function FramePreview({ item }: { item: ReviewItem }) {
  const regions = item.annotation?.regions ?? item.blueprint?.modules ?? [];
  return <div className="relative overflow-hidden rounded-2xl bg-slate-100" style={{ aspectRatio: "1 / 1" }}>
    <Image src={item.image_url} alt={`${item.case_name}公司成品原图`} fill unoptimized className="object-contain" />
    {regions.map((region) => <span key={region.id} title={`${region.type} ${region.id}`} className="absolute box-border border-2" style={{
      left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%`,
      borderColor: colors[region.type] ?? "#64748b",
    }} />)}
  </div>;
}

export default function PatternGapReviewPage() {
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [selectedId, setSelectedId] = useState(367);
  const [drafts, setDrafts] = useState<Record<number, Draft>>({});
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/pattern-gap-review", { cache: "no-store" }).then(async (response) => {
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    }).then((data) => setItems(data.items ?? [])).catch((error) => setNotice(String(error)));
    const stored = window.localStorage.getItem("pattern-gap-review-drafts-v1");
    if (stored) setDrafts(JSON.parse(stored));
  }, []);

  const selected = useMemo(() => items.find((item) => item.case_id === selectedId) ?? items[0], [items, selectedId]);
  const draft = selected ? drafts[selected.case_id] ?? { checks: [false, false, false, false, false], decision: "" } : null;

  function saveDraft(next: Draft) {
    if (!selected) return;
    const updated = { ...drafts, [selected.case_id]: next };
    setDrafts(updated);
    window.localStorage.setItem("pattern-gap-review-drafts-v1", JSON.stringify(updated));
  }

  function decide(decision: Decision) {
    if (!selected || !draft) return;
    saveDraft({ ...draft, decision });
    setNotice(decision === "mismatch" && selected.case_id === 240
      ? "Case 240 已在本机草稿中标记为结构不符合，请继续审核备用 Case 241。"
      : "判断仅保存在当前浏览器草稿中，尚未写入任何正式审核状态。"
    );
    if (decision === "mismatch" && selected.case_id === 240) setSelectedId(241);
  }

  if (!selected || !draft) return <main className="p-8 text-lg">{notice || "正在加载4张补充证据……"}</main>;
  const allChecked = draft.checks.every(Boolean);
  const blocked = !selected.can_confirm;

  return <main className="mx-auto max-w-7xl space-y-6 p-6 text-slate-900">
    <header className="rounded-3xl bg-slate-950 p-7 text-white">
      <p className="text-sm font-semibold text-amber-300">真实需求补充证据 · 只含4张指定案例</p>
      <h1 className="mt-2 text-3xl font-bold">排版缺口人工审核</h1>
      <p className="mt-3 text-base text-slate-300">页面判断先保存在本机草稿；不会自动确认标注、公司推荐、负责人或正式模式。</p>
    </header>

    <nav className="grid gap-3 md:grid-cols-4" aria-label="审核案例">
      {items.map((item) => <button key={item.case_id} onClick={() => setSelectedId(item.case_id)} className={`rounded-2xl border p-4 text-left ${selected.case_id === item.case_id ? "border-indigo-600 bg-indigo-50" : "border-slate-200 bg-white"}`}>
        <span className="block font-bold">Case {item.case_id}{item.role === "fallback" ? " · 备用" : ""}</span>
        <span className="mt-1 block text-sm text-slate-600">{item.product_category} · {drafts[item.case_id]?.decision ? "已有草稿判断" : "待判断"}</span>
      </button>)}
    </nav>

    {selected.role === "fallback" && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 font-semibold">备用证据：仅当 Case 240 不适合时审核 Case 241。</div>}
    {notice && <div role="status" className="rounded-2xl bg-blue-50 p-4 text-blue-900">{notice}</div>}

    <section className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-4 rounded-3xl border bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-2xl font-bold">Case {selected.case_id} · {selected.filename}</h2><p className="mt-1 text-slate-600">{selected.product_category} · 与目标结构相似度 {(selected.similarity * 100).toFixed(1)}%</p></div><span className={`rounded-full px-3 py-1 text-sm font-bold ${selected.can_confirm ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{selected.can_confirm ? "基础标注可确认" : "需要先修订"}</span></div>
        <FramePreview item={selected} />
        <p className="text-sm text-slate-600">框线：红色为排版区，蓝色为产品区，绿色为主要文字区。</p>
        <details className="rounded-xl border p-4"><summary className="cursor-pointer font-semibold">查看技术信息</summary><dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>来源：{selected.source_type}</div><div>原图：{selected.image_readable ? "存在且可读取" : "不可读取"}</div>
          <div>标注：{selected.annotation ? `${selected.annotation.status} · ${selected.annotation.match_method}` : "缺失"}</div><div>Blueprint：{selected.blueprint ? `${selected.blueprint.status} · v${selected.blueprint.version}` : "缺失"}</div>
          <div>业务上下文：{selected.business_context_status}</div><div>公司推荐：{selected.company_recommended ? "已推荐" : "未推荐"}</div>
          <div>负责人确认：{selected.owner_confirmed ? "已确认" : "未确认"}</div><div>真实案例追溯：{selected.traceable ? "可追溯" : "不可追溯"}</div>
        </dl></details>
      </div>

      <div className="space-y-5">
        <section className="rounded-3xl border bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">目标结构参考</h2><div className="mt-4 grid grid-cols-2 gap-3">{selected.references.map((reference) => <div key={reference.case_id}><Image src={reference.image_url} alt={`目标结构 Case ${reference.case_id}`} width={320} height={320} unoptimized className="aspect-square w-full rounded-xl bg-slate-100 object-contain"/><p className="mt-1 text-sm font-semibold">Case {reference.case_id}</p></div>)}</div></section>
        <section className="rounded-3xl border bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">系统建议</h2><p className="mt-2 text-slate-700">{selected.system_suggestion}</p>{selected.blockers.length > 0 && <div className="mt-4 rounded-xl bg-rose-50 p-4"><strong>当前缺少的确认项</strong><ul className="mt-2 list-disc space-y-1 pl-5">{selected.blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul></div>}</section>
        <section className="rounded-3xl border bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">人工确认五项</h2><div className="mt-4 space-y-3">{checkLabels.map((label, index) => <label key={label} className="flex gap-3 rounded-xl border p-3"><input type="checkbox" checked={draft.checks[index]} onChange={(event) => saveDraft({ ...draft, checks: draft.checks.map((value, current) => current === index ? event.target.checked : value) })}/><span>{index + 1}. {label}</span></label>)}</div>
          <div className="mt-5 grid gap-3"><button disabled={blocked || !allChecked} title={blocked ? selected.blockers.join("；") : !allChecked ? "请先确认全部五项" : ""} onClick={() => decide("evidence")} className="rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white disabled:cursor-not-allowed disabled:opacity-40">确认作为补充证据</button><button disabled={blocked} title={blocked ? selected.blockers.join("；") : ""} onClick={() => decide("mismatch")} className="rounded-xl border border-rose-300 px-4 py-3 font-bold text-rose-800 disabled:cursor-not-allowed disabled:opacity-40">结构不符合</button><button onClick={() => decide("revise")} className="rounded-xl border border-amber-400 px-4 py-3 font-bold text-amber-900">需要修改框选</button></div>
          {blocked && <p className="mt-3 text-sm font-semibold text-rose-700">确认按钮已禁用：{selected.blockers.join("；")}</p>}
          <Link href={selected.formal_review_url} className="mt-4 inline-block font-semibold text-indigo-700 underline">打开现有案例与蓝图修订页面</Link>
        </section>
      </div>
    </section>
  </main>;
}
