import { Check, type CheckBlock } from "./check.js";

export class Blocklist extends Check {
  constructor(name: string | CheckBlock | null = null, block?: CheckBlock) {
    if (typeof name === "function") {
      block = name;
      name = null;
    }
    super(name, {}, block);
    this.type = "blocklist";
  }
}
