import { UN_REGIONS } from "../data.js";
import { Region as ISORegion } from "../region.js";
import type { Definitions } from "../subtag.js";

export class Region extends ISORegion {
  static override readonly DEFINITIONS: Definitions = UN_REGIONS;

  static override identify(fullCode: string): Region | null {
    const match = /-(\d{3})$/.exec(fullCode);
    return match ? this.find(match[1]) : null;
  }
}
