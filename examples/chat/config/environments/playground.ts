import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.actionController.performCaching = true;
  this.config.cacheStore = ":memory_store";
  this.config.activeStorage.service = "local";
  if (globalThis.crossOriginIsolated === false) {
    this.config.activeStorage.variantProcessor = "disabled";
  }
  this.config.assumeSsl = false;
  this.config.forceSsl = false;
  this.config.hosts = [];
  this.config.activeJob.queueAdapter = "async";
  this.config.actionCable.disableRequestForgeryProtection = true;
  this.config.activeRecord.dumpSchemaAfterMigration = false;
});
