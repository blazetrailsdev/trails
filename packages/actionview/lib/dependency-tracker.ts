import type { PathSet } from "./path-set.js";
import { ActionView } from "./namespaces.js";
import "./template.js";
import { Template } from "./template.js";
import type { TemplateHandler } from "./template/handlers.js";
import { RubyTracker } from "./dependency-tracker/ruby-tracker.js";
import { TSETracker } from "./dependency-tracker/tse-tracker.js";

/** @internal */
export interface Tracker {
  call(name: string, template: Template, viewPaths?: PathSet | null): string[];
  supportsViewPaths?(): boolean;
}

/** @internal */
export class DependencyTracker {
  private static _trackers = new Map<TemplateHandler | null, Tracker>();

  static findDependencies(
    name: string,
    template: Template,
    viewPaths: PathSet | null = null,
  ): string[] {
    const tracker = DependencyTracker._trackers.get(template.handler);
    if (!tracker) return [];

    return tracker.call(name, template, viewPaths);
  }

  static registerTracker(extension: string, tracker: Tracker): void {
    const handler = Template.handlerForExtension(extension) ?? null;
    if (typeof tracker.supportsViewPaths === "function") {
      DependencyTracker._trackers.set(handler, tracker);
    } else {
      DependencyTracker._trackers.set(handler, {
        call: (name, template, _) => tracker.call(name, template),
      });
    }
  }

  static removeTracker(handler: TemplateHandler | null): void {
    DependencyTracker._trackers.delete(handler);
  }
}

ActionView.DependencyTracker = Object.assign(DependencyTracker, { RubyTracker, TSETracker });

switch (ActionView.renderTracker) {
  case "ruby":
    DependencyTracker.registerTracker("tse", RubyTracker);
    break;
  default:
    DependencyTracker.registerTracker("tse", TSETracker);
}
