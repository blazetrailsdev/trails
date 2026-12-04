import { StandardError } from "@blazetrails/ruby-compat/standard-error";
import { Warden } from "./namespaces.js";

export class NotAuthenticated extends StandardError {}

Warden.NotAuthenticated = NotAuthenticated;
