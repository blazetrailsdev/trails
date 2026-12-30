import "../constants.trailties-action-mailer.generated.js";
import { Trails } from "../trails.js";
import "./active-job.js";
import { constantize, include, onLoad, OrderedOptions, TopLevel } from "@blazetrails/activesupport";
import { lookupStore } from "@blazetrails/activesupport/cache";
import { AbstractController } from "@blazetrails/actionpack";
import type { Base } from "@blazetrails/actionmailer";
import type { TestHelper } from "@blazetrails/actionmailer/test-helper";
import { ActionMailer } from "@blazetrails/actionmailer/namespaces";
import { deprecator } from "@blazetrails/actionmailer/deprecator";
import { rbFSend, rbObjRespondTo } from "@blazetrails/ruby-compat/object";
import { Mail } from "@blazetrails/mail";
import { Trailtie as BaseTrailtie } from "../trailtie.js";

export interface ActionMailerConfig extends OrderedOptions {
  previewPaths: string[];
  assetsDir?: string | null;
  javascriptsDir?: string | null;
  stylesheetsDir?: string | null;
  showPreviews?: boolean | null;
  cacheStore?: unknown;
  assetHost?: string | null;
  relativeUrlRoot?: string | null;
  smtpSettings?: Record<string, unknown> | null;
  fileSettings?: Record<string, unknown> | null;
  deliveryMethod?: string | null;
  performCaching?: boolean | null;
  performDeliveries?: boolean | null;
  raiseDeliveryErrors?: boolean | null;
  defaultUrlOptions?: Record<string, unknown> | null;
}

declare module "../trailtie/configuration.js" {
  interface Configuration {
    actionMailer: ActionMailerConfig;
  }
}

declare module "@blazetrails/actionpack/testing" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface IntegrationTest<App> extends Omit<TestHelper, "beforeSetup" | "afterTeardown"> {}
}

type MailerClass = typeof Base & {
  logger?: unknown;
};

/** @inventedArm import — PERMANENT */
export class Trailtie extends BaseTrailtie {
  static {
    BaseTrailtie.register(this);

    this.config.set("actionMailer", new OrderedOptions());
    this.config.actionMailer.previewPaths = [];
    this.config.eagerLoadNamespaces.push(ActionMailer);

    this.initializer(
      "action_mailer.require_mail_unicode_tables",
      { before: "load_environment_config" },
      async () => {
        await Mail.loadPath["mail/multibyte/unicode_tables"]();
      },
    );

    this.initializer("action_mailer.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("actionMailer", deprecator());
    });

    this.initializer("action_mailer.logger", () => {
      onLoad("action_mailer", function (this: MailerClass) {
        this.logger ??= TopLevel.Trails!.logger;
      });
    });

    this.initializer("action_mailer.set_configs", async (app) => {
      const paths = app.config.paths();
      const options = app.config.actionMailer;

      options.assetsDir ??= paths.get("public")!.first();
      options.javascriptsDir ??= paths.get("public/javascripts")!.first();
      options.stylesheetsDir ??= paths.get("public/stylesheets")!.first();
      if (options.showPreviews == null) {
        options.showPreviews = TopLevel.Trails!.env.isDevelopment();
      }
      options.cacheStore ??= TopLevel.Trails!.cache;
      if (options.cacheStore != null) options.cacheStore = await lookupStore(options.cacheStore);
      options.previewPaths = [
        ...new Set([...options.previewPaths, `${TopLevel.Trails!.root()}/test/mailers/previews`]),
      ];

      options.assetHost ??= app.config.assetHost;
      options.relativeUrlRoot ??= app.config.relativeUrlRoot;

      onLoad("action_mailer", function (this: MailerClass) {
        const routes = app.routes();
        include(this, AbstractController.UrlFor);
        AbstractController.Trailties.RoutesHelpers.with(routes, false)(this);
        include(this, routes.mountedHelpers());

        this.registerInterceptors(options.delete("interceptors"));
        this.registerPreviewInterceptors(options.delete("previewInterceptors"));
        this.registerObservers(options.delete("observers"));
        this.previewPaths = [...new Set([...this.previewPaths, ...options.previewPaths])];

        const deliveryJob = options.delete("deliveryJob") as string | null | undefined;
        if (deliveryJob != null) {
          this.deliveryJob = constantize(deliveryJob) as typeof Base.deliveryJob;
        }

        if (options.smtpSettings != null) {
          this.smtpSettings = options.smtpSettings;
        }

        const smtpTimeout = options.delete("smtpTimeout");

        if (this.smtpSettings != null && smtpTimeout != null) {
          this.smtpSettings.openTimeout ??= smtpTimeout;
          this.smtpSettings.readTimeout ??= smtpTimeout;
        }

        options.each((k, v) => {
          rbFSend(this, `${k}=`, v);
        });
      });
    });

    this.initializer(
      "action_mailer.set_autoload_paths",
      { before: "set_autoload_paths" },
      (app) => {
        const options = app.config.actionMailer;
        app.config.paths().get("test/mailers/previews")!.concat(options.previewPaths);
      },
    );

    this.initializer("action_mailer.compile_config_methods", () => {
      onLoad("action_mailer", function (this: { config: object }) {
        if (rbObjRespondTo(this.config, "compileMethods")) {
          (this.config as { compileMethods(): void }).compileMethods();
        }
      });
    });

    this.initializer("action_mailer.base", { after: "make_routes_lazy" }, async () => {
      /** @inventedArm loadPath — PERMANENT */
      await ActionMailer.loadPath["action_mailer/base"]();
      let included: Promise<void> | undefined;
      onLoad("action_dispatch_integration_test", function (this: new () => object) {
        included = (async () => {
          await ActionMailer.loadPath["action_mailer/test_helper"]();
          const { ClearTestDeliveries } = (await ActionMailer.loadPath[
            "action_mailer/test_case/clear_test_deliveries"
          ]()) as typeof import("@blazetrails/actionmailer/test-case/clear-test-deliveries");
          include(this, ActionMailer.TestHelper);
          include(this, ClearTestDeliveries);
        })();
        return included;
      });
      await included;
    });

    this.config.afterInitialize(async (app) => {
      const options = app.config.actionMailer;

      if (options.showPreviews) {
        /** @inventedArm loadPath — PERMANENT */
        await Trails.loadPath["trails/mailers_controller"]();
        app.routes().prepend(function () {
          this.get("/trails/mailers", { to: "trails/mailers#index", internal: true });
          this.get("/trails/mailers/download/*path", {
            to: "trails/mailers#download",
            internal: true,
          });
          this.get("/trails/mailers/*path", { to: "trails/mailers#preview", internal: true });
        });
      }
    });
  }
}
ActionMailer.Railtie = Trailtie;
