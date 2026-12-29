// Headless browser test against a running production server. Requires Playwright (see TEST_REPORT.md).
import { createRequire } from "node:module";
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + "/" : import.meta.url);
const { chromium } = require("playwright");

const out = process.env.SHOTS || "/tmp/shots";
const preset = process.env.PRESET || "medium";
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1024, height: 576 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errors.push(m.type() + ": " + m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.goto(process.env.URL || "http://localhost:3000", { waitUntil: "networkidle" });
await page.screenshot({ path: `${out}/menu.png` });
if (preset !== "medium") {
  await page.getByRole("button", { name: "Graphics", exact: true }).click();
  await page.getByRole("button", { name: preset === "low" ? "Low" : preset === "high" ? "High" : "Very Low", exact: true }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
}
if (process.env.REGION) await page.getByRole("button", { name: new RegExp(process.env.REGION) }).click();
const t0 = Date.now();
await page.getByRole("button", { name: /Start driving/ }).click();
await page.waitForFunction(() => document.body.innerText.includes("km/h"), null, { timeout: 180000 });
console.log("load seconds", (Date.now() - t0) / 1000);
const state = () => page.evaluate(() => {
  const g = window.__game;
  const p = g.car.body.translation();
  return { x: +p.x.toFixed(1), y: +p.y.toFixed(2), z: +p.z.toFixed(1), kmh: +(g.car.speed * 3.6).toFixed(1), up: +g.car.up().y.toFixed(3), mode: g.mode, traffic: g.traffic.cars.length, people: g.life.people.length, animals: g.life.animals.length, venues: g.venues.length, chunks: g.map.loadedChunks, draws: g.renderer.info.render.calls, tris: g.renderer.info.render.triangles };
});
await page.waitForTimeout(4000);
console.log("start", JSON.stringify(await state()));
await page.screenshot({ path: `${out}/start.png` });
await page.keyboard.down("KeyW"); await page.waitForTimeout(12000); await page.keyboard.up("KeyW");
console.log("after throttle", JSON.stringify(await state()));
await page.screenshot({ path: `${out}/drive.png` });
await page.keyboard.down("Space"); await page.waitForTimeout(9000); await page.keyboard.up("Space");
await page.keyboard.press("KeyE"); await page.waitForTimeout(2500);
console.log("exit", JSON.stringify(await state()));
await page.keyboard.down("KeyW"); await page.waitForTimeout(3000); await page.keyboard.up("KeyW");
await page.screenshot({ path: `${out}/foot.png` });
console.log(errors.slice(0, 15).join("\n") || "no console errors");
await browser.close();
