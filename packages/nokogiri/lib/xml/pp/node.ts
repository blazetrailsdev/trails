import { constSet } from "@blazetrails/ruby-compat/include";
import { NoMethodError } from "@blazetrails/ruby-compat/no-method-error";
import {
  rbFSend,
  rbInspect,
  rbModName,
  rbObjClass,
  rbObjId,
  rbObjRespondTo,
} from "@blazetrails/ruby-compat/object";
import type { PP as PrettyPrinter } from "@blazetrails/ruby-compat/pp";
import { isEmpty } from "@blazetrails/ruby-compat/ruby-empty";
import { XML } from "../../namespaces.js";

interface NodeHost {
  isDataPtr?(): boolean;
}

const COLLECTIONS = ["attributeNodes", "children"];

export const Node = {
  inspect(this: NodeHost): string {
    if (rbObjRespondTo(this, "isDataPtr") && !this.isDataPtr!()) {
      return `#<${rbModName(rbObjClass(this))}:0x${rbObjId(this).toString(16)} (no data)>`;
    }

    const inspectAttributes = rbFSend(this, "inspectAttributes") as string[];
    let attributes: string | string[] = inspectAttributes.filter((x) => {
      try {
        const attribute = rbFSend(this, x);
        return !(
          attribute == null ||
          attribute === false ||
          (rbObjRespondTo(attribute, "isEmpty") && isEmpty(attribute))
        );
      } catch (e) {
        if (e instanceof NoMethodError) return false;
        throw e;
      }
    });
    attributes =
      inspectAttributes.length === 1
        ? rbInspect(rbFSend(this, attributes[0]))
        : attributes
            .map((attribute) => `${attribute}=${rbInspect(rbFSend(this, attribute))}`)
            .join(" ");
    return `#<${rbModName(rbObjClass(this))}:0x${rbObjId(this).toString(16)} ${attributes}>`;
  },

  prettyPrint(this: NodeHost, pp: PrettyPrinter): void | Promise<void> {
    const niceName = rbModName(rbObjClass(this))!.split("::").at(-1);
    return pp.group(2, `#(${niceName}:0x${rbObjId(this).toString(16)} {`, "})", async () => {
      pp.breakable();

      const inspectAttributes = rbFSend(this, "inspectAttributes") as string[];
      const attrs = inspectAttributes
        .flatMap((t): [string, unknown][] =>
          rbObjRespondTo(this, t) ? [[t, rbFSend(this, t)]] : [],
        )
        .filter((x) => {
          if (x[1] != null && x[1] !== false) {
            if (COLLECTIONS.includes(x[0])) {
              return !isEmpty(x[1]);
            } else {
              return true;
            }
          }
          return false;
        });

      if (inspectAttributes.length === 1) {
        await pp.pp(attrs[0][1]);
      } else {
        await pp.seplist(attrs, null, (v) => {
          if (COLLECTIONS.includes(v[0])) {
            return pp.group(2, `${v[0]} = [`, "]", () => {
              pp.breakable();
              return pp.seplist(v[1] as Iterable<unknown>, null, (item) => pp.pp(item));
            });
          } else {
            pp.text(`${v[0]} = `);
            return pp.pp(v[1]);
          }
        });
      }

      pp.breakable();
    });
  },
};

Object.defineProperty(Node, "COLLECTIONS", { value: COLLECTIONS });

export const PP: { name: string; Node: typeof Node; CharacterData?: object } = {
  name: "Nokogiri::XML::PP",
  Node,
};

constSet(XML, "PP", PP);
