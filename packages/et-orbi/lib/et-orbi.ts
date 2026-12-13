import { TopLevel } from "@blazetrails/ruby-compat/object";
import { _makeInfo, platformInfo, renderNozoneTime } from "./info.js";
import { isChronicEnabled, make, makeTime, now, parse, setChronicEnabled } from "./make.js";
import { EtOrbi as TimeEtOrbi, RWEEK_REF_DEFAULT } from "./time.js";
import { VERSION } from "./version.js";
import { getTzone } from "./zone.js";
import {
  EtOrbi as ZonesEtOrbi,
  ZONES_ISO8601_REX,
  ZONES_OLSON,
  ZONE_ALIASES,
  centosTz,
  debianTz,
  determineLocalTzone,
  extractZone,
  gatherTzs,
  listIso8601Zones,
  osTz,
  osxTz,
  tweakZoneName,
  windowsZoneName,
  zone,
  zoneAbbreviation,
} from "./zones.js";

export { VERSION };

export const EtOrbi = Object.assign(
  Object.defineProperties(
    ZonesEtOrbi,
    Object.getOwnPropertyDescriptors(TimeEtOrbi),
  ) as typeof ZonesEtOrbi & typeof TimeEtOrbi,
  {
    VERSION,
    RWEEK_REF_DEFAULT,
    ZONE_ALIASES,
    ZONES_ISO8601_REX,
    ZONES_OLSON,
    platformInfo,
    _makeInfo,
    renderNozoneTime,
    isChronicEnabled,
    setChronicEnabled,
    now,
    parse,
    makeTime,
    make,
    getTzone,
    listIso8601Zones,
    extractZone,
    determineLocalTzone,
    zone,
    osTz,
    debianTz,
    centosTz,
    osxTz,
    gatherTzs,
    windowsZoneName,
    zoneAbbreviation,
    tweakZoneName,
  },
);

export { EoTime } from "./time.js";

import "./constants.generated.js";

TopLevel.EtOrbi = EtOrbi;

declare module "@blazetrails/ruby-compat/object" {
  interface TopLevelConstants {
    EtOrbi?: typeof EtOrbi;
  }
}
