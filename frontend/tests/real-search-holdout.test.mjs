import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../app/layout-search/holdout/real-search-acceptance-v1/page.tsx", import.meta.url), "utf8");

test("holdout page is case-only and uses independent plain-language review", () => {
  for (const label of ["真实需求公司案例验收", "适合作为参考", "不适合作为参考", "暂时无法判断", "当前没有合适结果"]) {
    assert.match(page, new RegExp(label));
  }
  assert.doesNotMatch(page, /Calibration|Ground Truth|Codex辅助|排版模式建议|算法分数/);
  assert.match(page, /pattern_pause_reason/);
});

test("holdout draft stays local until complete atomic submit", () => {
  assert.match(page, /localStorage\.setItem/);
  assert.match(page, /allComplete/);
  assert.match(page, /window\.confirm/);
  assert.match(page, /submitRealSearchHoldout/);
});
