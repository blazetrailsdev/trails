import {
  MockRequest,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackHeaders,
  type RackResponse,
} from "@blazetrails/rack";
import { Cookie } from "@blazetrails/rack-session";
import { rbObjRespondTo, rbProcCall } from "@blazetrails/ruby-compat/object";
import { StringIO } from "@blazetrails/ruby-compat/string-io";
import { stderr, stdout } from "@blazetrails/ruby-compat/process-adapter";
import type { Adapter } from "../../lib/adapter.js";
import type { DSL } from "../../lib/dsl.js";
import { Flipper } from "../../lib/flipper.js";
import { UI, type UIOptions } from "../../lib/ui.js";

export function buildApp(flipper: DSL, options: UIOptions = {}): RackApp {
  return UI.app(flipper, options, (builder) => {
    builder.use(Cookie, { secret: "test".repeat(16) });
  });
}

export function buildFlipper(adapter: Adapter = buildMemoryAdapter()): DSL {
  return Flipper.new(adapter);
}

export function buildMemoryAdapter(): InstanceType<typeof Flipper.Adapters.Memory> {
  return new Flipper.Adapters.Memory();
}

export async function callWithoutRackInput(
  app: RackApp,
  path: string,
  options: Record<string, unknown> = {},
): Promise<[status: number, headers: RackHeaders, body: string]> {
  const env = MockRequest.envFor(path, options);
  delete env["rack.input"];
  return await callApp(app, env);
}

export async function callApp(
  app: RackApp,
  env: RackEnv,
): Promise<[status: number, headers: RackHeaders, body: string]> {
  let body: RackBody | undefined;
  try {
    let status: number;
    let headers: RackHeaders;
    [status, headers, body] = (await rbProcCall(app, env)) as RackResponse;
    let responseBody = "";
    for await (const part of body) responseBody += part;
    return [status, headers, responseBody];
  } finally {
    if (rbObjRespondTo(body, "close")) await (body as unknown as { close(): unknown }).close();
  }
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
