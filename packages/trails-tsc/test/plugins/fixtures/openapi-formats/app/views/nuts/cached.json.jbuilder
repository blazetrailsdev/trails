json.total(1);
await json.cacheIfBang(true, this.nut, { expiresIn: 60 }, async () => {
  json.call(this.nut, "name");
});
