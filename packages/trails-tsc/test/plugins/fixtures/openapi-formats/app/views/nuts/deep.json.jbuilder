await json.nut(async () => {
  await json.cacheRootBang("nut", async () => {
    json.name(this.nut.name);
  });
});
