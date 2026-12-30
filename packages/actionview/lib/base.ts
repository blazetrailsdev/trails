import {
  cattrAccessor,
  classAttribute,
  delegate,
  h,
  htmlEscape,
  htmlEscapeOnce,
  jsonEscape,
  runLoadHooks,
  TopLevel,
  TseUtil,
  xmlNameEscape,
  type BroadcastLogger,
  type Logger,
  type SafeBuffer,
  IsolatedExecutionState,
} from "@blazetrails/activesupport";

import type * as ActiveSupport from "@blazetrails/activesupport";

import "./log-subscriber.js";
import "./structured-event-subscriber.js";
import { ActionView } from "./namespaces.js";
import { OutputBuffer } from "./buffers.js";
import { Context } from "./context.js";
import { Helpers } from "./helpers.js";
import type * as HelperExports from "./helpers/index.js";
import type { DateHelper } from "./helpers/date-helper.js";
import type { FormOptionsHelper } from "./helpers/form-options-helper.js";
import type { TranslationHelper } from "./helpers/translation-helper.js";
import type { _objectForFormBuilder } from "./helpers/form-helper.js";
import type { _backUrl, _filteredReferrer } from "./helpers/url-helper.js";
import { assignController, CONTROLLER_DELEGATES } from "./helpers/controller-helper.js";
import { LookupContext } from "./lookup-context.js";
import type { Template } from "./template.js";
import { StrictLocalsError } from "./template/error.js";
import type { RenderOptions } from "./renderer/abstract-renderer.js";
import { Renderer } from "./renderer/renderer.js";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { excBacktraceLocations } from "@blazetrails/ruby-compat/backtrace-location";
import { include, type Included, isModuleIncluded } from "@blazetrails/ruby-compat/include";
import { NotImplementedError } from "@blazetrails/ruby-compat/not-implemented-error";
import { rbDeclareIvar, rbObjIvarSet, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Resolver } from "./template/resolver.js";

export type CompiledMethod = ((
  this: Base,
  localAssigns: Record<string, unknown>,
  outputBuffer: OutputBuffer,
  kwargs?: Record<string, unknown>,
  block?: (...name: Parameters<Base["_layoutFor"]>) => unknown,
) => unknown) & { parameters?: Array<[type: string, name?: string]> };

export interface CompiledMethodContainer {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _compiledMethods: Map<string, CompiledMethod>;
}

interface RenderState {
  lookupContext: LookupContext | null;
  viewRenderer: Renderer;
  outputBuffer: OutputBuffer | null;
  virtualPath: string | null;
  currentTemplate: Template | null;
}

const threadRenderState = Symbol("threadRenderState");

export type ViewContextClass = typeof Base & {
  compiledMethodContainer(): CompiledMethodContainer;
};

type HelperMethods = {
  [
    K in keyof typeof HelperExports as (typeof HelperExports)[K] extends (...args: never) => unknown
      ? K extends Capitalize<string & K>
        ? never
        : K
      : never
  ]: (typeof HelperExports)[K];
};

type HelperModules = Included<typeof DateHelper> &
  Included<typeof FormOptionsHelper> &
  Pick<typeof TranslationHelper, "translate" | "t" | "localize" | "l">;

interface TseUtilMethods {
  h: typeof h;
  htmlEscape: typeof htmlEscape;
  htmlEscapeOnce: typeof htmlEscapeOnce;
  jsonEscape: typeof jsonEscape;
  xmlNameEscape: typeof xmlNameEscape;
}

export class Base {
  declare static fieldErrorProc: (this: Base, htmlTag: unknown, instance: unknown) => unknown;
  declare fieldErrorProc: (this: Base, htmlTag: unknown, instance: unknown) => unknown;
  declare static streamingCompletionOnException: string;
  declare streamingCompletionOnException: string;
  declare static prefixPartialPathWithControllerNamespace: boolean;
  declare static isPrefixPartialPathWithControllerNamespace: boolean;
  declare prefixPartialPathWithControllerNamespace: boolean;
  declare static defaultFormBuilder: unknown;
  declare static defaultFormats: readonly string[] | null | undefined;
  declare defaultFormats: readonly string[] | null | undefined;
  declare static automaticallyDisableSubmitTag: boolean;
  declare automaticallyDisableSubmitTag: boolean;
  declare static debugMissingTranslation: boolean;
  declare debugMissingTranslation: boolean;
  declare static annotateRenderedViewWithFilenames: boolean;
  declare annotateRenderedViewWithFilenames: boolean;
  declare static _routes: unknown;
  declare static _isRoutes: boolean;
  declare _routes: unknown;
  declare static logger: Logger | BroadcastLogger | null;
  declare static isLogger: boolean;
  declare logger: Logger | BroadcastLogger | null;
  declare static removeHiddenFieldAutocomplete: boolean;
  declare removeHiddenFieldAutocomplete: boolean;
  declare static tseTrimMode: string;

  static {
    for (const name of CONTROLLER_DELEGATES) rbDeclareIvar(this, `@${name}`, `_${name}`);
    cattrAccessor.call(this, "fieldErrorProc", {
      default: function (this: Base, htmlTag: unknown, _instance: unknown) {
        return this.contentTag("div", htmlTag, { class: "field_with_errors" });
      },
    });
    cattrAccessor.call(this, "streamingCompletionOnException", {
      default: `"><script>window.location = "/500.html"</script></html>`,
    });
    classAttribute.call(this, "prefixPartialPathWithControllerNamespace", { default: true });
    cattrAccessor.call(this, "defaultFormats");
    cattrAccessor.call(this, "automaticallyDisableSubmitTag", { default: true });
    cattrAccessor.call(this, "annotateRenderedViewWithFilenames", { default: false });
    classAttribute.call(this, "_routes");
    classAttribute.call(this, "logger");
    cattrAccessor.call(this, "removeHiddenFieldAutocomplete", { default: false });
    delegate.call(this, "tseTrimMode=", { to: "::ActionView::Template::Handlers::TSE" });
  }

  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  static _compiledMethods: Map<string, CompiledMethod> = new Map();

  static get cacheTemplateLoading(): boolean {
    return Resolver.isCaching();
  }

  static set cacheTemplateLoading(value: boolean) {
    Resolver.caching = value;
  }

  static isXssSafe(): boolean {
    return true;
  }

  static withEmptyTemplateCache(): ViewContextClass {
    const subclass = class extends this {
      static override _compiledMethods: Map<string, CompiledMethod> = new Map();

      static compiledMethodContainer(): CompiledMethodContainer {
        return subclass;
      }

      override compiledMethodContainer(): CompiledMethodContainer {
        return subclass;
      }

      inspect(): string {
        return "#<ActionView::Base>";
      }
    };
    return subclass;
  }

  static isChanged(this: ViewContextClass, other: ViewContextClass): boolean {
    return this.compiledMethodContainer() !== other.compiledMethodContainer();
  }

  static empty(): Base {
    return this.withViewPaths([]);
  }

  static withViewPaths<T extends typeof Base>(
    this: T,
    viewPaths: ConstructorParameters<typeof LookupContext>[0],
    assigns: Record<string, unknown> = {},
    controller: unknown = null,
  ): InstanceType<T> {
    return this.withContext(new LookupContext(viewPaths), assigns, controller);
  }

  static withContext<T extends typeof Base>(
    this: T,
    context: LookupContext | null,
    assigns: Record<string, unknown> = {},
    controller: unknown = null,
  ): InstanceType<T> {
    return new this(context, assigns, controller) as InstanceType<T>;
  }

  declare viewRenderer: Renderer;
  declare lookupContext: LookupContext | null;

  get formats(): LookupContext["formats"] | undefined {
    return this.lookupContext?.formats;
  }

  set formats(values: LookupContext["formats"] | null) {
    if (this.lookupContext) this.lookupContext.formats = values;
  }

  get locale(): LookupContext["locale"] | undefined {
    return this.lookupContext?.locale;
  }

  set locale(value: LookupContext["locale"]) {
    if (this.lookupContext) this.lookupContext.locale = value;
  }

  get viewPaths(): LookupContext["viewPaths"] | undefined {
    return this.lookupContext?.viewPaths;
  }

  /** @internal */
  _assigns: Record<string, unknown> = {};

  declare virtualPath: string | null;

  /** @noRailsEquivalent PERMANENT */
  declare currentTemplate: Template | null;

  /** @internal */
  _controller: Parameters<typeof assignController>[0] = null;

  /** @internal */
  _request: unknown = null;

  /** @internal */
  _config: unknown = null;

  /** @internal */
  _defaultFormBuilder: unknown = null;

  declare defaultFormBuilder: unknown;

  get assigns(): Record<string, unknown> {
    return this._assigns;
  }

  set assigns(value: Record<string, unknown>) {
    this._assigns = value;
  }

  get config(): unknown {
    return this._config;
  }

  set config(value: unknown) {
    this._config = value;
  }

  /** @inventedArm if — PERMANENT */
  constructor(
    lookupContext: LookupContext | null = null,
    assigns: Record<string, unknown> = {},
    controller: unknown = null,
  ) {
    Object.defineProperties(this, {
      ...RENDER_STATE_IVARS,
      [threadRenderState]: {
        value: { outputBuffer: null, virtualPath: null, currentTemplate: null },
      },
    });
    if (isModuleIncluded(new.target, TopLevel.ActionDispatch?.Routing.UrlFor)) {
      this._routes = null;
    }
    this.lookupContext = lookupContext;
    this.viewRenderer = new Renderer(this.lookupContext!);
    this.currentTemplate = null;
    this.assignController(controller as Parameters<typeof assignController>[0]);
    this._prepareContext();

    this.assign(assigns);
  }

  assign(newAssigns: Record<string, unknown>): void {
    this._assigns = newAssigns;
    for (const [key, value] of Object.entries(newAssigns)) {
      rbObjIvarSet(this, `@${key}`, value);
    }
  }

  compiledMethodContainer(): CompiledMethodContainer {
    // @nie disposition=port-real rails=actionview/lib/action_view/base.rb:285
    throw new NotImplementedError(
      "Subclasses of ActionView::Base must implement `compiledMethodContainer` " +
        "or use the class method `withEmptyTemplateCache` for constructing " +
        "an ActionView::Base subclass that has an empty cache.",
    );
  }

  /**
   * @inventedArm fork — PERMANENT
   * @missingRailsArgs _run — PERMANENT
   */
  _run(
    method: string,
    template: Template | null,
    locals: Record<string, unknown>,
    buffer: OutputBuffer,
    options: { addToStack?: boolean; hasStrictLocals?: boolean } = {},
    block?: (...name: Parameters<Base["_layoutFor"]>) => unknown,
  ): unknown {
    const compiled = this.compiledMethodContainer()._compiledMethods.get(method);
    if (!compiled) throw new Error(`undefined method '${method}'`);
    const addToStack = options.addToStack ?? true;
    const hasStrictLocals = options.hasStrictLocals ?? false;
    const threadState = Reflect.get(this, threadRenderState) as RenderState;
    const isNested = IsolatedExecutionState.isKey(threadState);
    const _run = (): unknown => {
      if (!isNested) IsolatedExecutionState.set(threadState, { ...threadState });
      const oldOutputBuffer = this.outputBuffer;
      const oldVirtualPath = this.virtualPath;
      const oldTemplate = this.currentTemplate;
      if (addToStack) this.currentTemplate = template;
      this.outputBuffer = buffer;
      const rescueArgumentError = (argumentError: unknown): never => {
        if (!(argumentError instanceof ArgumentError)) throw argumentError;
        const frame = excBacktraceLocations(argumentError)?.[1];
        if (frame?.label === "_run") {
          throw new StrictLocalsError(argumentError, this.currentTemplate!);
        }
        throw argumentError;
      };
      const ensure = (): void => {
        this.outputBuffer = oldOutputBuffer;
        this.virtualPath = oldVirtualPath;
        this.currentTemplate = oldTemplate;
        if (!isNested) IsolatedExecutionState.delete(threadState);
      };
      let result: unknown;
      try {
        if (hasStrictLocals) {
          try {
            result = compiled.call(this, locals, buffer, locals, block);
          } catch (argumentError) {
            rescueArgumentError(argumentError);
          }
          if (result instanceof Promise) result = result.catch(rescueArgumentError);
        } else {
          result = compiled.call(this, locals, buffer, undefined, block);
        }
      } catch (error) {
        ensure();
        throw error;
      }
      if (result instanceof Promise) return result.finally(ensure);
      ensure();
      return result;
    };
    return IsolatedExecutionState.fork(threadState, _run);
  }

  render(
    options: RenderOptions | string | object = {},
    locals: Record<string, unknown> | (() => unknown) = {},
    block?: () => unknown,
  ): string | SafeBuffer | Uint8Array | null | Promise<string | SafeBuffer | Uint8Array | null> {
    if (typeof locals === "function") [locals, block] = [{}, locals];
    if ((options as object | null)?.constructor === Object) {
      return this.inRenderingContext(options as RenderOptions, () => {
        if (block) {
          return this.viewRenderer.renderPartial(
            this,
            {
              ...(options as RenderOptions),
              partial: (options as RenderOptions).layout as RenderOptions["partial"],
            },
            block,
          );
        } else {
          return this.viewRenderer.render(this, options as RenderOptions);
        }
      });
    } else {
      if (rbObjRespondTo(options, "renderIn")) {
        return (options as { renderIn(context: Base, block?: () => unknown): SafeBuffer }).renderIn(
          this,
          block,
        );
      } else {
        return this.viewRenderer.renderPartial(this, { partial: options, locals }, block);
      }
    }
  }

  /** @inventedArm fork — PERMANENT */
  inRenderingContext<T>(options: RenderOptions, block: (renderer: Renderer) => T): T {
    const threadState = Reflect.get(this, threadRenderState) as RenderState;
    const isNested = IsolatedExecutionState.isKey(threadState);
    return IsolatedExecutionState.fork(threadState, () => {
      if (!isNested) IsolatedExecutionState.set(threadState, { ...threadState });
      const oldViewRenderer = this.viewRenderer;
      const oldLookupContext = this.lookupContext;

      if (!this.lookupContext?.htmlFallbackForJs && options.formats) {
        const formats = Array.isArray(options.formats) ? [...options.formats] : [options.formats];
        if (formats.length === 1 && formats[0] === ":js") {
          formats.push(":html");
        }
        this.lookupContext = this.lookupContext!.withPrependedFormats(formats);
        this.viewRenderer = new Renderer(this.lookupContext);
      }

      const restore = (): void => {
        this.viewRenderer = oldViewRenderer;
        this.lookupContext = oldLookupContext;
        if (!isNested) IsolatedExecutionState.delete(threadState);
      };
      let result: T;
      try {
        result = block(this.viewRenderer);
      } catch (error) {
        restore();
        throw error;
      }
      if (result instanceof Promise) return result.finally(restore) as T;
      restore();
      return result;
    });
  }
}

const RENDER_STATE_IVARS = Object.fromEntries(
  (
    ["lookupContext", "viewRenderer", "outputBuffer", "virtualPath", "currentTemplate"] as const
  ).map((name) => [
    name,
    {
      get(this: object): RenderState[typeof name] {
        const threadState = Reflect.get(this, threadRenderState) as RenderState;
        return (IsolatedExecutionState.get<RenderState>(threadState) ?? threadState)[name];
      },
      set(this: object, value: never): void {
        const threadState = Reflect.get(this, threadRenderState) as RenderState;
        (IsolatedExecutionState.get<RenderState>(threadState) ?? threadState)[name] = value;
      },
      enumerable: true,
      configurable: true,
    },
  ]),
);

Object.defineProperty(Base.prototype, "yield", {
  get(this: Base): SafeBuffer | Promise<SafeBuffer | null> | null {
    return this._layoutFor();
  },
  enumerable: false,
  configurable: true,
});

export interface Base
  extends
    Omit<Context, "_layoutFor">,
    Omit<HelperMethods, "logger">,
    TseUtilMethods,
    HelperModules,
    Pick<typeof ActiveSupport, "isBlank" | "isPresent" | "presence"> {
  _layoutFor: (typeof HelperExports)["_layoutFor"];
  controller: Parameters<typeof assignController>[0];
  request: unknown;
  _backUrl: typeof _backUrl;
  _filteredReferrer: typeof _filteredReferrer;
  _objectForFormBuilder: typeof _objectForFormBuilder;
  /** @noRailsEquivalent PERMANENT */
  readonly yield: SafeBuffer;
}

include(Base, Context);
include(Base, TseUtil);
include(Base, Helpers);

ActionView.Base = Base;
runLoadHooks("action_view", Base);
