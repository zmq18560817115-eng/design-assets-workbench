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

test("conflicting published batches require an explicit replacement preview", () => {
  assert.match(page, /发布图片冲突待处理/);
  assert.match(page, /保留\{batch\.batch_id\}批/);
  assert.match(page, /自定义选择/);
  assert.match(page, /确认替换最终发布图片/);
  assert.match(page, /替换原因/);
  assert.match(page, /已确认这是该Brief真实最终发布图片/);
});

test("custom conflict selection enforces count, unique order, and business page roles", () => {
  assert.match(page, /selections\.length !== targetCount/);
  assert.match(page, /new Set\(selections\.map/);
  for (const label of ["封面引导", "选购说明", "产品展示", "功能说明", "参数对比", "使用说明", "服务保障", "总结", "其他"]) {
    assert.match(page, new RegExp(label));
  }
});
