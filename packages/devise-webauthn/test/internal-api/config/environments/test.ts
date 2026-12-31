import { Trails } from "@blazetrails/trailties";

Trails.application!.configure(function () {
  this.config.cacheClasses = true;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.actionDispatch.showExceptions = "none";
  this.config.activeSupport.deprecation = "stderr";
});
