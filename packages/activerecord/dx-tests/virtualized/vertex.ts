import { Base } from "@blazetrails/activerecord";

export class Vertex extends Base {}

export class Corner extends Vertex {}

export abstract class GraphRecord extends Base {
  static {
    this.abstractClass = true;
    this.belongsTo("source", { className: "Vertex" });
    this.belongsTo("sink", { className: "Vertex" });
  }
}
