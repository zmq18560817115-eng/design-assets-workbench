import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const source = fs.readFileSync(new URL("../app/annotation-learning/pattern-gap-review/page.tsx", import.meta.url), "utf8");

test("pattern gap page is scoped to four cases and keeps decisions local", () => {
  assert.match(source, /pattern-gap-review-drafts-v1/);
  assert.match(source, /不会自动确认标注、公司推荐、负责人或正式模式/);
  assert.match(source, /确认作为补充证据/);
  assert.match(source, /结构不符合/);
  assert.match(source, /需要修改框选/);
});

test("Case 240 rejection advances to fallback Case 241", () => {
  assert.match(source, /selected\.case_id === 240/);
  assert.match(source, /setSelectedId\(241\)/);
  assert.match(source, /备用证据/);
});

test("missing or blocked annotations disable formal evidence confirmation", () => {
  assert.match(source, /disabled=\{blocked \|\| !allChecked\}/);
  assert.match(source, /当前缺少的确认项/);
});
