import { Model } from "@blazetrails/activemodel";
import { include, onLoad, OrderedOptions, type Logger } from "@blazetrails/activesupport";
import type { TestCase } from "@blazetrails/activesupport/test-case";
import { Redis, type RedisOptions } from "@blazetrails/redis";
import { compact } from "@blazetrails/ruby-compat/array";
import { Dir } from "@blazetrails/ruby-compat/dir";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import type { Trails as TopLevelTrails } from "@blazetrails/trailties";
import { Attributes } from "./attributes.js";
import { Connections } from "./connections.js";
import { LogSubscriber } from "./log-subscriber.js";
import { Kredis } from "./namespaces.js";

/** @noRailsEquivalent PERMANENT */
export interface KredisConfig extends OrderedOptions {
  connector?: (config: RedisOptions) => Redis | Promise<Redis>;
  logger?: Logger | null;
}

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    kredis: KredisConfig;
  }
}

const TrailsTrailtie = (TopLevel.Trails as unknown as typeof TopLevelTrails | undefined)?.Trailtie;
const Trails = {
  Trailtie: TrailsTrailtie ?? Object,
} as typeof TopLevelTrails;

export class Trailtie extends Trails.Trailtie {
  static {
    /** @inventedArm if — PERMANENT */
    if (TrailsTrailtie !== undefined) {
      Trails.Trailtie.register(this);

      this.config.kredis = new OrderedOptions();

      this.initializer("kredis.testing", () => {
        onLoad("active_support_test_case", function (this: typeof TestCase) {
          const worker = this.parallelWorkerId;
          if (worker != null) {
            Kredis.globalNamespace = compact([Kredis.globalNamespace, "test", worker]).join("-");
          }
          this.teardown(() => Kredis.clearAll());
        });
      });

      this.initializer("kredis.logger", () => {
        LogSubscriber.logger = this.config.kredis.logger ?? TopLevel.Trails!.logger;
      });

      this.initializer("kredis.configuration", () => {
        Connections.connector =
          this.config.kredis.connector ?? ((config: RedisOptions) => new Redis(config));
      });

      this.initializer("kredis.configurator", () => {
        Kredis.configurator = (TopLevel.Trails as unknown as typeof TopLevelTrails).application!;
      });

      this.initializer("kredis.attributes", () => {
        this.config.afterInitialize(() => {
          include(Model, Attributes);
        });

        onLoad("active_record", function (this: object) {
          include(this, Attributes);
        });
      });

      this.rakeTasks(async () => {
        const path = import.meta.dirname;
        const extname = File.extname(import.meta.filename);
        for (const f of await Dir.globAsync(`${path}/tasks/**/*${extname}`)) await rbFLoad(f);
      });
    }
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Trailtie, null, "Kredis::Trailtie"]]);
