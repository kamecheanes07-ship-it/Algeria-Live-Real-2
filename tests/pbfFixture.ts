/**
 * Minimal OSM PBF writer, used only to test the offline importer without
 * network access or a 400 MB Algeria extract. It emits a valid file: OSMHeader
 * block, then one OSMData block with DenseNodes + Ways, zlib-compressed, with
 * explicit granularity/offset fields (the parser relies on them).
 *
 * Wire format reference: https://wiki.openstreetmap.org/wiki/PBF_Format
 */
import zlib from "node:zlib";
import Pbf from "pbf";

export interface FixNode { id: number; lat: number; lon: number; tags?: Record<string, string> }
export interface FixWay { id: number; refs: number[]; tags?: Record<string, string> }

const GRANULARITY = 100; // nanodegrees per coordinate unit
const VARINT = 0;
const BYTES = 2;

const vint = (p: Pbf, tag: number, v: number) => { p.writeTag(tag, VARINT); p.writeVarint(v); };
const bytes = (p: Pbf, tag: number, b: Buffer) => { p.writeTag(tag, BYTES); p.writeBytes(b); };
const str = (p: Pbf, tag: number, s: string) => { p.writeTag(tag, BYTES); p.writeString(s); };

/** The BlobHeader is preceded by a 4-byte big-endian length (not a varint). */
function sizePrefix(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n, 0);
  return b;
}

function block(type: string, payload: Buffer): Buffer {
  const blob = new Pbf();
  vint(blob, 2, payload.length); // raw_size
  bytes(blob, 3, zlib.deflateSync(payload)); // zlib_data
  const blobBuf = Buffer.from(blob.finish());
  const header = new Pbf();
  str(header, 1, type);
  vint(header, 3, blobBuf.length);
  const headerBuf = Buffer.from(header.finish());
  return Buffer.concat([sizePrefix(headerBuf.length), headerBuf, blobBuf]);
}

export function encodePbf(nodes: FixNode[], ways: FixWay[]): Buffer {
  // Header block: the parser reads required_features from it.
  const hb = new Pbf();
  str(hb, 4, "algeria-open-world-test"); // writingprogram
  str(hb, 16, "OsmSchema-V0.6"); // required_features
  str(hb, 16, "DenseNodes");
  const head = block("OSMHeader", Buffer.from(hb.finish()));

  // String table: index 0 must be the empty string.
  const strings: string[] = [""];
  const sid = (s: string) => {
    const i = strings.indexOf(s);
    if (i >= 0) return i;
    strings.push(s);
    return strings.length - 1;
  };

  // DenseNodes: delta-encoded ids/coords, keys_vals terminated by a 0 per node.
  const sorted = [...nodes].sort((a, b) => a.id - b.id);
  const ids: number[] = [], lats: number[] = [], lons: number[] = [], kv: number[] = [];
  let pid = 0, plat = 0, plon = 0;
  for (const n of sorted) {
    const li = Math.round((n.lat * 1e9) / GRANULARITY);
    const gi = Math.round((n.lon * 1e9) / GRANULARITY);
    ids.push(n.id - pid); lats.push(li - plat); lons.push(gi - plon);
    pid = n.id; plat = li; plon = gi;
    for (const [k, v] of Object.entries(n.tags ?? {})) kv.push(sid(k), sid(v));
    kv.push(0);
  }
  const dense = new Pbf();
  dense.writePackedSVarint(1, ids);
  dense.writePackedSVarint(8, lats);
  dense.writePackedSVarint(9, lons);
  dense.writePackedVarint(10, kv);

  const group = new Pbf();
  bytes(group, 2, Buffer.from(dense.finish())); // primitivegroup.dense

  for (const w of ways) {
    const wp = new Pbf();
    vint(wp, 1, w.id);
    const keys: number[] = [], vals: number[] = [];
    for (const [k, v] of Object.entries(w.tags ?? {})) { keys.push(sid(k)); vals.push(sid(v)); }
    if (keys.length) { wp.writePackedVarint(2, keys); wp.writePackedVarint(3, vals); }
    const refs: number[] = [];
    let prev = 0;
    for (const r of w.refs) { refs.push(r - prev); prev = r; }
    wp.writePackedSVarint(8, refs);
    bytes(group, 3, Buffer.from(wp.finish())); // primitivegroup.ways
  }

  const st = new Pbf();
  for (const s of strings) str(st, 1, s);

  const pb = new Pbf();
  bytes(pb, 1, Buffer.from(st.finish())); // stringtable
  bytes(pb, 2, Buffer.from(group.finish())); // primitivegroup
  vint(pb, 17, GRANULARITY); // granularity
  vint(pb, 18, 1000); // date_granularity
  vint(pb, 19, 0); // lat_offset
  vint(pb, 20, 0); // lon_offset

  return Buffer.concat([head, block("OSMData", Buffer.from(pb.finish()))]);
}
