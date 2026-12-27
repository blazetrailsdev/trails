import { Autoload } from "@blazetrails/activesupport";
import { ActiveModel, Serializers } from "./namespaces.js";

Object.defineProperty(ActiveModel, "eagerLoadBang", {
  value: async function eagerLoadBang(this: typeof ActiveModel): Promise<void> {
    await Autoload.eagerLoadBang.call(this);
    await Serializers.eagerLoadBang();
  },
  writable: true,
  configurable: true,
});
