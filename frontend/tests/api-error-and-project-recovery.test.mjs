import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const api = await readFile(new URL("../lib/api.ts", import.meta.url), "utf8");
const page = await readFile(
  new URL("../app/requirements/[id]/page.tsx", import.meta.url),
  "utf8"
);

test("API errors expose the backend detail instead of only the status code", () => {
  assert.match(api, /body\?\.detail/);
  assert.match(api, /throw new Error\(detail \|\|/);
});

test("requirement detail lets a designer recover an invalid project link", () => {
  assert.match(page, /api\.projects\(\)/);
  assert.match(page, /label="对应项目"/);
  assert.match(page, /原来关联的项目已经无效，请重新选择项目并保存/);
  assert.match(page, /projects\.some\(\(project\) => project\.id === item\.project_id\)/);
});
