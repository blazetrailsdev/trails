json.keyFormatBang({ camelize: ["lower"] });
json.settings(this.settings);
json.scoped(() => {
  json.deepFormatKeysBang(false);
  json.raw_settings(this.settings);
});
