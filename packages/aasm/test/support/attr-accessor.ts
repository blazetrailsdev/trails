import { rbModAttrReader, rbModAttrWriter } from "@blazetrails/ruby-compat/object";

export function attrAccessor(klass: { readonly prototype: object }, ...names: string[]): void {
  rbModAttrReader(klass.prototype, ...names);
  rbModAttrWriter(klass.prototype, ...names);
}
