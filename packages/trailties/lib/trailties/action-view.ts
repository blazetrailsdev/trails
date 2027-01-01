import "../constants.trailties-action-view.generated.js";
import {
  isPresent,
  onLoad,
  TopLevel,
  type CacheStore,
  type Reloader,
} from "@blazetrails/activesupport";
import { UrlFor } from "@blazetrails/actionpack";
import { ActionView } from "@blazetrails/actionview/namespaces";
import {
  Base,
  PartialRenderer,
  deprecator,
  Resolver,
  RoutingUrlFor,
  setApplyStylesheetMediaDefault,
  setAutoIncludeNonce,
  setAutoIncludeNonceForScripts,
  setAutoIncludeNonceForStyles,
  setButtonToGeneratesButtonTag,
  setDefaultEnforceUtf8,
  setEmbedAuthenticityTokenInRemoteForms,
  setFormWithGeneratesIds,
  setFormWithGeneratesRemoteForms,
  setImageDecoding,
  setImageLoading,
  setPreloadLinksHeader,
  setPrependContentExfiltrationPrevention,
  SanitizeHelper,
  type SanitizerVendor,
  Template,
  ViewReloader,
} from "@blazetrails/actionview";
import { Nokogiri } from "@blazetrails/nokogiri";
import { isIntersect } from "@blazetrails/ruby-compat/array";
import { include } from "@blazetrails/ruby-compat/include";
import { Engine } from "../engine.js";

export interface ActionViewConfig {
  embedAuthenticityTokenInRemoteForms: boolean | null;
  debugMissingTranslation: boolean;
  defaultEnforceUtf8: boolean | null;
  imageLoading?: string | null;
  imageDecoding?: string | null;
  renderTracker?: "ruby" | "regex" | null;
  applyStylesheetMediaDefault?: boolean;
  preloadLinksHeader?: boolean | null;
  prependContentExfiltrationPrevention: boolean;
  annotateRenderedViewWithFilenames: boolean;
  cacheTemplateLoading?: boolean | null;
  formWithGeneratesRemoteForms?: boolean;
  formWithGeneratesIds?: boolean | null;
  sanitizerVendor?: SanitizerVendor | null;
  buttonToGeneratesButtonTag?: boolean | null;
  frozenStringLiteral?: boolean | null;
}

declare module "../trailtie/configuration.js" {
  interface Configuration {
    actionView: ActionViewConfig;
  }
}

type ViewWatcher = ConstructorParameters<typeof ViewReloader>[0]["watcher"];

function watchingCompiledViews(watcher: ViewWatcher): ViewWatcher {
  return class extends watcher {
    constructor(files: string[], dirs: string[], block: () => void | Promise<void>) {
      const compiled = dirs
        .map((dir) =>
          dir.replace(/\/app\/views(?=\/|$)(?!.*\/app\/views(?:\/|$))/, "/.trails/views"),
        )
        .filter((dir) => !dirs.includes(dir));
      super(files, [...dirs, ...compiled], block);
    }
  };
}

export class Trailtie extends Engine {
  static {
    Engine.register(this, import.meta.url);

    this.config.set("actionView", {
      embedAuthenticityTokenInRemoteForms: null,
      debugMissingTranslation: true,
      defaultEnforceUtf8: null,
      imageLoading: null,
      imageDecoding: null,
      applyStylesheetMediaDefault: true,
      prependContentExfiltrationPrevention: false,
      annotateRenderedViewWithFilenames: false,
    } satisfies ActionViewConfig);

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const embedAuthenticityTokenInRemoteForms = actionView.embedAuthenticityTokenInRemoteForms;
      delete (actionView as Partial<ActionViewConfig>).embedAuthenticityTokenInRemoteForms;
      setEmbedAuthenticityTokenInRemoteForms(embedAuthenticityTokenInRemoteForms ?? null);
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const formWithGeneratesRemoteForms = actionView.formWithGeneratesRemoteForms;
      delete actionView.formWithGeneratesRemoteForms;
      setFormWithGeneratesRemoteForms(formWithGeneratesRemoteForms as boolean);
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const formWithGeneratesIds = actionView.formWithGeneratesIds;
      delete actionView.formWithGeneratesIds;
      if (formWithGeneratesIds != null) {
        setFormWithGeneratesIds(formWithGeneratesIds);
      }
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const defaultEnforceUtf8 = actionView.defaultEnforceUtf8;
      delete (actionView as Partial<ActionViewConfig>).defaultEnforceUtf8;
      if (defaultEnforceUtf8 != null) {
        setDefaultEnforceUtf8(defaultEnforceUtf8);
      }
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const prependContentExfiltrationPrevention = actionView.prependContentExfiltrationPrevention;
      delete (actionView as Partial<ActionViewConfig>).prependContentExfiltrationPrevention;
      setPrependContentExfiltrationPrevention(prependContentExfiltrationPrevention);
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const klass = actionView.sanitizerVendor;
      delete actionView.sanitizerVendor;
      if (klass != null) {
        SanitizeHelper.sanitizerVendor = klass;
      }
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const buttonToGeneratesButtonTag = actionView.buttonToGeneratesButtonTag;
      delete actionView.buttonToGeneratesButtonTag;
      if (buttonToGeneratesButtonTag != null) {
        setButtonToGeneratesButtonTag(buttonToGeneratesButtonTag);
      }
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const frozenStringLiteral = actionView.frozenStringLiteral;
      delete actionView.frozenStringLiteral;
      Template.frozenStringLiteral = frozenStringLiteral;
    });

    this.config.afterInitialize((app) => {
      const actionView = app.config.actionView;
      const imageLoading = actionView.imageLoading;
      delete actionView.imageLoading;
      setImageLoading(imageLoading ?? null);
      const imageDecoding = actionView.imageDecoding;
      delete actionView.imageDecoding;
      setImageDecoding(imageDecoding ?? null);
      const preloadLinksHeader = actionView.preloadLinksHeader;
      delete actionView.preloadLinksHeader;
      setPreloadLinksHeader(preloadLinksHeader ?? null);
      const applyStylesheetMediaDefault = actionView.applyStylesheetMediaDefault;
      delete actionView.applyStylesheetMediaDefault;
      setApplyStylesheetMediaDefault(applyStylesheetMediaDefault ?? null);
    });

    this.config.afterInitialize((app) => {
      setAutoIncludeNonceForScripts(
        app.config.contentSecurityPolicyNonceAuto &&
          isIntersect(app.config.contentSecurityPolicyNonceDirectives!, [
            "script-src",
            "script-src-elem",
            "script-src-attr",
          ]) &&
          isPresent(app.config.contentSecurityPolicyNonceGenerator),
      );
      setAutoIncludeNonceForStyles(
        app.config.contentSecurityPolicyNonceAuto &&
          isIntersect(app.config.contentSecurityPolicyNonceDirectives!, [
            "style-src",
            "style-src-elem",
            "style-src-attr",
          ]) &&
          isPresent(app.config.contentSecurityPolicyNonceGenerator),
      );
      setAutoIncludeNonce(
        app.config.contentSecurityPolicyNonceAuto &&
          isIntersect(app.config.contentSecurityPolicyNonceDirectives!, [
            "script-src",
            "script-src-elem",
            "script-src-attr",
          ]) &&
          isPresent(app.config.contentSecurityPolicyNonceGenerator),
      );
    });

    this.config.afterInitialize((app) => {
      onLoad("action_view", (base: typeof Base) => {
        const actionView = app.config.actionView;
        for (const [k, v] of Object.entries(actionView)) {
          if (k === "renderTracker") continue;
          (base as unknown as Record<string, unknown>)[k] = v;
        }
      });
    });

    this.config.afterInitialize((app) => {
      const { config } = app;
      const actionView = config.actionView;
      const enableCaching =
        actionView.cacheTemplateLoading == null
          ? !config.isReloadingEnabled()
          : actionView.cacheTemplateLoading;

      if (!enableCaching) {
        const viewReloader = new ViewReloader({
          watcher: watchingCompiledViews(config.fileWatcher as ViewWatcher),
        });

        app.reloaders.push(viewReloader);
        app.reloader.toRun(async function (this: Reloader) {
          await this.requireUnloadLockBang();
          return viewReloader.execute();
        });
      }
    });

    this.initializer(
      "action_view.require_nokogiri",
      { before: "load_environment_config" },
      async () => {
        await Nokogiri.loadPath["nokogiri/extension"]();
      },
    );

    this.initializer("action_view.deprecator", { before: "load_environment_config" }, (app) => {
      app.deprecators.set("actionView", deprecator());
    });

    this.initializer("action_view.logger", () => {
      onLoad("action_view", (base: typeof Base) => {
        base.logger ??= TopLevel.Trails!.logger;
      });
    });

    this.initializer("action_view.caching", (app) => {
      onLoad("action_view", () => {
        const actionView = app.config.actionView;
        if (actionView.cacheTemplateLoading == null) {
          Resolver.caching = !app.config.isReloadingEnabled();
        }
      });
    });

    this.initializer("action_view.set_render_tracker", (app) => {
      ActionView.renderTracker = app.config.actionView.renderTracker;
    });

    this.initializer("action_view.setup_action_pack", () => {
      onLoad("action_controller", () => {
        include(RoutingUrlFor, UrlFor);
      });
    });
    this.initializer(
      "action_view.collection_caching",
      { after: "action_controller.set_configs" },
      (app) => {
        PartialRenderer.setCollectionCache(app.config.actionController.cacheStore as CacheStore);
      },
    );
  }
}
