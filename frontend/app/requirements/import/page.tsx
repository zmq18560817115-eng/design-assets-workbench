"use client";

import Link from "next/link";
import { useState } from "react";
import { api, BriefImportPreview } from "@/lib/api";

const importFields = ["requirement_key","title","project_name","brief_source","product_category","product_name","channel","content_purpose","page_role","raw_requirement","canvas_ratio","business_priority","case_id","image_filename","image_sha256","relation_type","sequence_index","adoption_status","adoption_reason","reviewer"];
const fieldLabels: Record<string, string> = {
  requirement_key: "需求唯一编号", title: "需求标题", project_name: "项目名称", brief_source: "Brief来源",
  product_category: "产品品类", product_name: "产品名称", channel: "投放渠道", content_purpose: "内容用途",
  page_role: "页面角色", raw_requirement: "原始Brief正文", canvas_ratio: "画布比例", business_priority: "业务优先级",
  case_id: "案例编号", image_filename: "图片文件名", image_sha256: "图片指纹", relation_type: "图片关系",
  sequence_index: "图片顺序", adoption_status: "采用状态", adoption_reason: "采用原因", reviewer: "审核人",
};

export default function RequirementImportPage() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BriefImportPreview | null>(null);
  const [message, setMessage] = useState("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function dryRun() {
    if (!file) return;
    setBusy(true); setMessage("");
    try {
      const value = await api.previewRequirementImport(file, mapping);
      setPreview(value);
      if (!Object.keys(mapping).length) setMapping(Object.fromEntries(importFields.filter((field) => value.source_columns.includes(field)).map((field) => [field, field])));
    }
    catch (error) { setMessage(error instanceof Error ? error.message : "预览失败"); }
    finally { setBusy(false); }
  }

  async function execute() {
    if (!file || !preview || preview.has_blocking_errors) return;
    setBusy(true);
    try {
      const result = await api.executeRequirementImport(file, mapping);
      setMessage(`导入完成：新增需求 ${result.created_requirements} 条，新增关系 ${result.created_links} 条。新需求均为草稿。下一步：返回需求列表，检查并确认需求。`);
      setPreview(await api.previewRequirementImport(file, mapping));
    } catch (error) { setMessage(error instanceof Error ? error.message : "导入失败"); }
    finally { setBusy(false); }
  }

  return <div className="mx-auto max-w-6xl space-y-6">
    <header className="rounded-3xl bg-white p-7 shadow-sm">
      <p className="text-sm font-semibold text-accent">真实需求与最终发布图片</p>
      <h1 className="mt-2 text-3xl font-bold">导入需求文件</h1>
      <p className="mt-3 text-gray-600">支持 CSV 和 XLSX。系统会先预览检查，确认后只保存为草稿，不会直接进入正式案例检索。</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <a className="rounded-xl border border-line px-4 py-2.5" href="/api/business-requirement-links/template.csv">下载中文 CSV 模板</a>
        <a className="rounded-xl border border-line px-4 py-2.5" href="/api/business-requirement-links/template.xlsx">下载中文 Excel 模板</a>
        <Link className="rounded-xl border border-line px-4 py-2.5" href="/requirements">返回业务需求</Link>
      </div>
    </header>
    <section className="grid gap-4 rounded-3xl border border-line bg-white p-7 md:grid-cols-2">
      <div><h2 className="text-lg font-bold">如何从飞书导出</h2><ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-gray-700"><li>打开飞书多维表格或电子表格。</li><li>选择“文件 / 导出”，下载为 Excel（XLSX）或 CSV。</li><li>不要修改需求唯一编号；上传后先查看预览结果。</li></ol></div>
      <div><h2 className="text-lg font-bold">导入规则</h2><ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-gray-700"><li>必填：需求唯一编号、需求标题。</li><li>重复编号不会新建需求；字段冲突会阻止整批导入。</li><li>最终图片只按案例编号、精确文件名或图片指纹匹配。</li><li>导入完成后的下一步是“检查并确认需求”。</li></ul></div>
    </section>
    <section className="rounded-3xl bg-white p-7 shadow-sm">
      <label className="block font-semibold">选择 .xlsx 或 .csv 文件
        <input className="field mt-2" type="file" accept=".xlsx,.csv" onChange={(event) => { setFile(event.target.files?.[0] || null); setPreview(null); }} />
      </label>
      <button className="mt-4 rounded-xl bg-ink px-6 py-3 font-semibold text-white disabled:opacity-40" disabled={!file || busy} onClick={dryRun}>{busy ? "处理中…" : "导入前预览"}</button>
      {message && <p className="mt-4 rounded-xl bg-amber-50 p-3">{message}</p>}
    </section>
    {preview && <section className="rounded-3xl bg-white p-7 shadow-sm">
      <details className="mb-6 rounded-2xl border border-line p-5" open={preview.has_blocking_errors}><summary className="cursor-pointer text-lg font-bold">表格列对应</summary><p className="mt-2 text-sm text-gray-600">模板列名一致时无需修改；飞书导出列名不同时在这里逐项对应，再重新预览。技术字段代码默认隐藏。</p><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{importFields.map((field) => <label key={field} className="text-sm"><span className="font-semibold">{fieldLabels[field] || field}</span><select className="field mt-1" value={mapping[field] || ""} onChange={(event) => setMapping((current) => ({ ...current, [field]: event.target.value }))}><option value="">未对应</option>{preview.source_columns.map((column) => <option key={column} value={column}>{column}</option>)}</select></label>)}</div><details className="mt-4 text-xs text-gray-500"><summary>查看技术字段代码</summary><p className="mt-2 break-all">{importFields.join("、")}</p></details><button onClick={dryRun} className="mt-4 rounded-xl border border-line px-5 py-2.5 font-semibold">按当前对应重新预览</button></details>
      <div className="flex flex-wrap items-center justify-between gap-4"><div><h2 className="text-2xl font-bold">预览结果</h2><p className="mt-1 text-gray-600">共 {preview.row_count} 行；文件 SHA256：{preview.file_sha256}</p></div><button onClick={execute} disabled={busy || preview.has_blocking_errors} className="rounded-xl bg-accent px-6 py-3 font-bold text-white disabled:opacity-40">确认整批导入</button></div>
      <div className="mt-5 grid gap-3 sm:grid-cols-5">{Object.entries(preview.counts).map(([key, value]) => <div key={key} className="rounded-xl bg-canvas p-3"><div className="text-xs text-gray-500">{key}</div><b className="text-xl">{value}</b></div>)}</div>
      {preview.has_blocking_errors && <p className="mt-4 rounded-xl bg-red-50 p-3 text-red-800">存在严重错误，整批导入已禁用。请修正表格后重新预览。</p>}
      <div className="mt-5 overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">行</th><th>需求</th><th>Case</th><th>状态</th><th>问题</th></tr></thead><tbody>{preview.rows.map((row) => <tr key={row.row_number} className="border-t border-line"><td className="p-2">{row.row_number}</td><td>{row.values.title || "—"}</td><td>{row.case_id || "待匹配"}</td><td>{row.status === "ready" ? "可导入" : "阻断"}</td><td className="text-red-700">{row.errors.join("；") || "—"}</td></tr>)}</tbody></table></div>
      <p className="mt-4 text-sm text-gray-600">无法匹配的最终图片请先通过现有“素材中心”导入为公司成品案例，再回到这里用 Case ID 或精确 SHA 关联。</p>
    </section>}
  </div>;
}
