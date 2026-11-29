import { TimeFormats } from "@blazetrails/activesupport";

TimeFormats.register("epoch", (time: { toF(): number }) => Math.trunc(time.toF() * 1000));
