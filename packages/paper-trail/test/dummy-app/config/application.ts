import { Value } from "@blazetrails/activerecord/type/time.js";
import {
  gemVersion,
  setUseYamlUnsafeLoad,
  setYamlColumnPermittedClasses,
} from "@blazetrails/activerecord";
import { TimeWithZone, TimeZone } from "@blazetrails/activesupport";
import { Date, Time } from "@blazetrails/date";
import { BigDecimal } from "@blazetrails/ruby-compat/big-decimal";
import { Application as TrailsApplication } from "@blazetrails/trailties";
import "@blazetrails/trailties/trailties/active-record";
import "@blazetrails/trailties/trailties/action-controller";
import "@blazetrails/trailties/trailties/active-job";
import "@blazetrails/controller-testing";
import "@blazetrails/paper-trail/frameworks/trails.js";

export const YAML_COLUMN_PERMITTED_CLASSES = Object.freeze([
  Value,
  TimeWithZone,
  TimeZone,
  BigDecimal,
  Date,
  Symbol,
  Time,
]);

export class Application extends TrailsApplication {
  static {
    TrailsApplication.register(this, import.meta.dirname);

    this.config.loadDefaults(gemVersion().segments().slice(0, 2).join("."));

    this.config.encoding = "utf-8";
    this.config.filterParameters.push("password");
    this.config.secretKeyBase = "A fox regularly kicked the screaming pile of biscuits.";

    setUseYamlUnsafeLoad(false);
    setYamlColumnPermittedClasses([...YAML_COLUMN_PERMITTED_CLASSES]);
  }
}

export const Dummy = { Application };
