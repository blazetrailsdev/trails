import { lookupStore } from "@blazetrails/activesupport/cache";
import { silenceWarnings } from "@blazetrails/activesupport/core-ext/kernel/reporting";
import {
  ActiveSupport,
  BroadcastLogger,
  Dependencies,
  Logger,
  type LoggerOutput,
  type LogLevel,
  runLoadHooks,
  TaggedLogging,
  TopLevel,
} from "@blazetrails/activesupport";
import { Runtime } from "@blazetrails/rack";
import { File } from "@blazetrails/ruby-compat/file";
import { loadIseqEval } from "@blazetrails/ruby-compat/load";
import { include } from "@blazetrails/ruby-compat/include";
import { STDERR } from "@blazetrails/ruby-compat/io";
import { LoadError } from "@blazetrails/ruby-compat/load-error";
import { rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { constGet } from "@blazetrails/ruby-compat/variable";
import type { Autoloaders } from "../autoloaders.js";
import { Initializable, type InitializableClass } from "../initializable.js";
import { _registerAutoloaded } from "./finisher.js";

export interface BootstrapConfig {
  root: Pathname | null;
  logger?: Logger | null;
  logLevel: LogLevel | number | string;
  logFormatter: Logger["formatter"];
  logFileSize?: number | null;
  broadcastLogLevel?: LogLevel | number | string | null;
  defaultLogFile(): Promise<LoggerOutput>;
  paths(): { get(path: string): { first(): string | undefined } | undefined };
  cacheStore?: unknown;
  activeSupport: { cacheFormatVersion?: number };
  considerAllRequestsLocal?: boolean;
  middleware?: { insertBefore(...args: unknown[]): void };
}

export interface BootstrapHost {
  config: BootstrapConfig;
  autoloaders: Autoloaders;
}

export const Bootstrap = {} as InitializableClass;
include(Bootstrap, Initializable);

Bootstrap.initializer("load_environment_hook", { group: "all" }, function () {});

/** @noRailsEquivalent PERMANENT */
Bootstrap.initializer<BootstrapHost>("load_compiled_entry", { group: "all" }, async function () {
  const root = this.config.root?.toString();
  const entry = `${root}/.trails/entry.generated.js`;
  if (
    root != null &&
    !(await File.isExistAsync(`${root}/config.ts`)) &&
    (await File.isExistAsync(`${root}/config.js`)) &&
    (await File.isExistAsync(entry)) &&
    (await File.mtimeAsync(entry)) >= (await File.mtimeAsync(`${root}/config.js`))
  ) {
    await loadIseqEval(entry);
  }
});

Bootstrap.initializer<BootstrapHost>("initialize_logger", { group: "all" }, async function () {
  TopLevel.Trails!.logger ??=
    this.config.logger ??
    (await (async () => {
      try {
        let logger =
          this.config.logFileSize != null
            ? new Logger(await this.config.defaultLogFile(), 1, this.config.logFileSize)
            : new Logger(await this.config.defaultLogFile());
        logger.formatter = this.config.logFormatter;
        logger = TaggedLogging.new(logger);
        return logger;
      } catch (error) {
        if (!(error instanceof StandardError)) throw error;
        const path = this.config.paths().get("log")!.first();
        const logger = TaggedLogging.new(new Logger(STDERR));
        logger.level = Logger.WARN;
        logger.warn(
          `Trails Error: Unable to access log file. Please ensure that ${path} exists and is writable ` +
            `(i.e. make it writable for user and group: chmod 0664 ${path}). ` +
            "The log level has been raised to WARN and the output directed to STDERR until the problem is fixed.",
        );
        return logger;
      }
    })());

  if ((TopLevel.Trails!.logger as Logger | BroadcastLogger) instanceof BroadcastLogger) {
    if (this.config.broadcastLogLevel != null) {
      (TopLevel.Trails!.logger as unknown as BroadcastLogger).level = constGet(
        Logger,
        String(this.config.broadcastLogLevel).replace(/^:/, "").toUpperCase(),
      ) as number;
    }
  } else {
    TopLevel.Trails!.logger.level = constGet(
      Logger,
      String(this.config.logLevel).replace(/^:/, "").toUpperCase(),
    ) as number;
    const broadcastLogger = new BroadcastLogger(TopLevel.Trails!.logger);
    broadcastLogger.formatter = TopLevel.Trails!.logger.formatter;
    TopLevel.Trails!.logger = broadcastLogger as unknown as Logger;
  }
});

Bootstrap.initializer<BootstrapHost>("initialize_error_reporter", { group: "all" }, function () {
  if (this.config.considerAllRequestsLocal) {
    TopLevel.Trails!.error.debugMode = true;
  } else {
    TopLevel.Trails!.error.logger = TopLevel.Trails!.logger;
  }
});

Bootstrap.initializer<BootstrapHost>("initialize_event_reporter", { group: "all" }, function () {
  TopLevel.Trails!.event.raiseOnError = this.config.considerAllRequestsLocal;
  TopLevel.Trails!.event.debugMode = TopLevel.Trails!.env.isDevelopment();
});

Bootstrap.initializer<BootstrapHost>("initialize_cache", { group: "all" }, async function () {
  if (TopLevel.ActiveSupport!.MessagePack === undefined) {
    try {
      await silenceWarnings(() =>
        TopLevel.ActiveSupport!.loadPath["active_support/message_pack"](),
      );
    } catch (error) {
      if (!(error instanceof LoadError)) throw error;
    }
  }
  const cacheFormatVersion = this.config.activeSupport.cacheFormatVersion;
  delete this.config.activeSupport.cacheFormatVersion;
  if (cacheFormatVersion != null) ActiveSupport.setCacheFormatVersion(cacheFormatVersion);

  if (TopLevel.Trails!.cache == null) {
    const cacheStore = this.config.cacheStore;
    const serializer = Array.isArray(cacheStore)
      ? (cacheStore.at(-1) as { serializer?: unknown } | null)?.serializer
      : undefined;
    if (
      typeof serializer === "string" &&
      serializer.includes("message_pack") &&
      TopLevel.ActiveSupport!.MessagePack === undefined
    ) {
      await TopLevel.ActiveSupport!.loadPath["active_support/message_pack"]();
    }
    TopLevel.Trails!.cache = await lookupStore(this.config.cacheStore);

    if (rbObjRespondTo(TopLevel.Trails!.cache, "middleware")) {
      this.config.middleware!.insertBefore(
        Runtime,
        (TopLevel.Trails!.cache as unknown as { middleware(): unknown }).middleware(),
      );
    }
  }
});

/** @inventedArm credentials — PERMANENT */
Bootstrap.initializer<BootstrapHost & { credentials(): Promise<unknown> }>(
  "setup_once_autoloader",
  { after: "set_eager_load_paths", before: "bootstrap_hook" },
  async function () {
    await this.credentials();
    const autoloader = this.autoloaders.once;
    autoloader.manifestRoot ??= this.config.root?.toString() ?? null;

    const alreadyConfiguredDirs = new Set(autoloader.dirs() as readonly string[]);

    Object.freeze(Dependencies.autoloadOncePaths);
    for (const path of new Set(Dependencies.autoloadOncePaths)) {
      if (!(await File.isDirectoryAsync(path.toString()))) continue;
      if (alreadyConfiguredDirs.has(path.toString())) continue;

      await autoloader.pushDir(path);
      if (!Dependencies.isEagerLoad(path)) autoloader.doNotEagerLoad(path);
    }

    autoloader.onLoad(_registerAutoloaded);
    await autoloader.setup();
    await autoloader.eagerLoad();
  },
);

Bootstrap.initializer<BootstrapHost>("bootstrap_hook", { group: "all" }, function () {
  runLoadHooks("before_initialize", this);
});
