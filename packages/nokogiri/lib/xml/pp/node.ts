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
import { PP } from "../../namespaces.js";

interface NodeHost {
  inspectAttributes(): string[];
  isDataPtr?(): boolean | null;
}

export const Node = {
  COLLECTIONS: ["attributeNodes", "children"],

  inspect(this: object): string {
    const host = this as NodeHost;
    if (rbObjRespondTo(this, "isDataPtr") && (host.isDataPtr!() ?? false) === false) {
      return `#<${rbModName(rbObjClass(this))}:0x${rbObjId(this).toString(16)} (no data)>`;
    }

    let attributes: string[] | string = host.inspectAttributes().filter((x) => {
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
      host.inspectAttributes().length === 1
        ? rbInspect(rbFSend(this, attributes[0]))
        : attributes
            .map((attribute) => `${attribute}=${rbInspect(rbFSend(this, attribute))}`)
            .join(" ");
    return `#<${rbModName(rbObjClass(this))}:0x${rbObjId(this).toString(16)} ${attributes}>`;
  },

  prettyPrint(this: object, pp: PrettyPrinter): void | Promise<void> {
    const host = this as NodeHost;
    const niceName = rbModName(rbObjClass(this))!.split("::").at(-1);
    return pp.group(
      2,
      `#(${niceName}:0x${rbObjId(this).toString(16)} {`,
      "})",
      (): void | Promise<void> => {
        pp.breakable();

        const attrs = host
          .inspectAttributes()
          .flatMap((t): [string, unknown][] =>
            rbObjRespondTo(this, t) ? [[t, rbFSend(this, t)]] : [],
          )
          .filter((x) => {
            if (x[1] != null && x[1] !== false) {
              if (Node.COLLECTIONS.includes(x[0])) {
                return !isEmpty(x[1]);
              } else {
                return true;
              }
            }
            return false;
          });

        const printed =
          host.inspectAttributes().length === 1
            ? pp.pp(attrs[0][1])
            : pp.seplist(attrs, null, (v): void | Promise<void> => {
                if (Node.COLLECTIONS.includes(v[0])) {
                  return pp.group(2, `${v[0]} = [`, "]", (): void | Promise<void> => {
                    pp.breakable();
                    return pp.seplist(v[1] as Iterable<unknown>, null, (item) => pp.pp(item));
                  });
                } else {
                  pp.text(`${v[0]} = `);
                  return pp.pp(v[1]);
                }
              });

        if (printed instanceof Promise) return printed.then(() => pp.breakable());
        pp.breakable();
      },
    );
  },
};

PP.Node = Node;
