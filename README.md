# 设计灵感资产库

## 产品定位

系统唯一核心目标：设计师收到真实Brief后，检索公司历史发布案例；项目完成后关联最终发布图片，形成可复用的公司项目知识。

当前阶段与执行边界以 [CURRENT_STAGE.md](CURRENT_STAGE.md) 为唯一依据；其他阶段文档均为历史资料。

## 当前主线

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

## 正式可用功能与入口

- 导入真实需求：`http://127.0.0.1:3100/requirements/import`
- 真实需求列表：`http://127.0.0.1:3100/requirements`
- 公司案例检索：`http://127.0.0.1:3100/requirements/{需求ID}/layout-search`
- 关联最终发布图片：`http://127.0.0.1:3100/requirements/historical-linking`
- 项目知识卡列表：`http://127.0.0.1:3100/projects`
- 单个项目知识卡：`http://127.0.0.1:3100/projects/{项目ID}/knowledge`
- Markdown导出：在项目知识卡点击“导出 Obsidian Markdown”。接口为 `/api/projects/{项目ID}/knowledge.md`。

日常检索固定使用 `layout-search-ranking-v2`，默认返回Top 5合格公司案例。候选范围仅包含 `company_published + verified LayoutBlueprint + verified CaseBusinessContext`；跨品类和违反禁止项的结果直接排除。

## 当前成果

- 真实Brief：10条。
- 完整项目知识条目：10条，归属4个真实Project知识卡。
- 当前有效最终图片关系：78条；历史失效关系：16条。
- 重复有效关系：0；顺序冲突：0。
- 页面角色全部由张茗淇人工确认。
- Brief、Project、Case和图片均可追溯。
- 知识卡与Markdown导出正常，SQLite完整性为`ok`。
- ranking-v2案例检索已通过验收：Top 5准确率90%，跨品类推荐0，禁止项违规0。

## 暂停功能

- 排版模式自动推荐。
- 模型微调与视觉模型批量调用。
- Calibration和Holdout重跑。
- 图片自动生成。
- 候选设计审核智能体。
- 新增重复数据结构。
- 非主线页面扩建。

暂停功能的代码、路由、历史数据和冻结记录继续保留，但不作为当前日常操作入口。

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
