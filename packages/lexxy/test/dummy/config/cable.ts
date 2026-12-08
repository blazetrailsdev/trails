import { getEnv } from "@blazetrails/activesupport";

export default {
  development: { adapter: "async" },
  test: { adapter: "test" },
  production: {
    adapter: "redis",
    url: getEnv("REDIS_URL") ?? "redis://localhost:6379/1",
    channelPrefix: "dummy_production",
  },
};
