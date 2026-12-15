import { type TimeZone, zone } from "@blazetrails/activesupport";
import { TopLevel, constSet, RuntimeError, StandardError, block } from "@blazetrails/ruby-compat";
import { Base } from "../../lib/base.js";
import { JobBuffer } from "../support/job-buffer.js";

export class TimezoneRaisingJob extends Base {
  static toString(): string {
    return "TimezoneRaisingJob";
  }

  perform(): void {
    throw new RuntimeError("boom");
  }
}
constSet(TopLevel, "TimezoneRaisingJob", TimezoneRaisingJob);

TimezoneRaisingJob.rescueFrom(
  StandardError,
  block(() => {
    JobBuffer.add((zone() as TimeZone).name);
  }),
);
