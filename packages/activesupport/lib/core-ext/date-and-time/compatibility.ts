import { TopLevel } from "@blazetrails/ruby-compat/object";
import * as Compatibility from "./compatibility.js";

let _utcToLocalReturnsUtcOffsetTimes = false;

export function utcToLocalReturnsUtcOffsetTimes(): boolean {
  return _utcToLocalReturnsUtcOffsetTimes;
}

export function setUtcToLocalReturnsUtcOffsetTimes(value: boolean): void {
  _utcToLocalReturnsUtcOffsetTimes = value;
}

(TopLevel.DateAndTime ??= { name: "DateAndTime" }).Compatibility = Compatibility;

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Compatibility, null, "DateAndTime::Compatibility"]]);
