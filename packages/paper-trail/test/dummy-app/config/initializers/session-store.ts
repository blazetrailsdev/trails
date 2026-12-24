import { Trails } from "@blazetrails/trailties";

Trails.application!.config.sessionStore(":cookie_store", { key: "_dummy_session" });
