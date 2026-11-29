export default {
  development: {
    adapter: "solid_cable",
    pollingInterval: "0.1.seconds",
    messageRetention: "1.day",
  },
  test: { adapter: "test" },
  production: { adapter: "solid_cable", pollingInterval: "0.1.seconds", messageRetention: "1.day" },
};
