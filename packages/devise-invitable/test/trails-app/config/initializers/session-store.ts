import { Trails } from "@blazetrails/trailties";

Trails.application!.config.sessionStore(":cookie_store", { key: "_test_app_session" });
