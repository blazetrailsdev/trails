import { ActionController } from "@blazetrails/actionpack";
import { MissingTemplate, Rendering } from "@blazetrails/actionview";
import {
  camelize,
  classAttribute,
  delegate,
  isPresent,
  TopLevel,
} from "@blazetrails/activesupport";
import { hashDelete } from "@blazetrails/ruby-compat/hash";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { isModuleIncluded } from "@blazetrails/ruby-compat/include";
import {
  rbFSend,
  rbModMethodDefined,
  rbModUndefMethod,
  rbObjRespondTo,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";

import { Responders } from "../namespaces.js";

type Options = Record<string, unknown>;

interface Request {
  requestMethodSymbol: string | undefined;
  isGet(): boolean;
  isPost(): boolean;
  isPatch(): boolean;
  isPut(): boolean;
  isDelete(): boolean;
}

interface Controller {
  request: Request;
  formats: string[];
  head(...args: unknown[]): unknown;
  render(...args: unknown[]): unknown;
  redirectTo(...args: unknown[]): unknown;
}

export class Responder {
  declare static errorStatus: string | number;
  declare static redirectStatus: string | number;
  declare readonly errorStatus: string | number;
  declare readonly redirectStatus: string | number;

  declare head: Controller["head"];
  declare render: Controller["render"];
  declare redirectTo: Controller["redirectTo"];
  declare isGet: Request["isGet"];
  declare isPost: Request["isPost"];
  declare isPatch: Request["isPatch"];
  declare isPut: Request["isPut"];
  declare isDelete: Request["isDelete"];

  static readonly DEFAULT_ACTIONS_FOR_VERBS: Record<string, string> = {
    post: "new",
    patch: "edit",
    put: "edit",
  };

  readonly controller: Controller;
  readonly request: Request;
  readonly format: string;
  readonly resource: unknown;
  readonly resources: unknown[];
  readonly options: Options;

  /** @internal */
  private _action: unknown;
  /** @internal */
  private _defaultResponse: unknown;
  /** @internal */
  protected _httpCache: unknown;
  /** @internal */
  protected _flash: unknown;
  /** @internal */
  protected _notice: unknown;
  /** @internal */
  protected _alert: unknown;
  /** @internal */
  protected _flashNow: unknown;

  static {
    classAttribute.call(this, "errorStatus", {
      default: ":ok",
      instanceWriter: false,
      instancePredicate: false,
    });
    classAttribute.call(this, "redirectStatus", {
      default: ":found",
      instanceWriter: false,
      instancePredicate: false,
    });
    delegate.call(this.prototype, "head", "render", "redirectTo", { to: "controller" });
    delegate.call(this.prototype, "isGet", "isPost", "isPatch", "isPut", "isDelete", {
      to: "request",
    });

    if (rbModMethodDefined(this, "toJson")) rbModUndefMethod(this, "toJson");
    if (rbModMethodDefined(this, "toYaml")) rbModUndefMethod(this, "toYaml");
  }

  /**
   * @inlinedFrom Responders::HttpCacheResponder#initialize responders/v3.2.1/lib/responders/http_cache_responder.rb:14-17
   * @inlinedFrom Responders::FlashResponder#initialize responders/v3.2.1/lib/responders/flash_responder.rb:95-101
   * @inventedArm if — PERMANENT
   */
  constructor(controller: Controller, resources: unknown[], options: Options = {}) {
    this.controller = controller;
    this.request = this.controller.request;
    const format = this.controller.formats[0];
    this.format = format.startsWith(":") ? format.slice(1) : format;
    this.resource = resources.at(-1);
    this.resources = resources;
    this.options = options;
    this._action = hashDelete(options, "action");
    this._defaultResponse = hashDelete(options, "defaultResponse");

    if (rbObjRespondTo(options.location, "call")) {
      const location = hashDelete(options, "location");
      if (!this.hasErrors()) options.location = rbProcCall(location);
    }

    if (isModuleIncluded(new.target, Responders.HttpCacheResponder)) {
      this._httpCache = hashDelete(options, "httpCache");
    }

    if (isModuleIncluded(new.target, Responders.FlashResponder)) {
      this._flash = hashDelete(options, "flash");
      this._notice = hashDelete(options, "notice");
      this._alert = hashDelete(options, "alert");
      this._flashNow = hashDelete(options, "flashNow", () => "onFailure");
    }
  }

  static call(controller: Controller, resources: unknown[], options: Options = {}): unknown {
    return new this(controller, resources, options).respond();
  }

  respond(): unknown {
    const method = camelize(`to_${this.format}`, false);
    return rbObjRespondTo(this, method) ? rbFSend(this, method) : this.toFormat();
  }

  async toHtml(): Promise<unknown> {
    try {
      return await this.defaultRender();
    } catch (e) {
      if (!(e instanceof MissingTemplate)) throw e;
      return this.navigationBehavior(e);
    }
  }

  toJs(): unknown {
    return this.defaultRender();
  }

  async toFormat(): Promise<unknown> {
    try {
      if (!this.isGet() && this.hasErrors() && !this.isResponseOverridden()) {
        return await this.displayErrors();
      } else if (this.hasViewRendering() || this.isResponseOverridden()) {
        return await this.defaultRender();
      }
    } catch (e) {
      if (!(e instanceof MissingTemplate)) throw e;
    }
    return this.apiBehavior();
  }

  /** @internal */
  protected navigationBehavior(error: unknown): unknown {
    if (this.isGet()) {
      throw error;
    } else if (this.hasErrors() && this.defaultAction() != null && this.defaultAction() !== false) {
      return this.render(this.errorRenderingOptions());
    } else {
      return this.redirectTo(this.navigationLocation(), this.redirectOptions());
    }
  }

  /** @internal */
  protected apiBehavior(): unknown {
    if (!this.hasRenderer()) throw new ActionController.MissingRenderer(this.format);

    if (this.isGet()) {
      return this.display(this.resource);
    } else if (this.isPost()) {
      return this.display(this.resource, { status: ":created", location: this.apiLocation() });
    } else {
      return this.head(":no_content");
    }
  }

  /** @internal */
  protected resourceLocation(): unknown {
    const location = this.options.location;
    return location != null && location !== false ? location : this.resources;
  }

  /** @internal */
  protected navigationLocation(): unknown {
    return this.resourceLocation();
  }

  /** @internal */
  protected apiLocation(): unknown {
    return this.resourceLocation();
  }

  /** @internal */
  protected defaultRender(): unknown {
    if (this._defaultResponse != null && this._defaultResponse !== false) {
      return rbProcCall(this._defaultResponse, this.options);
    } else if (!this.isGet() && this.hasErrors()) {
      return this.controller.render(Object.assign({ status: this.errorStatus }, this.options));
    } else {
      return this.controller.render(this.options);
    }
  }

  /** @internal */
  protected display(resource: unknown, givenOptions: Options = {}): unknown {
    return this.controller.render(
      Object.assign(Object.assign(givenOptions, this.options), { [this.format]: resource }),
    );
  }

  /** @internal */
  protected displayErrors(): unknown {
    return this.controller.render({
      [this.format]: this.resourceErrors(),
      status: ":unprocessable_entity",
    });
  }

  /** @internal */
  protected hasErrors(): boolean {
    return (
      rbObjRespondTo(this.resource, "errors") &&
      !isEmpty((this.resource as { errors: object }).errors)
    );
  }

  /** @internal */
  protected hasRenderer(): boolean {
    const renderers = rbObjRespondTo(ActionController.Renderers, "all")
      ? (ActionController.Renderers as unknown as { all: Set<string> }).all
      : ActionController.Renderers.RENDERERS;
    return renderers.has(this.format);
  }

  /** @internal */
  protected hasViewRendering(): boolean {
    return isModuleIncluded(this.controller.constructor, Rendering);
  }

  /** @internal */
  protected defaultAction(): unknown {
    if (this._action == null || this._action === false) {
      this._action = Responder.DEFAULT_ACTIONS_FOR_VERBS[this.request.requestMethodSymbol!] ?? null;
    }
    return this._action;
  }

  /** @internal */
  protected resourceErrors(): unknown {
    const method = camelize(`${this.format}_resource_errors`, false);
    return rbObjRespondTo(this, method)
      ? rbFSend(this, method)
      : (this.resource as { errors: unknown }).errors;
  }

  /** @internal */
  protected jsonResourceErrors(): { errors: unknown } {
    return { errors: (this.resource as { errors: unknown }).errors };
  }

  /** @internal */
  protected isResponseOverridden(): boolean {
    return isPresent(this._defaultResponse);
  }

  /** @internal */
  protected errorRenderingOptions(): unknown {
    if (this.options.render != null && this.options.render !== false) {
      return this.options.render;
    } else {
      return { action: this.defaultAction(), status: this.errorStatus };
    }
  }

  /** @internal */
  protected redirectOptions(): Options {
    const redirectOptions: Options = { status: this.redirectStatus };
    if ("allowOtherHost" in this.options) {
      redirectOptions.allowOtherHost = this.options.allowOtherHost;
    }
    return redirectOptions;
  }
}

(TopLevel.ActionController as unknown as { Responder?: typeof Responder }).Responder = Responder;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Responder, null, "ActionController::Responder"]]);
