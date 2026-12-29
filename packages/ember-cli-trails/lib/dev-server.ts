import { chomp } from "@blazetrails/ruby-compat/string/chomp";
import { SystemCallError } from "@blazetrails/ruby-compat/errno";
import { block as blk, fetch } from "@blazetrails/ruby-compat/hash";
import { IOError } from "@blazetrails/ruby-compat/io-error";
import { Monitor } from "@blazetrails/ruby-compat/monitor";
import "@blazetrails/ruby-compat/net/http";
import { Net } from "@blazetrails/ruby-compat/net/protocol";
import { isPlainHash, rbInspect, rbObjClassname } from "@blazetrails/ruby-compat/object";
import { Process } from "@blazetrails/ruby-compat/process";
import { Socket, TCPServer } from "@blazetrails/ruby-compat/socket";
import { stringValue } from "@blazetrails/ruby-compat/string/support";
import { rbFSleep } from "@blazetrails/ruby-compat/thread";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { toF, toI } from "@blazetrails/ruby-compat/numeric";
import { URI } from "@blazetrails/ruby-compat/uri";
import { BuildError } from "./errors.js";
import type { PathSet } from "./path-set.js";
import type { Shell } from "./shell.js";

type Headers = Record<string, string>;
type Response = InstanceType<typeof Net.HTTPResponse>;
type RequestClass = typeof Net.HTTP.Get | typeof Net.HTTP.Head | typeof Net.HTTP.Options;

export interface DevServerOptions {
  host?: string;
  port?: number | string;
  timeout?: number | string;
  origin?: string;
}

export class DevServer {
  static readonly DEFAULT_HOST = "127.0.0.1";
  static readonly DEFAULT_TIMEOUT = 30;
  static readonly POLL_INTERVAL = 0.1;
  static readonly CONNECT_TIMEOUT = 1;

  private readonly monitor: Monitor;
  private readonly name: string;
  private readonly options: Record<string, unknown>;
  private readonly paths: Pick<PathSet, "log">;
  private readonly shell: Pick<Shell, "startDevServer" | "isDevServerRunning">;
  private _host?: string;
  private _port?: Promise<number>;
  private _timeout?: number;
  private _origin?: string;

  constructor({
    name,
    paths,
    shell,
    options = {},
  }: {
    name: string;
    paths: Pick<PathSet, "log">;
    shell: Pick<Shell, "startDevServer" | "isDevServerRunning">;
    options?: DevServerOptions;
  }) {
    this.name = name;
    this.paths = paths;
    this.shell = shell;
    this.options = isPlainHash(options) ? options : {};
    this.monitor = new Monitor();
  }

  host(): string {
    return (this._host ??= String(this.option("host", () => DevServer.DEFAULT_HOST)));
  }

  port(): Promise<number> {
    return (this._port ??= (async () => {
      try {
        return Number(toI(await this.option("port", () => this.availablePort())));
      } catch (error) {
        this._port = undefined;
        throw error;
      }
    })());
  }

  timeout(): number {
    return (this._timeout ??= toF(this.option("timeout", () => DevServer.DEFAULT_TIMEOUT)));
  }

  async origin(): Promise<string> {
    return (this._origin ??= chomp(
      String(await this.option("origin", async () => `http://${this.host()}:${await this.port()}`)),
      "/",
    ));
  }

  async start(): Promise<true> {
    if (await this.isListening()) return true;

    return this.monitor.synchronize(async () => {
      if (await this.isListening()) return true;

      await this.shell.startDevServer({ host: this.host(), port: await this.port() });

      return this.waitUntilListeningBang();
    });
  }

  async indexHtml(): Promise<string> {
    const response = await this.get("/");

    if (!(response instanceof Net.HTTPSuccess)) {
      throw new BuildError(`${rbInspect(this.name)} failed to serve an \`index.html\` file.

${await this.origin()}/ responded with ${response.code} ${response.message}:

${stringValue(response.body ?? "")}
`);
    }

    return stringValue(response.body ?? "");
  }

  async get(path: string, headers: Headers = {}): Promise<Response> {
    return this.request(Net.HTTP.Get, path, headers);
  }

  async head(path: string, headers: Headers = {}): Promise<Response> {
    return this.request(Net.HTTP.Head, path, headers);
  }

  async optionsRequest(path: string, headers: Headers = {}): Promise<Response> {
    return this.request(Net.HTTP.Options, path, headers);
  }

  /**
   * @internal
   * @missingRailsArgs fetch — PERMANENT
   */
  private option(key: string, block: () => unknown): unknown {
    return fetch(this.options, key, blk(block));
  }

  /** @internal */
  private async request(
    requestClass: RequestClass,
    path: string,
    headers: Headers,
  ): Promise<Response> {
    try {
      await this.start();

      const uri = URI.join(`http://${this.connectHost()}:${await this.port()}`, path);
      return (await Net.HTTP.start(
        uri.hostname!,
        uri.port,
        null,
        { readTimeout: this.timeout() },
        (http: InstanceType<typeof Net.HTTP>) => http.request(new requestClass(uri, headers)),
      )) as Response;
    } catch (error) {
      if (!(
        error instanceof SystemCallError ||
        error instanceof IOError ||
        error instanceof Timeout.Error
      )) {
        throw error;
      }
      throw new BuildError(`${rbInspect(this.name)} could not reach its development server at ${await this.origin()}.

${rbObjClassname(error)}: ${error.message}

Its output is written to ${this.paths.log()}.
`);
    }
  }

  /** @internal */
  private connectHost(): string {
    if (this.host() === "0.0.0.0") {
      return "127.0.0.1";
    } else {
      return this.host();
    }
  }

  /** @internal */
  private async isListening(): Promise<boolean> {
    try {
      const socket = await Socket.tcp(this.connectHost(), await this.port(), null, null, {
        connectTimeout: DevServer.CONNECT_TIMEOUT,
      });
      socket.close();

      return true;
    } catch (error) {
      if (!(error instanceof SystemCallError || error instanceof IOError)) throw error;
      return false;
    }
  }

  /**
   * @internal
   * @missingRailsRaise BuildError — PERMANENT
   */
  private async waitUntilListeningBang(): Promise<true> {
    const deadline = this.now() + this.timeout();

    for (;;) {
      if (await this.isListening()) return true;

      if (!this.shell.isDevServerRunning()) {
        throw new BuildError(`${rbInspect(this.name)} failed to start its development server on ${await this.origin()}.

Its output is written to ${this.paths.log()}.
`);
      }

      if (this.now() >= deadline) {
        throw new BuildError(`${rbInspect(this.name)} timed out after ${Math.round(this.timeout())} seconds waiting for
its development server to listen on ${await this.origin()}.

Its output is written to ${this.paths.log()}.

Configure a longer timeout with:

    EmberCli.configure((config) => {
      config.app(${rbInspect(this.name)}, { devServer: { timeout: 60 } });
    });

`);
      }

      await rbFSleep(DevServer.POLL_INTERVAL);
    }
  }

  /** @internal */
  private now(): number {
    return Process.clockGettime(Process.CLOCK_MONOTONIC);
  }

  /** @internal */
  private async availablePort(): Promise<number> {
    const server = await TCPServer.new(this.host(), 0);

    try {
      return server.addr()[1];
    } finally {
      server.close();
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => DevServer, null, "EmberCli::DevServer"]]);
