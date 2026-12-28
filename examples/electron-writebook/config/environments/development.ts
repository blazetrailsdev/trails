import { Duration } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

const cachingDev = await File.isExistAsync(Trails.root()!.join("tmp/caching-dev.txt").toString());

Trails.application.configure(function () {
  this.config.enableReloading = true;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.serverTiming = true;

  if (cachingDev) {
    this.config.actionController.performCaching = true;
    this.config.actionController.enableFragmentCacheLogging = true;

    this.config.cacheStore = ":memory_store";
    this.config.publicFileServer.headers = {
      "Cache-Control": `public, max-age=${Duration.days(2).toI()}`,
    };
  } else {
    this.config.actionController.performCaching = false;

    this.config.cacheStore = ":null_store";
  }

  this.config.activeStorage.service = "local";
  this.config.actionMailer.raiseDeliveryErrors = false;
  this.config.actionMailer.performCaching = false;
  this.config.activeSupport.deprecation = "log";
  this.config.activeSupport.disallowedDeprecation = "raise";
  this.config.activeSupport.disallowedDeprecationWarnings = [];
  this.config.activeRecord.migrationError = "page_load";
  this.config.activeRecord.verboseQueryLogs = true;
  this.config.activeJob.verboseEnqueueLogs = true;
  this.config.actionView.annotateRenderedViewWithFilenames = true;
  this.config.actionController.raiseOnMissingCallbackActions = true;
});
