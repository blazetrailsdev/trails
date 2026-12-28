import { Duration, Logger, TaggedLogging } from "@blazetrails/activesupport";
import { STDOUT } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/activesupport/cache/redis-cache-store";

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = true;
  this.config.considerAllRequestsLocal = false;
  this.config.actionController.performCaching = true;
  this.config.activeStorage.service = "local";
  const logger = new Logger(STDOUT);
  logger.formatter = new Logger.Formatter();
  this.config.logger = TaggedLogging.new(logger);
  this.config.logTags = [":requestId"];
  this.config.logLevel = process.env.TRAILS_LOG_LEVEL ?? "info";
  // Writebook always uses Redis; the packaged Electron app has none, so it keeps the default store.
  if (process.env.REDIS_URL != null) {
    this.config.cacheStore = [":redis_cache_store", { url: process.env.REDIS_URL }];
  }
  this.config.publicFileServer.headers = {
    "Cache-Control": `public, max-age=${Duration.years(1).toI()}`,
  };
  this.config.i18n.fallbacks = true;
  this.config.activeSupport.reportDeprecations = false;
  this.config.activeRecord.dumpSchemaAfterMigration = false;
});
