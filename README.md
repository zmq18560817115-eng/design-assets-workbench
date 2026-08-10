# 设计灵感资产库

## 产品定位

面向设计师的公司案例检索与项目复盘工具。系统连接真实业务需求、已确认公司案例、人工选择反馈和最终发布图片。阶段状态以 [CURRENT_STAGE.md](CURRENT_STAGE.md) 为唯一依据。

## 当前主线

```text
飞书需求表 → BusinessRequirement → ranking-v2 检索 → Top 5 公司案例
→ 设计师选择与反馈 → 最终发布 Case → 项目知识卡 → 新需求复用
```

日常检索只使用 `company_published + verified LayoutBlueprint + verified CaseBusinessContext`，跨品类和违反禁止项的结果直接排除。没有合格结果时明确返回“暂无合适公司案例”。

## 正式可用功能

- 真实 BusinessRequirement 的草稿、编辑与人工确认。
- `layout-search-ranking-v2` 日常公司案例检索及不可变快照。
- Top 5 公司案例的采用、不适合和不确定反馈。
- CSV/XLSX 真实需求与最终图片导入，先 Dry-run 再整批执行。
- 需求与案例的 `selected_reference`、`final_output`、`revision_before`、`rejected` 关系。
- 最终发布图片人工确认、追加式审核历史和动态项目知识卡。
- 项目知识卡导出 Obsidian Markdown；图片保留系统链接，不复制原图。

日常入口：

- 工作台：`http://127.0.0.1:3100/`
- 业务需求：`http://127.0.0.1:3100/requirements`
- 飞书表格导入：`http://127.0.0.1:3100/requirements/import`
- 公司案例：`http://127.0.0.1:3100/company-cases`
- 项目知识：`http://127.0.0.1:3100/projects`

## 暂停功能

- 排版模式推荐。
- 视觉模型批量分析与图片 Calibration。
- Holdout 重跑或读取后继续调参。
- 图片生成、模型微调和设计审核智能体。
- 奶瓶、异常素材及其他非主线优化。

暂停功能的路由、代码、历史数据和冻结记录均保留，不物理删除。

## 启动方式

后端：

```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

前端：

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev -- --port 3100
```

验证：

```powershell
$env:PYTHONPATH='backend'
backend\.venv\Scripts\python.exe -m unittest discover -s backend\tests -p 'test_*.py'
backend\.venv\Scripts\python.exe -m compileall -q backend\app
cd frontend
npm.cmd test
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```
