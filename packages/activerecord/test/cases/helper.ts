import "../../lib/associations/collection-proxy.js";
import "../../lib/association-relation.js";
import "../../lib/associations/disable-joins-association-scope.js";
import { afterAll, afterEach, expect } from "vitest";
import { Process } from "@blazetrails/ruby-compat/process";
import { Timeout } from "@blazetrails/ruby-compat/timeout";
import { Base } from "../../lib/base.js";
import "./test-case.js";
import { registerSpecType } from "@blazetrails/activesupport/testing/autorun";
import { rootTestCase } from "../support/use-fixtures.js";
import type { AbstractAdapter } from "../../lib/connection-adapters/abstract-adapter.js";
import type { ConnectionPool } from "../../lib/connection-adapters/abstract/connection-pool.js";
import { I18n } from "@blazetrails/activemodel";
import { zone as timeZone, setZone } from "@blazetrails/activesupport";
import { travelBack } from "@blazetrails/activesupport/testing/time-helpers";
import { DelegateCache } from "../../lib/relation/delegation.js";
import { register } from "../../lib/connection-adapters.js";
import { Encryption } from "../../lib/encryption.js";
import { ExtendedDeterministicQueries } from "../../lib/encryption/extended-deterministic-queries.js";
import { ExtendedDeterministicUniquenessValidator } from "../../lib/encryption/extended-deterministic-uniqueness-validator.js";
import {
  setPermanentConnectionCheckout,
  setRaiseOnMissingRequiredFinderOrderColumns,
} from "../../lib/active-record.js";
import {
  setBelongsToRequiredValidatesForeignKey,
  setRaiseOnAssignToAttrReadonly,
} from "../../lib/active-record.js";

register(
  "abstract",
  "ActiveRecord::ConnectionAdapters::AbstractAdapter",
  "active_record/connection_adapters/abstract_adapter",
);
register(
  "fake",
  "FakeActiveRecordAdapter",
  new URL("../../test/support/fake-adapter.js", import.meta.url).href,
);

expect.addEqualityTesters([
  function recordEquals(a: unknown, b: unknown): boolean | undefined {
    if (!(a instanceof Base) || !(b instanceof Base)) return undefined;
    return a.equals(b);
  },
]);

registerSpecType(/(?:)/, rootTestCase());

DelegateCache.delegateBaseMethods = false;

I18n.setEnforceAvailableLocales(false);

Base.automaticallyInvertPluralAssociations = true;

setRaiseOnAssignToAttrReadonly(true);

setBelongsToRequiredValidatesForeignKey(false);

setRaiseOnMissingRequiredFinderOrderColumns(true);

setPermanentConnectionCheckout("disallowed");

export const TEST_PRIMARY_KEY = "test master key";
export const TEST_DETERMINISTIC_KEY = "test deterministic key";
export const TEST_KEY_DERIVATION_SALT = "testing key derivation salt";

Encryption.configure({
  primaryKey: TEST_PRIMARY_KEY,
  deterministicKey: TEST_DETERMINISTIC_KEY,
  keyDerivationSalt: TEST_KEY_DERIVATION_SALT,
});

Encryption.config.extendQueries = true;
ExtendedDeterministicQueries.installSupport();
ExtendedDeterministicUniquenessValidator.installSupport();

const CLEAN_UP_KEPT_OWNERS = ["ActiveRecord::Base", "ARUnit2Model", "Contact", "ContactSti"];

function writingPoolCensus(): Map<string, Map<string, number>> {
  const census = new Map<string, Map<string, number>>();
  for (const pool of Base.connectionHandler.connectionPoolList("writing")) {
    if (pool.dbConfig?.adapter === "fake") continue;
    const name = String(pool.connectionDescriptor?.name);
    if (pool.shard !== Base.defaultShard && CLEAN_UP_KEPT_OWNERS.includes(name)) continue;
    const signature = `${pool.dbConfig?.adapter}:${pool.dbConfig?.database}`;
    let bySignature = census.get(name);
    if (!bySignature) {
      bySignature = new Map<string, number>();
      census.set(name, bySignature);
    }
    bySignature.set(signature, (bySignature.get(signature) ?? 0) + 1);
  }
  return census;
}

const baselineHolder = globalThis as typeof globalThis & {
  __arWritingPoolBaseline?: Map<string, Map<string, number>>;
};

export function captureWritingPoolBaseline(): void {
  baselineHolder.__arWritingPoolBaseline = writingPoolCensus();
}

export function writingPoolsLeakedSinceBaseline(): string[] {
  const leaked: string[] = [];
  for (const [name, bySignature] of writingPoolCensus()) {
    const baseline = baselineHolder.__arWritingPoolBaseline?.get(name);
    for (const [signature, count] of bySignature) {
      const before = baseline?.get(signature) ?? 0;
      if (count <= before) continue;
      leaked.push(
        baseline === undefined
          ? name
          : before === 0
            ? `${name} (${signature})`
            : `${name} (${before} -> ${count})`,
      );
    }
  }
  return leaked;
}

afterEach(() => {
  travelBack();
});

afterAll(() => {
  expect(
    writingPoolsLeakedSinceBaseline(),
    "This file left connection pool(s) in the writing list. Remove them in " +
      "teardown (removeConnection() / connectionHandler.removeConnectionPool(name)): " +
      "the next file to run in this worker pins and verifies every writing pool, " +
      "and fails on yours instead of on this one.",
  ).toEqual([]);
});

export async function inTimeZone(
  zone: string | number | null,
  fn: () => Promise<void> | void,
): Promise<void> {
  const oldZone = timeZone();
  const oldAware = Base.timeZoneAwareAttributes;

  setZone(zone);
  Base.timeZoneAwareAttributes = zone != null;

  try {
    await fn();
  } finally {
    setZone(oldZone);
    Base.timeZoneAwareAttributes = oldAware;
  }
}

export const WaitForTestHelper = {
  async waitFor(
    { message = "condition not met", timeout = 5, interval = 0.01 } = {},
    block: () => unknown,
  ): Promise<void> {
    const deadline = Process.clockGettime(Process.CLOCK_MONOTONIC) + timeout;
    for (;;) {
      const result = await block();
      if (result != null && result !== false) return;
      if (Process.clockGettime(Process.CLOCK_MONOTONIC) > deadline) {
        throw new Timeout.Error(`${message} after ${timeout} seconds`);
      }
      await new Promise((resolve) => setTimeout(resolve, interval * 1000));
    }
  },
};

export async function waitForAsyncQuery(
  connection?: AbstractAdapter,
  { timeout = 5 }: { timeout?: number } = {},
): Promise<void> {
  connection ??= await Base.leaseConnection();
  if (!connection.isAsyncEnabled()) return;

  const executor = (connection.pool as ConnectionPool).asyncExecutor!;
  for (let i = 0; i < timeout * 100; i++) {
    if (!(executor.scheduledTaskCount > executor.completedTaskCount)) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Timeout.Error(`The async executor wasn't drained after ${timeout} seconds`);
}
