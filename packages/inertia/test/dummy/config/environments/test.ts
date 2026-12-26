import { hours } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

Trails.application!.configure(function () {
  this.config.cacheClasses = false;

  this.config.eagerLoad = false;

  this.config.publicFileServer.enabled = true;
  this.config.publicFileServer.headers = {
    "Cache-Control": `public, max-age=${hours(1).toI()}`,
  };

  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;
  this.config.cacheStore = ":null_store";

  this.config.actionDispatch.showExceptions = "none";

  this.config.actionController.allowForgeryProtection = false;

  this.config.activeSupport.deprecation = "stderr";
});
