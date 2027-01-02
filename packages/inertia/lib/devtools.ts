import type { Request } from "@blazetrails/actionpack";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { rbObjClassname, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Trails } from "@blazetrails/trailties";
import { BodyCapture } from "./devtools/body-capture.js";
import { Collector } from "./devtools/collector.js";
import { Config } from "./devtools/config.js";
import { EntryBuilder } from "./devtools/entry-builder.js";
import { EntryStore } from "./devtools/entry-store.js";
import { Middleware } from "./devtools/middleware.js";
import { PropClassifier } from "./devtools/prop-classifier.js";
import { Recorder } from "./devtools/recorder.js";
import { Redaction } from "./devtools/redaction.js";
import { RouteLocator } from "./devtools/route-locator.js";
import { SourceLocator } from "./devtools/source-locator.js";
import type { EntriesController } from "./app/controllers/inertia-rails/devtools/entries-controller.js";
import { InertiaRails } from "./namespaces.js";

export class Devtools {
  static readonly ROUTE_PREFIX = "/_inertia/devtools";

  static readonly BodyCapture = BodyCapture;
  static readonly Collector = Collector;
  static readonly Config = Config;
  static readonly EntryBuilder = EntryBuilder;
  static readonly EntryStore = EntryStore;
  static readonly Middleware = Middleware;
  static readonly PropClassifier = PropClassifier;
  static readonly Recorder = Recorder;
  static readonly Redaction = Redaction;
  static readonly RouteLocator = RouteLocator;
  static readonly SourceLocator = SourceLocator;
  declare static EntriesController?: typeof EntriesController;

  /** @internal */
  private static _config?: Config;
  /** @internal */
  private static _store?: EntryStore;

  static config(): Config {
    return (this._config ??= new Config());
  }

  static isEnabled(): unknown {
    return this.config().isEnabled();
  }

  static recorder(request: Request): Recorder | null {
    return (request.env[Recorder.ENV_KEY] as Recorder | undefined) ?? null;
  }

  static store(): EntryStore {
    return (this._store ??= new EntryStore());
  }

  static async swallow<T>(block: () => T | Promise<T>): Promise<T | null> {
    try {
      return await block();
    } catch (e) {
      if (e instanceof Exception && !(e instanceof StandardError)) throw e;
      await this.report(e as Error);
      return null;
    }
  }

  static report(error: Error): void | null | Promise<null> {
    if (rbObjRespondTo(Trails, "error")) {
      return Trails.error.report(error, { handled: true });
    } else {
      Trails.logger?.error(
        `[inertia-rails] DevTools recording failed: ${rbObjClassname(error)}: ${error.message}`,
      );
    }
  }
}
InertiaRails.Devtools = Devtools;
