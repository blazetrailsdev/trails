import { constSet } from "@blazetrails/ruby-compat/include";
import { XML } from "../namespaces.js";
import { Node } from "./node.js";

/** @noRailsEquivalent PERMANENT */
export class Element extends Node {}

constSet(XML, "Element", Element);
