import { DATE_FORMATS } from "@blazetrails/activesupport/core-ext/time/conversions";
import type { Time } from "@blazetrails/date";

DATE_FORMATS.epoch = (time) => String(Math.trunc((time as Time).toF() * 1000));
