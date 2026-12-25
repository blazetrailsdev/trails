import { isPresent } from "@blazetrails/activesupport";
import { env, setEnv } from "@blazetrails/ruby-compat/process-adapter";
import { Trails } from "@blazetrails/trailties";

// letter_opener prints the command it would run and opens nothing. BROWSER gives it
// a command to print on a machine with no browser.
setEnv("LAUNCHY_DRY_RUN", "true");
setEnv("BROWSER", "/dev/null");

Trails.application.configure(function () {
  this.config.enableReloading = false;
  this.config.eagerLoad = isPresent(env.CI);
  this.config.publicFileServer.headers = { "cache-control": "public, max-age=3600" };
  this.config.considerAllRequestsLocal = true;
  this.config.cacheStore = ":null_store";
  this.config.actionDispatch.showExceptions = "rescuable";
  this.config.actionController.allowForgeryProtection = false;

  // Write mail as development does, in a directory of its own, so that a test can follow a
  // message's links with test/test-helpers/letter-opener-helper.ts.
  this.config.actionMailer.deliveryMethod = "letterOpener";
  this.config.actionMailer.letterOpenerSettings = {
    location: Trails.root()!.join("tmp", "letter-opener-test"),
  };
  this.config.actionMailer.defaultUrlOptions = { host: "www.example.com" };
  this.config.activeSupport.deprecation = "stderr";
  this.config.actionController.raiseOnMissingCallbackActions = true;
});
