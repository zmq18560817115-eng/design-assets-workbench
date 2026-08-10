"use client";

import { useEffect, useMemo, useState } from "react";
import { AcceptanceDecision, api, RealSearchHoldoutDataset } from "@/lib/api";
import { Card, Tag } from "@/components/ui";

const VERSION = "real-search-acceptance-v1";
const STORAGE_KEY = `${VERSION}:holdout-human-review-draft:v1`;
const REVIEWER = "张茗淇";
type Choice = AcceptanceDecision["relevance"];
type Draft = Record<string, { relevance?: Choice; reasons: string[]; notes: string }>;

const labels: Record<Choice, string> = {
  relevant: "适合作为参考",
  irrelevant: "不适合作为参考",
  uncertain: "暂时无法判断",
};
const reasons: Record<Choice, string[]> = {
  relevant: ["产品一致", "内容用途一致", "页面角色适合", "信息承载充分"],
  irrelevant: ["产品品类不一致", "内容用途不一致", "页面角色不一致", "信息承载不足", "触犯禁止项"],
  uncertain: ["缺少业务信息", "图片看不清", "需要设计负责人判断"],
};

function keyOf(requirementId: number, resultId: number) {
  return `${requirementId}:${resultId ? "case" : "none"}:${resultId}`;
}

export default function RealSearchHoldoutPage() {
  const [data, setData] = useState<RealSearchHoldoutDataset | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [index, setIndex] = useState(0);
  const [summary, setSummary] = useState(false);
  const [message, setMessage] = useState("");
  const [zoom, setZoom] = useState<{ url: string; alt: string } | null>(null);

  useEffect(() => { api.realSearchHoldout(VERSION).then(setData).catch((error) => setMessage(error.message)); }, []);
  useEffect(() => { try { const saved = localStorage.getItem(STORAGE_KEY); if (saved) setDraft(JSON.parse(saved)); } catch {} }, []);
  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); }, [draft]);

  const expectedKeys = useMemo(() => data ? data.tasks.flatMap((task) =>
    task.cases.length ? task.cases.map((item) => keyOf(task.requirement.id, item.id)) : [keyOf(task.requirement.id, 0)]
  ) : [], [data]);
  const allComplete = expectedKeys.length > 0 && expectedKeys.every((key) => draft[key]?.relevance);
  const completed = data ? data.tasks.filter((task) => {
    const keys = task.cases.length ? task.cases.map((item) => keyOf(task.requirement.id, item.id)) : [keyOf(task.requirement.id, 0)];
    return keys.every((key) => draft[key]?.relevance);
  }).length : 0;
  const setValue = (key: string, value: Draft[string]) => setDraft((current) => ({ ...current, [key]: value }));

  async function submit() {
    if (!data || !allComplete || !window.confirm("确认提交3条盲测需求的独立人工判断吗？")) return;
    const decisions: AcceptanceDecision[] = expectedKeys.map((key) => {
      const [requirementId, resultType, resultId] = key.split(":");
      const value = draft[key];
      return { requirement_id: Number(requirementId), result_type: resultType as "case" | "none", result_id: Number(resultId), relevance: value.relevance!, reasons: value.reasons, notes: value.notes };
    });
    try {
      const result = await api.submitRealSearchHoldout(VERSION, { reviewer: REVIEWER, decisions });
      setMessage(result.idempotent ? "人工验收结果已存在，本次没有重复写入。" : "人工验收结果已提交。之后仅统计，不在本轮调参。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "提交失败");
    }
  }

  if (!data) return <p>{message || "正在加载盲测任务…"}</p>;
  const task = data.tasks[index];
  const noResultKey = keyOf(task.requirement.id, 0);
  const counts = expectedKeys.reduce((value, key) => {
    const choice = draft[key]?.relevance;
    if (choice && !key.includes(":none:")) value[choice] += 1;
    return value;
  }, { relevant: 0, irrelevant: 0, uncertain: 0 } as Record<Choice, number>);

  return <div className="mx-auto max-w-7xl space-y-6 text-[16px]">
    <header>
      <p className="text-sm font-semibold text-accent">独立人工盲测</p>
      <h1 className="mt-1 text-3xl font-bold">真实需求公司案例验收</h1>
      <p className="mt-2 text-lg text-gray-600">共3条需求｜已完成{completed}条｜待判断{3 - completed}条</p>
      <p className="mt-2 rounded-xl bg-amber-50 p-3 text-sm">排版模式推荐本轮暂停：{data.pattern_pause_reason}</p>
    </header>
    <div className="grid gap-5 lg:grid-cols-[250px_1fr]">
      <aside className="space-y-3 lg:sticky lg:top-5 lg:self-start">
        <Card><strong>3条盲测任务</strong>{data.tasks.map((item, i) => {
          const keys = item.cases.length ? item.cases.map((entry) => keyOf(item.requirement.id, entry.id)) : [keyOf(item.requirement.id, 0)];
          const done = keys.every((key) => draft[key]?.relevance);
          return <button key={item.requirement.id} type="button" onClick={() => { setIndex(i); setSummary(false); }} className={`mt-3 w-full rounded-xl border p-3 text-left ${i === index && !summary ? "border-accent bg-accent/5" : "border-line"}`}><span className="mr-2">{done ? "✓" : "○"}</span>任务{i + 1}<span className="block truncate pl-6 text-sm text-gray-500">{item.requirement.title}</span></button>;
        })}</Card>
        <button type="button" onClick={() => setSummary(true)} className="w-full rounded-xl bg-gray-900 px-4 py-3 font-semibold text-white">查看最终汇总</button>
      </aside>
      <main className="min-w-0 space-y-6">
        {message && <div role="status" className="rounded-xl bg-amber-50 p-4">{message}</div>}
        {summary ? <Card>
          <h2 className="text-2xl font-bold">统一确认</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-emerald-50 p-4"><b>适合</b><div className="text-3xl font-bold">{counts.relevant}</div></div><div className="rounded-xl bg-rose-50 p-4"><b>不适合</b><div className="text-3xl font-bold">{counts.irrelevant}</div></div><div className="rounded-xl bg-amber-50 p-4"><b>不确定</b><div className="text-3xl font-bold">{counts.uncertain}</div></div></div>
          <p className="mt-5">尚未判断：{expectedKeys.filter((key) => !draft[key]?.relevance).length}项</p><p className="mt-2">审核人：<b>{REVIEWER}</b></p>
          {allComplete ? <button type="button" onClick={submit} className="mt-6 w-full rounded-xl bg-accent px-5 py-4 text-lg font-bold text-white">提交盲测人工验收结果</button> : <div className="mt-6 rounded-xl bg-gray-100 p-4">全部判断完成后才可统一提交。</div>}
        </Card> : <>
          <Card><p className="text-sm font-semibold text-accent">第一步：看真实需求</p><div className="mt-4 grid gap-4 md:grid-cols-2"><div><span className="text-gray-500">产品品类</span><div className="text-xl font-bold">{task.requirement.product_category}</div></div><div><span className="text-gray-500">需求标题</span><div className="text-xl font-bold">{task.requirement.title}</div></div><div><span className="text-gray-500">内容用途</span><div>{task.requirement.content_purpose}</div></div><div><span className="text-gray-500">页面角色</span><div>{task.requirement.page_role}</div></div><div><span className="text-gray-500">必须展示</span><div className="mt-1 flex flex-wrap gap-2">{task.requirement.required_modules_json.map((item) => <Tag key={item}>{item}</Tag>)}</div></div><div><span className="text-gray-500">禁止出现</span><div className="mt-1 flex flex-wrap gap-2">{task.requirement.forbidden_modules_json.map((item) => <Tag key={item}>{item}</Tag>)}</div></div></div><details className="mt-5"><summary className="cursor-pointer font-semibold">查看原始Brief</summary><p className="mt-3 whitespace-pre-wrap rounded-xl bg-gray-50 p-4 text-sm">{task.requirement.raw_requirement}</p></details></Card>
          {task.cases.length === 0 ? <Card><div className="py-12 text-center"><h2 className="text-2xl font-bold">当前公司素材库中，暂无符合该需求的公司案例。</h2><button type="button" onClick={() => setValue(noResultKey, { relevance: "relevant", reasons: ["当前没有合适结果"], notes: "" })} className={`mt-6 rounded-xl px-6 py-4 text-lg font-bold ${draft[noResultKey]?.relevance ? "bg-accent text-white" : "border-2 border-accent text-accent"}`}>{draft[noResultKey]?.relevance ? "✓ 已确认目前没有合适结果" : "当前没有合适结果"}</button></div></Card> : <section className="space-y-5"><h2 className="text-2xl font-bold">系统推荐公司案例</h2>{task.cases.map((item) => {
            const key = keyOf(task.requirement.id, item.id); const value = draft[key] || { reasons: [], notes: "" };
            return <Card key={item.id} className="overflow-hidden p-0"><div className="grid gap-5 p-5 lg:grid-cols-[minmax(280px,42%)_1fr]"><button type="button" onClick={() => setZoom({ url: item.image_url, alt: item.name })} className="relative min-h-72 overflow-hidden rounded-2xl bg-gray-100">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.image_url} alt={item.name} className="h-full min-h-72 w-full object-contain"/><span className="absolute bottom-3 right-3 rounded-full bg-black/70 px-3 py-2 text-white">放大查看</span></button><div className="space-y-4"><div><span className="text-gray-500">推荐案例 {item.rank}</span><h3 className="text-xl font-bold">{item.name}</h3></div><div><b>推荐原因</b><p className="mt-1 text-gray-700">{item.match_reasons.join("；") || "同品类已确认公司案例"}</p></div>{item.deduction_reasons.length > 0 && <div className="rounded-xl bg-amber-50 p-3"><b>需要注意</b><p>{item.deduction_reasons.join("；")}</p></div>}<div className="grid gap-2 sm:grid-cols-3">{(Object.keys(labels) as Choice[]).map((choice) => <button key={choice} type="button" aria-pressed={value.relevance === choice} onClick={() => setValue(key, { ...value, relevance: choice, reasons: [] })} className={`min-h-12 rounded-xl border-2 px-3 py-2 font-semibold ${value.relevance === choice ? "border-accent bg-accent text-white" : "border-line"}`}>{value.relevance === choice ? "✓ " : "○ "}{labels[choice]}</button>)}</div>{value.relevance && <><div className="flex flex-wrap gap-2">{reasons[value.relevance].map((reason) => <button key={reason} type="button" onClick={() => setValue(key, { ...value, reasons: value.reasons.includes(reason) ? value.reasons.filter((item) => item !== reason) : [...value.reasons, reason] })} className={`rounded-full border px-3 py-2 text-sm ${value.reasons.includes(reason) ? "border-accent bg-accent/10" : "border-line"}`}>{value.reasons.includes(reason) ? "✓ " : ""}{reason}</button>)}</div><input value={value.notes} onChange={(event) => setValue(key, { ...value, notes: event.target.value })} placeholder="可补充一句简短备注（选填）" className="w-full rounded-xl border border-line px-4 py-3"/></>}</div></div></Card>;
          })}</section>}
          <div className="sticky bottom-3 z-10 flex items-center justify-between rounded-2xl border bg-white/95 p-3 shadow-lg"><button type="button" disabled={index === 0} onClick={() => setIndex(index - 1)} className="rounded-xl border px-5 py-3 disabled:opacity-40">上一条</button><span>任务 {index + 1}/3</span><button type="button" disabled={index === 2} onClick={() => setIndex(index + 1)} className="rounded-xl bg-gray-900 px-5 py-3 text-white disabled:opacity-40">下一条</button></div>
        </>}
      </main>
    </div>
    {zoom && <div role="dialog" aria-modal="true" aria-label="案例大图" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-5"><button type="button" onClick={() => setZoom(null)} className="absolute right-5 top-5 rounded-full bg-white px-4 py-3 font-bold">关闭大图</button>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={zoom.url} alt={zoom.alt} className="max-h-[88vh] max-w-[94vw] rounded-xl object-contain"/></div>}
  </div>;
}
