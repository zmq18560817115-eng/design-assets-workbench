import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const page = fs.readFileSync(path.join(root, "app/requirements/historical-linking/page.tsx"), "utf8");
const requirements = fs.readFileSync(path.join(root, "app/requirements/page.tsx"), "utf8");

test("historical linking is reachable from business requirements", () => {
  assert.match(requirements, /\/requirements\/historical-linking/);
  assert.match(requirements, /关联历史发布图片/);
});

test("visual workflow requires explicit confirmation and has no select-all action", () => {
  assert.match(page, /我确认所选图片是该Brief对应的最终发布稿/);
  assert.match(page, /确认并保存最终发布图片/);
  assert.doesNotMatch(page, /全选全部素材/);
  assert.match(page, /素材库中没有这张图片/);
});

test("duplicate cases and technical SHA are disclosed without asking user to choose duplicate case", () => {
  assert.match(page, /存在 \{item\.duplicate_count\} 条重复Case/);
  assert.match(page, /规范 Case/);
  assert.match(page, /查看技术信息/);
});

test("more than ten selections require a second confirmation", () => {
  assert.match(page, /selections\.length > 10/);
  assert.match(page, /overTenConfirmed/);
  assert.match(page, /最多.*20|length < 20/);
});
