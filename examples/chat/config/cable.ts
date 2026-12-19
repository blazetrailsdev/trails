const defaults = {
  adapter: "solid_cable",
  connectsTo: { database: { writing: "cable" } },
  pollingInterval: "0.1.seconds",
  messageRetention: "1.day",
};

export default {
  development: defaults,
  test: { adapter: "test" },
  performance: defaults,
  playground: { adapter: "async" },
  production: defaults,
};
