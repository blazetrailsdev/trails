import { Deprecation, I18n } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

Trails.application!.configure(function () {
  this.config.cacheClasses = true;
  this.config.eagerLoad = false;

  this.config.publicFileServer.enabled = true;
  this.config.publicFileServer.headers = { "Cache-Control": "public, max-age=3600" };

  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;

  this.config.actionDispatch.showExceptions = "none";

  this.config.actionController.allowForgeryProtection = false;

  this.config.actionMailer.deliveryMethod = "test";
  this.config.actionMailer.defaultUrlOptions = { host: "test.host" };

  this.config.activeSupport.deprecation = "stderr";
  I18n.setEnforceAvailableLocales(false);

  (this.config.activeSupport as { testOrder?: string }).testOrder = "sorted";
  this.config.logLevel = "debug";
});
Deprecation._instance().debug = true;
