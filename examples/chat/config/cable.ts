const defaults = {
  adapter: "redis",
  url: process.env.REDIS_URL ?? "redis://localhost:6379",
};

export default {
  development: { ...defaults, channelPrefix: "chat_development" },
  test: { adapter: "test" },
  performance: { ...defaults, channelPrefix: "chat_performance" },
  playground: { adapter: "async" },
  production: { ...defaults, channelPrefix: "chat_production" },
};
