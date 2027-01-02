import {
  MockRequest,
  type RackApp,
  type RackEnv,
  type RackMiddleware,
  type RackResponse,
} from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";
import type { Adapter } from "../../lib/adapter.js";
import type { DSL } from "../../lib/dsl.js";
import { Api, type ApiOptions } from "../../lib/api.js";
import { Flipper } from "../../lib/flipper.js";
import { UI, type UIOptions } from "../../lib/ui.js";
import { Typecast } from "../../lib/typecast.js";

type App = RackApp | RackMiddleware;
type JsonResponse = [status: number, headers: RackResponse[1], body: unknown];

export function buildApp(flipper: DSL, options: UIOptions = {}): RackApp {
  return UI.app(flipper, options, (builder) => {
    builder.use(Cookie, { secret: "test".repeat(16) });
  });
}

export function buildApi(flipper: DSL, options: ApiOptions = {}): App {
  return Api.app(flipper, options) as App;
}

export function buildFlipper(adapter: Adapter = buildMemoryAdapter()): DSL {
  return Flipper.new(adapter);
}

export function buildMemoryAdapter(): InstanceType<typeof Flipper.Adapters.Memory> {
  return new Flipper.Adapters.Memory();
}

export function jsonResponse(lastResponse: { body: string; get(name: string): unknown }): unknown {
  let body: string | Uint8Array | null = lastResponse.body;
  if (lastResponse.get("content-encoding") === "gzip") {
    body = Typecast.fromGzip(Uint8Array.from(body, (c) => c.charCodeAt(0)));
  }
  return Typecast.fromJson(body);
}

export async function rawApiGet(
  app: App,
  path: string,
  queryString: string,
): Promise<JsonResponse> {
  const [status, headers, body] = await callApp(
    app,
    MockRequest.envFor(path, { QUERY_STRING: queryString }),
  );
  return [status, headers, Typecast.fromJson(body)];
}

export async function callWithoutRackInput(
  app: App,
  path: string,
  options: RackEnv = {},
): ReturnType<typeof callApp> {
  const env = MockRequest.envFor(path, options);
  delete env["rack.input"];
  return await callApp(app, env);
}

export async function callApp(
  app: App,
  env: RackEnv,
): Promise<[status: number, headers: RackResponse[1], body: string]> {
  const [status, headers, body] = (await rbProcCall(app, env)) as RackResponse;
  try {
    let responseBody = "";
    for await (const part of body as Iterable<string>) responseBody += part;
    return [status, headers, responseBody];
  } finally {
    if (rbObjRespondTo(body, "close")) await (body as unknown as { close(): unknown }).close();
  }
}

export function apiErrorCodeReferenceUrl(): string {
  return "https://flippercloud.io/docs/api#error-code-reference";
}

export function apiNotFoundResponse(): object {
  return {
    code: 1,
    message: "Feature not found.",
    more_info: apiErrorCodeReferenceUrl(),
  };
}

export function apiPositivePercentageErrorResponse(): object {
  return {
    code: 3,
    message: "Percentage must be a positive number less than or equal to 100.",
    more_info: apiErrorCodeReferenceUrl(),
  };
}

export function apiFlipperIdIsMissingResponse(): object {
  return {
    code: 4,
    message: "Required parameter flipper_id is missing.",
    more_info: apiErrorCodeReferenceUrl(),
  };
}

export function apiExpressionInvalidResponse(): object {
  return {
    code: 7,
    message: "The provided expression was not valid.",
    more_info: apiErrorCodeReferenceUrl(),
  };
}

export async function silence<T>(block: () => T | Promise<T>): Promise<T> {
  const originalStderr = stderr.write;
  const originalStdout = stdout.write;

  const output = new StringIO();
  stderr.write = stdout.write = (chunk) => {
    output.write(chunk);
    return true;
  };

  try {
    return await block();
  } finally {
    stderr.write = originalStderr;
    stdout.write = originalStdout;
  }
}

export async function captureOutput(block: () => unknown): Promise<string> {
  const originalStderr = stderr.write;
  const originalStdout = stdout.write;

  const output = new StringIO();
  stdout.write = stderr.write = (chunk) => {
    output.write(chunk);
    return true;
  };

  try {
    await block();

    return output.string();
  } finally {
    stderr.write = originalStderr;
    stdout.write = originalStdout;
  }
}
