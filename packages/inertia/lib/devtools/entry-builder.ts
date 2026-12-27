import type { Request } from "@blazetrails/actionpack";
import { presence, transformKeys } from "@blazetrails/activesupport";
import type { RackResponse } from "@blazetrails/rack";
import { BodyCapture, type Body } from "./body-capture.js";
import type { Collector } from "./collector.js";
import type { Recorder } from "./recorder.js";
import { Redaction } from "./redaction.js";
import { RouteLocator } from "./route-locator.js";

export type Entry = Record<string, unknown>;

export class EntryBuilder {
  static readonly CGI_HEADERS: readonly string[] = Object.freeze([
    "CONTENT_TYPE",
    "CONTENT_LENGTH",
  ]);
  static readonly NO_PAGE = Object.freeze({
    props: {},
    propValues: {},
    renderSource: null,
    componentPath: null,
  });

  /** @internal */
  private _recorder: Recorder;
  /** @internal */
  private _request: Request;
  /** @internal */
  private _status: number;
  /** @internal */
  private _headers: RackResponse[1];
  /** @internal */
  private _collector: Collector | null;
  /** @internal */
  private _bodies: BodyCapture;
  /** @internal */
  private _responseHeaders?: Record<string, string>;
  /** @internal */
  private _downcasedHeaders?: Record<string, unknown>;

  constructor(
    recorder: Recorder,
    { status, headers }: { status: number; headers: RackResponse[1] },
  ) {
    this._recorder = recorder;
    this._request = recorder.request;
    this._status = status;
    this._headers = headers;
    this._collector = recorder.collector;
    this._bodies = new BodyCapture(this._request, { controller: recorder.controller });
  }

  async build(): Promise<Entry> {
    return {
      __meta: this.meta(),
      http: {
        requestHeaders: Redaction.redactHeaders(this.requestHeaders()),
        responseHeaders: this.responseHeaders(),
        requestBody: this._bodies.requestBody(),
        responseBody: this.responseBody(),
      },
      route: RouteLocator.resolve(this._request, this._recorder.controller),
      ...((await this._collector?.build()) ?? EntryBuilder.NO_PAGE),
    };
  }

  /** @internal */
  private meta(): Record<string, unknown> {
    const now = new Date();

    return {
      id: this._recorder.id,
      tabUuid: this._recorder.tabUuid(),
      batchId: this._recorder.batchId(),
      timestamp: now.toISOString(),
      utime: now.getTime() / 1000,
      method: this._request.requestMethod,
      url: Redaction.redactUrl(this._request.originalUrl),
      component: this._collector?.component ?? null,
      requestType: this.requestType(),
      status: this._status,
      redirectLocation: this.redirectLocation(),
      serverTimingMs: this._recorder.elapsedMs(),
      visitId: this._recorder.visitId(),
    };
  }

  /** @internal */
  private requestType(): string {
    if (this._request.isInertiaPrecognitive()) return "precognition";
    if (!this._request.isInertia()) return this._collector ? "initial" : "http";
    if (this._recorder.isDeferred()) return "deferred";
    if (this._recorder.isPoll()) return "poll";
    if (this._request.isInertiaPartial()) return "partial";
    if (this._recorder.isPrefetch()) return "prefetch";

    return "navigate";
  }

  /** @internal */
  private responseBody(): Body {
    return this._bodies.responseBody({
      status: this._status,
      contentType: String(this.header("content-type") ?? "").toLowerCase(),
      page: this._collector?.storedPage(),
    });
  }

  /** @internal */
  private redirectLocation(): string | null {
    return (
      presence(this.responseHeaders()["x-inertia-location"]) ??
      (this._status >= 300 && this._status <= 399
        ? presence(this.responseHeaders()["location"])
        : null) ??
      null
    );
  }

  /** @internal */
  private responseHeaders(): Record<string, string> {
    return (this._responseHeaders ??= Redaction.redactHeaders(this.downcasedHeaders()));
  }

  /** @internal */
  private requestHeaders(): Record<string, unknown> {
    const headers: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(this._request.env)) {
      if (!(
        typeof value === "string" &&
        (key.startsWith("HTTP_") || EntryBuilder.CGI_HEADERS.includes(key))
      )) {
        continue;
      }

      headers[
        key
          .replace(/^HTTP_/, "")
          .toLowerCase()
          .replaceAll("_", "-")
      ] = value;
    }
    return headers;
  }

  /** @internal */
  private downcasedHeaders(): Record<string, unknown> {
    return (this._downcasedHeaders ??= Object.fromEntries(
      transformKeys(
        this._headers instanceof Map ? this._headers : new Map(Object.entries(this._headers)),
        (key) => String(key).toLowerCase(),
      ),
    ));
  }

  /** @internal */
  private header(name: string): unknown {
    return [this.downcasedHeaders()[name] ?? []].flat()[0];
  }
}
