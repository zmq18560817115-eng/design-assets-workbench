# 当前阶段：真实Brief与发布图片知识库V1（日常业务使用）

本文件是项目当前阶段的唯一执行依据。历史阶段文档仅供追溯，不作为当前任务或验收标准。

## 产品唯一目标

设计师收到真实Brief后，检索公司历史发布案例；项目完成后关联最终发布图片，形成可复用的公司项目知识。

## 唯一业务主线

```text
真实Brief导入
→ 业务字段确认
→ ranking-v2检索公司案例
→ 人工选择参考并反馈
→ 设计完成
→ 关联最终发布图片
→ 填写顺序与页面角色
→ 形成项目知识卡
→ 服务下一次同类需求
```

系统与AI负责：

- 整理有真实依据的需求字段，未知内容保持待确认。
- 使用 `layout-search-ranking-v2` 检索并排序公司案例。
- 提供页面角色建议，但不替代人工确认。
- 记录人工选择、反馈和追加式审核历史。
- 从现有Brief、Project、Case、Blueprint、Context及已确认关系动态生成项目知识卡。

人工负责：

- 确认真实Brief及业务字段。
- 判断推荐参考案例是否适合。
- 确认真实最终发布图片。
- 确认图片顺序和页面角色。
- 决定最终设计是否发布。

## V1正式成果

| 项目 | 当前结果 |
|---|---:|
| 真实Brief | 10条 |
| 完整项目知识条目 | 10条 |
| 真实Project知识卡 | 4个 |
| 当前有效最终图片关系 | 78条 |
| 历史失效关系 | 16条 |
| 重复有效关系 | 0条 |
| 顺序冲突 | 0条 |
| 页面角色 | 全部人工确认 |
| 审核人 | 张茗淇 |
| SQLite完整性 | `ok` |

Brief、Project、Case和图片均可追溯；项目知识卡与Obsidian Markdown导出正常。历史失效关系保留审计记录，但不进入当前知识卡。

`layout-search-ranking-v2` 公司案例检索已经通过正式验收：Top 5准确率90%，跨品类推荐0，禁止项违规0。日常检索只使用 `company_published + verified LayoutBlueprint + verified CaseBusinessContext`，默认最多返回5个公司案例；无合格结果时明确返回“暂无合适公司案例”。

## 日常入口

| 操作 | 页面 |
|---|---|
| 导入真实需求 | `http://127.0.0.1:3100/requirements/import` |
| 查看并确认真实需求 | `http://127.0.0.1:3100/requirements` |
| 检索公司案例 | `http://127.0.0.1:3100/requirements/{需求ID}/layout-search` |
| 关联最终发布图片、确认顺序与角色 | `http://127.0.0.1:3100/requirements/historical-linking` |
| 查看项目知识卡 | `http://127.0.0.1:3100/projects` |
| 查看单个项目知识卡 | `http://127.0.0.1:3100/projects/{项目ID}/knowledge` |
| 导出Markdown | 项目知识卡中的“导出 Obsidian Markdown”，接口 `/api/projects/{项目ID}/knowledge.md` |

## 正式数据边界

- 日常搜索快照使用 `scoring_version=layout-search-ranking-v2` 和 `usage_mode=daily_use`。
- `final_output` 必须来自 `company_published`，由人工确认图片、顺序、页面角色和审核人。
- 关系变更采用追加式审核历史；历史关系不物理删除。
- 项目知识卡从现有正式数据动态生成，不创建重复知识卡主表。
- Calibration、Holdout、Ground Truth及历史检索记录保持冻结，不重跑、不覆盖。

## 暂停任务

- 排版模式自动推荐。
- 模型微调。
- 视觉模型批量调用。
- Calibration和Holdout重跑。
- 图片自动生成。
- 候选设计审核智能体。
- 新增重复数据结构。
- 非主线页面扩建。

上述代码、路由、历史数据和冻结结果保留，仅暂停继续开发和日常使用。
