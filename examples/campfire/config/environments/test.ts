import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = process.env.CI != null && process.env.CI !== "";
  this.config.publicFileServer.enabled = true;
  this.config.publicFileServer.headers = { "cache-control": `public, max-age=${60 * 60}` };
  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;
  this.config.cacheStore = ":null_store";
  this.config.actionDispatch.showExceptions = "none";
  this.config.actionController.allowForgeryProtection = false;
  this.config.activeStorage.service = "test";
  this.config.activeSupport.deprecation = "stderr";
  this.config.activeSupport.disallowedDeprecation = "raise";
  this.config.activeSupport.disallowedDeprecationWarnings = [];
  this.config.actionController.raiseOnMissingCallbackActions = true;
});
