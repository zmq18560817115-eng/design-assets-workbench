"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, BusinessRequirement, ProjectOut } from "@/lib/api";

const required: Array<[keyof BusinessRequirement, string]> = [
  ["title", "需求标题"],
  ["raw_requirement", "飞书原需求"],
  ["project_id", "对应项目"],
  ["product_category", "产品品类"],
  ["product_name", "产品名称"],
  ["channel", "投放渠道"],
  ["content_purpose", "内容用途"],
  ["page_role", "页面角色"],
  ["canvas_ratio", "画布比例"],
  ["brief_source", "真实Brief来源"],
  ["reviewer", "审核人"],
];

const moduleLabels: Record<string, string> = {
  main_title: "主标题",
  subtitle: "副标题",
  body_text: "正文",
  product_image: "产品图",
  person_image: "人物图",
  scene_image: "场景图",
  selling_point: "核心卖点",
  feature_list: "功能列表",
  parameter_table: "参数对比",
  price: "价格",
  logo: "品牌标识",
  cta: "行动引导",
  footnote: "补充说明",
};

function sourceLink(value: string | undefined) {
  if (!value) return "";
  try {
    const parsed = JSON.parse(value) as { url?: string };
    return parsed.url || "";
  } catch {
    return value.startsWith("http") ? value : "";
  }
}

function moduleText(values: string[]) {
  return values.map((value) => moduleLabels[value] || value).join("、");
}

export default function RequirementDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [item, setItem] = useState<BusinessRequirement | null>(null);
  const [projects, setProjects] = useState<ProjectOut[]>([]);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.businessRequirement(id).then(setItem).catch((error) => setMessage(error.message));
    api.projects()
      .then(setProjects)
      .catch((error) => setMessage(`项目列表读取失败：${error.message}`))
      .finally(() => setProjectsLoaded(true));
  }, [id]);

  const missing = useMemo(
    () => item ? required.filter(([key]) => {
      if (key === "project_id") {
        return !item.project_id
          || (projectsLoaded && !projects.some((project) => project.id === item.project_id));
      }
      return !item[key];
    }).map(([, label]) => label) : [],
    [item, projects, projectsLoaded]
  );

  if (!item) return <p>{message || "正在读取需求…"}</p>;

  const confirmed = item.status === "confirmed";
  const briefUrl = sourceLink(item.brief_source);
  const update = <K extends keyof BusinessRequirement>(key: K, value: BusinessRequirement[K]) =>
    setItem((current) => current ? { ...current, [key]: value } : current);

  async function save() {
    if (!item) return;
    setSaving(true);
    setMessage("");
    try {
      const updated = await api.updateBusinessRequirement(id, item);
      setItem(updated);
      setMessage("核对结果已保存。下一步可确认需求。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  async function confirm() {
    if (!item || missing.length) return;
    setSaving(true);
    setMessage("");
    try {
      const updated = await api.confirmBusinessRequirement(id, item.reviewer || "");
      setItem(updated);
      setMessage("需求已正式确认，现在可以进入公司案例推荐。");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "确认失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-28 text-base">
      <header className="rounded-3xl bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-accent">真实Brief确认</p>
            <h1 className="mt-2 text-3xl font-bold">{item.title}</h1>
            <p className="mt-3 text-gray-600">
              {confirmed ? "✓ 已确认，可以查找公司案例" : missing.length ? `还需补充 ${missing.length} 项` : "信息已完整，等待最终确认"}
            </p>
          </div>
          <Link href="/requirements" className="rounded-xl border border-line px-4 py-2.5 text-sm">
            返回需求列表
          </Link>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <ProgressItem number="1" label="查看飞书原需求" done={Boolean(item.raw_requirement)} />
          <ProgressItem number="2" label="核对系统整理结果" done={missing.length === 0} />
          <ProgressItem number="3" label="确认并查看案例" done={confirmed} />
        </div>
      </header>

      {message && <p className="rounded-2xl bg-amber-50 p-4 text-amber-800">{message}</p>}

      <section className="rounded-3xl border border-line bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-accent">第一步</p>
            <h2 className="mt-1 text-2xl font-bold">查看飞书原需求</h2>
          </div>
          {briefUrl && <a href={briefUrl} target="_blank" rel="noreferrer" className="rounded-xl border border-line px-4 py-2.5 font-semibold text-accent">打开飞书原文 ↗</a>}
        </div>
        <div className="mt-5 grid gap-4 rounded-2xl bg-canvas p-5 sm:grid-cols-2">
          <Summary label="产品品类" value={item.product_category} />
          <Summary label="涉及产品" value={item.product_name} />
          <Summary label="内容用途" value={item.content_purpose} />
          <Summary label="业务优先级" value={item.business_priority} optional />
        </div>
        <details className="mt-4 rounded-2xl border border-line p-4">
          <summary className="cursor-pointer font-semibold">展开查看完整Brief</summary>
          <p className="mt-4 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-xl bg-gray-50 p-4 leading-7 text-gray-700">{item.raw_requirement}</p>
        </details>
      </section>

      <section className="rounded-3xl border border-line bg-white p-6">
        <p className="font-semibold text-accent">第二步</p>
        <h2 className="mt-1 text-2xl font-bold">检查系统有没有理解错</h2>
        <p className="mt-2 text-gray-600">只需要核对下面的中文业务信息。没有依据的内容不要猜，可以暂时留空。</p>

        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <Field label="对应项目" required hint="请选择这条需求实际所属的业务项目">
            <select
              className="field"
              value={item.project_id || ""}
              disabled={confirmed || !projectsLoaded}
              onChange={(event) => update("project_id", event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">{projectsLoaded ? "请选择项目" : "正在读取项目…"}</option>
              {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
            </select>
            {projectsLoaded && item.project_id && !projects.some((project) => project.id === item.project_id) && (
              <p className="mt-2 text-sm text-amber-700">原来关联的项目已经无效，请重新选择项目并保存。</p>
            )}
          </Field>
          <Field label="产品品类" required>
            <input className="field" value={item.product_category} disabled={confirmed} onChange={(event) => update("product_category", event.target.value)} />
          </Field>
          <Field label="产品名称或参与对比的产品" required>
            <textarea className="field min-h-24" value={item.product_name || ""} disabled={confirmed} onChange={(event) => update("product_name", event.target.value)} />
          </Field>
          <Field label="投放渠道" required hint="这条内容最终会投放到哪里？">
            <select className="field" value={item.channel} disabled={confirmed} onChange={(event) => update("channel", event.target.value)}>
              <option value="">请选择渠道</option>
              {["小红书", "电商详情", "产品海报", "社交媒体", "活动宣传", "内部提案", "其他"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </Field>
          <Field label="内容用途" required hint="例如：多品测评、1v1测评、选购攻略">
            <input className="field" value={item.content_purpose} disabled={confirmed} onChange={(event) => update("content_purpose", event.target.value)} />
          </Field>
          <Field label="页面角色" required hint="例如：参数对比、选购建议、单品介绍">
            <input className="field" list="page-role-options" value={item.page_role || ""} disabled={confirmed} onChange={(event) => update("page_role", event.target.value)} />
            <datalist id="page-role-options">
              {["参数对比", "选购建议", "单品介绍", "功能说明", "使用说明", "封面"].map((value) => <option key={value} value={value} />)}
            </datalist>
          </Field>
          <Field label="画布比例" required>
            <select className="field" value={item.canvas_ratio} disabled={confirmed} onChange={(event) => update("canvas_ratio", event.target.value)}>
              <option value="">请选择比例</option>
              {["3:4", "1:1", "4:3", "9:16", "16:9"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </Field>
          <Field label="业务优先级" hint="Brief未明确时可以暂不填写">
            <select className="field" value={item.business_priority || ""} disabled={confirmed} onChange={(event) => update("business_priority", event.target.value)}>
              <option value="">暂未明确</option>
              {["T0", "T1", "T2", "T3"].map((value) => <option key={value}>{value}</option>)}
            </select>
          </Field>
          <Field label="审核人" required>
            <input className="field" value={item.reviewer || ""} disabled={confirmed} placeholder="填写实际确认人" onChange={(event) => update("reviewer", event.target.value)} />
          </Field>
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <Summary label="必须展示的内容" value={moduleText(item.required_modules_json)} optional emptyText="Brief未单独整理" />
          <Summary label="禁止出现的内容" value={moduleText(item.forbidden_modules_json)} optional emptyText="Brief未单独整理" />
        </div>

        {!confirmed && (
          <button onClick={save} disabled={saving} className="mt-6 rounded-xl bg-ink px-6 py-3 font-semibold text-white disabled:opacity-40">
            {saving ? "正在保存…" : "保存核对结果"}
          </button>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-white p-6">
        <p className="font-semibold text-accent">第三步</p>
        <h2 className="mt-1 text-2xl font-bold">确认需求并查看公司案例</h2>
        {confirmed ? (
          <div className="mt-5 rounded-2xl bg-emerald-50 p-5">
            <p className="font-semibold text-emerald-800">✓ 这条需求已经确认</p>
            <p className="mt-1 text-emerald-800">下一步由系统推荐公司案例，再由设计师选择适合的参考。</p>
            <div className="mt-4 flex flex-wrap gap-3"><Link href={`/requirements/${id}/layout-search`} className="inline-flex rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white">进入公司案例推荐 →</Link><Link href={`/requirements/${id}/case-links`} className="inline-flex rounded-xl border border-emerald-700 px-6 py-3 font-semibold text-emerald-800">管理参考与最终发布图片</Link></div>
          </div>
        ) : missing.length ? (
          <div className="mt-5 rounded-2xl bg-amber-50 p-5">
            <p className="font-semibold text-amber-900">暂时不能确认，还缺少：</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {missing.map((value) => <li key={value}>○ {value}</li>)}
            </ul>
            <p className="mt-4 text-sm text-amber-800">请在第二步补齐并保存，按钮就会恢复。</p>
          </div>
        ) : (
          <div className="mt-5 rounded-2xl bg-emerald-50 p-5">
            <p className="font-semibold text-emerald-900">信息已经完整，请最后确认内容无误。</p>
            <button onClick={confirm} disabled={saving} className="mt-4 rounded-xl bg-emerald-700 px-6 py-3 font-semibold text-white disabled:opacity-40">确认需求并进入案例推荐</button>
          </div>
        )}
      </section>

      <details className="rounded-2xl border border-line bg-white p-5 text-sm text-gray-600">
        <summary className="cursor-pointer font-semibold text-gray-800">查看技术信息</summary>
        <dl className="mt-4 grid gap-3 md:grid-cols-2">
          <Tech label="需求ID" value={item.id} />
          <Tech label="项目ID" value={item.project_id || "未关联"} />
          <Tech label="内部状态" value={item.status} />
          <Tech label="信息密度" value={item.information_density || "未设置"} />
          <Tech label="必需模块代码" value={item.required_modules_json.join(", ") || "无"} />
          <Tech label="禁止模块代码" value={item.forbidden_modules_json.join(", ") || "无"} />
          <Tech label="创建时间" value={item.created_at} />
          <Tech label="更新时间" value={item.updated_at} />
        </dl>
        <pre className="mt-4 overflow-auto rounded-xl bg-gray-50 p-4 text-xs">{item.brief_source || "无来源记录"}</pre>
      </details>
    </div>
  );
}

function ProgressItem({ number, label, done }: { number: string; label: string; done: boolean }) {
  return <div className={`rounded-2xl border p-4 ${done ? "border-emerald-200 bg-emerald-50" : "border-line bg-gray-50"}`}>
    <div className="flex items-center gap-3"><span className={`grid size-8 place-items-center rounded-full font-bold ${done ? "bg-emerald-700 text-white" : "bg-white text-gray-600"}`}>{done ? "✓" : number}</span><span className="font-semibold">{label}</span></div>
  </div>;
}

function Field({ label, hint, required = false, children }: { label: string; hint?: string; required?: boolean; children: React.ReactNode }) {
  return <label className="block"><span className="font-semibold">{label}{required && <span className="ml-1 text-rose-600">*</span>}</span>{hint && <span className="ml-2 text-sm text-gray-500">{hint}</span>}<div className="mt-2">{children}</div></label>;
}

function Summary({ label, value, optional = false, emptyText = "待人工确认" }: { label: string; value?: string; optional?: boolean; emptyText?: string }) {
  return <div><div className="text-sm text-gray-500">{label}{optional && "（可选）"}</div><div className={`mt-1 font-semibold ${value ? "text-ink" : "text-amber-700"}`}>{value || emptyText}</div></div>;
}

function Tech({ label, value }: { label: string; value: string | number }) {
  return <div><dt className="text-gray-400">{label}</dt><dd className="mt-1 break-all">{value}</dd></div>;
}
