import test from "node:test";
import assert from "node:assert/strict";
import { server } from "../server.js";
import { getCatalog } from "../lib/catalog.js";

test("unreviewed apps cannot be installed", async (t) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}`;
  const catalog = JSON.parse(JSON.stringify(await getCatalog()));
  for (const path of ["/api/apps", "/catalog/apps.json"]) {
    const response = await fetch(url + path);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), catalog);
  }
  const install = await fetch(`${url}/api/apps/n8n/install`, { method: "POST" });
  const n8n = catalog.find((app) => app.slug === "n8n");
  assert.equal(install.status, n8n ? 403 : 404);
});
