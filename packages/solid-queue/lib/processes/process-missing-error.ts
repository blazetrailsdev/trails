import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export class ProcessMissingError extends RuntimeError {
  constructor() {
    super("The process that was running this job no longer exists");
  }
}
