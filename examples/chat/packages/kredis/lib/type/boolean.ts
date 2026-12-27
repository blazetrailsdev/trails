import { BooleanType } from "@blazetrails/activemodel";

export class Boolean extends BooleanType {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  override serialize(value: unknown): any {
    return super.serialize(value) === true ? 1 : 0;
  }
}
