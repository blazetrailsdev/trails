import { days } from "@blazetrails/activesupport";
import { getFs } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";

const cachingDev = await getFs().exists(Trails.root()!.join("tmp/caching-dev.txt").toString());

Trails.application.configure(function () {
  // Settings specified here will take precedence over those in config/application.ts.

  // Make code changes take effect immediately without server restart.
  this.config.enableReloading = true;

  // Do not eager load code on boot.
  this.config.eagerLoad = false;

  // Show full error reports.
  this.config.considerAllRequestsLocal = true;

  // Enable server timing.
  this.config.serverTiming = true;

  // Enable/disable Action Controller caching. By default Action Controller caching is disabled.
  // Run trails dev:cache to toggle Action Controller caching.
  if (cachingDev) {
    this.config.publicFileServer.headers = { "cache-control": `public, max-age=${days(2).toI()}` };
  } else {
    this.config.actionController.performCaching = false;
  }

  // Change to :null_store to avoid any caching.
  this.config.cacheStore = ":memory_store";

  // Don't care if the mailer can't send.
  this.config.actionMailer.raiseDeliveryErrors = false;

  // Devise's emails are written to tmp/mails instead of being sent; read them at /mailbox.
  this.config.actionMailer.deliveryMethod = "file";
  this.config.actionMailer.fileSettings = { location: "tmp/mails" };

  // Make template changes take effect immediately.
  this.config.actionMailer.performCaching = false;

  // Set localhost to be used by links generated in mailer templates.
  this.config.actionMailer.defaultUrlOptions = { host: "localhost", port: 3000 };

  // Print deprecation notices to the Trails logger.
  this.config.activeSupport.deprecation = "log";

  // Raise an error on page load if there are pending migrations.
  this.config.activeRecord.migrationError = "page_load";

  // Highlight code that triggered database queries in logs.
  this.config.activeRecord.verboseQueryLogs = true;

  // Append comments with runtime information tags to SQL queries in logs.
  this.config.activeRecord.queryLogTagsEnabled = true;

  // Raises error for missing translations.
  // this.config.i18n.raiseOnMissingTranslations = true;

  // Annotate rendered view with file names.
  this.config.actionView.annotateRenderedViewWithFilenames = true;

  // Raise error when a before_action's only/except options reference missing actions.
  this.config.actionController.raiseOnMissingCallbackActions = true;
});
