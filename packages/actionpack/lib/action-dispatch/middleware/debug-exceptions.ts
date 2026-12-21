import "../../constants.debug-exceptions.generated.js";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { fetch, hashAref } from "@blazetrails/ruby-compat/hash";
import {
  rbInspect,
  rbFSend,
  rbObjRespondTo,
  rtest,
  rbProcCall,
} from "@blazetrails/ruby-compat/object";
import { stderr } from "@blazetrails/ruby-compat/process-adapter";
import {
  camelize,
  ActiveSupportJSON,
  Logger as ActiveSupportLogger,
  type BacktraceCleaner,
} from "@blazetrails/activesupport";
import { Base } from "@blazetrails/actionview";
import type { RackEnv, RackResponse } from "@blazetrails/rack";
import { HTTP_STATUS_CODES } from "@blazetrails/rack";
import { ExceptionWrapper } from "./exception-wrapper.js";
import { DebugView } from "./debug-view.js";
import { X_CASCADE } from "../constants.js";
import { Mime, type MimeType } from "../http/mime-type.js";
import { Request } from "../http/request.js";
import { InvalidType } from "../http/mime-negotiation.js";
import { RoutesInspector } from "../routing/inspector.js";
import type { RouteSet } from "../routing/route-set.js";
import { RoutingError } from "../../action-controller/metal/exceptions.js";
import { ActionDispatch } from "../../namespaces.js";

type RackApp = (env: RackEnv) => Promise<RackResponse>;

export type Interceptor = (request: Request, exception: Error) => void;

export class DebugExceptions {
  /** @internal */
  static readonly interceptors: Interceptor[] = [];

  static registerInterceptor(object: Interceptor): void {
    DebugExceptions.interceptors.push(object);
  }

  private app: RackApp | { call: RackApp };
  private routesApp: { routes(): RouteSet } | null;
  private responseFormat: "default" | "api";
  private interceptors: Interceptor[];
  private _stderrLogger?: ActiveSupportLogger;

  constructor(
    app: RackApp | { call: RackApp },
    routesApp: { routes(): RouteSet } | null = null,
    responseFormat: "default" | "api" = "default",
    interceptors: Interceptor[] = DebugExceptions.interceptors,
  ) {
    this.app = app;
    this.routesApp = routesApp;
    this.responseFormat = responseFormat;
    this.interceptors = interceptors;
  }

  /** @internal */
  invokeInterceptors(request: Request, exception: Error, wrapper: ExceptionWrapper): void {
    for (const interceptor of this.interceptors) {
      try {
        interceptor(request, exception);
      } catch (e) {
        if (throwDataP(e)) throw e;
        this.logError(request, wrapper);
      }
    }
  }

  /** @internal */
  renderForApiRequest(contentType: MimeType | undefined, wrapper: ExceptionWrapper): RackResponse {
    const body = {
      status: wrapper.statusCode,
      error: fetch(HTTP_STATUS_CODES, String(wrapper.statusCode), HTTP_STATUS_CODES[500]),
      exception: wrapper.exceptionInspect(),
      traces: wrapper.traces,
    };

    const toFormat = camelize(`to_${contentType?.toSym()?.slice(1) ?? ""}`, false);

    let formattedBody: string;
    let format: MimeType;
    if (contentType && rbObjRespondTo(body, toFormat)) {
      formattedBody = rbFSend(body, toFormat) as string;
      format = contentType;
    } else {
      formattedBody = ActiveSupportJSON.encode(body);
      format = Mime.get("json")!;
    }

    return this.render(wrapper.statusCode, formattedBody, format);
  }

  /** @internal */
  render(status: number, body: string, format: MimeType | string): RackResponse {
    const charset = "utf-8";
    return [
      status,
      {
        "content-type": `${format}; charset=${charset}`,
        "content-length": String(Buffer.byteLength(body, "utf8")),
      },
      [body],
    ];
  }

  /** @internal */
  logError(request: Request, wrapper: ExceptionWrapper): void {
    const logger = this.logger(request);

    if (logger == null) return;
    if (!rtest(this.isLogRescuedResponses(request)) && wrapper.rescueResponse()) return;

    const message = this.composeExceptionMessage(wrapper);
    this.logArray(logger, message, request);
  }

  /** @internal */
  composeExceptionMessage(wrapper: ExceptionWrapper): string[] {
    const message: string[] = ["  "];
    if (wrapper.hasCause()) {
      message.push(`${wrapper.exceptionClassName} (${wrapper.message})`);
      for (const cause of wrapper.wrappedCauses) {
        message.push(`Caused by: ${cause.exceptionClassName} (${cause.message})`);
      }
      message.push(`\nInformation for: ${wrapper.exceptionClassName} (${wrapper.message}):`);
    } else {
      message.push(`${wrapper.exceptionClassName} (${wrapper.message}):`);
    }
    message.push(...wrapper.annotatedSourceCode());
    message.push("  ");
    message.push(...wrapper.exceptionTrace().map(String));
    for (const cause of wrapper.hasCause() ? wrapper.wrappedCauses : []) {
      message.push(`\nInformation for cause: ${cause.exceptionClassName} (${cause.message}):`);
      message.push(...cause.annotatedSourceCode());
      message.push("  ");
      message.push(...cause.exceptionTrace().map(String));
    }

    return message;
  }

  /** @internal */
  logArray(logger: ActiveSupportLogger, lines: string[], request: Request): void {
    if (lines.length === 0) return;

    const level = request.getHeader("action_dispatch.debug_exception_log_level") as number | null;

    if (logger.formatter != null && rbObjRespondTo(logger.formatter, "tagsText")) {
      logger.add(
        level,
        lines.join(`\n${(logger.formatter as unknown as { tagsText: string }).tagsText}`),
      );
    } else {
      logger.add(level, lines.join("\n"));
    }
  }

  /** @internal */
  logger(request: Request): ActiveSupportLogger | null {
    return (
      (request.logger as ActiveSupportLogger | null | undefined) ??
      (Base.logger as ActiveSupportLogger | null) ??
      this.stderrLogger()
    );
  }

  /** @internal */
  stderrLogger(): ActiveSupportLogger {
    return (this._stderrLogger ??= new ActiveSupportLogger(stderr));
  }

  /** @internal */
  routesInspector(exception: ExceptionWrapper): RoutesInspector | null {
    if (
      rbObjRespondTo(this.routesApp, "routes") &&
      (exception.isRoutingError() || exception.isTemplateError())
    ) {
      return new RoutesInspector(this.routesApp!.routes().routes());
    }
    return null;
  }

  /** @internal */
  isApiRequest(contentType: MimeType | null | undefined): boolean {
    return this.responseFormat === "api" && !contentType?.isHtml();
  }

  /** @internal */
  isLogRescuedResponses(request: Request): unknown {
    return request.getHeader("action_dispatch.log_rescued_responses");
  }

  async call(env: RackEnv): Promise<RackResponse> {
    try {
      const response = await (rbProcCall(this.app, env) as Promise<RackResponse>);
      const [, headers, body] = response;

      if (hashAref(headers, X_CASCADE) === "pass") {
        const closable = body as { close?: () => unknown };
        if (typeof closable.close === "function") await closable.close();
        throw new RoutingError(
          `No route matches [${env["REQUEST_METHOD"]}] ${rbInspect(env["PATH_INFO"])}`,
        );
      }

      return response;
    } catch (error) {
      if (throwDataP(error)) throw error;
      const request = new Request(env);
      const exception = error instanceof Error ? error : new Error(String(error));
      const backtraceCleaner =
        (request.getHeader("action_dispatch.backtrace_cleaner") as BacktraceCleaner | undefined) ??
        null;
      const wrapper = new ExceptionWrapper(backtraceCleaner, exception);

      this.invokeInterceptors(request, exception, wrapper);
      if (!wrapper.isShow(request)) throw exception;
      return this.renderException(request, exception, wrapper);
    }
  }

  private renderException(
    request: Request,
    exception: Error,
    wrapper: ExceptionWrapper,
  ): RackResponse | Promise<RackResponse> {
    this.logError(request, wrapper);

    if (rtest(request.getHeader("action_dispatch.show_detailed_exceptions"))) {
      let contentType: MimeType | undefined;
      try {
        contentType = request.formats[0];
      } catch (e) {
        if (!(e instanceof InvalidType)) throw e;
        contentType = Mime.get("text")!;
      }

      if (request.rawRequestMethod === "HEAD") {
        return this.render(wrapper.statusCode, "", contentType);
      } else if (this.isApiRequest(contentType)) {
        return this.renderForApiRequest(contentType, wrapper);
      } else {
        return this.renderForBrowserRequest(request, wrapper);
      }
    } else {
      throw exception;
    }
  }

  /** @internal */
  async renderForBrowserRequest(
    request: Request,
    wrapper: ExceptionWrapper,
  ): Promise<RackResponse> {
    const template = this.createTemplate(request, wrapper);
    const file = `rescues/${wrapper.rescueTemplate()}`;

    let body: string;
    let format: string;
    if (request.isXhr()) {
      body = String(await template.render({ template: file, layout: false, formats: [":text"] }));
      format = "text/plain";
    } else {
      body = String(await template.render({ template: file, layout: "rescues/layout" }));
      format = "text/html";
    }
    return this.render(wrapper.statusCode, body, format);
  }

  /** @internal */
  createTemplate(request: Request, wrapper: ExceptionWrapper): DebugView {
    return new DebugView({
      request: request,
      exceptionWrapper: wrapper,
      exception: wrapper.exception,
      traces: wrapper.traces,
      showSourceIdx: wrapper.sourceToShowId(),
      traceToShow: wrapper.traceToShow(),
      routesInspector: this.routesInspector(wrapper),
      sourceExtracts: wrapper.sourceExtracts,
      exceptionMessageForCopy: this.composeExceptionMessage(wrapper).join("\n"),
    });
  }
}

ActionDispatch.DebugExceptions = DebugExceptions;
