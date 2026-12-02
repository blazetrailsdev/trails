import { include, onLoad, OrderedOptions, TopLevel } from "@blazetrails/activesupport";
import { Record } from "./record.js";
import { Base as ActiveJobBase } from "@blazetrails/activejob";
import { BatchId } from "./active-job/batch-id.js";
import { File } from "@blazetrails/ruby-compat/file";
import { rbFLoad } from "@blazetrails/ruby-compat/load";
import { rbFSend } from "@blazetrails/ruby-compat/object";
import { Engine as TrailsEngine } from "@blazetrails/trailties/engine";
import { ConcurrencyControls } from "./active-job/concurrency-controls.js";
import { Base } from "./processes/base.js";
import { LogSubscriber } from "./log-subscriber.js";
import { Interruptible } from "./processes/interruptible.js";
import { SolidQueue } from "./solid-queue.js";

export interface SolidQueueConfig extends OrderedOptions {
  appExecutor?: (typeof SolidQueue)["appExecutor"];
  onThreadError?: (typeof SolidQueue)["onThreadError"];
  connectsTo?: (typeof SolidQueue)["connectsTo"];
  shutdownTimeout?: (typeof SolidQueue)["shutdownTimeout"];
}

declare module "@blazetrails/trailties/trailtie/configuration" {
  interface Configuration {
    solidQueue: SolidQueueConfig;
  }
}

/** @inventedArm connectsTo — PERMANENT */
export class Engine extends TrailsEngine {
  static {
    TrailsEngine.register(this, import.meta.dirname);

    this.isolateNamespace(SolidQueue);

    this.rakeTasks(async () => {
      await rbFLoad(File.join(import.meta.dirname, `tasks${File.extname(import.meta.filename)}`));
    });

    this.config.set("solidQueue", new OrderedOptions());

    this.initializer("solid_queue.config", async () => {
      this.config.solidQueue.each((name, value) => {
        rbFSend(SolidQueue, `${name}=`, value);
      });

      if (SolidQueue.connectsTo) await Record.connectsTo(SolidQueue.connectsTo);
    });

    this.initializer("solid_queue.time_zone", (app: { config: { timeZone: unknown } }) => {
      if (!this.config.solidQueue.isKey(":timeZone")) {
        SolidQueue.setTimeZone(app.config.timeZone);
      }
    });

    this.initializer(
      "solid_queue.app_executor",
      { before: "run_prepare_callbacks" },
      (app: { executor: NonNullable<(typeof SolidQueue)["appExecutor"]> }) => {
        this.config.solidQueue.appExecutor ||= app.executor;
        this.config.solidQueue.onThreadError ||= (exception: unknown) =>
          TopLevel.Trails!.error.report(exception as Error, { handled: false });

        SolidQueue.appExecutor = this.config.solidQueue.appExecutor;
        SolidQueue.onThreadError = this.config.solidQueue.onThreadError;
      },
    );

    this.initializer("solid_queue.logger", () => {
      onLoad("solid_queue", function (this: typeof SolidQueue) {
        if (this.logger === SolidQueue.DEFAULT_LOGGER) this.logger = TopLevel.Trails!.logger!;
      });

      LogSubscriber.attachTo("solid_queue");
    });

    this.initializer("solid_queue.active_job.extensions", () => {
      onLoad("active_job", function (this: typeof ActiveJobBase) {
        include(this, ConcurrencyControls);

        onLoad("active_record", () => {
          include(ActiveJobBase, BatchId);
        });
      });
    });

    this.initializer("solid_queue.include_interruptible_concern", () => {
      include(Base, Interruptible);
    });
  }
}
