import { load as failWithUser } from "./strategies/fail-with-user.js";
import { load as failz } from "./strategies/failz.js";
import { load as invalid } from "./strategies/invalid.js";
import { load as pass } from "./strategies/pass.js";
import { load as passWithMessage } from "./strategies/pass-with-message.js";
import { load as password } from "./strategies/password.js";
import { load as single } from "./strategies/single.js";

export function loadStrategies(): void {
  for (const f of [failWithUser, failz, invalid, pass, passWithMessage, password, single]) f();
}
