import { Duration } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = false;
  this.config.publicFileServer.headers = {
    "Cache-Control": `public, max-age=${Duration.hours(1).toI()}`,
  };
  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;
  this.config.cacheStore = ":null_store";
  this.config.actionDispatch.showExceptions = "rescuable";
  this.config.actionController.allowForgeryProtection = false;
  this.config.activeSupport.deprecation = "stderr";
  this.config.activeSupport.disallowedDeprecation = "raise";
  this.config.activeSupport.disallowedDeprecationWarnings = [];
  this.config.actionController.raiseOnMissingCallbackActions = true;
  this.config.activeStorage.service = "test";
  this.config.actionMailer.performCaching = false;
  this.config.actionMailer.deliveryMethod = "test";
});
