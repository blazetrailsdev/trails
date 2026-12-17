export const ENCODING_FLAG = "#.*coding[:=]\\s*(\\S+)[ \\t]*";

import { I18n } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
import { en } from "./locale/en.js";
import { ActionView } from "./namespaces.js";
import type { DependencyTracker } from "./dependency-tracker.js";

let _renderTracker: (typeof ActionView)["renderTracker"] = "regex";

Object.defineProperty(ActionView, "renderTracker", {
  get: () => _renderTracker,
  set(this: { DependencyTracker: typeof DependencyTracker }, value: typeof _renderTracker) {
    _renderTracker = value;
    switch (value) {
      case "ruby":
        this.DependencyTracker.registerTracker("tse", this.DependencyTracker.RubyTracker);
        break;
      default:
        this.DependencyTracker.registerTracker("tse", this.DependencyTracker.TSETracker);
    }
  },
  configurable: true,
});

const enPath = File.expandPath(
  "action-view/locale/en.js",
  File.dirname(decodeURIComponent(new URL(import.meta.url).pathname)),
);
I18n.registerLocaleModule(enPath, { en });
I18n.loadPath().push(enPath);
