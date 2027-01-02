import { Builder, CONTENT_TYPE, type RackApp } from "@blazetrails/rack";
import { classModule, constSet } from "@blazetrails/ruby-compat/include";
import { rbProvide } from "@blazetrails/ruby-compat/load";
import { Mutex } from "@blazetrails/ruby-compat/mutex";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { env as ENV } from "@blazetrails/ruby-compat/process-adapter";
import { Configuration, type ConfigurationOptions } from "./cloud/configuration.js";
import { DSL } from "./cloud/dsl.js";
import { MemoryAdapter } from "./cloud/memory-adapter.js";
import { MessageVerifier } from "./cloud/message-verifier.js";
import { Middleware, type MiddlewareOptions } from "./cloud/middleware.js";
import { SharedMemory } from "./cloud/shared-memory.js";
import { Telemetry } from "./cloud/telemetry.js";
import { UrlValidator } from "./cloud/url-validator.js";
import { Flipper } from "./flipper.js";
import { Memoizer, type MemoizerOptions } from "./middleware/memoizer.js";
import { SetupEnv, type FlipperInstance } from "./middleware/setup-env.js";

export interface CloudAppOptions extends MiddlewareOptions {
  memoizerOptions?: MemoizerOptions;
}

export class Cloud {
  /** @noRailsEquivalent PERMANENT */
  static readonly [classModule] = true;

  static readonly Configuration: typeof Configuration = Configuration;
  static readonly DSL: typeof DSL = DSL;
  static readonly MemoryAdapter: typeof MemoryAdapter = MemoryAdapter;
  static readonly MessageVerifier: typeof MessageVerifier = MessageVerifier;
  static readonly Middleware: typeof Middleware = Middleware;
  static readonly SharedMemory: typeof SharedMemory = SharedMemory;
  static readonly Telemetry: typeof Telemetry = Telemetry;
  static readonly UrlValidator: typeof UrlValidator = UrlValidator;

  static new(
    options: ConfigurationOptions = {},
    block?: (configuration: Configuration) => void,
  ): DSL {
    const configuration = new Configuration(options);
    if (block) block(configuration);
    return new DSL(configuration);
  }

  static app(
    flipper: FlipperInstance | (() => FlipperInstance) | null = null,
    options: CloudAppOptions = {},
    block?: (builder: Builder) => void,
  ): RackApp {
    const envKey = Object.hasOwn(options, "envKey") ? options.envKey! : "flipper";
    const memoizerOptions = Object.hasOwn(options, "memoizerOptions")
      ? options.memoizerOptions!
      : {};
    const middlewareOptions: MiddlewareOptions = { envKey };
    if (Object.hasOwn(options, "signatureTolerance")) {
      middlewareOptions.signatureTolerance = options.signatureTolerance;
    }

    let app: RackApp = async () => [404, { [CONTENT_TYPE]: "application/json" }, ["{}"]];
    const builder = new Builder();
    if (block) block(builder);
    builder.use(SetupEnv, flipper, { envKey });
    builder.use(Memoizer, { ...memoizerOptions, envKey });
    builder.use(Middleware, middlewareOptions);
    builder.run(app);
    app = builder.toApp() as RackApp;
    Object.defineProperty(app, "inspect", { value: () => rbInspect(this) });
    return app;
  }

  /** @missingRailsArgs new — PERMANENT */
  static setDefault(options?: () => ConfigurationOptions): void {
    if (ENV["FLIPPER_CLOUD_TOKEN"] != null) {
      Flipper.configure((config) => {
        let memory: SharedMemory | null = null;
        const memoryLock = new Mutex();
        config.default(() => {
          let adapterOptions: ConfigurationOptions;
          if (this.isMemoryReads()) {
            memory = memoryLock.synchronize(() => (memory ??= new SharedMemory())) as SharedMemory;
            adapterOptions = { memory, adapterBuilder: config };
          } else {
            adapterOptions = { localAdapter: config.adapter() };
          }
          return this.new({ ...(options ? options() : {}), ...adapterOptions });
        });
      });
    }
  }

  static isMemoryReads(): boolean {
    return Flipper.Typecast.toBoolean(ENV["FLIPPER_CLOUD_MEMORY_READS"] ?? "true");
  }
}

constSet(Flipper, "Cloud", Cloud);

declare module "./flipper.js" {
  namespace Flipper {
    let Cloud: typeof import("./cloud.js").Cloud | undefined;
  }
}

Cloud.setDefault();
rbProvide("flipper/cloud");
