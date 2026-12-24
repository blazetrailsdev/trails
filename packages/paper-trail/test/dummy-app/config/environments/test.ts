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

  this.config.activeSupport.deprecation = "stderr";
});
