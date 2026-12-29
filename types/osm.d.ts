// Minimal typings for the two untyped packages used by the offline OSM importer.
declare module "osm-pbf-parser" {
  import { Transform } from "node:stream";
  function parseOSM(): Transform;
  export default parseOSM;
}
declare module "pbf" {
  export default class Pbf {
    constructor(buf?: Uint8Array | ArrayBuffer);
    writeTag(tag: number, type: number): void;
    writeVarint(val: number): void;
    writeSVarint(val: number): void;
    writeString(str: string): void;
    writeBytes(buf: Uint8Array): void;
    writeMessage<T>(tag: number, fn: (obj: T, pbf: Pbf) => void, obj: T): void;
    writePackedVarint(tag: number, arr: number[]): void;
    writePackedSVarint(tag: number, arr: number[]): void;
    finish(): Uint8Array;
  }
}
