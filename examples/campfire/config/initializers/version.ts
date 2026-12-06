import { isPresent } from "@blazetrails/activesupport";
import { Trails } from "@blazetrails/trailties";

const config = Trails.application.config as unknown as {
  appVersion: string;
  gitRevision: string | undefined;
};

config.appVersion = isPresent(process.env.APP_VERSION)
  ? process.env.APP_VERSION!
  : isPresent(process.env.GIT_REVISION)
    ? process.env.GIT_REVISION!
    : "0";
config.gitRevision = process.env.GIT_REVISION;
