import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(
  new URL("../app/requirements/[id]/page.tsx", import.meta.url),
  "utf8"
);
const searchPage = await readFile(
  new URL("../app/requirements/[id]/layout-search/page.tsx", import.meta.url),
  "utf8"
);

test("requirement detail uses a plain-language three-step confirmation flow", () => {
  assert.match(page, /第一步/);
  assert.match(page, /查看飞书原需求/);
  assert.match(page, /第二步/);
  assert.match(page, /检查系统有没有理解错/);
  assert.match(page, /第三步/);
  assert.match(page, /确认需求并查看公司案例/);
});

test("technical fields stay folded and missing fields explain the confirmation gate", () => {
  assert.match(page, /<details className="rounded-2xl/);
  assert.match(page, /查看技术信息/);
  assert.match(page, /暂时不能确认，还缺少/);
  assert.match(page, /请在第二步补齐并保存/);
});

test("case recommendation is offered after formal confirmation", () => {
  assert.match(page, /confirmed \? \(/);
  assert.match(page, /进入公司案例推荐/);
  assert.match(page, /api\.confirmBusinessRequirement/);
});

test("real brief search explicitly requests the accepted v2 ranking", () => {
  assert.match(searchPage, /api\.dailySearch/);
  assert.match(searchPage, /ranking-v2/);
  assert.match(searchPage, /公司案例检索/);
  assert.match(searchPage, /采用参考/);
  assert.match(searchPage, /不适合/);
  assert.match(searchPage, /查看技术信息/);
  assert.doesNotMatch(searchPage, /推荐排版模式/);
});
