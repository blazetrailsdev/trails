import { Trails } from "@blazetrails/trailties";

const config = Trails.application.config;

config.appVersion = process.env.APP_VERSION ?? "0";
config.gitRevision = process.env.GIT_REVISION;
