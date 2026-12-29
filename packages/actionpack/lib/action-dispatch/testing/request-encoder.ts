import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { symbolToS } from "@blazetrails/ruby-compat/symbol";
import {
  HashWithIndifferentAccess,
  ToJsonWithActiveSupportEncoder,
  type ToJsonWithActiveSupportEncoderHost,
} from "@blazetrails/activesupport";
import { Testing } from "@blazetrails/actionview/rails-dom-testing/testing";
import { Mime, MimeType } from "../http/mime-type.js";
import { ActionDispatch } from "../../namespaces.js";

export type ResponseParser = (body: string) => unknown;
export type ParamEncoder = (params: unknown) => unknown;

/** @internal */
export class IdentityEncoder {
  get contentType(): string | undefined {
    return undefined;
  }
  get acceptHeader(): string | undefined {
    return undefined;
  }
  encodeParams(params: unknown): unknown {
    return params;
  }
  get responseParser(): ResponseParser {
    return (body) => body;
  }
}

export class RequestEncoder {
  static IdentityEncoder = IdentityEncoder;
  /** @internal */
  static encoders: Map<string, RequestEncoder | IdentityEncoder> = new Map([
    [":identity", new IdentityEncoder()],
  ]);

  private readonly _mime: MimeType;
  private readonly _paramEncoder: ParamEncoder;
  readonly responseParser: ResponseParser;
  readonly contentType: string;

  /** @missingRailsRaise ArgumentError — PERMANENT */
  constructor(
    mimeName: string,
    paramEncoder: ParamEncoder | null,
    responseParser: ResponseParser | null,
    contentType: string | null,
  ) {
    const mime = Mime.get(mimeName);
    if (!mime) {
      throw new ArgumentError(
        `Can't register a request encoder for unregistered MIME Type: ${mimeName}. ` +
          `See \`MimeType.register\`.`,
      );
    }
    this._mime = mime;
    this.responseParser = responseParser ?? ((body) => body);
    const mid = `to_${symbolToS(this._mime.symbol!)}`;
    this._paramEncoder =
      paramEncoder ??
      ((params) =>
        mid === "to_json"
          ? ToJsonWithActiveSupportEncoder.toJSON.call(
              params as ToJsonWithActiveSupportEncoderHost,
              null,
            )
          : rbFSend(params, mid));
    this.contentType = contentType ?? this._mime.toString();
  }

  get acceptHeader(): string {
    return this._mime.toString();
  }

  encodeParams(params: unknown): unknown {
    if (params == null) return undefined;
    return this._paramEncoder(params);
  }

  static parser(contentType: string | null | undefined): ResponseParser {
    let type: string | undefined;
    if (contentType) type = MimeType.lookup(contentType).ref();
    return RequestEncoder.encoder(type).responseParser;
  }

  static encoder(name: string | undefined): RequestEncoder | IdentityEncoder {
    return (name && RequestEncoder.encoders.get(name)) || RequestEncoder.encoders.get(":identity")!;
  }

  static registerEncoder(
    mimeName: string,
    {
      paramEncoder = null,
      responseParser = null,
      contentType = null,
    }: {
      paramEncoder?: ParamEncoder | null;
      responseParser?: ResponseParser | null;
      contentType?: string | null;
    } = {},
  ): void {
    RequestEncoder.encoders.set(
      mimeName,
      new RequestEncoder(mimeName, paramEncoder, responseParser, contentType),
    );
  }
}

RequestEncoder.registerEncoder(":html", {
  responseParser: (body) => Testing.htmlDocument().parse(body),
  paramEncoder: (param) => param,
  contentType: Mime.get(":url_encoded_form")!.toString(),
});
RequestEncoder.registerEncoder(":json", {
  responseParser: (body) => JSON.parse(body, { objectClass: HashWithIndifferentAccess }),
});

ActionDispatch.RequestEncoder = RequestEncoder;
