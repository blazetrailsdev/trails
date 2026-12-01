import { include } from "@blazetrails/ruby-compat/include";
import { XML } from "../namespaces.js";
import { XmlNode } from "./node.js";
import { CharacterData as PPCharacterData } from "./pp/character-data.js";

export class CharacterData extends XmlNode {}

include(CharacterData, PPCharacterData);

XML.CharacterData = CharacterData;
