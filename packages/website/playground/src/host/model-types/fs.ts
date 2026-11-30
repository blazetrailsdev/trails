import { fsAdapterConfig, registerFsAdapter } from "@blazetrails/ruby-compat";
import { VirtualFs } from "@blazetrails/browser-runtime/vfs.ts";
import path from "path-browserify";

/**
 * An empty filesystem for the checker, imported before the model virtualizer:
 * ActiveSupport reads paths while its modules load, and a worker has no
 * filesystem of its own.
 */
registerFsAdapter("checker", new VirtualFs().adapter(), path);
fsAdapterConfig.adapter = "checker";
