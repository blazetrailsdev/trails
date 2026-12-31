import {
  MediaType,
  Rack,
  RACK_INPUT,
  RACK_REQUEST_FORM_HASH,
  RACK_REQUEST_FORM_INPUT,
  REQUEST_METHOD,
  Response,
  type RackApp,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { fetch } from "@blazetrails/ruby-compat/hash";
import { JSON } from "@blazetrails/ruby-compat/json";
import { throwDataP } from "@blazetrails/ruby-compat/kernel-catch";
import { rbCString, rbObjClass, rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbRegMatchP } from "@blazetrails/ruby-compat/regexp";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";

type Media = string | string[] | RegExp;
type Header = string | null | undefined;
type Matcher = { matcher(option: Media, header: Header): boolean }["matcher"];
type Parser = (body: string | Uint8Array) => unknown;
type Input = { read(): string | Uint8Array | null; rewind?(): unknown };

export class ParserError extends StandardError {}

export class JSONBodyParser {
  static readonly CONTENT_TYPE_MATCHERS: ReadonlyMap<unknown, Matcher> = new Map<unknown, Matcher>([
    [rbCString, (option: string, header: Header) => MediaType.type(header) === option],
    [
      Array,
      (options: string[], header: Header) => {
        const mediaType = MediaType.type(header);
        return options.some((opt) => mediaType === opt);
      },
    ],
    [RegExp, (option: RegExp, header: Header) => rbRegMatchP(option, header ?? null)],
  ]);

  static readonly DEFAULT_PARSER: Parser = (body) => JSON.parse(body);

  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _verbs: string[];
  /** @internal */
  private _media: Media;
  /** @internal */
  private _matcher: Matcher;
  /** @internal */
  private _parser: Parser;

  constructor(
    app: RackApp,
    options: { verbs?: string[]; media?: Media } | Parser = {},
    block?: Parser,
  ) {
    if (typeof options === "function") {
      block = options;
      options = {};
    }
    const { verbs = ["POST", "PATCH", "PUT"], media = "application/json" } = options;
    this._app = app;
    [this._verbs, this._media] = [verbs, media];
    this._matcher = fetch(
      JSONBodyParser.CONTENT_TYPE_MATCHERS as Map<unknown, Matcher>,
      rbObjClass(this._media),
    ) as Matcher;
    this._parser = block ?? JSONBodyParser.DEFAULT_PARSER;
  }

  async call(env: RackEnv): Promise<RackResponse> {
    try {
      if (
        this._verbs.includes(env[REQUEST_METHOD] as string) &&
        this._matcher(this._media, env["CONTENT_TYPE"] as Header)
      ) {
        await this.updateFormHashWithJsonBody(env);
      }
    } catch (error) {
      if (!(error instanceof ParserError)) throw error;
      const body = JSON.generate({ error: "Failed to parse body as JSON" });
      const header = { "content-type": "application/json" };
      return new Response(body, 400, header).finish();
    }
    return (await rbProcCall(this._app, env)) as RackResponse;
  }

  static readonly ParserError = ParserError;

  /** @internal */
  protected async updateFormHashWithJsonBody(env: RackEnv): Promise<void> {
    const body = env[RACK_INPUT] as Input;
    const bodyContent = body.read();
    if (bodyContent == null || bodyContent.length === 0) return;

    if (rbObjRespondTo(body, "rewind")) body.rewind!();

    let parsedBody: unknown;
    try {
      parsedBody = await this._parser(bodyContent);
    } catch (error) {
      if (throwDataP(error) || (error instanceof Exception && !(error instanceof StandardError)))
        throw error;
      throw new ParserError();
    }

    Object.assign(env, {
      [RACK_REQUEST_FORM_HASH]: parsedBody,
      [RACK_REQUEST_FORM_INPUT]: body,
    });
  }
}

Rack.JSONBodyParser = JSONBodyParser;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    JSONBodyParser?: typeof JSONBodyParser;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => JSONBodyParser, null, "Rack::JSONBodyParser"],
  [() => ParserError, null, "Rack::JSONBodyParser::ParserError"],
]);
