import type { MimeType } from "../action-dispatch/http/mime-type.js";
import { Base as AbstractControllerBase } from "../abstract-controller/base.js";
import { Request } from "../action-dispatch/http/request.js";
import { Response } from "../action-dispatch/http/response.js";
import type { Session } from "../action-dispatch/request/session.js";
import { Parameters } from "./metal/strong-parameters.js";
import type { RackResponse, Response as RackResponseObject } from "@blazetrails/rack";
import {
  classAttribute,
  demodulize,
  extractOptionsBang,
  isAnonymous,
  SafeBuffer,
  underscore,
} from "@blazetrails/activesupport";
import { rbCheckArrayType } from "@blazetrails/ruby-compat/array";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import {
  rbModName,
  rbProcCall,
  rbModSingletonP,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { Thread } from "@blazetrails/ruby-compat/thread";
import {
  MiddlewareStack as AbstractMiddlewareStack,
  Middleware as AbstractMiddleware,
  type MiddlewareBlock,
  type MiddlewareFactory,
  type RackApp,
  type RackAppObject,
} from "../action-dispatch/middleware/stack.js";
import type { RackEnv } from "@blazetrails/rack";
import type { EncodingTemplate } from "../action-dispatch/http/param-builder.js";
import { ActionController } from "../namespaces.js";

export class MiddlewareStack extends AbstractMiddlewareStack {
  override build(app: RackApp | RackAppObject): RackApp | RackAppObject;
  override build(action: string, app?: RackApp | RackAppObject): RackApp | RackAppObject;
  override build(
    action: string | RackApp | RackAppObject,
    app?: RackApp | RackAppObject,
  ): RackApp | RackAppObject {
    action = String(action);

    return [...(this.middlewares as Middleware[])]
      .reverse()
      .reduce<RackApp | RackAppObject>(
        (a, middleware) => (middleware.valid(action) ? middleware.build(a) : a),
        app as RackApp | RackAppObject,
      );
  }

  /** @internal */
  override buildMiddleware(
    klass: MiddlewareFactory,
    args: unknown[],
    block?: MiddlewareBlock,
  ): Middleware {
    const options: Record<string, unknown> = extractOptionsBang(args);
    const only = ([] as string[]).concat((options.only as string | string[]) ?? []).map(String);
    const except = ([] as string[]).concat((options.except as string | string[]) ?? []).map(String);
    delete options.only;
    delete options.except;
    if (Object.keys(options).length > 0) args.push(options);

    let strategy: Strategy = NULL;
    let list: string[] | null = null;
    if (only.length > 0) {
      strategy = INCLUDE;
      list = only;
    } else if (except.length > 0) {
      strategy = EXCLUDE;
      list = except;
    }
    return new Middleware(klass, args, list, strategy, block);
  }
}

export class Middleware extends AbstractMiddleware {
  private actions: string[] | null;
  private strategy: Strategy;

  constructor(
    klass: MiddlewareFactory,
    args: unknown[],
    actions: string[] | null,
    strategy: Strategy,
    block?: MiddlewareBlock,
  ) {
    super(klass, args, block);
    this.actions = actions;
    this.strategy = strategy;
  }

  valid(action: string): boolean {
    return this.strategy(this.actions, action);
  }
}

type Strategy = (list: string[] | null, action: string) => boolean;

const INCLUDE: Strategy = (list, action) => (list ?? []).includes(action);
const EXCLUDE: Strategy = (list, action) => !(list ?? []).includes(action);
const NULL: Strategy = () => true;

function inherited(this: typeof Metal, subclass: typeof Metal): void {
  subclass.middlewareStack = rbObjDup(this.middlewareStack);
}

export class Metal extends AbstractControllerBase {
  static {
    this.abstractBang();
  }

  declare static middlewareStack: MiddlewareStack;
  declare static isMiddlewareStack: boolean;
  declare middlewareStack: MiddlewareStack;
  declare isMiddlewareStack: boolean;

  static {
    classAttribute.call(this, "middlewareStack", { default: new MiddlewareStack() });
    const reader = Object.getOwnPropertyDescriptor(this, "middlewareStack")!;
    Object.defineProperty(this, "middlewareStack", {
      ...reader,
      get(this: typeof Metal) {
        if (!Object.hasOwn(this, "__class_attr_middlewareStack") && !rbModSingletonP(this)) {
          inherited.call(Object.getPrototypeOf(this), this);
        }
        return reader.get!.call(this);
      },
    });
  }

  /** @internal */
  _request!: Request;
  /** @internal */
  _response!: Response;
  /** @internal */
  _params: Parameters | Record<string, unknown> | null = null;

  constructor() {
    super();
  }

  get params(): Parameters | Record<string, unknown> {
    return (this._params ??= this.request.parameters);
  }
  set params(value: Parameters | Record<string, unknown> | null) {
    this._params = value;
  }

  get request(): Request {
    return this._request;
  }
  set request(value: Request) {
    this._request = value;
  }

  get response(): Response {
    return this._response;
  }
  set response(response: Response | RackResponse | RackResponseObject) {
    const closing = this.setResponseBang(response);
    if (closing instanceof Promise) {
      new Thread(() => closing);
      throw new RuntimeError(
        "response= cannot wait for a body whose close is async; `await setResponseBang(response)` first",
      );
    }

    this._responseBody = true;
  }

  get session(): Session {
    return this.request.session;
  }

  protected static _controllerName?: string | null;

  static controllerName(): string | null {
    if (Object.hasOwn(this, "_controllerName") && this._controllerName != null) {
      return this._controllerName;
    }
    return (this._controllerName = isAnonymous(this)
      ? null
      : underscore(demodulize(rbModName(this)!).replace(/Controller$/, "")));
  }

  static async makeResponseBang(request: Request): Promise<Response> {
    const res = await Response.new();
    res.request = request;
    return res;
  }

  static actionEncodingTemplate(_action: unknown): EncodingTemplate | false | null {
    return false;
  }

  static middleware(): MiddlewareStack {
    return this.middlewareStack;
  }

  static use(...args: unknown[]): void {
    this.middlewareStack.use(args[0] as MiddlewareFactory, ...(args.slice(1) as any));
  }

  static action(this: typeof Metal, name: string): RackApp | RackAppObject {
    const app: RackApp = async (env: RackEnv) => {
      const req = new Request(env);
      const res = await this.makeResponseBang(req);
      const controller = new this();
      await controller.dispatch(name, req, res);
      return controller.toA();
    };

    if (this.middlewareStack.isAny()) {
      return this.middlewareStack.build(name, app);
    } else {
      return app;
    }
  }

  static async dispatch(
    this: typeof Metal,
    name: string,
    req: Request,
    res: Response,
  ): Promise<RackResponse> {
    if (this.middlewareStack.isAny()) {
      return await (rbProcCall(
        this.middlewareStack.build(name, async () => {
          const controller = new this();
          await controller.dispatch(name, req, res);
          return controller.toA();
        }),
        req.env,
      ) as Promise<RackResponse>);
    } else {
      const controller = new this();
      await controller.dispatch(name, req, res);
      return controller.toA();
    }
  }

  controllerName(): string | null {
    return (this.constructor as typeof Metal).controllerName();
  }

  urlFor(string: unknown): string {
    return string as string;
  }

  async dispatch(name: string, request: Request, response: Response): Promise<RackResponse> {
    this.setRequestBang(request);
    await this.setResponseBang(response);
    await this.process(name);
    await request.commitFlash();
    return this.toA();
  }

  setRequestBang(request: Request): void {
    this.request = request;
    request.controllerInstance = this;
  }

  /** @inventedArm if — PERMANENT */
  setResponseBang(response: Response | RackResponse | RackResponseObject): void | Promise<void> {
    let closing: unknown = null;
    if (this._response) {
      const [, , body] = rbCheckArrayType(this._response) ?? [];
      if (rbObjRespondTo(body, "close")) closing = (body as { close(): unknown }).close();
    }

    this._response = response as Response;
    if (closing instanceof Promise) return closing;
  }

  async resetSession(): Promise<void> {
    if (this.request && typeof (this.request as any).resetSession === "function") {
      await (this.request as any).resetSession();
    }
  }

  set status(value: number | string) {
    this.response.status = value;
  }

  get status(): number {
    return this.response.status;
  }

  get responseCode(): number {
    return this.status;
  }

  get headers(): Response["headers"] {
    return this.response.headers;
  }

  set location(value: string) {
    this.response.location = value;
  }

  get location(): string | undefined {
    return this.response.location;
  }

  set contentType(value: string | MimeType | undefined) {
    this.response.contentType = value;
  }

  get contentType(): string | null {
    return this.response.contentType ?? null;
  }

  get mediaType(): string | null {
    return this.response.mediaType;
  }

  /** @inventedArm if — PERMANENT */
  override setResponseBody(body: unknown): void | Promise<void> {
    if (body != null && body !== false) {
      if (typeof body === "string" || body instanceof SafeBuffer) body = [String(body)];
      const assigned = this.response.setBody(body);
      if (assigned instanceof Promise) {
        return assigned.then(() => {
          super.setResponseBody(body);
        });
      }
      super.setResponseBody(body);
    } else {
      return this.response.resetBodyBang();
    }
  }

  override get responseBody(): unknown {
    return super.responseBody;
  }

  override get performed(): boolean {
    return this.responseBody != null || this.response.committed;
  }

  /**
   * @inventedArm if — PERMANENT
   * @inventedArm isArray — PERMANENT
   */
  toA(): RackResponse {
    const response = this.response as Response | RackResponse;
    return (Array.isArray(response) ? response : response.toA()) as RackResponse;
  }
}
ActionController.Metal = Metal;
