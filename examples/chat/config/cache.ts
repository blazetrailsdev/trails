import { Trails } from "@blazetrails/trailties";

const defaults = {
  storeOptions: {
    maxSize: 256 * 1024 * 1024,
    namespace: Trails.env.toString(),
  },
};

export default {
  development: { ...defaults, database: "cache" },
  test: defaults,
  production: { ...defaults, database: "cache" },
};
