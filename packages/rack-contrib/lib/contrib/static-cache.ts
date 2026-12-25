import {
  Files,
  Headers,
  Rack,
  type RackApp,
  type RackBody,
  type RackEnv,
  type RackResponse,
} from "@blazetrails/rack";
import { Time } from "@blazetrails/date";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { rbProcCall } from "@blazetrails/ruby-compat/object";
import { rbStrSub } from "@blazetrails/ruby-compat/string/sub";

const HEADERS_KLASS = Headers;

export interface StaticCacheOptions {
  urls: string[];
  root?: string | null;
  duration?: number | null;
  versioning?: boolean;
  versionRegex?: RegExp;
}

export class StaticCache {
  /** @internal */
  private _app: RackApp;
  /** @internal */
  private _urls: string[];
  /** @internal */
  private _noCache: Record<string, number>;
  /** @internal */
  private _fileServer: Files;
  /** @internal */
  private _cacheDuration: number;
  /** @internal */
  private _versioningEnabled: boolean;
  /** @internal */
  private _versionRegex: RegExp | null = null;
  /** @internal */
  private _durationInSeconds: number;

  constructor(app: RackApp, options: StaticCacheOptions = {} as StaticCacheOptions) {
    this._app = app;
    this._urls = options.urls;
    this._noCache = {};
    this._urls.forEach((url, i) => {
      if (/\*$/m.test(url)) {
        const urlPrefix = url.replace(/\*$/m, "");
        this._noCache[urlPrefix] = 1;
        this._urls[i] = urlPrefix;
      }
    });
    const root = options.root ?? Dir.pwd();
    this._fileServer = new Files(root);
    this._cacheDuration = options.duration ?? 1;
    this._versioningEnabled = Object.hasOwn(options, "versioning") ? options.versioning! : true;
    if (this._versioningEnabled) {
      this._versionRegex = Object.hasOwn(options, "versionRegex")
        ? options.versionRegex!
        : /-[\d.]+([.][a-zA-Z][\w]+)?$/m;
    }
    this._durationInSeconds = this.durationInSeconds();
  }

  async call(env: RackEnv): Promise<RackResponse> {
    const path = env["PATH_INFO"] as string;
    const url = this._urls.find((u) => path.startsWith(u));
    if (url === undefined) {
      return (await rbProcCall(this._app, env)) as RackResponse;
    } else {
      if (this._versioningEnabled) {
        env["PATH_INFO"] = rbStrSub({ string: path }, this._versionRegex, "\\1");
      }

      // eslint-disable-next-line prefer-const -- `headers` is reassigned
      let [status, headers, body] = (await this._fileServer.call(env)) as [
        number,
        Headers,
        RackBody,
      ];
      headers = new HEADERS_KLASS().merge(headers);

      if (!Object.hasOwn(this._noCache, url)) {
        headers.set("Cache-Control", `max-age=${this._durationInSeconds}, public`);
        headers.set("Expires", this.durationInWords());
      }
      headers.set("Date", Time.now().httpdate());
      return [status, headers, body];
    }
  }

  durationInWords(): string {
    return Time.now().utc().plus(this.durationInSeconds()).httpdate();
  }

  durationInSeconds(): number {
    return Math.trunc(60 * 60 * 24 * 365 * this._cacheDuration);
  }
}

Rack.StaticCache = StaticCache;

declare module "@blazetrails/rack" {
  interface RackNamespace {
    StaticCache?: typeof StaticCache;
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => StaticCache, null, "Rack::StaticCache"]]);
