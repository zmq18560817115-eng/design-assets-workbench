# 当前阶段：日常公司案例检索

本文件是项目当前阶段的唯一依据。

## 当前主线

```text
真实Brief录入
→ 人工确认BusinessRequirement
→ layout-search-ranking-v2检索
→ 最多5个合格公司案例
→ 设计师选择参考案例
→ 统一保存人工反馈
```

日常设计师只需要使用：

- 工作台 `/`
- 业务需求 `/requirements`
- 公司案例 `/company-cases`

## 正式检索边界

- 新的日常检索固定使用 `layout-search-ranking-v2`。
- 快照标记 `usage_mode=daily_use`，创建后不覆盖。
- 候选只允许 `company_published + verified LayoutBlueprint + verified CaseBusinessContext`。
- 产品品类不一致或触犯禁止项直接排除。
- 只返回Top 5公司案例；没有结果时允许明确为空。
- 排版模式和外部参考不进入日常检索结果。
- ranking-v2日常运行不读取Calibration、Holdout或Ground Truth答案。

## 历史数据保护

- 既有Image、Case、LayoutBlueprint、CaseBusinessContext、BusinessRequirement、LayoutSearchRun与Feedback继续复用。
- 已确认的50条案例业务上下文、真实需求和历史反馈保留。
- Calibration、一次性Holdout及Ground Truth保持冻结，不重跑、不覆盖。
- `layout-search-rules-v1`和既有v2验收运行仅作为历史快照保留。
- 历史阶段文档、验收页面和管理员接口保留，但不属于设计师日常导航。

## 管理员保留功能

标注审核、排版模式、AI拆解校准、模型服务诊断、数据集管理、Prompt版本与运行历史移入管理员区域。路由和数据均不删除。

## 暂停事项

- 排版模式推荐。
- 视觉模型批量分析和图片Calibration。
- Holdout重新执行或用于继续调参。
- 图片生成、模型微调和设计审核智能体。
- 奶瓶、异常素材及其他非主线功能。

历史验收结论保存在原阶段文档和冻结数据库记录中，仅作为历史资料，不作为当前页面操作说明。
