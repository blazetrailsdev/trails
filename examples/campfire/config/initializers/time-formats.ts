import { DATE_FORMATS } from "@blazetrails/activesupport/core-ext/time/conversions";

DATE_FORMATS.epoch = (time) =>
  String(Math.trunc((time as unknown as { toF(): number }).toF() * 1000));
