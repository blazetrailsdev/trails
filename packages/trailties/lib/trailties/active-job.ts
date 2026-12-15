import "../constants.trailties-active-job.generated.js";
import "./global-id.js";
import {
  type ClassMethods as CallbacksClassMethods,
  include,
  onLoad,
  OrderedOptions,
  squish,
} from "@blazetrails/activesupport";
import { block, eachPair, except } from "@blazetrails/ruby-compat/hash";
import {
  rbModName,
  rbObjClass,
  rbFSend,
  rbObjRespondTo,
  rbObjSingletonClass,
} from "@blazetrails/ruby-compat/object";
import { ActiveJob, Base, deprecator, Serializers } from "@blazetrails/activejob";
import { EnqueueAfterTransactionCommit } from "@blazetrails/activejob/enqueue-after-transaction-commit";
import { LogSubscriber } from "@blazetrails/activejob/log-subscriber";
import { Callbacks } from "@blazetrails/activejob/callbacks";
import { QueryLogs } from "@blazetrails/activerecord";
import { Trails } from "../trails.js";
import { Trailtie as BaseTrailtie } from "../trailtie.js";

export interface ActiveJobConfig extends OrderedOptions {
  customSerializers: unknown[];
  logQueryTagsAroundPerform: boolean;
  queueAdapter?: unknown;
  enqueueAfterTransactionCommit?: unknown;
  retryJitter?: number;
  verboseEnqueueLogs?: boolean;
}

declare module "../trailtie/configuration.js" {
  interface Configuration {
    activeJob: ActiveJobConfig;
  }
}

export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.set("activeJob", new OrderedOptions());
    this.config.activeJob.customSerializers = [];
    this.config.activeJob.logQueryTagsAroundPerform = true;

    this.initializer("active_job.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("activeJob", deprecator());
    });

    this.initializer("active_job.logger", () => {
      onLoad("active_job", function (this: typeof Base) {
        this.logger = Trails.logger;
      });
    });

    this.initializer("active_job.custom_serializers", (app) => {
      this.config.afterInitialize(() => {
        const customSerializers = app.config.activeJob.customSerializers;
        Serializers.addSerializers(customSerializers as never);
      });
    });

    this.initializer("active_job.enqueue_after_transaction_commit", (app) => {
      onLoad("active_job", () => {
        onLoad("active_record", () => {
          include(Base, EnqueueAfterTransactionCommit);

          if (app.config.activeJob.isKey(":enqueueAfterTransactionCommit")) {
            deprecator().warn(
              squish(`
                \`config.active_job.enqueue_after_transaction_commit\` is deprecated and will be removed in Rails 8.1.
                This configuration can still be set on individual jobs using \`self.enqueue_after_transaction_commit=\`,
                but due the nature of this behavior, it is not recommended to be set globally.
              `),
            );

            let value: boolean;
            switch (app.config.activeJob.enqueueAfterTransactionCommit) {
              case ":always":
                value = true;
                break;
              case ":never":
                value = false;
                break;
              default:
                value = false;
            }

            Base.enqueueAfterTransactionCommit = value;
          }
        });
      });
    });

    this.initializer("active_job.action_controller_parameters", () => {
      onLoad("active_job", () => {
        onLoad("action_controller", () => {
          Serializers.addSerializers(Serializers.ActionControllerParametersSerializer);
        });
      });
    });

    this.initializer("active_job.set_configs", async (app) => {
      let options: Record<string, unknown> = app.config.activeJob as unknown as Record<
        string,
        unknown
      >;
      if (options.queueAdapter == null || options.queueAdapter === false) {
        options.queueAdapter = Trails.env.isTest() ? "test" : "async";
      }

      this.config.afterInitialize(() => {
        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- options is the activeJob OrderedOptions, which eachPair dispatches on
        eachPair(options, (k, v) => {
          k = `${k}=`;
          if (rbObjRespondTo(ActiveJob, k)) {
            rbFSend(ActiveJob, k, v);
          }
        });
      });

      onLoad("active_job", function (this: typeof Base) {
        options = except(
          (options as unknown as ActiveJobConfig).toH(),
          "logQueryTagsAroundPerform",
          "customSerializers",
          "enqueueAfterTransactionCommit",
        );

        // eslint-disable-next-line blazetrails/ruby-compat-native-required -- options is the activeJob OrderedOptions, which eachPair dispatches on
        eachPair(options, (k, v) => {
          k = `${k}=`;
          if (rbObjRespondTo(ActiveJob, k)) {
            rbFSend(ActiveJob, k, v);
          } else if (rbObjRespondTo(this, k)) {
            rbFSend(this, k, v);
          }
        });
      });

      await ActiveJob.loadPath["active_job/test_helper"]();
      onLoad("action_dispatch_integration_test", function (this: new () => object) {
        include(this, ActiveJob.TestHelper);
      });
    });

    this.initializer("active_job.set_reloader_hook", (app) => {
      onLoad("active_job", () => {
        (rbObjSingletonClass(Callbacks) as unknown as CallbacksClassMethods).setCallback(
          "execute",
          "around",
          { prepend: true },
          block((_: unknown, inner: () => unknown) => app.reloader.wrap(() => inner())),
        );
      });
    });

    this.initializer("active_job.query_log_tags", (app) => {
      const queryLogsTagsEnabled =
        rbObjRespondTo(app.config, "activeRecord") &&
        app.config.activeRecord.queryLogTagsEnabled &&
        app.config.activeJob.logQueryTagsAroundPerform;

      if (queryLogsTagsEnabled) {
        app.config.activeRecord.queryLogTags = [
          ...new Set([...app.config.activeRecord.queryLogTags, "job"]),
        ];

        onLoad("active_record", () => {
          QueryLogs.taggings = {
            ...QueryLogs.taggings,
            job: (context) =>
              context!.job != null && context!.job !== false
                ? rbModName(rbObjClass(context!.job))
                : null,
          };
        });
      }
    });

    this.initializer("active_job.backtrace_cleaner", () => {
      onLoad("active_job", () => {
        LogSubscriber.backtraceCleaner = Trails.backtraceCleaner;
      });
    });
  }
}
ActiveJob.Railtie = Trailtie;
