import { TopLevel } from "@blazetrails/ruby-compat/object";
import { Greeter } from "./greeter.js";
import "./constants.generated.js";

(TopLevel as Record<string, unknown>).FixtureGem = { Greeter };

export { Greeter };
