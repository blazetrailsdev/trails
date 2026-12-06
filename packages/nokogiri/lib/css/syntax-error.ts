import { CSS } from "../namespaces.js";
import { SyntaxError as NokogiriSyntaxError } from "../syntax-error.js";

export class SyntaxError extends NokogiriSyntaxError {}

CSS.SyntaxError = SyntaxError;
