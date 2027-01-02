import { getEnv, presence } from "@blazetrails/activesupport";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { setEnv } from "@blazetrails/ruby-compat/process-adapter";
import type { HttpServer } from "@blazetrails/ruby-compat/http-adapter";
import { Handler } from "@blazetrails/rackup";
import { APP_PATH } from "../app-path.js";
import { environment } from "../command.js";
import { Trails } from "../trails.js";

/** @noRailsEquivalent PERMANENT */
export interface ServeOptions {
  port?: number | string;
  binding?: string;
  environment?: string;
  banner?: boolean;
}

/** @noRailsEquivalent PERMANENT */
export function serverEnvironment(options: ServeOptions = {}): string {
  return presence(options.environment) || environment();
}

/** @noRailsEquivalent PERMANENT */
export function serverHost(options: ServeOptions = {}): string {
  if (options.binding) return options.binding;
  const fallback = serverEnvironment(options) === "development" ? "localhost" : "0.0.0.0";

  return getEnv("BINDING", fallback);
}

/** @noRailsEquivalent PERMANENT */
export function serverPort(options: ServeOptions = {}): number {
  const given = options.port ?? presence(getEnv("PORT")) ?? 3000;

  return typeof given === "number" ? given : parseInt(given, 10);
}

/**
 * @missingRailsCall require — CONVERGEABLE rb-f-require-file-evaluates-a-natively-imported-file-twice
 * @noRailsEquivalent PERMANENT
 */
export async function serve(options: ServeOptions = {}): Promise<HttpServer> {
  if (getEnv("TRAILS_ENV") === undefined) setEnv("TRAILS_ENV", serverEnvironment(options));

  if (APP_PATH != null) await loadIseqEval(APP_PATH);
  const app = await Trails.initializeBang();
  const host = serverHost(options);
  const port = serverPort(options);
  const node = (await Handler.get("node")) as typeof Handler.Node;
  const server = await node.start(app, {
    Port: port,
    Host: host,
  });

  if (options.banner !== false) {
    const address = server.address();
    const bound = address && typeof address === "object" ? address.port : port;
    console.log(`=> Trails application starting in ${Trails.env} on http://${host}:${bound}`);
    console.log(`=> Ctrl+C to stop`);
    console.log("");
  }

  return server;
}
