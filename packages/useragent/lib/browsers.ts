import type { Base } from "./browsers/base.js";
import { Chrome } from "./browsers/chrome.js";
import { Edge } from "./browsers/edge.js";
import { Gecko } from "./browsers/gecko.js";
import { InternetExplorer } from "./browsers/internet-explorer.js";
import { Opera } from "./browsers/opera.js";
import { Webkit } from "./browsers/webkit.js";

export type BrowserClass = { new (array: Base): Base; isExtend(agent: Base): unknown };

let ALL: readonly BrowserClass[] | undefined;

import { Browsers as BrowsersSeat } from "./namespaces.js";

export const Browsers = Object.defineProperties(
  BrowsersSeat,
  Object.getOwnPropertyDescriptors({
    Security: Object.freeze({
      N: "none",
      U: "strong",
      I: "weak",
    }),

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
  }),
) as typeof BrowsersSeat & {
  Security: Readonly<Record<string, string>>;
  readonly ALL: readonly BrowserClass[];
  all(): readonly BrowserClass[];
  extend(array: Base): Base;
};
