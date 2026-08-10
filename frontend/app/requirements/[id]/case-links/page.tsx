"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, RequirementCaseLink } from "@/lib/api";

export default function RequirementCaseLinksPage() {
  const { id } = useParams<{ id: string }>();
  const [items, setItems] = useState<RequirementCaseLink[]>([]);
  const [caseId, setCaseId] = useState("");
  const [message, setMessage] = useState("");
  const [form, setForm] = useState({ page_role: "", sequence_index: "1", adoption_status: "adopted", adoption_reason: "", reviewer: "" });
  const load = useCallback(() => api.requirementCaseLinks(id).then(setItems).catch((e) => setMessage(e.message)), [id]);
  useEffect(() => { void load(); }, [load]);
  async function create() {
    setMessage("");
    try {
      await api.createRequirementCaseLink(id, { case_id: Number(caseId), relation_type: "final_output", page_role: form.page_role, sequence_index: Number(form.sequence_index), adoption_status: form.adoption_status, adoption_reason: form.adoption_reason, reviewer: form.reviewer, source_ref: "manual-final-output" });
      setMessage("已加入待确认关系，尚未进入正式知识卡。"); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "保存失败"); }
  }
  async function verify(link: RequirementCaseLink) {
    try {
      await api.verifyRequirementCaseLink(link.id, { ...form, sequence_index: Number(form.sequence_index), confirmations: { brief_image_match: true, page_role: true, sequence: true, adoption_status: true, adoption_reason: true } });
      setMessage("关系已人工确认，可进入项目知识卡。"); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "确认失败"); }
  }
  const complete = Boolean(form.page_role && form.sequence_index && form.adoption_status && form.adoption_reason && form.reviewer);
  return <div className="mx-auto max-w-5xl space-y-6"><header className="rounded-3xl bg-white p-7 shadow-sm"><p className="text-sm font-semibold text-accent">需求 #{id}</p><h1 className="mt-2 text-3xl font-bold">参考与最终发布图片</h1><p className="mt-2 text-gray-600">只有人工确认的 company_published 最终图片才会进入项目知识卡。</p><Link href={`/requirements/${id}`} className="mt-4 inline-block rounded-xl border border-line px-4 py-2">返回需求</Link></header>
    {message && <p className="rounded-xl bg-amber-50 p-4">{message}</p>}
    <section className="rounded-3xl bg-white p-7 shadow-sm"><h2 className="text-xl font-bold">补充最终发布图片</h2><div className="mt-4 grid gap-4 md:grid-cols-2"><label>Case ID<input className="field mt-2" value={caseId} onChange={(e) => setCaseId(e.target.value)} /></label><label>页面角色<input className="field mt-2" value={form.page_role} onChange={(e) => setForm({ ...form, page_role: e.target.value })} /></label><label>图片顺序<input type="number" min="0" className="field mt-2" value={form.sequence_index} onChange={(e) => setForm({ ...form, sequence_index: e.target.value })} /></label><label>最终采用状态<input className="field mt-2" value={form.adoption_status} onChange={(e) => setForm({ ...form, adoption_status: e.target.value })} /></label><label className="md:col-span-2">采用原因<textarea className="field mt-2" value={form.adoption_reason} onChange={(e) => setForm({ ...form, adoption_reason: e.target.value })} /></label><label>审核人<input className="field mt-2" value={form.reviewer} onChange={(e) => setForm({ ...form, reviewer: e.target.value })} /></label></div><button disabled={!caseId || !complete} onClick={create} className="mt-5 rounded-xl bg-ink px-5 py-3 text-white disabled:opacity-40">加入待确认关系</button></section>
    <section className="rounded-3xl bg-white p-7 shadow-sm"><h2 className="text-xl font-bold">已有关系</h2><div className="mt-4 space-y-3">{items.map((link) => <article key={link.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line p-4"><div><b>Case {link.case_id}</b><p className="text-sm text-gray-600">{link.relation_type}｜{link.verification_status}｜{link.adoption_reason || "待补充原因"}</p></div>{link.relation_type === "final_output" && link.verification_status === "pending" && <button disabled={!complete} onClick={() => verify(link)} className="rounded-xl bg-accent px-4 py-2 text-white disabled:opacity-40">确认对应、角色、顺序与采用信息</button>}</article>)}</div></section>
  </div>;
}
