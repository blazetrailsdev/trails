import type { SafeBuffer } from "@blazetrails/activesupport";
import type { ViewHost } from "../../lib/trails-ext/view-host.ts";

export const TimeHelper = {
  localDatetimeTag(
    this: ViewHost,
    datetime: { iso8601(): string },
    { style = "time", ...attributes }: { style?: string } & Record<string, unknown> = {},
  ): SafeBuffer {
    return this.tag().time({
      ...attributes,
      datetime: datetime.iso8601(),
      data: { localTimeTarget: style },
    });
  },
};
