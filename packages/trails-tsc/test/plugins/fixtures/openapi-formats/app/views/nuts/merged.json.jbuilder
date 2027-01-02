json.nut(() => {
  json.id(this.nut.id);
});
await json.cacheBang(this.nut, async () => {
  json.nut(() => {
    json.name(this.nut.name);
  });
});
