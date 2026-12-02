import { StandardError } from "@blazetrails/ruby-compat/standard-error";

export class EncodingError extends StandardError {
  static toString(): string {
    return "Mail::Multibyte::EncodingError";
  }
}
