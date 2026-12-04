json.keyFormatBang({ camelize: ["lower"] });
json.extractBang(this.sprocket, "id", "created_at");
json.maker(() => {
  json.keyFormatBang("upcase");
  json.name(this.sprocket.maker_name);
});
json.serial_number(this.sprocket.serial_number);
await json.partialBang("shouting", { sprocket: this.sprocket });
json.label(this.sprocket.maker_name);
