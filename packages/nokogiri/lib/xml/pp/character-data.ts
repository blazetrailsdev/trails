import { rbInspect, rbModName, rbObjClass, rbObjId } from "@blazetrails/ruby-compat/object";
import type { PP as PrettyPrinter } from "@blazetrails/ruby-compat/pp";
import { PP } from "../../namespaces.js";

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

PP.CharacterData = CharacterData;
