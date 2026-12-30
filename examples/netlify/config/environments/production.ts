import { TaggedLogging } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

Trails.application.configure(function () {
  this.config.enableReloading = false;

  this.config.eagerLoad = true;

  this.config.considerAllRequestsLocal = false;

  this.config.assumeSsl = process.env.NETLIFY_DEV !== "true";

  this.config.forceSsl = process.env.NETLIFY_DEV !== "true";

  this.config.logger = TaggedLogging.logger(process.stdout);

  this.config.logLevel = "info";

  this.config.activeRecord.dumpSchemaAfterMigration = false;
});
