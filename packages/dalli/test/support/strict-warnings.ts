import { File } from "@blazetrails/ruby-compat/file";
import { prepend, rbCallSuper } from "@blazetrails/ruby-compat/include";
import { Warning } from "@blazetrails/ruby-compat/kernel-warn";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

const __FILE__ = import.meta.filename;
const ROOT = File.expandPath("../..", import.meta.dirname);
const OWN_SOURCE_PREFIXES = Object.freeze([
  File.join(ROOT, "lib", ""),
  File.join(ROOT, "test", ""),
]);

const MESSAGE_ORIGIN = /^(.+?):\d+: warning:/;

const RUBYGEMS_WARN_SHIM = "rubygems/core_ext/kernel_warn.rb";

const RUBY_COMPAT = /\/ruby-compat\/(?:lib|dist)\//;

const FRAME_PATH = /(?:\(|at )(?:async )?(?:file:\/\/)?([^()]+?):\d+:\d+\)?$/;

export const StrictWarnings = {
  warn(msg: string, options?: { category?: string | null }): unknown {
    if (msg.startsWith("[DEPRECATION]")) {
      return rbCallSuper(this, StrictWarnings.warn, msg, options);
    }
    if (!this.isDalliSource(msg)) return rbCallSuper(this, StrictWarnings.warn, msg, options);
    throw new RuntimeError(msg);
  },

  isDalliSource(msg: string): boolean {
    const location = MESSAGE_ORIGIN.exec(msg)?.[1] ?? this.warnOriginFromStack();
    if (location == null) return false;
    return this.isOwnSource(location);
  },

  isOwnSource(location: string): boolean {
    const expanded = File.expandPath(location, ROOT);
    return OWN_SOURCE_PREFIXES.some((prefix) => expanded.startsWith(prefix));
  },

  warnOriginFromStack(): string | null {
    for (const frame of new Error().stack!.split("\n").slice(1)) {
      const path = FRAME_PATH.exec(frame)?.[1] ?? null;
      if (this.isWarnMachineryFrame(path)) continue;
      return path;
    }
    return null;
  },

  isWarnMachineryFrame(path: string | null): boolean {
    if (path === null) return true;
    return (
      path.startsWith("<") ||
      path === __FILE__ ||
      path.endsWith(RUBYGEMS_WARN_SHIM) ||
      RUBY_COMPAT.test(path)
    );
  },
};

prepend({ prototype: Warning }, StrictWarnings);
