import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.enableReloading = true;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.serverTiming = true;
  this.config.actionController.performCaching = false;
  this.config.cacheStore = ":memory_store";

  // Open each message in the browser instead of sending it. Messages are kept in tmp/letter-opener.
  this.config.actionMailer.deliveryMethod = "letterOpener";

  // Don't care if the mailer can't send, or if there is no browser to open.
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
