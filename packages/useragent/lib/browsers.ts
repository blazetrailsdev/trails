import type { Base } from "./browsers/base.js";
import { Chrome } from "./browsers/chrome.js";
import { Edge } from "./browsers/edge.js";
import { Gecko } from "./browsers/gecko.js";
import { InternetExplorer } from "./browsers/internet-explorer.js";
import { Opera } from "./browsers/opera.js";
import { Webkit } from "./browsers/webkit.js";

export type BrowserClass = { new (array: Base): Base; isExtend(agent: Base): unknown };

let ALL: readonly BrowserClass[] | undefined;

export const Browsers = {
  Security: Object.freeze({
    N: "none",
    U: "strong",
    I: "weak",
  }) as Readonly<Record<string, string>>,

  get ALL(): readonly BrowserClass[] {
    return (ALL ??= Object.freeze([Edge, InternetExplorer, Opera, Chrome, Webkit, Gecko]));
  },

  all(): readonly BrowserClass[] {
    return Browsers.ALL;
  },

  extend(array: Base): Base {
    for (const extension of Browsers.all()) {
      const r = extension.isExtend(array);
      if (r != null && r !== false) return new extension(array);
    }
    return array;
  },
};
