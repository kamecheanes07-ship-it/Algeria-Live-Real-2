// Reproducible asset pipeline: download -> convert (FBX->GLB) -> optimise -> catalogue.
// Usage: node scripts/fetch-assets.mjs
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, prune, weld, simplify, textureCompress, meshopt, resample } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from "meshoptimizer";
import sharp from "sharp";
import fbx2gltf from "fbx2gltf";

const OUT = "public/assets";
const TMP = "/tmp/asset-cache";
fs.mkdirSync(TMP, { recursive: true });
const catalog = [];

async function dl(url, file) {
  const f = path.join(TMP, file);
  if (fs.existsSync(f) && fs.statSync(f).size > 0) return f;
  const r = await fetch(url, { headers: { "user-agent": "algeria-open-world/0.1" } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  return f;
}
const sha = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
function record(file, meta) {
  catalog.push({ file: file.replace(/^public/, ""), bytes: fs.statSync(file).size, sha256: sha(file), ...meta });
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });

async function optimise(input, output, { tex = 1024, ratio = 0, error = 0.01, skinned = false } = {}) {
  const doc = await io.read(input);
  const steps = [dedup(), prune()];
  if (ratio > 0) steps.push(weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error }));
  if (skinned) steps.push(resample());
  if (doc.getRoot().listTextures().length) steps.push(textureCompress({ encoder: sharp, targetFormat: "webp", resize: [tex, tex] }));
  steps.push(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  await doc.transform(...steps);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  await io.write(output, doc);
}

const GH = "https://github.com/sigco3111/assets-3d-lowpoly/releases/download";
function unzip(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("unzip", ["-oq", zip, "-d", dir]);
}
function find(dir, name) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { const r = find(p, name); if (r) return r; }
    else if (e.name.toLowerCase() === name.toLowerCase()) return p;
  }
  return null;
}

// ---- Kenney Car Kit (CC0) ----
const carDir = path.join(TMP, "car");
unzip(await dl(`${GH}/v2.0/car-kit.zip`, "car.zip"), carDir);
for (const n of ["sedan", "sedanSports", "hatchbackSports", "suv", "suvLuxury", "van", "truck", "taxi", "police", "delivery", "truckFlat"]) {
  const src = find(carDir, `${n}.glb`);
  const out = `${OUT}/vehicles/${n}.glb`;
  await optimise(src, out);
  record(out, { kind: "vehicle", title: `Car Kit / ${n}`, author: "Kenney", license: "CC0-1.0", source: "https://kenney.nl/assets/car-kit", mirror: `${GH}/v2.0/car-kit.zip`, interior: "EXTERIOR ONLY" });
}

// ---- Khronos CarConcept (CC-BY 4.0): hero car with modelled interior ----
{
  // The WebP variant is used: the binary GLB carries KTX2 textures that would need an extra transcoder.
  const root = "https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/CarConcept/glTF-WEBP";
  const src = await dl(`${root}/CarConcept.gltf`, "concept/CarConcept.gltf");
  const doc = JSON.parse(fs.readFileSync(src, "utf8"));
  for (const r of [...(doc.buffers ?? []), ...(doc.images ?? [])]) if (r.uri) await dl(`${root}/${r.uri}`, `concept/${decodeURIComponent(r.uri)}`);
  const out = `${OUT}/vehicles/carConcept.glb`;
  await optimise(src, out, { tex: 1024 });
  record(out, { kind: "vehicle", title: "Car Concept", author: "Eric Chadwick / Darmstadt Graphics Group (Khronos glTF Sample Assets)", license: "CC-BY-4.0", attributionRequired: true, source: "https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept", modifications: "textures resized to 1024 WebP, meshopt compressed", interior: "MODELLED INTERIOR" });
}

// ---- Characters and animals (FBX -> GLB) ----
async function fbx(src, out, opts, meta) {
  const tmp = path.join(TMP, path.basename(out));
  await fbx2gltf(src, tmp, ["--khr-materials-unlit=false"]).catch(async () => fbx2gltf(src, tmp, []));
  await optimise(tmp, out, opts);
  record(out, meta);
}
const ultDir = path.join(TMP, "ult");
{
  const parts = [];
  for (const i of ["01", "02", "03", "04"]) parts.push(await dl(`${GH}/v8.9/ultimate-animated-character-pack.zip.part${i}`, `ult.part${i}`));
  const z = path.join(TMP, "ult.zip");
  fs.writeFileSync(z, Buffer.concat(parts.map((p) => fs.readFileSync(p))));
  unzip(z, ultDir);
}
for (const n of ["Casual_Male", "Casual_Female", "Casual2_Male", "Casual2_Female", "Casual3_Male", "Casual3_Female", "OldClassy_Male", "OldClassy_Female", "Suit_Male", "Worker_Male", "Chef_Male", "Casual_Bald"]) {
  await fbx(find(ultDir, `${n}.fbx`), `${OUT}/characters/${n}.glb`, { skinned: true }, { kind: "character", title: n, author: "Quaternius", license: "CC0-1.0", source: "https://quaternius.com / https://opengameart.org/content/animated-characters-pack", rigged: true });
}
const farmDir = path.join(TMP, "anim");
unzip(await dl(`${GH}/v8.18/lowpoly-animated-farm-animal-pack.zip`, "anim.zip"), farmDir);
for (const n of ["Cow", "Sheep", "Horse", "Pug", "Llama"]) {
  await fbx(find(farmDir, `${n}.fbx`), `${OUT}/animals/${n}.glb`, { skinned: true }, { kind: "animal", title: n, author: "Quaternius (mirrored listing credits tylerhollow on OpenGameArt)", license: "CC0-1.0", source: "https://opengameart.org/content/lowpoly-animated-farm-animal-pack", rigged: true });
}

// ---- Poly Haven (CC0) textures and props ----
const PH = "https://api.polyhaven.com";
const textures = { asphalt: "asphalt_02", asphalt_rough: "asphalt_04", pavement: "concrete_pavement", cobble: "cobblestone_floor_08", concrete: "concrete_floor", plaster: "white_plaster_02", plaster_ochre: "yellow_plaster", sand: "sand_01", grass: "sparse_grass", dirt: "dirt", gravel: "gravel_floor", mud: "brown_mud_03", rooftile: "clay_roof_tiles_02", snow: "snow_02" };
for (const [name, id] of Object.entries(textures)) {
  const files = await (await fetch(`${PH}/files/${id}`)).json();
  for (const [suffix, key] of [["diff", "Diffuse"], ["nor", "nor_gl"], ["rough", "Rough"]]) {
    const url = files[key]?.["1k"]?.jpg?.url;
    if (!url) { console.warn("missing", id, key); continue; }
    const src = await dl(url, `${id}_${suffix}.jpg`);
    const out = `${OUT}/textures/${name}_${suffix}.jpg`;
    fs.mkdirSync(path.dirname(out), { recursive: true });
    let img = sharp(src).resize(suffix === "diff" ? 1024 : 512);
    // The source concrete scan is brown; urban ground should read as grey.
    if (name === "concrete" && suffix === "diff") img = img.modulate({ saturation: 0.18, brightness: 1.04 });
    await img.jpeg({ quality: 80 }).toFile(out);
    record(out, { kind: "texture", title: id, author: "Poly Haven", license: "CC0-1.0", source: `https://polyhaven.com/a/${id}` });
  }
}
const props = { street_lamp: ["street_lamp_01", 0.04], chair: ["plastic_monobloc_chair_01", 0.5], table_set: ["outdoor_table_chair_set_01", 0.1], football: ["football", 0.2], sofa: ["sofa_02", 0.8], register: ["CashRegister_01", 0.3], shelves: ["wooden_display_shelves_01", 0.8], tv: ["Television_01", 1], aircon: ["exterior_aircon_unit", 0.1] };
for (const [name, [id, ratio]] of Object.entries(props)) {
  const files = await (await fetch(`${PH}/files/${id}`)).json();
  const g = files.gltf["1k"].gltf;
  const dir = `ph/${id}`;
  const main = await dl(g.url, `${dir}/${id}.gltf`);
  for (const [rel, info] of Object.entries(g.include)) await dl(info.url, `${dir}/${rel}`);
  const out = `${OUT}/props/${name}.glb`;
  await optimise(main, out, { tex: 512, ratio, error: ["street_lamp", "table_set", "aircon", "chair"].includes(name) ? 0.08 : 0.02 });
  record(out, { kind: "prop", title: id, author: "Poly Haven", license: "CC0-1.0", source: `https://polyhaven.com/a/${id}`, modifications: "simplified, 512px WebP, meshopt" });
}

fs.writeFileSync("ASSET_CATALOG.json", JSON.stringify({ generated: new Date().toISOString(), count: catalog.length, assets: catalog }, null, 2));
console.log("assets:", catalog.length);
