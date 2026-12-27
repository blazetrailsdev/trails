import { constSet } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Capture } from "./capture.js";
import { Renderer } from "./renderer.js";
import { VERSION } from "./version.js";

/** @noRailsEquivalent PERMANENT */
export const HtmlPage = {
  name: "HtmlPage",
  /** @noRailsEquivalent PERMANENT */
  VERSION,
  Renderer,
  Capture,
};

constSet(TopLevel, "HtmlPage", HtmlPage);
