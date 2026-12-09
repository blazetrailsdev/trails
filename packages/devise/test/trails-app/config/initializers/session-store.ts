import { Trails } from "@blazetrails/trailties";

Trails.application!.config.sessionStore(":cookie_store", { key: "_rails_app_session" });
