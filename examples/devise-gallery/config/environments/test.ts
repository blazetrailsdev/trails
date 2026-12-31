import { isPresent } from "@blazetrails/activesupport";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";

setEnv("LAUNCHY_DRY_RUN", "true");
setEnv("BROWSER", "/dev/null");

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = isPresent(env.CI);
  this.config.publicFileServer.headers = { "cache-control": "public, max-age=3600" };
  this.config.considerAllRequestsLocal = true;
  this.config.cacheStore = ":null_store";
  this.config.actionDispatch.showExceptions = "rescuable";
  this.config.actionController.allowForgeryProtection = false;

  this.config.actionMailer.deliveryMethod = "letterOpener";
  this.config.actionMailer.letterOpenerSettings = {
    location: Trails.root()!.join("tmp", "letter-opener-test", env.VITEST_POOL_ID ?? "1"),
  };
  this.config.actionMailer.defaultUrlOptions = { host: "www.example.com" };
  this.config.activeSupport.deprecation = "stderr";
  this.config.i18n.fallbacks = false;
  this.config.i18n.raiseOnMissingTranslations = true;
  this.config.actionController.raiseOnMissingCallbackActions = true;
});
