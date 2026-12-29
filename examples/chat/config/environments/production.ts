import { isBlank, Logger, TaggedLogging } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/activesupport/cache/redis-cache-store";
import { LogScrubbingFormatter } from "../../lib/trails-ext/log-scrubbing-formatter.ts";

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = true;
  this.config.considerAllRequestsLocal = false;
  this.config.actionController.performCaching = true;
  this.config.publicFileServer.headers = {
    "cache-control": ((path: string) =>
      path.startsWith("/assets/")
        ? `public, immutable, max-age=${365 * 24 * 60 * 60}`
        : `public, max-age=60, stale-while-revalidate=${5 * 60}`) as unknown as string,
  };
  this.config.activeStorage.service = "local";
  const logger = new Logger(process.stdout);
  logger.formatter = new LogScrubbingFormatter();
  this.config.logger = TaggedLogging.new(logger);
  this.config.logTags = [":requestId"];
  this.config.logLevel = process.env.TRAILS_LOG_LEVEL ?? "info";
  this.config.silenceHealthcheckPath = "/up";
  this.config.activeSupport.reportDeprecations = false;
  this.config.cacheStore = ":redis_cache_store";
  this.config.publicFileServer.headers = {
    "Cache-Control": `public, max-age=${30 * 24 * 60 * 60}`,
  };
  this.config.i18n.fallbacks = true;
  this.config.assumeSsl = isBlank(process.env.DISABLE_SSL);
  this.config.forceSsl = isBlank(process.env.DISABLE_SSL);
  this.config.activeRecord.dumpSchemaAfterMigration = false;
  this.config.activeRecord.attributesForInspect = ["id"];
  this.config.activeJob.queueAdapter = "solid_queue";
  this.config.solidQueue.connectsTo = { database: { writing: ":queue" } };
});
