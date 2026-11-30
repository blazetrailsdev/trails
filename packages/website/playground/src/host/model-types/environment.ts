import { Temporal } from "@js-temporal/polyfill";
import { fsAdapterConfig, registerFsAdapter } from "@blazetrails/ruby-compat";
import { VirtualFs } from "@blazetrails/browser-runtime/vfs.ts";
import path from "path-browserify";

/**
 * What the model virtualizer's ActiveSupport needs in a worker, set up before
 * it loads, as the runtime sets it up: `Temporal` where the browser has none,
 * and an empty filesystem, since ActiveSupport reads paths while its modules
 * load.
 */
if (!("Temporal" in globalThis)) Object.assign(globalThis, { Temporal });
registerFsAdapter("checker", new VirtualFs().adapter(), path);
fsAdapterConfig.adapter = "checker";
