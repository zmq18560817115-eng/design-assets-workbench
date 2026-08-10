"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, DailyWorkbench } from "@/lib/api";
import { Card } from "@/components/ui";

export default function Dashboard() {
  const [data, setData] = useState<DailyWorkbench | null>(null);
  useEffect(() => {
    api.dailyWorkbench().then(setData).catch(() => setData(null));
  }, []);
  const cards = [
    ["待确认业务需求", data?.pending_requirements ?? 0],
    ["可执行检索的需求", data?.searchable_requirements ?? 0],
    ["最近检索记录", data?.recent_runs.length ?? 0],
    ["待提交人工反馈", data?.pending_feedback ?? 0],
  ] as const;
  const continueHref = data?.continue_requirement_id
    ? `/requirements/${data.continue_requirement_id}/layout-search`
    : "/requirements";
  return <div className="space-y-8">
    <header className="rounded-[28px] bg-ink px-8 py-10 text-white md:px-12">
      <div className="text-xs uppercase tracking-[.22em] text-white/60">Daily case search</div>
      <h1 className="mt-3 text-4xl font-semibold">真实需求，查找公司案例</h1>
      <p className="mt-3 text-base text-white/70">确认需求后，系统使用 ranking-v2 推荐最多5个公司案例，再由设计师统一提交反馈。</p>
      <div className="mt-7 flex flex-wrap gap-3">
        <Link href="/requirements/new" className="inline-flex rounded-xl bg-white px-6 py-3 text-sm font-semibold text-ink">新建业务需求</Link>
        <Link href={continueHref} className="inline-flex rounded-xl border border-white/30 px-6 py-3 text-sm font-semibold text-white">继续上次检索</Link>
      </div>
    </header>
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map(([label,count]) => <Card key={label}><div className="text-3xl font-semibold">{count}</div><div className="mt-2 text-sm text-gray-500">{label}</div></Card>)}
    </section>
    <section>
      <h2 className="text-xl font-bold">最近检索</h2>
      <div className="mt-4 space-y-3">
        {(data?.recent_runs || []).slice(0, 5).map((run) => <Link key={run.run_id} href={`/requirements/${run.requirement_id}/layout-search`} className="flex items-center justify-between rounded-2xl border border-line bg-white p-5 hover:border-accent"><div><div className="font-semibold">{run.requirement_title}</div><div className="mt-1 text-sm text-gray-500">推荐 {run.case_count} 个公司案例</div></div><span className="text-sm">{run.feedback_complete ? "✓ 已完成反馈" : "待提交反馈"}</span></Link>)}
        {data && data.recent_runs.length === 0 && <Card>尚无日常检索记录，请先创建并确认业务需求。</Card>}
      </div>
    </section>
  </div>;
}
