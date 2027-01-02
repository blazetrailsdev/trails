import type { TCPSocket } from "@blazetrails/ruby-compat/socket";
import type { Headers } from "./headers.js";

export { VERSION, RELEASE, release } from "./version.js";

export type RackEnv = Record<string, unknown>;

export type RackBody = AsyncIterable<string | Uint8Array> | Iterable<string | Uint8Array>;

export type RackHeaders =
  | Headers
  | Record<string, string | string[]>
  | ({ "rack.hijack": (stream: TCPSocket) => unknown } & Record<
      string,
      string | string[] | ((stream: TCPSocket) => unknown)
    >);

export type RackResponse = [number, RackHeaders, RackBody];

export type RackApp = (env: RackEnv) => Promise<RackResponse>;

export interface RackMiddleware {
  call(env: RackEnv): Promise<RackResponse>;
}

export {
  parseNestedQuery,
  buildNestedQuery,
  HTTP_STATUS_CODES,
  statusCode,
  type StatusSymbol,
  InvalidParameterError,
  ParameterTypeError,
  ParamsTooDeepError,
  QueryLimitError,
  QueryParser,
  Params,
  defaultQueryParser,
  setDefaultQueryParser,
  paramDepthLimit,
  setParamDepthLimit,
  multipartFileLimit,
  setMultipartFileLimit,
  multipartTotalPartLimit,
  setMultipartTotalPartLimit,
  setCookieHeader,
  deleteSetCookieHeaderBang,
  unescape,
  escape,
  escapePath,
} from "./utils.js";
export { Builder } from "./builder.js";
export { Headers } from "./headers.js";
export { BodyProxy } from "./body-proxy.js";
export { RewindableInput } from "./rewindable-input.js";
export { DEFAULT_PORTS, Request, Env as RequestEnv, Helpers as RequestHelpers } from "./request.js";
export { Response, Raw, Helpers as ResponseHelpers } from "./response.js";
export {
  CONTENT_TYPE,
  CONTENT_LENGTH,
  SET_COOKIE,
  RACK_ERRORS,
  RACK_SESSION,
  QUERY_STRING,
  RACK_REQUEST_QUERY_HASH,
  RACK_REQUEST_QUERY_STRING,
  RACK_SESSION_OPTIONS,
  REQUEST_METHOD,
  HTTPS,
  PATH_INFO,
  RACK_HIJACK,
  RACK_INPUT,
  RACK_IS_HIJACK,
  RACK_REQUEST_FORM_HASH,
  RACK_REQUEST_FORM_INPUT,
  RACK_URL_SCHEME,
  REQUEST_PATH,
  SCRIPT_NAME,
  SERVER_NAME,
  SERVER_PORT,
  SERVER_PROTOCOL,
  STATUS_WITH_NO_ENTITY_BODY,
} from "./constants.js";
export { CommonLogger } from "./common-logger.js";
export { ShowExceptions } from "./show-exceptions.js";
export { BadRequest } from "./bad-request.js";
export { Runtime } from "./runtime.js";
export { Config } from "./config.js";
export { Files } from "./files.js";
export { Static, type StaticOptions } from "./static.js";
export { MediaType } from "./media-type.js";
export { Lint, LintError } from "./lint.js";
export { Head } from "./head.js";
export { Deflater } from "./deflater.js";
export { Sendfile } from "./sendfile.js";
export { ConditionalGet } from "./conditional-get.js";
export { ContentLength } from "./content-length.js";
export { ETag } from "./etag.js";
export { TempfileReaper } from "./tempfile-reaper.js";
export { Lock } from "./lock.js";
export { MethodOverride } from "./method-override.js";
export { Multipart, type UploadedFileInfo } from "./multipart.js";
export { MockRequest, FatalWarning } from "./mock-request.js";
export { MockResponse } from "./mock-response.js";
export { Mime } from "./mime.js";
export * as Utils from "./utils.js";

import "./constants.generated.js";
export { Rack, type RackNamespace } from "./namespaces.js";
