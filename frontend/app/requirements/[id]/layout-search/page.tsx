"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, BusinessRequirement, CaseOut, LayoutSearchResponse, LayoutSearchResult } from "@/lib/api";

type Decision = "relevant" | "partially_relevant" | "irrelevant";
type Draft = Record<number, { relevance: Decision; notes: string }>;

const labels: Record<Decision, string> = {
  relevant: "采用参考",
  irrelevant: "不适合",
  partially_relevant: "不确定",
};

export default function RequirementLayoutSearchPage() {
  const { id } = useParams<{ id: string }>();
  const [requirement, setRequirement] = useState<BusinessRequirement | null>(null);
  const [result, setResult] = useState<LayoutSearchResponse | null>(null);
  const [details, setDetails] = useState<Record<number, CaseOut>>({});
  const [reviewer, setReviewer] = useState("");
  const [draft, setDraft] = useState<Draft>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const storageKey = `daily-search-draft:${id}`;

  async function show(value: LayoutSearchResponse) {
    setResult(value);
    const rows = await Promise.all(value.cases.map(async (item) => {
      try { return await api.case(item.id); } catch { return null; }
    }));
    setDetails(Object.fromEntries(rows.filter(Boolean).map((row) => [(row as CaseOut).id, row as CaseOut])));
    if (value.feedback?.length) {
      setDraft(Object.fromEntries(value.feedback.map((item) => [item.result_id, { relevance: item.relevance, notes: item.notes || "" }])));
      setReviewer(value.feedback[0].reviewer);
    }
  }

  useEffect(() => {
    api.businessRequirement(id).then((value) => {
      setRequirement(value);
      setReviewer(value.reviewer || "");
    }).catch((error) => setMessage(error.message));
    const saved = window.localStorage.getItem(storageKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as { reviewer?: string; draft?: Draft };
        if (parsed.reviewer) setReviewer(parsed.reviewer);
        if (parsed.draft) setDraft(parsed.draft);
      } catch { /* ignore an invalid local draft */ }
    }
    api.latestDailySearch(id).then(show).catch(() => undefined);
  }, [id, storageKey]);

  useEffect(() => {
    window.localStorage.setItem(storageKey, JSON.stringify({ reviewer, draft }));
  }, [draft, reviewer, storageKey]);

  async function search() {
    setLoading(true);
    setMessage("");
    try {
      const value = await api.dailySearch(id);
      await show(value);
      setMessage(value.cases.length ? `已找到 ${value.cases.length} 个公司案例。` : "暂无合适公司案例。" );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "案例检索失败");
    } finally {
      setLoading(false);
    }
  }

  const completed = Object.keys(draft).filter((key) => result?.cases.some((item) => item.id === Number(key))).length;
  const allDone = Boolean(result?.cases.length) && completed === result?.cases.length && Boolean(reviewer.trim());
  const submitted = useMemo(() => Boolean(result?.feedback?.length), [result]);

  async function submit() {
    if (!result || !allDone) return;
    setLoading(true);
    try {
      const response = await api.submitDailySearchFeedback(result.search_run_id, {
        reviewer: reviewer.trim(),
        decisions: result.cases.map((item) => ({
          result_id: item.id,
          rank: item.rank,
          relevance: draft[item.id].relevance,
          notes: draft[item.id].notes,
        })),
      });
      window.localStorage.removeItem(storageKey);
      setResult({ ...result, feedback: result.cases.map((item) => ({
        result_type: "case", result_id: item.id, rank: item.rank,
        relevance: draft[item.id].relevance, reviewer: reviewer.trim(), notes: draft[item.id].notes,
      })) });
      setMessage(response.idempotent ? "反馈已经提交，本次没有重复写入。" : "全部反馈已提交。" );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "反馈提交失败");
    } finally {
      setLoading(false);
    }
  }

  if (!requirement) return <p>{message || "正在读取需求…"}</p>;

  return <div className="mx-auto max-w-6xl space-y-6 pb-28">
    <header className="rounded-3xl bg-white p-7 shadow-sm">
      <p className="text-sm font-semibold text-accent">公司案例检索 · ranking-v2</p>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div><h1 className="text-3xl font-bold">{requirement.title}</h1><p className="mt-2 text-gray-600">查看最多5个公司案例，完成判断后统一提交。</p></div>
        <Link href={`/requirements/${id}`} className="rounded-xl border border-line px-4 py-2.5">返回业务需求</Link>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-4">
        <Summary label="产品品类" value={requirement.product_category} />
        <Summary label="内容用途" value={requirement.content_purpose} />
        <Summary label="页面角色" value={requirement.page_role || "未填写"} />
        <Summary label="判断进度" value={`${completed}/${result?.cases.length || 0}`} />
      </div>
      {!result && <button onClick={search} disabled={loading || requirement.status !== "confirmed"} className="mt-6 rounded-xl bg-ink px-6 py-3 font-semibold text-white disabled:opacity-40">{loading ? "正在检索…" : "查找公司案例"}</button>}
      {requirement.status !== "confirmed" && <p className="mt-3 text-amber-800">需求确认后才能检索。</p>}
      {message && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}
    </header>

    {result?.cases.map((item) => <CaseRecommendation key={item.id} item={item} detail={details[item.id]} value={draft[item.id]} disabled={submitted} onChange={(value) => setDraft((current) => ({ ...current, [item.id]: value }))} />)}

    {result && result.cases.length === 0 && <div className="rounded-3xl bg-white p-12 text-center"><h2 className="text-2xl font-bold">暂无合适公司案例</h2><p className="mt-2 text-gray-600">系统已排除跨品类、非公司成品和不符合禁止项的结果。</p></div>}

    {result && result.cases.length > 0 && <div className="sticky bottom-4 rounded-2xl border border-line bg-white/95 p-5 shadow-xl backdrop-blur">
      <div className="flex flex-wrap items-end gap-4">
        <label className="min-w-64 flex-1 font-semibold">审核人<input className="field mt-2" value={reviewer} disabled={submitted} onChange={(event) => setReviewer(event.target.value)} placeholder="填写实际判断人" /></label>
        <button onClick={submit} disabled={!allDone || loading || submitted} className="rounded-xl bg-accent px-7 py-3 font-bold text-white disabled:opacity-40">{submitted ? "✓ 反馈已提交" : "统一提交全部反馈"}</button>
      </div>
      {!allDone && !submitted && <p className="mt-3 text-sm text-gray-600">还需完成 {Math.max(0, result.cases.length - completed)} 个判断，并填写审核人。</p>}
    </div>}

    {result && <details className="rounded-2xl border border-line bg-white p-5 text-sm text-gray-600"><summary className="cursor-pointer font-semibold text-gray-800">查看技术信息</summary><div className="mt-3 grid gap-2 sm:grid-cols-2"><p>运行ID：{result.search_run_id}</p><p>检索版本：{result.scoring_version}</p><p>使用场景：{result.usage_mode}</p><p>排版模式与外部参考：不参与日常结果</p></div></details>}
  </div>;
}

function CaseRecommendation({ item, detail, value, disabled, onChange }: { item: LayoutSearchResult; detail?: CaseOut; value?: { relevance: Decision; notes: string }; disabled: boolean; onChange: (value: { relevance: Decision; notes: string }) => void }) {
  return <article className="overflow-hidden rounded-3xl border border-line bg-white shadow-sm"><div className="grid gap-0 lg:grid-cols-[minmax(360px,48%)_1fr]">
    <a href={detail?.image?.url} target="_blank" rel="noreferrer" className="grid min-h-[30rem] place-items-center bg-gray-100">{detail?.image ? <><span className="sr-only">点击图片放大</span>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={detail.image.url} alt={detail.name || item.name} className="max-h-[38rem] w-full object-contain" /></> : "图片加载中…"}</a>
    <div className="p-7"><p className="text-sm font-semibold text-accent">推荐案例 {item.rank}</p><h2 className="mt-1 text-2xl font-bold">{detail?.name || item.name}</h2><dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2"><Info label="产品品类" value={detail?.product_category || "—"} /><Info label="内容用途" value={item.content_purpose || detail?.content_purpose || "—"} /><Info label="页面角色" value={item.page_role || detail?.page_role || "—"} /></dl>
      <div className="mt-5 rounded-2xl bg-emerald-50 p-4"><b>推荐原因</b><p className="mt-2 text-sm leading-6">{(item.match_reasons || []).slice(0, 4).join("；") || "同品类、已确认公司案例"}</p></div>
      <div className="mt-6 grid gap-3 sm:grid-cols-3">{(["relevant", "irrelevant", "partially_relevant"] as Decision[]).map((choice) => <button key={choice} disabled={disabled} onClick={() => onChange({ relevance: choice, notes: value?.notes || "" })} className={`rounded-xl border-2 px-4 py-3 font-semibold ${value?.relevance === choice ? "border-accent bg-accent text-white" : "border-line"}`}>{value?.relevance === choice ? "✓ " : ""}{labels[choice]}</button>)}</div>
      {value && <input disabled={disabled} value={value.notes} onChange={(event) => onChange({ ...value, notes: event.target.value })} className="field mt-4" placeholder="补充说明（选填）" />}
      <details className="mt-5 rounded-xl border border-line p-4 text-sm text-gray-600"><summary className="cursor-pointer font-semibold text-gray-800">查看技术信息</summary><div className="mt-2"><p>内部案例ID：{item.id}</p><p>算法分数：{item.total_score}</p><p>蓝图ID：{item.source_blueprint_ids.join("、")}</p></div></details>
    </div>
  </div></article>;
}

function Summary({ label, value }: { label: string; value: string }) { return <div className="rounded-2xl bg-canvas p-4"><div className="text-sm text-gray-500">{label}</div><div className="mt-1 font-bold">{value || "—"}</div></div>; }
function Info({ label, value }: { label: string; value: string }) { return <div><dt className="text-gray-500">{label}</dt><dd className="mt-1 font-semibold">{value}</dd></div>; }
