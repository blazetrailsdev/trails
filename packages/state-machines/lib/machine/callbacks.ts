import { slice } from "@blazetrails/ruby-compat/hash";
import { Callback, type CallbackType, type Terminator } from "../callback.js";
import type { Callable } from "../eval-helpers.js";
import type { Machine } from "../machine.js";
import { OptionsValidator } from "../options-validator.js";
import type { CallbackArgument, CallbackOptions } from "./parsing.js";

export const Callbacks = {
  beforeTransition(this: Machine, ...args: CallbackArgument[]): Callback {
    return this.addTransitionCallback("before", ...args);
  },

  afterTransition(this: Machine, ...args: CallbackArgument[]): Callback {
    return this.addTransitionCallback("after", ...args);
  },

  aroundTransition(this: Machine, ...args: CallbackArgument[]): Callback {
    return this.addTransitionCallback("around", ...args);
  },

  /** @missingRailsArgs parse_callback_arguments — PERMANENT */
  afterFailure(this: Machine, ...args: CallbackArgument[]): Callback {
    const [parsedOptions, block] = this.parseCallbackArguments(args);
    OptionsValidator.assertValidKeysBang(parsedOptions, "on", "do", "if", "unless");

    return this.addCallback("failure", parsedOptions, block);
  },

  branchCallback(
    this: Machine,
    type: CallbackType,
    callables: Callable | readonly Callable[],
  ): Callback {
    const options: CallbackOptions = { do: callables };
    const terminator = this.callbackTerminator();
    if (terminator !== null) options.terminator = terminator;

    return new Callback(type, options);
  },

  /** @internal */
  callbackTerminator(this: Machine): Terminator | null {
    return null;
  },

  /**
   * @internal
   * @missingRailsArgs parse_callback_arguments — PERMANENT
   */
  addTransitionCallback(this: Machine, type: CallbackType, ...args: CallbackArgument[]): Callback {
    const [parsedOptions, block] = this.parseCallbackArguments(args);

    const callbackOptions = slice(
      parsedOptions as Record<string, unknown>,
      ...["do", "if", "unless", "bindToObject", "terminator"],
    );
    OptionsValidator.assertValidKeysBang(
      callbackOptions,
      "do",
      "if",
      "unless",
      "bindToObject",
      "terminator",
    );

    return this.addCallback(type, parsedOptions, block);
  },
};

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => Callbacks, null, "StateMachines::Machine::Callbacks"]]);
