import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";

export class ThreadTerminatedError extends RuntimeError {
  constructor(name: string) {
    super(`Thread ${name} terminated unexpectedly`);
  }
}
