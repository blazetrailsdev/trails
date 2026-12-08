import { Trails } from "@blazetrails/trailties";

Trails.application.config.sessionStore(":cookie_store", {
  key: "_campfire_session",
  expireAfter: 20 * 365 * 24 * 60 * 60,
});
