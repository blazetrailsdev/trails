import { DebugLocks, Executor } from "@blazetrails/actionpack";
import { File } from "@blazetrails/ruby-compat";
import { Trails } from "@blazetrails/trailties";
import "@blazetrails/activesupport/cache/redis-cache-store";

Trails.application.configure(function () {
  this.config.enableReloading = true;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.serverTiming = true;

  if (File.isExist(Trails.root()!.join("tmp/caching-dev.txt").toString())) {
    this.config.actionController.performCaching = true;
    this.config.actionController.enableFragmentCacheLogging = true;
    this.config.cacheStore = ":redis_cache_store";
    this.config.publicFileServer.headers = {
      "cache-control": `public, max-age=${2 * 24 * 60 * 60}`,
    };
  } else {
    this.config.actionController.performCaching = false;
    this.config.cacheStore = ":null_store";
  }

  this.config.activeStorage.service = "local";
  this.config.activeSupport.deprecation = "log";
  this.config.activeSupport.disallowedDeprecation = "raise";
  this.config.activeSupport.disallowedDeprecationWarnings = [];
  this.config.activeRecord.migrationError = "page_load";
  this.config.activeRecord.verboseQueryLogs = true;
  this.config.activeRecord.queryLogTagsEnabled = true;
  this.config.hosts = [];
  this.config.activeJob.queueAdapter = "solid_queue";
  this.config.solidQueue.connectsTo = { database: { writing: ":queue" } };
  this.config.activeJob.verboseEnqueueLogs = true;
  this.config.actionView.annotateRenderedViewWithFilenames = true;
  this.config.actionController.raiseOnMissingCallbackActions = true;
  this.config.middleware.insertBefore(Executor, DebugLocks);
});
