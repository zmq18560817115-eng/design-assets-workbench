import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("designer navigation contains only the three daily mainline entries", () => {
  const source = read("lib/navigation.ts");
  const designer = source.split("export const adminNavigation")[0];
  assert.match(designer, /工作台/);
  assert.match(designer, /业务需求/);
  assert.match(designer, /公司案例/);
  assert.doesNotMatch(designer, /标注审核|排版模式|Calibration|Holdout/);
});

test("daily result page uses v2 top five and submits feedback as one batch", () => {
  const source = read("app/requirements/[id]/layout-search/page.tsx");
  assert.match(source, /ranking-v2/);
  assert.match(source, /最多5个公司案例/);
  assert.match(source, /统一提交全部反馈/);
  assert.match(source, /api\.dailySearch/);
  assert.match(source, /submitDailySearchFeedback/);
  assert.doesNotMatch(source, /推荐排版模式|外部参考区域/);
});

test("dashboard contains only daily workflow tasks", () => {
  const source = read("app/page.tsx");
  assert.match(source, /待确认业务需求/);
  assert.match(source, /可执行检索的需求/);
  assert.match(source, /最近检索记录/);
  assert.match(source, /待提交人工反馈/);
  assert.doesNotMatch(source, /消毒柜|模型失败|待审核排版模式/);
});
