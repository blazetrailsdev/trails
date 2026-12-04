json.keyFormatBang({ camelize: ["lower"] });
json.deepFormatKeysBang();
json.settings(this.settings);
json.scoped(() => {
  json.deepFormatKeysBang(false);
  json.raw_settings(this.settings);
});
json.after_scope(this.settings);
json.priced(this.priced);
json.prices(this.prices);
json.maybe(this.maybe);
json.pair(this.pair);
