import type {} from "@blazetrails/trailties/trailties/action-mailer";
import { hours, isPresent } from "@blazetrails/activesupport";
import { env } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

Trails.application!.configure(function () {
  this.config.cacheClasses = true;

  this.config.eagerLoad = isPresent(env.CI);

  this.config.publicFileServer.enabled = true;
  this.config.publicFileServer.headers = { "Cache-Control": `public, max-age=${hours(1).toI()}` };

  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = false;
  this.config.cacheStore = ":null_store";

  this.config.actionDispatch.showExceptions = "none";

  this.config.actionController.allowForgeryProtection = false;

  this.config.actionMailer.performCaching = false;

  this.config.actionMailer.deliveryMethod = "test";

  this.config.activeSupport.deprecation = "stderr";

  this.config.activeSupport.disallowedDeprecation = "raise";

  this.config.activeSupport.disallowedDeprecationWarnings = [];

  this.config.actionMailer.defaultUrlOptions = { host: "localhost", port: 3000 };
});
