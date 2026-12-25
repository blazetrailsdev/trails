import { TaggedLogging } from "@blazetrails/activesupport";
import { env } from "@blazetrails/ruby-compat/process-adapter";
import { STDOUT } from "@blazetrails/ruby-compat/io";
import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = true;
  this.config.considerAllRequestsLocal = false;
  this.config.actionController.performCaching = true;

  // The files in public/ have no digest in their names, so cache them for an hour only.
  this.config.publicFileServer.headers = { "cache-control": "public, max-age=3600" };
  this.config.assumeSsl = true;
  this.config.forceSsl = true;
  this.config.logTags = [":requestId"];
  this.config.logger = TaggedLogging.logger(STDOUT);
  this.config.logLevel = env.TRAILS_LOG_LEVEL ?? "info";
  this.config.silenceHealthcheckPath = "/up";
  this.config.activeSupport.reportDeprecations = false;
  this.config.actionMailer.defaultUrlOptions = { host: "example.com" };
  this.config.i18n.fallbacks = true;
  this.config.activeRecord.dumpSchemaAfterMigration = false;
  this.config.activeRecord.attributesForInspect = ["id"];
});
