import { constSet } from "@blazetrails/ruby-compat/include";
import { rbInspect, rbModName, rbObjClass, rbObjId } from "@blazetrails/ruby-compat/object";
import type { PP as PrettyPrinter } from "@blazetrails/ruby-compat/pp";
import { XML } from "../../namespaces.js";
import { Node } from "./node.js";

interface CharacterDataHost {
  text(): string;
}

export const CharacterData = {
  prettyPrint(this: CharacterDataHost, pp: PrettyPrinter): void | Promise<void> {
    const niceName = rbModName(rbObjClass(this))!.split("::").at(-1);
    return pp.group(2, `#(${niceName} `, ")", () => pp.pp(this.text()));
  },

  inspect(this: CharacterDataHost): string {
    return `#<${rbModName(rbObjClass(this))}:0x${rbObjId(this).toString(16)} ${rbInspect(this.text())}>`;
  },
};

const PP = { name: "Nokogiri::XML::PP", Node, CharacterData };

constSet(XML, "PP", PP);
