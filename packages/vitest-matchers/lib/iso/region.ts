import { REGIONS } from "./data.js";
import { Subtag, type Definitions } from "./subtag.js";

export class Region extends Subtag {
  static readonly DEFINITIONS: Definitions = REGIONS;

  static identify(fullCode: string): Region | null {
    const match = /[-_]([A-Z]{2})$/.exec(fullCode);
    return match ? this.find(match[1]) : null;
  }
}
