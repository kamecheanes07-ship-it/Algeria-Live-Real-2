// Gameplay flows in the real browser build (run with tests/e2e/probe.mjs).
const shots = process.env.SHOTS || ".shots";
export default async (page) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.evaluate(() => localStorage.setItem("aow-settings-v1", JSON.stringify({ preset: "low", resolution: "540", renderScale: 0.75, vsync: true, shadows: 0, viewDistance: 180, traffic: 8, pedestrians: 14, animals: 8, antialias: "off", worldDetail: 0, vegetation: 0.15 })));
  await page.reload({ waitUntil: "networkidle" });
  const start = async () => {
    await page.getByRole("button", { name: /Start driving/ }).click();
    await page.waitForFunction(() => window.__game?.life && document.body.innerText.includes("km/h"), null, { timeout: 180000 });
    await page.waitForTimeout(1500);
  };
  const check = (name, ok, extra = "") => console.log(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`);
  await start();

  const shop = await page.evaluate(async () => {
    const g = window.__game, r = {};
    const enter = async (type) => { if (g.interior) g.leaveVenue(); g.mode = "foot"; g.player.root.visible = true; const v = g.venues.find((v) => v.type === type); g.pos.set(v.x, 0, v.z); await g.enterVenue(v); return v; };
    let money = g.profile.money;
    await enter("grocery"); await g.purchase("food:dates"); r.grocery = money - g.profile.money === 350;
    await enter("dealership"); money = g.profile.money; await g.purchase("car:concept"); r.refusesPoor = g.profile.money === money && g.profile.cars.length === 1;
    g.profile.money = 20_000_000; await g.purchase("car:concept"); r.buyCar = g.profile.cars.length === 2 && g.car.spec.id === "concept";
    await enter("garage"); await g.purchase("paint:1920649"); r.paint = g.profile.cars[1].color === 1920649;
    await enter("furniture"); await g.purchase("furn:sofa"); r.furnitureBought = g.profile.inventory.furn_sofa === 1;
    const home = await enter("apartment"); g.buyHome(); r.property = g.profile.homes.includes(home.key);
    g.placeFurniture("sofa"); r.placed = g.profile.furniture.length === 1 && g.profile.inventory.furn_sofa === 0;
    await enter("clothing"); await g.purchase("outfit:Suit_Male"); r.outfit = g.profile.outfit === "Suit_Male";
    g.leaveVenue(); r.leftInterior = !g.interior;
    return r;
  });
  for (const [k, v] of Object.entries(shop)) check("shop/" + k, v);

  const play = await page.evaluate(async () => {
    const g = window.__game, r = {};
    const wait = (ms) => new Promise((res) => setTimeout(res, ms));
    // Enter own car
    const t = g.car.body.translation(); g.pos.set(t.x + 1.5, t.y, t.z); g.interact(); r.enterCar = g.mode === "car";
    for (const type of ["delivery", "taxi", "race", "photo"]) { await g.startMission(type); r["mission_" + type] = !!g.mission && g.mission.targets.length > 0; }
    await g.startMission("delivery");
    const money = g.profile.money;
    for (let step = 0; step < 2; step++) { const tg = g.mission.targets[g.mission.step]; g.car.reset(g.envFor(), tg.x, tg.z); await wait(2500); if (!g.mission) break; }
    r.deliveryPaid = g.profile.money > money;
    // Police: a witnessed offence spawns a pursuer
    const p = g.car.body.translation(); const c = g.traffic.cars[0] ?? (await g.traffic.spawn(p.x, p.z, false, 0, 600)); c.x = p.x + 8; c.z = p.z;
    g.offence("Test offence"); await wait(3000);
    r.police = g.wanted.level === 1 && g.traffic.cars.some((x) => x.police && x.chasing);
    g.wanted.level = 0; await wait(2500); r.policeCleared = !g.traffic.cars.some((x) => x.police);
    r.population = g.life.people.length > 10 && g.life.animals.length > 3 && g.life.people.some((q) => q.kind === "child");
    // Child protection: put a child in front of a moving car
    const child = g.life.people.find((q) => q.kind === "child");
    const f = g.car.forward(), q = g.car.body.translation();
    child.x = q.x + f.x * 9; child.z = q.z + f.z * 9; child.leader = null; child.edge = null; child.alarmed = 0;
    r.childDetected = g.life.childAhead(q.x, q.z, f.x * 10, f.z * 10);
    g.save();
    await wait(800);
    return r;
  });
  for (const [k, v] of Object.entries(play)) check("play/" + k, v);
  await page.screenshot({ path: `${shots}/concept.png` });
  await page.evaluate(() => { window.__game.cameraMode = "cockpit"; });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${shots}/concept-cockpit.png` });

  await page.reload({ waitUntil: "networkidle" });
  const saved = await page.getByText(/2 car\(s\)/).count();
  check("save/persisted-in-IndexedDB", saved > 0);

  const res = await page.evaluate(async () => {
    const post = (b) => fetch("/api/regions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    const out = await post({ lat: 48.85, lon: 2.35, name: "Paris" });
    const ok = await post({ lat: 35.19, lon: -0.63, name: "Sidi Bel Abbès" });
    const j = await ok.json();
    const data = j.id ? await (await fetch("/api/regions/" + j.id)).json() : null;
    return { outside: out.status, status: ok.status, id: j.id, err: j.error, roads: data?.roads.length, buildings: data?.buildings.length };
  });
  check("api/rejects-outside-Algeria", res.outside === 400);
  check("api/on-demand-region", res.status === 200 && res.roads > 0, JSON.stringify(res));

  for (const [label, file] of [["Ghardaïa", "ghardaia"], ["Chréa", "chrea"]]) {
    await page.reload({ waitUntil: "networkidle" });
    await page.getByRole("button", { name: new RegExp(label) }).click();
    await start();
    if (file === "chrea") await page.evaluate(() => window.__game.setWeather("snow", true));
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `${shots}/${file}.png` });
    check("region/" + file, true, await page.evaluate(() => { const g = window.__game, p = g.car.body.translation(); return `up=${g.car.up().y.toFixed(2)} contact=${g.car.wheels.filter((w) => w.contact).length} surface=${g.car.wheels[2].surface} venues=${g.venues.length} people=${g.life.people.length}`; }));
  }
};
