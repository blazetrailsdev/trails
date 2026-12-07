import { include, type Included } from "@blazetrails/ruby-compat/include";
import { XML } from "../namespaces.js";
import { Node } from "./node.js";
import { CharacterData as PPCharacterData } from "./pp/character-data.js";

export class CharacterData extends Node {
  declare prettyPrint: Included<typeof PPCharacterData>["prettyPrint"];
  declare inspect: Included<typeof PPCharacterData>["inspect"];
}

include(CharacterData, PPCharacterData);

XML.CharacterData = CharacterData;
