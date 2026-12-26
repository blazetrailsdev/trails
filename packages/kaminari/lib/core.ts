import { Deprecation } from "@blazetrails/activesupport";
import { Kaminari } from "./namespaces.js";

export function deprecator(): Deprecation {
  return (Kaminari._deprecator ??= new Deprecation("2.0", "kaminari-core"));
}

Object.assign(Kaminari, { deprecator });

import "./config.js";
import "./exceptions.js";
import "./helpers/paginator.js";
import "./helpers/helper-methods.js";
import "./models/page-scope-methods.js";
import "./models/configuration-methods.js";
import "./models/array-extension.js";

export { Core } from "./core/version.js";
