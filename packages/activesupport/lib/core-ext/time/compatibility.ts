import { rbClearMethodCache } from "@blazetrails/ruby-compat/method-cache";
import { Time as RubyTime } from "@blazetrails/date";

export function toTime(time: RubyTime): RubyTime {
  return time;
}

Object.assign(RubyTime.prototype, {
  toTime(this: RubyTime): RubyTime {
    return toTime(this);
  },
});
rbClearMethodCache();
