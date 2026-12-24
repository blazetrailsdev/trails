import { expect, it } from "vitest";
import { Base } from "../../../lib/index.js";
import { fixtures } from "../../support/use-fixtures.js";

fixtures({});

const extra = "extra" as never;
const twoHashes = ["accounts", "firm_id", {}, {}] as unknown as [string];

it("an extra positional argument is an ArgumentError on every adapter", async () => {
  const connection = await Base.leaseConnection();
  const given3 = "wrong number of arguments (given 3, expected ";
  const calls: [() => Promise<unknown>, string][] = [
    [() => connection.removeIndex("accounts", "firm_id", extra), `${given3}1..2)`],
    [() => connection.removeIndex(...twoHashes), `${given3}1..2)`],
    [() => connection.addForeignKey("accounts", "companies", extra), `${given3}2)`],
    [() => connection.addCheckConstraint("accounts", "id > 0", extra), `${given3}2)`],
  ];
  for (const [call, message] of calls) {
    await expect(call()).rejects.toThrow(message);
  }
});
