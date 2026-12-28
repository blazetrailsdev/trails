import {
  Concern,
  Notifications,
  assertValidKeys,
  extend,
  isBlank,
  isPlainObject,
} from "@blazetrails/activesupport";
import { assert, assertIncludes } from "@blazetrails/activesupport/testing/assertions";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { Hash } from "@blazetrails/ruby-compat/hash";
import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { toI } from "@blazetrails/ruby-compat/numeric";
import { rbInspect, rtest, toS } from "@blazetrails/ruby-compat/object";
import { stringSplit } from "@blazetrails/ruby-compat/string/split";
import { isSymbol, symbolToS } from "@blazetrails/ruby-compat/symbol";
import { rbEqual } from "@blazetrails/ruby-compat/rb-equal";

type Payload = Record<string, unknown>;
type Counts = Hash<string, number>;

interface RenderedViews {
  renderedViews(): unknown[];
  localsFor(view: string): unknown[];
  isViewRendered(view: string, expectedLocals: unknown): boolean;
}

interface Host {
  response: { body: unknown };
  _partials: Counts;
  _templates: Counts;
  _layouts: Counts;
  _files: Counts;
  _subscribers: ReturnType<typeof Notifications.subscribe>[];
  _renderedViews?: RenderedViews;
  resetTemplateAssertion(): void;
}

export interface AssertTemplateOptions {
  layout?: string | RegExp | false | null;
  partial?: string | false | null;
  locals?: Record<string, unknown>;
  count?: number | string;
  file?: string | false | null;
}

export type AssertTemplate = (
  options?: AssertTemplateOptions | RegExp | string | null,
  message?: string | null,
) => void;

const RENDER_TEMPLATE_INSTANCE_VARIABLES = Object.freeze([
  "partials",
  "templates",
  "layouts",
  "files",
] as const);

export const TemplateAssertions = {
  setupSubscriptions(this: Host): void {
    for (const instanceVariable of RENDER_TEMPLATE_INSTANCE_VARIABLES) {
      this[`_${instanceVariable}`] = new Hash(0);
    }

    this._subscribers = [];

    this._subscribers.push(
      Notifications.subscribe(
        "render_template.action_view",
        (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
          const path = payload.layout as string | null | undefined;
          if (path != null) {
            this._layouts.set(path, this._layouts.get(path)! + 1);
            const match = /^layouts\/(.*)/m.exec(path);
            if (match) this._layouts.set(match[1], this._layouts.get(match[1])! + 1);
          }
        },
      ),
    );

    this._subscribers.push(
      Notifications.subscribe(
        "!render_template.action_view",
        (_name: string, _start: unknown, _finish: unknown, _id: string, payload: Payload) => {
          const virtualPath = payload.virtual_path as string | null | undefined;
          if (virtualPath != null) {
            const partial = /^.*\/_[^/]*$/m.test(virtualPath);

            if (partial) {
              this._partials.set(virtualPath, this._partials.get(virtualPath)! + 1);
              this._partials.set(
                virtualPath.split("/").at(-1)!,
                this._partials.get(virtualPath.split("/").at(-1)!)! + 1,
              );
            }

            this._templates.set(virtualPath, this._templates.get(virtualPath)! + 1);
          } else {
            const path = payload.identifier as string | null | undefined;
            if (path != null) {
              this._files.set(path, this._files.get(path)! + 1);
              this._files.set(
                path.split("/").at(-1)!,
                this._files.get(path.split("/").at(-1)!)! + 1,
              );
            }
          }
        },
      ),
    );
  },

  teardownSubscriptions(this: Host): void {
    if (!Object.hasOwn(this, "_subscribers")) return;
    for (const subscriber of this._subscribers) {
      Notifications.unsubscribe(subscriber);
    }
  },

  process(this: Host, ...args: unknown[]): unknown {
    this.resetTemplateAssertion();
    return rbCallSuper(this, TemplateAssertions.process, ...args);
  },

  resetTemplateAssertion(this: Host): void {
    for (const instanceVariable of RENDER_TEMPLATE_INSTANCE_VARIABLES) {
      const ivarName = `_${instanceVariable}` as const;
      if (Object.hasOwn(this, ivarName)) {
        this[ivarName].clear();
      }
    }
  },

  assertTemplate(
    this: Host,
    options: AssertTemplateOptions | RegExp | string | null = {},
    message: string | null = null,
  ): void {
    void this.response.body;

    let msg;
    if (options == null || options instanceof RegExp || typeof options === "string") {
      if (isSymbol(options)) options = symbolToS(options);
      const rendered = this._templates;
      msg =
        message ??
        `expecting <${rbInspect(options)}> but rendering with <${rbInspect([...rendered.keys()])}>`;
      let matchesTemplate;
      if (typeof options === "string") {
        matchesTemplate =
          options !== "" &&
          [...rendered.keys()].some((t) => {
            const optionsSplited = stringSplit(options as string, File.SEPARATOR);
            const tSplited = stringSplit(t, File.SEPARATOR);
            return rbEqual(
              tSplited.slice(Math.max(tSplited.length - optionsSplited.length, 0)),
              optionsSplited,
            );
          });
      } else if (options instanceof RegExp) {
        matchesTemplate = [...rendered.keys()].some((t) => t.match(options) != null);
      } else {
        matchesTemplate = isBlank(rendered);
      }
      assert(matchesTemplate, msg);
    } else if (isPlainObject(options)) {
      assertValidKeys(options, "layout", "partial", "locals", "count", "file");

      if ("layout" in options) {
        const expectedLayout = options.layout;
        msg =
          message ??
          `expecting layout <${isSymbol(expectedLayout) ? symbolToS(expectedLayout) : toS(expectedLayout)}> but action rendered <${rbInspect([...this._layouts.keys()])}>`;

        if (typeof expectedLayout === "string") {
          assertIncludes(
            [...this._layouts.keys()],
            isSymbol(expectedLayout) ? symbolToS(expectedLayout) : toS(expectedLayout),
            msg,
          );
        } else if (expectedLayout instanceof RegExp) {
          assert(
            [...this._layouts.keys()].some((l) => l.match(expectedLayout) != null),
            msg,
          );
        } else if (expectedLayout == null || expectedLayout === false) {
          assert(this._layouts.size === 0, msg);
        } else {
          throw new ArgumentError(
            "assert_template only accepts a String, Symbol, Regexp, nil or false for :layout",
          );
        }
      }

      if (rtest(options.file)) {
        assertIncludes([...this._files.keys()], options.file);
      } else if ("file" in options) {
        assert(
          isBlank(this._files),
          `expected no files but ${rbInspect([...this._files.keys()])} was rendered`,
        );
      }

      const expectedPartial = options.partial as AssertTemplateOptions["partial"];
      if (rtest(expectedPartial)) {
        const expectedLocals = options.locals;
        const expectedCount = options.count as AssertTemplateOptions["count"];
        if (rtest(expectedLocals)) {
          if (Object.hasOwn(this, "_renderedViews")) {
            const view = toS(expectedPartial)
              .replace(/^_/m, "")
              .replace(/\/_(?=[^/]+$)/, "/");

            const partialWasNotRenderedMsg = `expected ${view} to be rendered but it was not.`;
            assertIncludes(this._renderedViews!.renderedViews(), view, partialWasNotRenderedMsg);

            msg = `expecting ${expectedPartial} to be rendered with ${rbInspect(expectedLocals)} but was with ${rbInspect(this._renderedViews!.localsFor(view))}`;
            assert(this._renderedViews!.isViewRendered(view, options.locals), msg);
          } else {
            warn(
              "the :locals option to #assert_template is only supported in a ActionView::TestCase",
            );
          }
        } else if (rtest(expectedCount)) {
          const actualCount = this._partials.get(expectedPartial);
          msg =
            message ??
            `expecting ${expectedPartial} to be rendered ${expectedCount} time(s) but rendered ${toS(actualCount)} time(s)`;
          assert(actualCount === toI(expectedCount), msg);
        } else {
          msg =
            message ??
            `expecting partial <${options.partial}> but action rendered <${rbInspect([...this._partials.keys()])}>`;
          assertIncludes(this._partials, expectedPartial, msg);
        }
      } else if ("partial" in options) {
        assert(this._partials.size === 0, "Expected no partials to be rendered");
      }
    } else {
      throw new ArgumentError(
        "assert_template only accepts a String, Symbol, Hash, Regexp, or nil",
      );
    }
  },
};
extend(TemplateAssertions, Concern);

Concern.included.call(
  TemplateAssertions,
  null,
  function (this: { setup(name: string): void; teardown(name: string): void }) {
    this.setup(":setupSubscriptions");
    this.teardown(":teardownSubscriptions");
  },
);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TemplateAssertions, null, "Trails::Controller::Testing::TemplateAssertions"],
]);
