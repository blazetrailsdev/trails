import { constSet } from "@blazetrails/ruby-compat/include";
import { warn } from "@blazetrails/ruby-compat/kernel-warn";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { extend, type Extended } from "@blazetrails/ruby-compat/include";
import * as Autoload from "./dependencies/autoload.js";
import type { BroadcastLogger } from "./broadcast-logger.js";
import type { Logger } from "./logger.js";
import type { CacheStore } from "./cache/index.js";
import type { CompletableExecution } from "./execution-wrapper.js";
import type { Duration } from "./duration.js";
import type { EnvironmentInquirer } from "./environment-inquirer.js";
import type { ErrorReporter } from "./error-reporter.js";
import type { EventReporter } from "./event-reporter.js";
import type { HashWithIndifferentAccess } from "./hash-with-indifferent-access.js";
import type * as Inflector from "./inflector.js";
import type { MessagePack } from "./message-pack.js";
import type { Filter } from "./parameter-filter.js";

type AutoloadModule = Autoload.Autoload & Extended<typeof Autoload>;

const loadPath: Record<string, () => Promise<unknown>> = {
  "rack/body_proxy": () => import("@blazetrails/rack"),
  "rack/utils": () => import("@blazetrails/rack"),
  "active_support/message_pack": async () => {
    try {
      return await import("./message-pack.js");
    } catch (error) {
      const { code, message } = error as { code?: unknown; message?: unknown };
      if (
        (code !== "ERR_MODULE_NOT_FOUND" && code !== "MODULE_NOT_FOUND") ||
        !String(message).includes("@blazetrails/msgpack")
      ) {
        throw error;
      }
      warn(
        "ActiveSupport::MessagePack requires the msgpack gem, version 1.7.0 or later. " +
          'Please add it to your Gemfile: `gem "msgpack", ">= 1.7.0"`',
      );
      throw new LoadError("cannot load such file -- msgpack", { cause: error });
    }
  },
};

export const ActiveSupport = {
  name: "ActiveSupport",
  loadPath,
  Cache: { name: "ActiveSupport::Cache" },
  Concurrency: { name: "ActiveSupport::Concurrency" },
  Messages: { name: "ActiveSupport::Messages" },
  Testing: { name: "ActiveSupport::Testing" },
} as AutoloadModule & {
  Railtie?: unknown;
  Cache: { name: string } & Partial<typeof import("./cache.js")> & {
      _formatVersion: number;
      formatVersion: number;
      MemoryStore?: typeof import("./cache/memory-store.js").MemoryStore;
      FileStore?: typeof import("./cache/file-store.js").FileStore;
      MemCacheStore?: new (...args: never[]) => import("./cache/index.js").CacheStore;
      RedisCacheStore?: typeof import("./cache/redis-cache-store.js").RedisCacheStore;
      NullStore?: typeof import("./cache/null-store.js").NullStore;
      SolidCacheStore?: new (...args: never[]) => import("./cache/index.js").CacheStore;
      Strategy?: {
        name: string;
        LocalCache?: typeof import("./cache/strategy/local-cache.js").LocalCache & {
          LocalCacheRegistry?: typeof import("./cache/strategy/local-cache.js").LocalCacheRegistry;
          LocalStore?: typeof import("./cache/strategy/local-cache.js").LocalStore;
          Middleware?: typeof import("./cache/strategy/local-cache-middleware.js").Middleware;
        };
      };
    };
  Concurrency: { name: string };
  JSON: typeof import("./json.js");
  Messages: { name: string };
  Testing: {
    name: string;
    SetupAndTeardown?: typeof import("./testing/setup-and-teardown.js");
  };
  XmlMini: typeof import("./xml-mini.js");
  LazyLoadHooks: typeof import("./lazy-load-hooks.js");
  BroadcastLogger: typeof BroadcastLogger;
  Digest?: typeof import("./digest.js").Digest;
  Reloader?: typeof import("./reloader.js").Reloader;
  Duration: typeof Duration;
  TimeWithZone?: typeof import("./time-with-zone.js").TimeWithZone;
  TestCase?: typeof import("./test-case.js").TestCase;
  HashWithIndifferentAccess: typeof HashWithIndifferentAccess;
  Inflector: typeof Inflector;
  MessagePack?: typeof MessagePack;
  Notifications?: typeof import("./notifications.js").Notifications;
  testOrder: string | null;
  /** @internal */
  parallelizeTestDatabases: boolean;
  testParallelizationThreshold: number;
  errorReporter: ErrorReporter;
  /** @internal */
  eventReporter: EventReporter;
  /** @internal */
  filterParameters: Filter[];
  cacheFormatVersion(): number;
  setCacheFormatVersion(value: number): void;
  toTimePreservesTimezone(): boolean | string | null;
  setToTimePreservesTimezone(value: boolean | string | null | undefined): void;
  /** @noRailsEquivalent PERMANENT */
  fsAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  cryptoAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  asyncContextAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  childProcessAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  httpAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  osAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  zlibAdapter: string | null;
  /** @noRailsEquivalent PERMANENT */
  readonly processAdapter: string | null;
};
extend(ActiveSupport, Autoload);

interface PolymorphicBuilder {
  handleStringCall(target: unknown, str: string): string;
  handleClassCall(target: unknown, klass: unknown): string;
  handleModelCall(target: unknown, record: unknown): string;
}

interface ParametersInstance {
  hasKey(key: string): boolean;
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

export { TopLevel } from "@blazetrails/ruby-compat/object";

export interface TrailsConstants {} // eslint-disable-line @typescript-eslint/no-empty-object-type

export interface ActionDispatchConstants {
  Request: new (env: Record<string, unknown>) => {
    isGet(): boolean;
    isHead(): boolean;
    session: { get(key: string): unknown; set(key: string, value: unknown): unknown };
  };
  Routing: RoutingConstants;
}

export interface RoutingConstants {
  PolymorphicRoutes: {
    HelperMethodBuilder: { path(): PolymorphicBuilder; url(): PolymorphicBuilder };
  };
  UrlFor?: object;
}

declare module "@blazetrails/ruby-compat/object" {
  interface TrailsConfiguration {
    generators(): {
      options: { get(namespace: unknown): Record<string, unknown> | undefined };
      orm?(): unknown;
    };
  }

  interface TopLevelConstants {
    I18n?: typeof import("@blazetrails/i18n");
    ActiveSupport?: typeof ActiveSupport;
    ActionView?: { name: string };
    ENGINE_ROOT?: string;
    Trails?: {
      env: EnvironmentInquirer;
      root(): Pathname | null | undefined;
      logger: Logger | BroadcastLogger | null;
      cache: CacheStore | null;
      error: ErrorReporter;
      event: EventReporter;
      application: {
        config: {
          considerAllRequestsLocal: boolean;
          root?: Pathname | null;
          loadDatabaseYaml(): Promise<Record<string, unknown>>;
          paths(): {
            get(
              path: string,
            ): { first(): string | undefined; toAry(): string[]; toA(): string[] } | undefined;
          };
        };
        isInitialized(): boolean;
        initializeBang(): Promise<unknown>;
        reloadRoutesUnlessLoaded(): boolean;
        railties(): Iterable<object>;
        routes(): {
          namedRoutes: { helperNames(): string[] };
          urlHelpers(): Record<`${string}Url`, (...args: unknown[]) => string>;
        };
        envConfig(): Record<string, unknown>;
        credentials(): Promise<{ dig(key: string, ...identifiers: string[]): unknown }>;
        executor: {
          wrap<T>(block: () => T): T;
          runBang(): CompletableExecution | Promise<CompletableExecution>;
          active(): boolean;
          perform<T>(block: () => T): T;
        };
        configFor(name: string): Promise<unknown>;
        loadSeed(): Promise<void>;
        migrationRailties(): Array<{
          railtieName: string;
          root(): Pathname | null;
          paths?(): { get(path: string): { first(): string | undefined } | undefined };
        }>;
        call(env: Record<string, unknown>): Promise<[number, Record<string, unknown>, unknown]>;
      } | null;
      Application: abstract new (...args: never[]) => unknown;
      Generators?: { configureBang(config: unknown): void };
      Engine: abstract new (...args: never[]) => {
        routes(): { namedRoutes: { helperNames(): string[] } };
      };
      Trailtie: abstract new (...args: never[]) => unknown;
      root(): Pathname | null | undefined;
      configuration?: TrailsConfiguration | null;
    } & TrailsConstants;
    ActionDispatch?: ActionDispatchConstants;
    ActionMailbox?: { InboundEmail: { tableName: string } };
    ActionText?: { RichText?: { tableName: string } };
    ActiveStorage?: { Blob: { tableName: string }; Attachment: { tableName: string } };
    ActionController?: { Parameters: new (...args: never[]) => ParametersInstance };
    ActiveRecord?: {
      Railties: { ControllerRuntime?: object };
      Base?: { logger: unknown };
      afterAllTransactionsCommit(block: () => unknown): unknown;
    };
    ActionCable?: { name?: string; Engine?: unknown; server?(): unknown };
    BCrypt?: {
      Engine: { readonly MIN_COST: number; readonly cost: number };
      Password: {
        create(secret: unknown, options?: { cost?: number | false | null }): object;
        new (rawHash: string): { readonly salt: string; isPassword(secret: unknown): boolean };
      };
    };
    AppBuilder?: new (generator: never) => object;
    PluginBuilder?: new (generator: never) => object;
  }
}

constSet(TopLevel, "ActiveSupport", ActiveSupport);

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Autoload, "Autoload", "ActiveSupport::Autoload"]]);
