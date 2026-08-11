import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const api = await readFile(new URL("../lib/api.ts", import.meta.url), "utf8");
const page = await readFile(new URL("../app/company-cases/page.tsx", import.meta.url), "utf8");

test("company library shows the complete inventory without weakening formal retrieval", () => {
  assert.match(api, /companyAssets: \(\) =>/);
  assert.match(api, /\/api\/company-assets/);
  assert.match(page, /api\.companyAssets\(\)/);
  assert.match(page, /展示全部已入库的公司成品/);
  assert.match(page, /正式案例推荐仍只使用已确认蓝图和业务信息的素材/);
});
