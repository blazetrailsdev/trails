import { DateHelper } from "@blazetrails/actionview/helpers/date-helper.js";
import { delegate } from "@blazetrails/activesupport";
import { include, type Included } from "@blazetrails/ruby-compat/include";
import { Devise } from "./namespaces.js";

/* eslint-disable-next-line @typescript-eslint/no-empty-object-type, @typescript-eslint/no-unsafe-declaration-merging -- `include ActionView::Helpers::DateHelper` (`devise/time_inflector.rb:7`). */
export interface TimeInflector extends Included<typeof DateHelper> {}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class TimeInflector {
  static instance: TimeInflector;

  declare static timeAgoInWords: TimeInflector["timeAgoInWords"];

  static {
    include(this, DateHelper);
    delegate.call(this, "timeAgoInWords", { to: "instance" });
    this.instance = new this();
  }
}

Devise.TimeInflector = TimeInflector;
