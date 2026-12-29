// Scene probe: run scripted states in the headless browser, take screenshots, evaluate expressions.
// Usage: PW_DIR=... node tests/e2e/probe.mjs script.mjs
import { createRequire } from "node:module";
import path from "node:path";
const require = createRequire(process.env.PW_DIR ? process.env.PW_DIR + "/" : import.meta.url);
const { chromium } = require("playwright");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
const script = (await import(path.resolve(process.argv[2]))).default;
await script(page);
console.log(errors.slice(0, 10).join("\n") || "no console errors");
await browser.close();
