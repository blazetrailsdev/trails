import type { PathSet } from "../path-set.js";
import type { Base } from "../render-parser.js";
import { PrismRenderParser } from "../render-parser/prism-render-parser.js";
import type { Template } from "../template.js";
import { TSETracker } from "./tse-tracker.js";

/** @internal */
export class RubyTracker extends TSETracker {
  static override call(
    name: string,
    template: Template,
    viewPaths: PathSet | null = null,
  ): string[] {
    return new RubyTracker(name, template, viewPaths).dependencies();
  }

  constructor(
    name: string,
    template: Template,
    viewPaths: PathSet | null = null,
    {
      parserClass = PrismRenderParser,
    }: {
      parserClass?: new (name: string, code: string) => Base & { renderCalls(): string[] };
    } = {},
  ) {
    super(name, template, viewPaths, { parserClass });
  }
}
