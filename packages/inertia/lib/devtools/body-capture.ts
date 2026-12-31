import { ActionController, ActionDispatch, type Request } from "@blazetrails/actionpack";
import { deepTransformValues, isBlank, isPlainObject } from "@blazetrails/activesupport";
import { Utils } from "@blazetrails/rack";
import { Encoding } from "@blazetrails/ruby-compat/encoding";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { b } from "@blazetrails/ruby-compat/string/b";
import { rbStrBytesize } from "@blazetrails/ruby-compat/string/byte-methods";
import { forceEncoding, isValidEncoding } from "@blazetrails/ruby-compat/string/force-encoding";
import type { Controller } from "../base-prop.js";
import { Redaction } from "./redaction.js";

export type Body =
  | { status: "empty" }
  | { status: "present"; value: unknown }
  | { status: "omitted"; reason: string };

type Response = Controller["response"];

export class BodyCapture {
  static readonly RAW_BODY_LIMIT = 256_000;
  static readonly WRITE_METHODS: readonly string[] = Object.freeze([
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
  ]);
  static readonly TEXTUAL_CONTENT_TYPES: readonly string[] = Object.freeze([
    "json",
    "text/",
    "xml",
    "javascript",
  ]);
  /** @internal */
  static readonly EMPTY: Body = Object.freeze({ status: "empty" });

  /** @internal */
  private _request: Request;
  /** @internal */
  private _controller: Controller | null;

  constructor(request: Request, { controller }: { controller: Controller | null }) {
    this._request = request;
    this._controller = controller;
  }

  requestBody(): Body {
    try {
      if (
        BodyCapture.WRITE_METHODS.includes(this._request.requestMethod) &&
        !this._request.isInertia()
      ) {
        return this.omitted("non-inertia-request");
      }
      if (this._request.contentMimeType?.toSym() === ":json") return this.rawRequestBody();

      const parameters = this._request.requestParameters;
      if (isBlank(parameters)) return this.rawRequestBody();

      return this.present(Redaction.redactWithLogFilters(this.summarizeUploads(parameters)));
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      return this.omitted("unserializable");
    }
  }

  responseBody({
    status,
    contentType,
    page,
  }: {
    status: number;
    contentType: string;
    page: unknown;
  }): Body {
    if (page != null) return this.present(page);
    if (this.isBodiless(status)) return BodyCapture.EMPTY;
    if (!BodyCapture.TEXTUAL_CONTENT_TYPES.some((type) => contentType.includes(type))) {
      return this.omitted("non-textual");
    }

    const response = this.controllerResponse();
    if (!(contentType.includes("json") && response)) return this.omitted("non-inertia-response");

    const content = this.bufferedBody(response);
    if (content == null) return this.omitted("streamed");

    return this.jsonBody(content, (decoded) => Redaction.redactExactKeys(decoded));
  }

  /** @internal */
  private rawRequestBody(): Body {
    return this.jsonBody(b(this._request.rawPost ?? ""), (decoded) =>
      Redaction.redactWithLogFilters(decoded),
    );
  }

  /** @internal */
  private summarizeUploads(parameters: Record<string, unknown>): unknown {
    return deepTransformValues(parameters, (value) => {
      if (value instanceof ActionDispatch.Http.UploadedFile) {
        return { name: value.originalFilename, size: value.size(), mimeType: value.contentType };
      } else {
        return value;
      }
    });
  }

  /** @internal */
  private isBodiless(status: number): boolean {
    return (
      (status >= 300 && status <= 399) || Object.hasOwn(Utils.STATUS_WITH_NO_ENTITY_BODY, status)
    );
  }

  /** @internal */
  private controllerResponse(): Response | null {
    return this._controller && !Object.hasOwn(this._request.env, "action_dispatch.exception")
      ? this._controller.response
      : null;
  }

  /** @internal */
  private bufferedBody(response: Response): string | Uint8Array | null {
    if (
      rbObjIsKindOf(this._controller, ActionController.Live) ||
      rbObjRespondTo(response.stream, "toPath")
    ) {
      return null;
    }

    const parts = response.bodyParts();
    return parts.some((part) => part instanceof Uint8Array)
      ? Uint8Array.from(
          parts.flatMap((part) =>
            part instanceof Uint8Array ? [...part] : [...new TextEncoder().encode(String(part))],
          ),
        )
      : (response.body as string);
  }

  /**
   * @internal
   * @missingRailsArgs valid_encoding? — PERMANENT
   */
  private jsonBody(content: string | Uint8Array, block: (decoded: unknown) => unknown): Body {
    try {
      if (content.length === 0) return BodyCapture.EMPTY;
      if (rbStrBytesize(content) > BodyCapture.RAW_BODY_LIMIT) return this.omitted("too-large");
      if (typeof content !== "string") {
        if (!isValidEncoding(content, Encoding.UTF_8)) return this.omitted("unserializable");
        content = String(forceEncoding(content, Encoding.UTF_8));
      }

      const decoded: unknown = JSON.parse(content);
      if (!(Array.isArray(decoded) || isPlainObject(decoded))) {
        return this.omitted("unserializable");
      }

      return this.present(block(decoded));
    } catch (e) {
      if (!(e instanceof SyntaxError)) throw e;
      return this.omitted("unserializable");
    }
  }

  /** @internal */
  private present(value: unknown): Body {
    return { status: "present", value };
  }

  /** @internal */
  private omitted(reason: string): Body {
    return { status: "omitted", reason };
  }
}
