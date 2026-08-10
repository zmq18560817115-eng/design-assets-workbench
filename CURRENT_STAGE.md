# 当前阶段：真实需求与发布图片知识闭环

本文件是项目当前阶段的唯一依据。

## 当前主线

```text
飞书真实需求表
→ BusinessRequirement 草稿与人工确认
→ layout-search-ranking-v2 检索
→ 最多 5 个合格公司案例
→ 设计师选择参考并保存反馈
→ 人工关联与确认最终发布图片
→ 动态项目知识卡
→ 新需求检索与复盘
```

设计师主入口：

- 工作台 `/`
- 业务需求 `/requirements`
- 公司案例 `/company-cases`
- 项目知识 `/projects`

飞书表格导入入口为 `/requirements/import`。图片关系只允许 Case ID、精确文件名或 SHA256 匹配；未人工确认的关系不进入正式知识卡。

## 正式数据边界

- 日常检索固定使用 `layout-search-ranking-v2` 和 `usage_mode=daily_use`。
- 候选只允许 `company_published + verified LayoutBlueprint + verified CaseBusinessContext`。
- 产品品类不一致或违反禁止项直接排除。
- 新需求导入后只能是 draft；已有需求不得重复创建。
- 关系修改追加 `BusinessRequirementReviewEvent`，不覆盖历史。
- `final_output` 必须是 `company_published`，并由人工确认对应、角色、顺序、采用状态、原因和审核人。
- 项目知识卡从现有 Project、BusinessRequirement、Case、Blueprint、Context 和 verified 关系动态生成，不单独保存重复知识卡。

## 历史数据保护

- 现有 Image、Case、LayoutBlueprint、CaseBusinessContext、BusinessRequirement、LayoutSearchRun、Feedback 和 Project 继续复用。
- 既有素材、50 条业务上下文、真实需求、Calibration、一次性 Holdout、Ground Truth 和历史运行记录不删除、不覆盖、不重跑。
- `layout-search-rules-v1` 和验收运行只作为历史快照保留。
- 排版模式推荐继续暂停。

## 暂停事项

- 排版模式推荐及新 verified 模式发布。
- 视觉模型批量分析、图片 Calibration 和 Holdout 重跑。
- 图片生成、模型微调、设计审核智能体。
- 奶瓶、异常素材和其他非主线功能。

历史阶段文档保留为历史资料，不作为当前操作说明。
