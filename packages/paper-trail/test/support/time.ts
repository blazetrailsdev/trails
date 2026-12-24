import { zone, type TimeWithZone, type TimeZone } from "@blazetrails/activesupport";

export function timeCurrent(): TimeWithZone {
  return (zone() as TimeZone).now();
}

export function timeZoneLocal(...args: Parameters<TimeZone["local"]>): TimeWithZone {
  return (zone() as TimeZone).local(...args);
}
