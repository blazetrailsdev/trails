import { constSet } from "@blazetrails/ruby-compat/include";
import { XML } from "../namespaces.js";
import { CharacterData } from "./character-data.js";

/** @noRailsEquivalent PERMANENT */
export class Comment extends CharacterData {}

constSet(XML, "Comment", Comment);
