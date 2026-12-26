import { format } from "@blazetrails/ruby-compat/kernel-format";
import { Machine } from "@blazetrails/state-machines/machine";

export const en = {
  activerecord: {
    errors: {
      messages: {
        invalid: (): string => Machine.defaultMessages.invalid,
        invalid_event: (): string => format(Machine.defaultMessages.invalidEvent, "%<state>s"),
        invalid_transition: (): string =>
          format(Machine.defaultMessages.invalidTransition, "%<event>s"),
      },
    },
  },
};
