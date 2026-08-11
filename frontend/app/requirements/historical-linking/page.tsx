"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  api,
  BusinessRequirement,
  FinalOutputPageRoleReview,
  HistoricalCaseCandidate,
  HistoricalCandidatesResponse,
  HistoricalFinalOutputItem,
} from "@/lib/api";

const PAGE_ROLES = [
  ["封面引导", "cover_hook"],
  ["问题提出", "problem_statement"],
  ["产品展示", "product_display"],
  ["功能说明", "function_explanation"],
  ["参数对比", "parameter_comparison"],
  ["使用步骤", "usage_step"],
  ["服务保障", "service_assurance"],
  ["总结", "conclusion"],
  ["行动引导", "call_to_action"],
  ["其他", "other"],
] as const;
const CANDIDATE_PAGE_SIZE = 18;

function normalizedPageRole(value: string) {
  return PAGE_ROLES.find((role) => role[1] === value || role[0] === value)?.[1] || "";
}

type Selection = {
  candidate: HistoricalCaseCandidate;
  page_role: string;
  sequence_index: number;
  adoption_reason: string;
  other_reason: string;
};

type RoleDraft = { page_role: string; other_reason: string; sequence_index: number };

export default function HistoricalLinkingPage() {
  const [requirements, setRequirements] = useState<BusinessRequirement[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [data, setData] = useState<HistoricalCandidatesResponse | null>(null);
  const [selected, setSelected] = useState<Record<number, Selection>>({});
  const [search, setSearch] = useState("");
  const [candidatePage, setCandidatePage] = useState(1);
  const [reviewer, setReviewer] = useState("张茗淇");
  const [confirmed, setConfirmed] = useState(false);
  const [overTenConfirmed, setOverTenConfirmed] = useState(false);
  const [zoom, setZoom] = useState<HistoricalCaseCandidate | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [projectId, setProjectId] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [replacementReason, setReplacementReason] = useState("");
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [roleReview, setRoleReview] = useState<FinalOutputPageRoleReview | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<number, RoleDraft>>({});
  const [roleReviewer, setRoleReviewer] = useState("张茗淇");
  const [roleConfirmed, setRoleConfirmed] = useState(false);
  const [roleNotes, setRoleNotes] = useState("");
  const [roleCorrectionReason, setRoleCorrectionReason] = useState("");
  const [roleSubmitting, setRoleSubmitting] = useState(false);
  const [roleMessage, setRoleMessage] = useState("");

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
    setCandidatePage(1);
    setConfirmed(false);
    setOverTenConfirmed(false);
    setMessage("");
    setProjectId(null);
    setReplacementReason("");
    setReplaceConfirmed(false);
    setCustomMode(false);
    setRoleReview(null);
    setRoleDrafts({});
    setRoleConfirmed(false);
    setRoleNotes("");
    setRoleCorrectionReason("");
    setRoleMessage("");
    api.historicalLinkingCandidates(activeId).then(async (response) => {
      setData(response);
      const currentFinalItems = response.final_output_state.batches
        .flatMap((batch) => batch.items)
        .filter((item) => item.link.is_current
          && item.link.verification_status === "verified"
          && item.link.adoption_status === "adopted");
      const hasSequenceGap = currentFinalItems
        .map((item) => item.link.sequence_index)
        .sort((a, b) => Number(a) - Number(b))
        .some((value, index) => value !== index + 1);
      const needsRoleReview = hasSequenceGap || currentFinalItems
        .some((item) => !item.link.page_role || item.link.page_role === "other");
      if (needsRoleReview) {
        const review = await api.finalOutputPageRoleReview(activeId);
        setRoleReview(review);
        setRoleDrafts(Object.fromEntries(review.items.map((item) => [item.relation_id, {
          page_role: "",
          other_reason: "",
          sequence_index: item.suggested_sequence_index,
        }])));
        if (review.sequence_needs_review) {
          setRoleCorrectionReason("修正历史关联中的图片顺序缺口，并完成最终发布图片页面角色确认。");
        }
      }
    }).catch((cause) => setError(cause.message));
  }, [activeId]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data?.candidates ?? [];
    return (data?.candidates ?? []).filter((item) =>
      item.filename.toLowerCase().includes(term)
      || item.duplicate_case_ids.some((id) => String(id).includes(term))
    );
  }, [data, search]);
  const pageCount = Math.max(1, Math.ceil(visible.length / CANDIDATE_PAGE_SIZE));
  const pagedVisible = visible.slice((candidatePage - 1) * CANDIDATE_PAGE_SIZE, candidatePage * CANDIDATE_PAGE_SIZE);
  const selections = Object.values(selected).sort((a, b) => a.sequence_index - b.sequence_index);
  const outputState = data?.final_output_state;
  const replacing = Boolean(outputState?.current_count);
  const targetCount = outputState?.target_count ?? null;

  function fromOutput(item: HistoricalFinalOutputItem): HistoricalCaseCandidate {
    return {
      sha256: item.sha256,
      canonical_case_id: item.case_id,
      canonical_reason: "历史人工确认关系",
      duplicate_case_ids: [item.case_id],
      duplicate_count: 1,
      name: item.name,
      filename: item.filename,
      image_url: item.image_url,
      product_category: data?.requirement.product_category || "",
      page_role: normalizedPageRole(item.link.page_role),
    };
  }

  function selectBatch(batchId: string) {
    const batch = outputState?.batches.find((item) => item.batch_id === batchId);
    if (!batch || (targetCount && batch.items.length !== targetCount)) return;
    setSelected(Object.fromEntries(batch.items.map((item, index) => [item.case_id, {
      candidate: fromOutput(item),
      page_role: normalizedPageRole(item.link.page_role),
      sequence_index: index + 1,
      adoption_reason: item.link.adoption_reason || "",
      other_reason: "",
    }])));
    setCustomMode(false);
    setConfirmed(false);
    setReplaceConfirmed(false);
  }

  function toggle(candidate: HistoricalCaseCandidate) {
    setSelected((current) => {
      const next = { ...current };
      if (next[candidate.canonical_case_id]) delete next[candidate.canonical_case_id];
      else if (Object.keys(next).length < 20) {
        next[candidate.canonical_case_id] = {
          candidate,
          page_role: "",
          sequence_index: Object.keys(next).length + 1,
          adoption_reason: "",
          other_reason: "",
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
      const items = selections.map((item) => ({
          case_id: item.candidate.canonical_case_id,
          page_role: item.page_role,
          sequence_index: item.sequence_index,
          adoption_reason: item.adoption_reason,
          other_reason: item.other_reason,
      }));
      const result = replacing
        ? await api.replaceHistoricalLinks(activeId, {
            reviewer, confirmation: replaceConfirmed,
            replacement_reason: replacementReason, items,
          })
        : await api.submitHistoricalLinks(activeId, {
            reviewer, confirmation: confirmed,
            over_ten_confirmed: overTenConfirmed, items,
          });
      setMessage(result.idempotent ? "这些关系已经保存，本次没有重复写入。" : replacing ? "最终发布图片已安全替换，旧关系已保留在历史记录中。" : `已确认 ${result.created + result.updated} 张最终发布图片。`);
      setProjectId(result.project_id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "提交失败");
    } finally {
      setSubmitting(false);
    }
  }

  function updateRoleDraft(relationId: number, patch: Partial<RoleDraft>) {
    setRoleDrafts((current) => ({
      ...current,
      [relationId]: { ...current[relationId], ...patch },
    }));
    setRoleConfirmed(false);
    setRoleMessage("");
  }

  const roleReviewComplete = Boolean(roleReview?.items.length)
    && roleReview!.items.every((item) => {
      const draft = roleDrafts[item.relation_id];
      return Boolean(draft?.page_role) && (draft.page_role !== "other" || Boolean(draft.other_reason.trim()));
    })
    && !(roleReview!.items.length > 1 && roleReview!.items.every((item) => roleDrafts[item.relation_id]?.page_role === "other"))
    && roleReview!.items.map((item) => roleDrafts[item.relation_id]?.sequence_index)
      .sort((a, b) => Number(a) - Number(b))
      .every((value, index) => value === index + 1)
    && (!roleReview!.sequence_needs_review || Boolean(roleCorrectionReason.trim()));

  async function submitRoleReview() {
    if (!activeId || !roleReviewComplete || !roleReviewer.trim() || !roleConfirmed || !roleReview) return;
    setRoleSubmitting(true);
    setError("");
    setRoleMessage("");
    try {
      const result = await api.confirmFinalOutputPageRoles(activeId, {
        reviewer: roleReviewer,
        confirmation: roleConfirmed,
        notes: roleNotes,
        correction_reason: roleCorrectionReason,
        items: roleReview.items.map((item) => ({
          relation_id: item.relation_id,
          page_role: roleDrafts[item.relation_id].page_role,
          other_reason: roleDrafts[item.relation_id].other_reason,
          sequence_index: roleDrafts[item.relation_id].sequence_index,
        })),
      });
      setRoleMessage(result.idempotent ? "页面角色已经确认，本次没有重复写入。" : `已确认 ${result.updated} 张图片的页面角色。`);
      const refreshed = await api.finalOutputPageRoleReview(activeId);
      setRoleReview(refreshed);
      setRoleConfirmed(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "页面角色保存失败");
    } finally {
      setRoleSubmitting(false);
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

        {roleReview && <section className="rounded-3xl border-2 border-amber-400 bg-amber-50 p-7 shadow-sm">
          <p className="text-sm font-bold text-amber-800">页面角色待确认</p>
          <h2 className="mt-1 text-2xl font-bold">逐张核对最终发布图片的业务角色</h2>
          <p className="mt-2 text-gray-700">这里只显示需求2、3、9当前有效的最终发布图片。系统建议仅供参考，不会自动写入数据库，也不会替代人工选择。</p>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">{roleReview.items.map((item) => {
            const draft = roleDrafts[item.relation_id] || { page_role: "", other_reason: "", sequence_index: item.suggested_sequence_index };
            return <article key={item.relation_id} className="overflow-hidden rounded-2xl border border-amber-200 bg-white">
              <button type="button" onClick={() => setZoom({
                sha256: "", canonical_case_id: item.case_id, canonical_reason: "当前有效最终发布图片",
                duplicate_case_ids: [item.case_id], duplicate_count: 1, name: item.filename,
                filename: item.filename, image_url: item.image_url,
                product_category: roleReview.requirement.product_category || "", page_role: item.current_page_role,
              })} className="block h-72 w-full bg-gray-100">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.image_url} alt={item.filename} className="h-full w-full object-contain" />
              </button>
              <div className="space-y-4 p-5">
                <div className="grid gap-2 text-sm sm:grid-cols-2"><span><b>顺序：</b>{item.sequence_index}</span><span><b>Case ID：</b>{item.case_id}</span><span className="break-all sm:col-span-2"><b>文件名：</b>{item.filename}</span><span><b>当前角色：</b>{item.current_page_role_label}</span></div>
                <div className="rounded-xl bg-blue-50 p-3 text-sm"><b>系统建议：{item.suggested_page_role_label}</b><p className="mt-1 text-gray-600">依据：{item.suggestion_basis}</p></div>
                {roleReview.sequence_needs_review && <div className="rounded-xl bg-orange-50 p-3 text-sm"><b>系统顺序建议：第{item.suggested_sequence_index}张</b><p className="mt-1 text-gray-600">建议仅供参考，不会自动保存。</p></div>}
                {roleReview.sequence_needs_review && <label className="block font-semibold">人工调整顺序
                  <input type="number" min={1} max={roleReview.item_count} value={draft.sequence_index} onChange={(event) => updateRoleDraft(item.relation_id, { sequence_index: Number(event.target.value) })} className="mt-2 w-full rounded-xl border border-line px-4 py-3 font-normal" />
                </label>}
                <label className="block font-semibold">人工选择页面角色
                  <select value={draft.page_role} onChange={(event) => updateRoleDraft(item.relation_id, { page_role: event.target.value, other_reason: event.target.value === "other" ? draft.other_reason : "" })} className="mt-2 w-full rounded-xl border border-line px-4 py-3 font-normal">
                    <option value="">请选择（必填）</option>
                    {PAGE_ROLES.map(([label, value]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </label>
                {draft.page_role === "other" && <label className="block font-semibold">“其他”说明
                  <input value={draft.other_reason} onChange={(event) => updateRoleDraft(item.relation_id, { other_reason: event.target.value })} placeholder="请说明为什么无法归入现有角色" className="mt-2 w-full rounded-xl border border-line px-4 py-3 font-normal" />
                </label>}
              </div>
            </article>;
          })}</div>
          <div className="mt-6 rounded-2xl bg-white p-5">
            <h3 className="text-lg font-bold">提交前角色汇总</h3>
            <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">{roleReview.items.slice().sort((a, b) => (roleDrafts[a.relation_id]?.sequence_index || 0) - (roleDrafts[b.relation_id]?.sequence_index || 0)).map((item) => <div key={item.relation_id} className="rounded-lg bg-canvas p-3">第{roleDrafts[item.relation_id]?.sequence_index || "?"}张 · Case {item.case_id}<br/><b>{PAGE_ROLES.find((role) => role[1] === roleDrafts[item.relation_id]?.page_role)?.[0] || "尚未选择"}</b></div>)}</div>
            {!roleReviewComplete && <p className="mt-4 font-semibold text-red-600">请逐张选择角色；多图项目不能全部选择“其他”，选择“其他”必须说明原因。</p>}
            <label className="mt-5 block font-semibold">审核人<input value={roleReviewer} onChange={(event) => setRoleReviewer(event.target.value)} className="mt-2 block w-full rounded-xl border border-line px-4 py-3 sm:w-80" /></label>
            {roleReview.sequence_needs_review && <label className="mt-4 block font-semibold">修正原因（必填）<input value={roleCorrectionReason} onChange={(event) => { setRoleCorrectionReason(event.target.value); setRoleConfirmed(false); }} className="mt-2 block w-full rounded-xl border border-line px-4 py-3" /></label>}
            <label className="mt-4 block font-semibold">审核备注（选填）<input value={roleNotes} onChange={(event) => setRoleNotes(event.target.value)} className="mt-2 block w-full rounded-xl border border-line px-4 py-3" /></label>
            <label className="mt-5 flex items-start gap-3 text-lg"><input type="checkbox" checked={roleConfirmed} onChange={(event) => setRoleConfirmed(event.target.checked)} className="mt-1 h-5 w-5"/><span>已核对图片顺序、内容和真实Brief。</span></label>
            {roleMessage && <p className="mt-4 text-emerald-700">{roleMessage}</p>}
            <button type="button" onClick={submitRoleReview} disabled={roleSubmitting || !roleReviewComplete || !roleReviewer.trim() || !roleConfirmed} className="mt-5 rounded-xl bg-ink px-6 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{roleSubmitting ? "正在保存…" : "确认页面角色"}</button>
          </div>
        </section>}

        {data && outputState?.has_conflict && <section className="rounded-3xl border-2 border-red-500 bg-red-50 p-7 shadow-sm">
          <p className="text-sm font-bold text-red-700">发布图片冲突待处理</p>
          <h2 className="mt-1 text-2xl font-bold">发现多个已确认图片批次</h2>
          <p className="mt-2 text-gray-700">请保留一个完整批次，或从全部图片中自定义选择恰好 {targetCount} 张。点击最终确认前不会修改数据库。</p>
          <div className="mt-5 space-y-5">{outputState.batches.map((batch) => <div key={batch.batch_id} className="rounded-2xl border border-red-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><b>{batch.batch_id}批 · {batch.item_count}张</b><p className="text-sm text-gray-500">创建时间：{batch.created_at}</p></div>{batch.item_count === targetCount && <button type="button" onClick={() => selectBatch(batch.batch_id)} className="rounded-xl border border-accent px-4 py-2 font-semibold text-accent">保留{batch.batch_id}批</button>}</div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3 xl:grid-cols-5">{batch.items.map((item) => <button key={item.link.id} type="button" onClick={() => setZoom(fromOutput(item))} className="overflow-hidden rounded-xl border border-line bg-white text-left">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.image_url} alt={item.name} className="h-36 w-full bg-gray-100 object-contain"/><div className="space-y-1 p-3 text-xs"><b>Case {item.case_id}</b><p className="break-all">{item.filename}</p><p>顺序：{item.link.sequence_index ?? "未填"}</p><p>页面角色：{PAGE_ROLES.find((role) => role[1] === item.link.page_role)?.[0] || item.link.page_role || "未填"}</p></div></button>)}</div>
          </div>)}</div>
          <button type="button" onClick={() => { setSelected({}); setCustomMode(true); setConfirmed(false); setReplaceConfirmed(false); }} className="mt-5 rounded-xl bg-ink px-5 py-3 font-semibold text-white">自定义选择</button>
        </section>}

        <section className="rounded-3xl bg-white p-7 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-4"><div><h2 className="text-2xl font-bold">选择最终发布图片</h2><p className="mt-1 text-gray-600">只显示同品类 company_published 案例；完全相同SHA只显示一次。</p>{replacing && <p className="mt-2 font-semibold text-amber-700">该需求已有最终发布图片，本次操作将替换现有结果。</p>}{customMode && targetCount && <p className="mt-2 font-semibold text-accent">自定义选择：必须恰好选择 {targetCount} 张。</p>}</div><input value={search} onChange={(event) => { setSearch(event.target.value); setCandidatePage(1); }} placeholder="搜索 Case ID 或文件名" className="w-full rounded-xl border border-line px-4 py-3 sm:w-80" /></div>
          {selections.length > 0 && <div className="sticky top-4 z-20 mt-5 rounded-2xl border-2 border-accent bg-white/95 p-4 shadow-lg backdrop-blur"><div className="flex flex-wrap items-center justify-between gap-3"><div><b>已选择 {selections.length} 张</b><p className="text-sm text-gray-600">顺序：{selections.map((item) => `${item.sequence_index}. Case ${item.candidate.canonical_case_id}`).join(" · ")}</p></div><a href="#selection-review" className="rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-white">检查角色与冲突 →</a></div></div>}
          {!data && <p className="py-16 text-center">正在读取公司案例…</p>}
          {data && visible.length === 0 && <div className="py-16 text-center"><h3 className="text-xl font-bold">素材库中没有这张图片</h3><p className="mt-2 text-gray-600">可以先导入公司成品，完成后返回这里重新选择。</p><Link href="/assets" className="mt-5 inline-flex rounded-xl bg-ink px-5 py-3 text-white">前往素材中心导入公司成品</Link></div>}
          <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{pagedVisible.map((item) => {
            const checked = Boolean(selected[item.canonical_case_id]);
            return <article key={`${item.sha256}-${item.canonical_case_id}`} className={`overflow-hidden rounded-2xl border-2 ${checked ? "border-accent" : "border-line"}`}>
              <button type="button" onClick={() => setZoom(item)} className="relative block h-64 w-full bg-gray-100">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.image_url} alt={item.name} className="h-full w-full object-contain"/><span className="absolute bottom-3 right-3 rounded-full bg-black/70 px-3 py-1.5 text-sm text-white">放大查看</span></button>
              <div className="p-4"><h3 className="font-bold">{item.name}</h3><p className="mt-1 break-all text-sm text-gray-600">{item.filename}</p><p className="mt-2 text-sm">规范 Case {item.canonical_case_id}</p>{item.duplicate_count > 1 && <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm"><b>存在 {item.duplicate_count} 条重复Case</b><p className="mt-1">Case ID：{item.duplicate_case_ids.join("、")}</p></div>}<button type="button" onClick={() => toggle(item)} className={`mt-4 w-full rounded-xl px-4 py-3 font-semibold ${checked ? "bg-accent text-white" : "border border-accent text-accent"}`}>{checked ? "✓ 已选择为最终发布稿" : "选择这张图片"}</button><details className="mt-3 text-xs text-gray-500"><summary>查看技术信息</summary><p className="mt-2 break-all">SHA256：{item.sha256 || "本地文件不可计算"}</p><p className="mt-1">规范Case依据：{item.canonical_reason}</p></details></div>
            </article>;
          })}</div>
          {visible.length > CANDIDATE_PAGE_SIZE && <nav className="mt-6 flex items-center justify-center gap-4" aria-label="候选图片分页"><button disabled={candidatePage === 1} onClick={() => setCandidatePage((value) => Math.max(1, value - 1))} className="rounded-xl border border-line px-4 py-2 disabled:opacity-40">上一页</button><span className="text-sm">第 {candidatePage} / {pageCount} 页 · 共 {visible.length} 张</span><button disabled={candidatePage === pageCount} onClick={() => setCandidatePage((value) => Math.min(pageCount, value + 1))} className="rounded-xl border border-line px-4 py-2 disabled:opacity-40">下一页</button></nav>}
        </section>

        {selections.length > 0 && <section id="selection-review" className="scroll-mt-6 rounded-3xl bg-white p-7 shadow-sm">
          <h2 className="text-2xl font-bold">提交前确认</h2><p className="mt-2">需求：<b>{data?.requirement.title}</b> · 已选 <b>{selections.length}</b> 张</p>
          {selections.length > 10 && <div className="mt-4 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4"><b>已选择超过10张图片，请再次核对是否全部属于这个Brief。</b><label className="mt-3 flex gap-3"><input type="checkbox" checked={overTenConfirmed} onChange={(event) => setOverTenConfirmed(event.target.checked)}/>我已再次核对这 {selections.length} 张图片</label></div>}
          <div className="mt-5 space-y-4">{selections.map((item) => <div key={item.candidate.canonical_case_id} className="grid gap-4 rounded-2xl border border-line p-4 md:grid-cols-[120px_1fr_140px_1fr]">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={item.candidate.image_url} alt={item.candidate.name} className="h-28 w-full rounded-xl bg-gray-100 object-contain"/><div><b>{item.candidate.name}</b><p className="mt-1 text-sm">Case {item.candidate.canonical_case_id}</p>{item.candidate.duplicate_count > 1 && <p className="mt-1 text-xs text-amber-700">已从重复Case {item.candidate.duplicate_case_ids.join("、")} 中选择规范Case</p>}</div><div><label className="text-sm font-semibold">图片顺序</label><input type="number" min={1} value={item.sequence_index} onChange={(event) => update(item.candidate.canonical_case_id, { sequence_index: Number(event.target.value) })} className="mt-2 w-full rounded-xl border border-line px-3 py-2"/></div><div className="grid gap-3"><select value={item.page_role} onChange={(event) => update(item.candidate.canonical_case_id, { page_role: event.target.value, other_reason: event.target.value === "other" ? item.other_reason : "" })} className="rounded-xl border border-line px-3 py-2"><option value="">选择页面角色（必填）</option>{PAGE_ROLES.map(([label, value]) => <option key={value} value={value}>{label}</option>)}</select>{item.page_role === "other" && <input value={item.other_reason} onChange={(event) => update(item.candidate.canonical_case_id, { other_reason: event.target.value })} placeholder="选择其他时必须说明" className="rounded-xl border border-line px-3 py-2"/>}<input value={item.adoption_reason} onChange={(event) => update(item.candidate.canonical_case_id, { adoption_reason: event.target.value })} placeholder="采用原因（选填）" className="rounded-xl border border-line px-3 py-2"/></div></div>)}</div>
          <div className="mt-6 rounded-2xl bg-canvas p-5"><label className="block font-semibold">审核人</label><input value={reviewer} onChange={(event) => setReviewer(event.target.value)} className="mt-2 w-full rounded-xl border border-line px-4 py-3 sm:w-80"/>{replacing && <label className="mt-4 block font-semibold">替换原因<input value={replacementReason} onChange={(event) => { setReplacementReason(event.target.value); setReplaceConfirmed(false); }} className="mt-2 block w-full rounded-xl border border-line px-4 py-3" placeholder="请说明为什么替换现有发布图片"/></label>}<label className="mt-5 flex items-start gap-3 text-lg"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1 h-5 w-5"/><span>我确认所选图片是该Brief对应的最终发布稿。</span></label>{replacing && <label className="mt-4 flex items-start gap-3 text-lg"><input type="checkbox" checked={replaceConfirmed} onChange={(event) => setReplaceConfirmed(event.target.checked)} className="mt-1 h-5 w-5"/><span>已确认这是该Brief真实最终发布图片，并同意替换当前结果。</span></label>}</div>
          {error && <p className="mt-4 text-red-600">{error}</p>}{message && <p className="mt-4 text-emerald-700">{message}</p>}
          <div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={submit} disabled={submitting || !confirmed || !reviewer.trim() || selections.some((item) => !item.page_role.trim() || item.sequence_index < 1 || (item.page_role === "other" && !item.other_reason.trim())) || (selections.length > 1 && selections.every((item) => item.page_role === "other")) || new Set(selections.map((item) => item.sequence_index)).size !== selections.length || selections.map((item) => item.sequence_index).sort((a, b) => a - b).some((value, index) => value !== index + 1) || (targetCount !== null && outputState?.has_conflict && selections.length !== targetCount) || (replacing && (!replaceConfirmed || !replacementReason.trim())) || (selections.length > 10 && !overTenConfirmed)} className="rounded-xl bg-ink px-6 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">{submitting ? "正在提交…" : replacing ? "确认替换最终发布图片" : "确认并保存最终发布图片"}</button>{projectId && <Link href={`/projects/${projectId}/knowledge`} className="rounded-xl border border-accent px-6 py-3 font-semibold text-accent">查看项目知识卡</Link>}</div>
        </section>}
      </main>
    </div>
    {zoom && <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-6" onClick={() => setZoom(null)}><button type="button" className="absolute right-6 top-6 rounded-full bg-white px-4 py-2 font-bold" onClick={() => setZoom(null)}>关闭</button>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={zoom.image_url} alt={zoom.name} className="max-h-[90vh] max-w-[92vw] object-contain"/></div>}
  </div>;
}
