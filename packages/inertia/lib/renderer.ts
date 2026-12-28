import { Mime, type Request } from "@blazetrails/actionpack";
import type { CallerLocation } from "@blazetrails/activesupport/deprecation";
import {
  ActiveSupportJSON,
  callerLocations,
  deepMerge as hashDeepMerge,
  htmlSafe,
  isBlank,
  isPlainObject,
  isPresent,
  Notifications,
  underscore,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rtest } from "@blazetrails/ruby-compat/object";
import { BaseProp, type Controller } from "./base-prop.js";
import { BigIntegers } from "./big-integers.js";
import type { Configuration } from "./configuration.js";
import { Devtools } from "./devtools.js";
import type { Recorder } from "./devtools/recorder.js";
import { Error } from "./errors.js";
import type { MetaTag, MetaTagOptions } from "./meta-tag.js";
import type { MetaTags } from "./meta-tag-builder.js";
import { InertiaRails } from "./namespaces.js";
import { PropEvaluator } from "./prop-evaluator.js";
import { PropsResolver, type Metadata } from "./props-resolver.js";
import { SSRRenderer } from "./ssr-renderer.js";

type Props = Record<string, unknown>;
type RenderMethod = { call(params: Props): unknown };

/** @noRailsEquivalent PERMANENT */
export interface Page extends Metadata {
  component: string;
  props: Props;
  url: string;
  version: unknown;
  encryptHistory?: unknown;
  clearHistory?: unknown;
  flash?: Props;
  sharedProps?: string[];
  preserveFragment?: unknown;
  preserveBigIntegers?: true;
}

export interface RendererOptions {
  props?: unknown;
  viewData?: Props;
  encryptHistory?: unknown;
  clearHistory?: unknown;
  preserveFragment?: unknown;
  preserveBigIntegers?: unknown;
  layout?: unknown;
  ssrCache?: unknown;
  deepMerge?: unknown;
  meta?: MetaTags;
  [option: string]: unknown;
}

export interface Renderer {
  readonly component: string;
  readonly configuration: Configuration;
  readonly controller: Controller;
  readonly props: Props;
  readonly viewData: Props;
  readonly encryptHistory: unknown;
  readonly clearHistory: unknown;
}

export class Renderer {
  static {
    for (const methodName of [
      "component",
      "configuration",
      "controller",
      "props",
      "viewData",
      "encryptHistory",
      "clearHistory",
    ]) {
      Object.defineProperty(this.prototype, methodName, {
        configurable: true,
        get(this: Record<string, unknown>) {
          InertiaRails.deprecator().warn(
            `[DEPRECATION] Accessing \`InertiaRails::Renderer#${underscore(methodName)}\` is deprecated and will be removed in v4.0`,
          );
          return this[`_${methodName}`];
        },
      });
    }
  }

  /** @internal */
  private _component!: string;
  /** @internal */
  private _controller: Controller;
  /** @internal */
  private _configuration: Configuration;
  /** @internal */
  private _request: Request;
  /** @internal */
  private _response: Controller["response"];
  /** @internal */
  private _recorder: Recorder | null = null;
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  private _callerLocations: CallerLocation[] = [];
  /** @internal */
  private _renderMethod: RenderMethod;
  /** @internal */
  private _viewData: Props;
  /** @internal */
  private _encryptHistory: unknown;
  /** @internal */
  private _clearHistory: unknown;
  /** @internal */
  private _preserveFragment: unknown;
  /** @internal */
  private _preserveBigIntegers: unknown;
  /** @internal */
  private _layoutOverride: unknown;
  /** @internal */
  private _ssrCache: unknown;
  /** @internal */
  private _sharedKeys!: string[] | null;
  /** @internal */
  private _props!: Props;
  /** @internal */
  private _page?: Page;

  /**
   * @missingRailsCall add — PERMANENT
   * @missingRailsCall extract_shared_keys — PERMANENT
   * @missingRailsCall merge_props — PERMANENT
   * @missingRailsCall resolve_component — PERMANENT
   * @missingRailsCall serializer? — PERMANENT
   * @missingRailsCall serializer_found — PERMANENT
   * @missingRailsCall start_recording — PERMANENT
   * @missingRailsArgs fetch — PERMANENT
   */
  protected constructor(
    component: unknown,
    controller: Controller,
    request: Request,
    response: Controller["response"],
    renderMethod: RenderMethod,
    options: RendererOptions = {},
  ) {
    if (isPlainObject(component) && Object.hasOwn(options, "props")) {
      throw new ArgumentError(
        "Parameter `props` is not allowed when passing a Hash as the first argument",
      );
    }

    this._controller = controller;
    this._configuration = controller.inertiaConfiguration();
    this._request = request;
    this._response = response;
    this._renderMethod = renderMethod;
    this._viewData = Object.hasOwn(options, "viewData") ? options.viewData! : {};
    this._encryptHistory = Object.hasOwn(options, "encryptHistory")
      ? options.encryptHistory
      : this._configuration.encryptHistory;
    this._preserveBigIntegers = Object.hasOwn(options, "preserveBigIntegers")
      ? options.preserveBigIntegers
      : this._configuration.preserveBigIntegers;
    this._layoutOverride = Object.hasOwn(options, "layout")
      ? options.layout
      : this._configuration.layout;
    this._ssrCache = options.ssrCache ?? null;
  }

  /** @noRailsEquivalent PERMANENT */
  static async new(
    component: unknown,
    controller: Controller,
    request: Request,
    response: Controller["response"],
    renderMethod: RenderMethod,
    options: RendererOptions = {},
  ): Promise<Renderer> {
    const renderer = new this(component, controller, request, response, renderMethod, options);
    const recorder = Devtools.recorder(request);
    const locations = recorder ? callerLocations(1, 40) : [];
    if (recorder && (await recorder.isAuthorized())) {
      renderer._recorder = recorder;
      renderer._callerLocations = locations;
    }
    renderer._clearHistory = Object.hasOwn(options, "clearHistory")
      ? options.clearHistory
      : ((await controller.session.get("inertia_clear_history")) ?? false);
    renderer._preserveFragment = Object.hasOwn(options, "preserveFragment")
      ? options.preserveFragment
      : ((await controller.session.get("inertia_preserve_fragment")) ?? false);

    const deepMerge = Object.hasOwn(options, "deepMerge")
      ? options.deepMerge
      : renderer._configuration.deepMergeSharedData;
    let passedProps = Object.hasOwn(options, "props")
      ? options.props
      : isPlainObject(component)
        ? component
        : controller.inertiaViewAssigns();
    if (PropsResolver.isSerializer(passedProps)) {
      await renderer._recorder?.serializerFound(passedProps);
      passedProps = await passedProps.toInertia();
    }
    const shared = await renderer.sharedData();
    renderer._sharedKeys = rtest(renderer._configuration.exposeSharedPropKeys)
      ? renderer.extractSharedKeys(shared)
      : null;
    renderer._props = renderer.mergeProps(shared, passedProps as Props, deepMerge);

    renderer._component = renderer.resolveComponent(component);
    renderer.startRecording(shared, passedProps as Props, deepMerge);

    controller._inertiaRendering = true;
    if (options.meta) controller.inertiaMeta().add(options.meta);
    return renderer;
  }

  /** @missingRailsArgs join — PERMANENT */
  async render(): Promise<unknown> {
    return Notifications.instrument(
      "render.inertia_rails",
      { component: this._component, partial: this.isPartialReload(), ssr: false },
      async (payload) => {
        const vary = String(this._response.headers.get("Vary") ?? "")
          .split(",")
          .map((value) => value.trim())
          .filter((value) => value !== "");
        if (!vary.some((value) => value.toLowerCase() === "x-inertia")) vary.push("X-Inertia");
        this._response.headers.set("Vary", vary.join(", "));
        if (this._request.isInertia()) {
          this._response.setHeader("X-Inertia", "true");
          return this._renderMethod.call({
            json: await this.pageJson(),
            status: this._response.status,
            contentType: Mime.get("json"),
          });
        } else {
          const page = await this.page();
          this._controller._inertiaPage = page;
          const ssr = rtest(this._configuration.ssrEnabled) ? await this.ssrRender() : null;
          if (ssr) {
            payload.ssr = true;
            this._controller._inertiaSsrHead = htmlSafe(ssr["head"].join(""));
            return this._renderMethod.call({
              html: htmlSafe(`${ssr["body"]}${this._recorder?.discoveryTag() ?? ""}`),
              layout: this.layout(),
              locals: { ...this._viewData, page },
              formats: ":html",
            });
          } else {
            return this._renderMethod.call({
              template: "inertia",
              layout: this.layout(),
              locals: { ...this._viewData, page },
              formats: ":html",
            });
          }
        }
      },
    );
  }

  /** @internal */
  private startRecording(shared: Props, passedProps: Props, deepMerge: unknown): void {
    if (!this._recorder) return;

    let sharedKeys = this._sharedKeys ?? this.extractSharedKeys(shared);
    if (!rtest(deepMerge)) {
      const passedKeys = this.extractSharedKeys(passedProps);
      sharedKeys = sharedKeys.filter((key) => !passedKeys.includes(key));
    }
    const callerLocations = this._callerLocations;
    this._recorder.renderStarted({
      component: this._component,
      renderSource: Devtools.SourceLocator.renderSource(callerLocations, this._controller),
      sharedKeys,
    });
  }

  /** @internal */
  private async ssrRender(): Promise<{ head: string[]; body: string } | null> {
    return new SSRRenderer(this._configuration, {
      page: await this.page(),
      cache: this._ssrCache,
    }).render();
  }

  /**
   * @internal
   * @missingRailsCall to_json — PERMANENT
   */
  private async pageJson(): Promise<string> {
    const klass = this._controller.constructor as { isEscapeJsonResponses?: boolean };
    if (klass.isEscapeJsonResponses === false) {
      return ActiveSupportJSON.encode(await this.page(), { escape: false });
    } else {
      return ActiveSupportJSON.encode(await this.page());
    }
  }

  /** @internal */
  private layout(): unknown {
    const layout = this._layoutOverride;
    return layout == null || layout;
  }

  /** @internal */
  private sharedData(): Promise<Props> {
    return this._controller.inertiaSharedData();
  }

  /** @internal */
  private mergeProps(sharedProps: Props, props: Props, deepMerge: unknown): Props {
    if (rtest(deepMerge)) {
      return hashDeepMerge(sharedProps, props);
    } else {
      return { ...sharedProps, ...props };
    }
  }

  /** @internal */
  private extractSharedKeys(sharedProps: Props): string[] {
    return [...new Set(Object.keys(sharedProps).map((key) => key.split(".", 2)[0]))];
  }

  /** @internal */
  private async page(): Promise<Page> {
    if (this._page) return this._page;

    return (this._page = await Notifications.instrument(
      "resolve_props.inertia_rails",
      { component: this._component, partial: this.isPartialReload() },
      () => this.buildPage(),
    ));
  }

  /** @internal */
  private isPartialReload(): boolean {
    return this._request.getHeader("HTTP_X_INERTIA_PARTIAL_COMPONENT") === this._component;
  }

  /** @internal */
  private async buildPage(): Promise<Page> {
    this.wrapErrorsPropBang(this._props);
    this.validateMetaPropBang();

    const resolver = new PropsResolver(this._props, {
      evaluator: new PropEvaluator(this._controller),
      visit: {
        component: this.isPartialReload(),
        only: this.parseHeader("HTTP_X_INERTIA_PARTIAL_DATA"),
        except: this.parseHeader("HTTP_X_INERTIA_PARTIAL_EXCEPT"),
        reset: this.parseHeader("HTTP_X_INERTIA_RESET"),
        exceptOnce: this.parseHeader("HTTP_X_INERTIA_EXCEPT_ONCE_PROPS"),
        scrollIntent: this._request.getHeader("HTTP_X_INERTIA_INFINITE_SCROLL_MERGE_INTENT"),
      },
      recorder: this._recorder,
    });
    // eslint-disable-next-line prefer-const
    let [resolvedProps, metadata] = await resolver.resolve();

    resolvedProps = await this._configuration.propTransformer({ props: resolvedProps });

    let page: Page = {
      component: this._component,
      props: resolvedProps,
      url: this._request.originalFullpath,
      version: this._configuration.version,
    };
    if (rtest(this._encryptHistory)) page.encryptHistory = this._encryptHistory;
    if (rtest(this._clearHistory)) page.clearHistory = this._clearHistory;

    const flashData = await this._controller.inertiaCollectFlashData();
    if (isPresent(flashData)) page.flash = flashData;

    if (this._sharedKeys && this._sharedKeys.length > 0) page.sharedProps = this._sharedKeys;
    if (rtest(this._preserveFragment)) page.preserveFragment = this._preserveFragment;

    Object.assign(page, metadata);
    if (rtest(this._preserveBigIntegers)) {
      page = { ...(BigIntegers.encode(page) as Page), preserveBigIntegers: true };
    }

    this.mergeMetaTagsBang(page.props);
    this._recorder?.pageRendered(page);
    return page;
  }

  /** @internal */
  private resolveComponent(component: unknown): string {
    if (component === true || isPlainObject(component)) {
      return this._configuration.componentPathResolver({
        path: (
          this._controller.constructor as unknown as { controllerPath(): string }
        ).controllerPath(),
        action: this._controller.actionName,
      });
    } else {
      return component as string;
    }
  }

  /** @internal */
  private metaTags(): MetaTag[] {
    return this._controller.inertiaMeta().metaTags;
  }

  /** @internal */
  private applyTitleTemplate(): void {
    const template = this._configuration.metaTitleTemplate;
    if (!template) return;

    const meta = this._controller.inertiaMeta();
    const title = template.call(this._controller, meta.title, this._controller);
    if (isPresent(title)) meta.add({ title } as MetaTagOptions);
  }

  /** @internal */
  private mergeMetaTagsBang(props: Props): void {
    this.applyTitleTemplate();
    if (isBlank(this.metaTags())) return;

    props[this._configuration.metaProp] = this.serializedMetaTags();
  }

  /** @internal */
  private serializedMetaTags(): unknown[] {
    if (!rtest(this._configuration.serverHead)) return this.metaTags();

    const attribute = this._configuration.headAttribute;
    return this.metaTags().map((tag) => tag.toTag(null, { inertiaAttribute: attribute }));
  }

  /** @internal */
  private validateMetaPropBang(): void {
    if (!rtest(this._configuration.serverHead)) return;

    const prop = this._configuration.metaProp;
    if (!Object.hasOwn(this._props, prop)) return;

    throw new Error(
      `The \`${prop}\` prop is reserved by \`config.server_head\`. ` +
        "Rename the conflicting prop, or set `config.server_head` to a custom prop name.",
    );
  }

  /** @internal */
  private wrapErrorsPropBang(props: Props): void {
    if (!(Object.hasOwn(props, "errors") && !(props.errors instanceof BaseProp))) return;

    const errors = props.errors;
    props.errors = InertiaRails.always!(() => errors);
  }

  /** @internal */
  private parseHeader(envKey: string): string[] {
    return String(this._request.getHeader(envKey) ?? "")
      .split(",")
      .filter((value) => isPresent(value));
  }
}

declare module "@blazetrails/actionpack" {
  namespace ActionController {
    interface Base {
      /** @internal */
      _inertiaRendering?: boolean;
      /** @internal */
      _inertiaPage?: Page;
      /** @internal */
      _inertiaSsrHead?: ReturnType<typeof htmlSafe> | null;
    }
  }
}
