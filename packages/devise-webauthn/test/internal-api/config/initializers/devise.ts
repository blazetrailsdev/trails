import { Devise } from "@blazetrails/devise";
import "@blazetrails/devise/orm/active-record";

Devise.setup((config) => {
  config.skipSessionStorage = ["httpAuth", "paramsAuth"];
  config.navigationalFormats = [];
  config.stretches = 1;
  config.responder.errorStatus = ":unprocessable_entity";
});
