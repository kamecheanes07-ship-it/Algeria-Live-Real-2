// Scene-cost benchmark per preset (geometry and draw calls are hardware independent; frame times are not).
const rows = [];
export default async (page) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const preset of ["veryLow", "low", "medium", "high"]) {
    await page.goto("http://localhost:3000/?" + preset, { waitUntil: "networkidle", timeout: 90000 });
    await page.getByRole("button", { name: /Start driving/ }).waitFor({ timeout: 60000 }).catch(async (e) => {
      console.log("page state:", JSON.stringify(await page.evaluate(() => document.body.innerText.slice(0, 400))), page.url());
      await page.screenshot({ path: ".shots/fail.png" });
      throw e;
    });
    {
      await page.getByRole("button", { name: "Graphics", exact: true }).click();
      await page.getByRole("button", { name: { veryLow: "Very Low", low: "Low", medium: "Medium", high: "High" }[preset], exact: true }).click();
      await page.getByRole("button", { name: "Play", exact: true }).click();
    }
    await page.getByRole("button", { name: /Alger Centre/ }).click();
    const t0 = Date.now();
    await page.getByRole("button", { name: /Start driving/ }).click();
    await page.waitForFunction(() => window.__game?.life && document.body.innerText.includes("km/h"), null, { timeout: 240000 });
    const load = (Date.now() - t0) / 1000;
    await page.waitForTimeout(12000);
    const r = await page.evaluate(() => { const g = window.__game, f = [...g.frames].sort((a, b) => a - b); return { draws: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles, geometries: g.renderer.info.memory.geometries, textures: g.renderer.info.memory.textures, heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), physicsMs: +g.physicsMs.toFixed(2), aiMs: +g.aiMs.toFixed(2), medianFrameMs: Math.round(f[f.length >> 1]), people: g.life.people.length, traffic: g.traffic.cars.length }; });
    rows.push({ preset, loadSeconds: load, ...r });
    console.log(JSON.stringify(rows.at(-1)));
    await page.screenshot({ path: `.shots/preset-${preset}.png` });
  }
};
