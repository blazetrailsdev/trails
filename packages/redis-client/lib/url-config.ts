import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { File } from "@blazetrails/ruby-compat/file";
import { rbObjDup } from "@blazetrails/ruby-compat/include";
import { kernelInteger } from "@blazetrails/ruby-compat/kernel-integer";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { type Generic, InvalidURIError, kernelURI, URI } from "@blazetrails/ruby-compat/uri";
import { RedisClient } from "./redis-client.js";

export class URLConfig {
  readonly url: unknown;
  readonly uri: Generic;
  /** @internal */
  private _unix: boolean;
  /** @internal */
  private _ssl: boolean;

  constructor(url: unknown) {
    this.url = url;
    this.uri = this.parseUrl(url);
    this._unix = false;
    this._ssl = false;
    switch (this.uri.scheme) {
      case "redis":
        break;
      case "rediss":
        this._ssl = true;
        break;
      case "unix":
      case null:
        this._unix = true;
        break;
      default: {
        let uri = this.uri;
        if (uri.password != null) {
          uri = rbObjDup(uri);
          uri.password = "REDACTED";
        }
        throw new ArgumentError(`Unknown URL scheme: ${rbInspect(String(uri))}`);
      }
    }
  }

  isSsl(): boolean {
    return this._ssl;
  }

  get db(): number | null {
    if (!this._unix) {
      const dbPath = this.uri.path?.replace(/^\//, "");
      if (dbPath != null && dbPath !== "") return kernelInteger(dbPath) as number;
    }

    if (!(this.uri.query == null || this.uri.query === "")) {
      const [, dbQuery] =
        URI.decodeWwwForm(this.uri.query).find(([key]) => key === "db") ?? ([] as string[]);
      if (dbQuery != null && dbQuery !== "") return kernelInteger(dbQuery) as number;
    }
    return null;
  }

  get username(): string | null {
    return this.uri.password != null && this.uri.user !== "" ? this.uri.user : null;
  }

  get password(): string | null {
    if (this.uri.user != null && this.uri.password == null) {
      return URI.decodeWwwFormComponent(this.uri.user);
    } else if (this.uri.user != null && this.uri.password != null) {
      return URI.decodeWwwFormComponent(this.uri.password);
    }
    return null;
  }

  get host(): string | null {
    if (this.uri.host == null || this.uri.host === "") return null;

    return this.uri.host.replace(/^\[(.*)\]$/, "$1");
  }

  get path(): string | null {
    if (this._unix) {
      return File.join(...[this.uri.host, this.uri.path].filter((part) => part != null));
    }
    return null;
  }

  get port(): number | null {
    if (this.uri.port == null) return null;

    return kernelInteger(this.uri.port) as number;
  }

  /** @internal */
  private parseUrl(url: unknown): Generic {
    try {
      return kernelURI(url);
    } catch (error) {
      if (error instanceof InvalidURIError) {
        error.message = error.message.replace(/\/\/(.*)@/, "//REDACTED@");
      }
      throw error;
    }
  }
}

RedisClient.URLConfig = URLConfig;
