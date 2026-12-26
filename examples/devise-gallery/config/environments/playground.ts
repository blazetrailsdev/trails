import { Trails } from "@blazetrails/trailties";

const { protocol, host } = (globalThis as { location?: { protocol: string; host: string } })
  .location ?? { protocol: "http:", host: "localhost" };

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = false;
  this.config.considerAllRequestsLocal = true;
  this.config.cacheStore = ":memory_store";
  this.config.hosts = [];

  this.config.actionMailer.deliveryMethod = "letterOpener";
  this.config.actionMailer.defaultUrlOptions = { protocol, host };
  this.config.activeRecord.dumpSchemaAfterMigration = false;
});
