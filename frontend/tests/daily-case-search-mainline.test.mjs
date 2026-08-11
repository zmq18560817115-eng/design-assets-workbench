import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("designer navigation contains the four daily knowledge-loop entries", () => {
  const source = read("lib/navigation.ts");
  const designer = source.split("export const adminNavigation")[0];
  assert.match(designer, /href: "\/"/);
  assert.match(designer, /\/requirements/);
  assert.match(designer, /\/company-cases/);
  assert.match(designer, /\/projects/);
  assert.doesNotMatch(designer, /\/patterns|\/annotation-learning|Calibration|Holdout/);
});

test("daily result page uses v2 top five and submits feedback as one batch", () => {
  const source = read("app/requirements/[id]/layout-search/page.tsx");
  assert.match(source, /ranking-v2/);
  assert.match(source, /api\.dailySearch/);
  assert.match(source, /submitDailySearchFeedback/);
  assert.doesNotMatch(source, /external_references\.map|patterns\.map/);
});

test("brief import and project knowledge pages expose guarded workflow", () => {
  const importPage = read("app/requirements/import/page.tsx");
  const knowledgePage = read("app/projects/[project_id]/knowledge/page.tsx");
  const linkPage = read("app/requirements/[id]/case-links/page.tsx");
  assert.match(importPage, /导入前预览/);
  assert.match(importPage, /template\.xlsx/);
  assert.match(importPage, /has_blocking_errors/);
  assert.match(knowledgePage, /knowledge\.md/);
  assert.match(knowledgePage, /published_cases/);
  assert.match(linkPage, /final_output/);
  assert.match(linkPage, /confirmations/);
});

test("daily entry points use isolated APIs and knowledge cards recover from failures", () => {
  const api = read("lib/api.ts");
  const requirements = read("app/requirements/page.tsx");
  const projects = read("app/projects/page.tsx");
  const knowledge = read("app/projects/[project_id]/knowledge/page.tsx");
  assert.match(api, /daily\/business-requirements/);
  assert.match(api, /daily\/knowledge-projects/);
  assert.match(requirements, /dailyBusinessRequirements/);
  assert.match(projects, /knowledgeProjects/);
  assert.match(knowledge, /加载时间超过5秒/);
  assert.match(knowledge, /重新加载/);
  assert.match(knowledge, /loading="lazy"/);
});

test("dashboard contains only daily workflow tasks", () => {
  const source = read("app/page.tsx");
  assert.match(source, /dailyWorkbench/);
  assert.doesNotMatch(source, /provider_probe|runProviderStage\("holdout"\)/);
});
