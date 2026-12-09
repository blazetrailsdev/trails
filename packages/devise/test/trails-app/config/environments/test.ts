import { Trails } from "@blazetrails/trailties";
import { Test } from "../boot.js";

Trails.application!.configure(function () {
  this.config.cacheClasses = true;

  this.config.eagerLoad = false;

  this.config.publicFileServer.enabled = true;
  this.config.publicFileServer.headers = { "Cache-Control": "public, max-age=3600" };

  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;

  if (Test.isRails71AndUp()) {
    this.config.actionDispatch.showExceptions = "none";
  } else {
    this.config.actionDispatch.showExceptions = false as never;
  }

  this.config.actionController.allowForgeryProtection = false;

  this.config.actionMailer.deliveryMethod = "test";

  this.config.activeSupport.deprecation = "stderr";
});
