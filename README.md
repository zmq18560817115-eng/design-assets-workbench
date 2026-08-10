# 设计灵感资产库

## 产品定位

面向设计师的公司案例检索工具。系统把真实业务需求与已确认的公司成品案例连接起来，帮助设计师快速找到可参考案例并保存人工反馈。

阶段状态和运行边界以 [CURRENT_STAGE.md](CURRENT_STAGE.md) 为唯一依据；其他阶段文档均为历史资料。

## 当前主线

```text
真实业务需求 → 人工确认需求 → ranking-v2检索
→ Top 5公司案例 → 设计师统一提交采用/不适合/不确定反馈
```

日常检索只使用同时满足以下条件的案例：

- `source_type=company_published`
- 最新 `LayoutBlueprint=verified`
- `CaseBusinessContext=verified`
- 产品品类一致
- 不触犯需求禁止项

没有合格案例时明确返回“暂无合适公司案例”。

## 正式可用功能

- 真实 `BusinessRequirement` 的草稿、编辑和人工确认。
- `layout-search-ranking-v2` 日常公司案例检索。
- 每条需求最多返回5个公司案例。
- 不可变日常检索快照，标记 `usage_mode=daily_use`。
- 设计师统一提交“采用参考 / 不适合 / 不确定”反馈。
- 公司案例库只展示具备正式检索资格的公司成品。
- Calibration、Holdout、Ground Truth和历史运行记录继续只读保留。

日常入口：

- 工作台：`http://127.0.0.1:3100/`
- 业务需求：`http://127.0.0.1:3100/requirements`
- 公司案例：`http://127.0.0.1:3100/company-cases`

## 暂停功能

- 排版模式推荐。
- 视觉模型批量分析与图片Calibration。
- Holdout重跑或读取后调参。
- 图片生成、模型微调和设计审核智能体。
- 奶瓶、异常素材及非主线页面优化。

暂停仅表示不进入当前日常流程；已有路由、代码、数据库记录和冻结数据不删除。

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
