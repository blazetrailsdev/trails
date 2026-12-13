const defaults = {
  storeOptions: {
    maxSize: 256 * 1024 * 1024,
  },
};

export default {
  development: { ...defaults, database: "cache" },
  test: defaults,
  production: { ...defaults, database: "cache" },
};
