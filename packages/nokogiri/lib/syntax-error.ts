import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Nokogiri } from "./namespaces.js";

export class SyntaxError extends StandardError {}

Nokogiri.SyntaxError = SyntaxError;
