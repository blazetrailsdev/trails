import type { Account } from "../../internal/app/models/account.js";
import { randomChallenge, type RequestTest } from "../../support/request-test.js";

export function authenticateNextRequestAs(t: RequestTest, account: Account): void {
  t.signIn(account, { scope: "account" });
}

export { randomChallenge };
