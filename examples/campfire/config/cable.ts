// Campfire's cable.yml runs on Redis; the port uses Solid Cable on SQLite
// (RFC 0262, "Infrastructure Campfire swaps out").
export default {
  development: {
    adapter: "solid_cable",
    pollingInterval: "0.1.seconds",
    messageRetention: "1.day",
  },
  test: { adapter: "test" },
  production: { adapter: "solid_cable", pollingInterval: "0.1.seconds", messageRetention: "1.day" },
};
