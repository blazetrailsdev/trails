import path from "path-browserify";
import * as yaml from "yaml";
import {
  fsAdapterConfig,
  registerFsAdapter,
  type PathAdapter,
} from "@blazetrails/ruby-compat/fs-adapter";
import { httpAdapterConfig, registerHttpAdapter } from "@blazetrails/ruby-compat/http-adapter";
import { osAdapterConfig, registerOsAdapter } from "@blazetrails/ruby-compat/os-adapter";
import {
  registerProcessAdapter,
  type ProcessAdapter,
} from "@blazetrails/ruby-compat/process-adapter";
import { registerPsychAdapter } from "@blazetrails/ruby-compat/psych-adapter";
import type { VirtualFs } from "./vfs.ts";

export type LogLevel = "log" | "info" | "warn" | "error" | "debug";
export type ConsoleSink = (level: LogLevel, text: string) => void;

export let generationOf: ((path: string) => number | undefined) | null = null;

export function installHost(
  vfs: VirtualFs,
  moduleBase: string,
  sink: ConsoleSink,
  previewPath: string,
): void {
  const stream = (level: LogLevel) => ({
    isTTY: false,
    write(chunk: string) {
      sink(level, chunk.replace(/\n$/, ""));
      return true;
    },
  });
  const playground = vfs.get("/config/environments/playground.ts") !== undefined;
  const env: Record<string, string | undefined> = playground
    ? {
        TRAILS_ENV: "playground",
        SECRET_KEY_BASE_DUMMY: "1",
        TRAILS_RELATIVE_URL_ROOT: previewPath,
      }
    : { TRAILS_ENV: "development" };
  if (playground && !("process" in globalThis)) Object.assign(globalThis, { process: { env } });
  const browserProcess: ProcessAdapter = {
    envSnapshot: () => ({ ...env }),
    argvSnapshot: () => ["browser", "trails"],
    cwd: () => vfs.cwd,
    chdir: (dir) => vfs.chdir(dir),
    platform: () => "browser",
    pid: () => 1,
    hostname: () => location.hostname,
    setEnv(key, value) {
      env[key] = value;
    },
    exit(code) {
      throw new Error(`exit(${code ?? 0}) called in the browser`);
    },
    setExitCode() {},
    onSignal: () => () => {},
    stdout: stream("log"),
    stderr: stream("warn"),
    stdin: { isTTY: false, read: async () => null },
    registerGenerationalLoader(fn) {
      generationOf = fn;
    },
  };
  registerProcessAdapter(browserProcess);

  const base = new URL(moduleBase, location.href);
  const browserPath: PathAdapter = {
    ...(path as unknown as PathAdapter),
    isAbsolute: (p) => p.startsWith("/"),
    relative: (from, to) => path.relative(from, to),
    pathToFileURL: (p) => new URL(`.${path.resolve("/", p)}`, base),
    fileURLToPath: (url) => {
      const href = typeof url === "string" ? url : String(url);
      if (href.startsWith(base.href)) return `/${href.slice(base.href.length).split(/[?#]/)[0]}`;
      if (href.startsWith("file://")) return decodeURIComponent(new URL(href).pathname);
      return href;
    },
  };
  registerFsAdapter("browser", vfs.adapter(), browserPath);
  fsAdapterConfig.adapter = "browser";
  registerOsAdapter("browser", {
    tmpdir: () => "/tmp",
    platform: () => "browser",
    cwd: () => vfs.cwd,
    availableParallelism: () => 1,
  });
  osAdapterConfig.adapter = "browser";
  registerPsychAdapter("yaml", yaml);
  const noNetwork = (what: string) =>
    new Error(`${what} needs a server, and the playground runs in a browser tab`);
  registerHttpAdapter("browser", {
    createServer: () => {
      throw noNetwork("an HTTP server");
    },
    connect: async ({ host, port }) => {
      throw noNetwork(`a connection to ${host}:${port}`);
    },
    connectSocket: async ({ host, port, path }) => {
      throw noNetwork(`a connection to ${path ?? `${host}:${port}`}`);
    },
    getaddress: async (host) => {
      throw noNetwork(`resolving ${host}`);
    },
    getaddrinfo: async (host) => {
      throw noNetwork(`resolving ${host}`);
    },
  });
  httpAdapterConfig.adapter = "browser";
}
