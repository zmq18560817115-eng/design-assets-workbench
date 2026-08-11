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

test("requirement detail does not ask designers to manage internal project ids", () => {
  assert.doesNotMatch(page, /label="对应项目"/);
  assert.doesNotMatch(page, /api\.projects\(\)/);
  assert.match(page, /<Tech label="项目ID"/);
});
