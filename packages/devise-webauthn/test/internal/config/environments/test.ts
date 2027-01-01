import { Trails } from "@blazetrails/trailties";

Trails.application!.configure(function () {
  this.config.cacheClasses = true;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;
  this.config.actionDispatch.showExceptions = "none";
  this.config.actionController.allowForgeryProtection = false;
  this.config.actionMailer.deliveryMethod = "test";
  this.config.actionMailer.defaultUrlOptions = { host: "localhost", port: 3000 };
  this.config.activeSupport.deprecation = "stderr";
});
