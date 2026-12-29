import { test } from "node:test";
import assert from "node:assert/strict";
import { buy, buyProperty, offers, Wanted, PROPERTY_PRICE } from "../src/game/gameplay/economy";
import { newProfile, parseProfile } from "../src/game/save";
import { vehicleById } from "../src/game/sim/vehicleSpecs";

test("purchases deduct money and refuse when too poor", () => {
  const p = newProfile("t");
  assert.equal(buy(p, "grocery", "food:dates"), null);
  assert.equal(p.money, 250_000 - 350);
  assert.equal(buy(p, "dealership", "car:hilux"), "Not enough dinars");
  assert.equal(p.cars.length, 1);
});
test("garage repairs, fuel station refills", () => {
  const p = newProfile("t");
  p.cars[0].engine = 0.5; p.cars[0].fuel = 5;
  assert.equal(buy(p, "garage", "repair"), null);
  assert.equal(p.cars[0].engine, 1);
  assert.equal(buy(p, "fuel", "fuel"), null);
  assert.equal(p.cars[0].fuel, vehicleById(p.cars[0].id).tank);
  assert.equal(offers("fuel", p).length, 0);
});
test("property can be bought once", () => {
  const p = newProfile("t"); p.money = PROPERTY_PRICE.apartment * 2;
  assert.equal(buyProperty(p, "a", "apartment"), null);
  assert.equal(buyProperty(p, "a", "apartment"), "Already yours");
});
test("save import validates its input", () => {
  assert.throws(() => parseProfile('{"version":2}'));
  assert.equal(parseProfile(JSON.stringify(newProfile("x"))).name, "x");
});
test("wanted level needs a witness; escape and bust resolve it", () => {
  const w = new Wanted();
  assert.equal(w.offence(false), false);
  assert.equal(w.offence(true), true);
  let r = null;
  for (let i = 0; i < 200 && !r; i++) r = w.update(0.1, 500, 20);
  assert.equal(r, "escaped");
  for (let i = 0; i < 50; i++) w.update(0.1, 500, 0);
  w.offence(true); r = null;
  for (let i = 0; i < 50 && !r; i++) r = w.update(0.1, 3, 0);
  assert.equal(r, "busted");
});
