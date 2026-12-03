import type { AssociationProxy } from "../../../../../../../activerecord/lib/associations/collection-proxy.js";
import { Base } from "../../../../../../../activerecord/lib/base.js";

export class Widget extends Base {
  declare id: number;
  declare name: string;
  declare parts: AssociationProxy<Widget>;
}
