import { HashConfig } from "./hash-config.js";
import { type DatabaseConfigOptions } from "./database-config.js";
import { ConnectionUrlResolver } from "./connection-url-resolver.js";

export class UrlConfig extends HashConfig {
  readonly url: string;

  constructor(
    envName: string,
    name: string,
    url: string,
    configurationHash: DatabaseConfigOptions = {},
  ) {
    super(envName, name, configurationHash);

    this.url = url;
    this._configurationHash = { ...this._configurationHash, ...this.buildUrlHash() };

    if (this._configurationHash.schemaDump === "false") {
      this._configurationHash.schemaDump = false;
    }

    const queryCache = this.parseQueryCache();
    if (queryCache != null) this._configurationHash.queryCache = queryCache;

    toBooleanBang(this._configurationHash, "replica");
    toBooleanBang(this._configurationHash, "databaseTasks");
    toBooleanBang(this._configurationHash, "seeds");
    toBooleanBang(this._configurationHash, "useMetadataTable");

    Object.freeze(this._configurationHash);
  }

  /** @internal */
  private parseQueryCache(): DatabaseConfigOptions["queryCache"] {
    const value: unknown = this._configurationHash.queryCache;
    if (typeof value === "string" && /^\d+$/.test(value)) {
      return parseInt(value, 10);
    } else if (value === "false") {
      return false;
    } else {
      return value as DatabaseConfigOptions["queryCache"];
    }
  }

  /** @internal */
  private buildUrlHash(): DatabaseConfigOptions {
    const url = this.url;
    if (
      url == null ||
      url.startsWith("jdbc:") ||
      url.startsWith("http:") ||
      url.startsWith("https:")
    ) {
      return { url };
    }
    return new ConnectionUrlResolver(url).toHash();
  }
}

Object.defineProperty(UrlConfig, "name", {
  value: "ActiveRecord::DatabaseConfigurations::UrlConfig",
});

/** @internal */
export function toBooleanBang(configurationHash: Record<string, unknown>, key: string): void {
  if (typeof configurationHash[key] === "string") {
    configurationHash[key] = configurationHash[key] !== "false";
  }
}
