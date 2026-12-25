import { days } from "@blazetrails/activesupport";
import { File } from "@blazetrails/ruby-compat/file";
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
    this.config.publicFileServer.headers = { "cache-control": `public, max-age=${days(2).toI()}` };
  } else {
    this.config.actionController.performCaching = false;
  }

  this.config.cacheStore = ":memory_store";

  this.config.actionMailer.deliveryMethod = "letterOpener";

  this.config.actionMailer.raiseDeliveryErrors = false;
  this.config.actionMailer.performCaching = false;
  this.config.actionMailer.defaultUrlOptions = { host: "localhost", port: 3000 };
  this.config.activeSupport.deprecation = "log";
  this.config.activeRecord.migrationError = "page_load";
  this.config.activeRecord.verboseQueryLogs = true;
  this.config.activeRecord.queryLogTagsEnabled = true;
  this.config.actionDispatch.verboseRedirectLogs = true;
  this.config.actionView.annotateRenderedViewWithFilenames = true;
  this.config.actionController.raiseOnMissingCallbackActions = true;
});
