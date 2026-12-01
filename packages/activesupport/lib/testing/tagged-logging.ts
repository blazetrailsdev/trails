import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { TopLevel } from "../namespaces.js";

type TaggedLogger = {
  warn(msg: unknown): void;
  debug(msg: unknown): void;
  info?(msg: unknown): unknown;
  isInfo?(): boolean;
};

let taggedLoggerValue: TaggedLogger | null = null;

export function setTaggedLogger(logger: TaggedLogger | null): void {
  taggedLoggerValue = logger;
}

export function beforeSetup(this: object): unknown {
  const logger = taggedLogger();
  if (logger && logger.isInfo?.()) {
    const heading = _testCaseIdentity(": ");
    const divider = "-".repeat(heading.length);
    logger.info?.(divider);
    logger.info?.(heading);
    logger.info?.(divider);
  }
  return rbCallSuper(this, beforeSetup);
}

export const TaggedLogging = { beforeSetup };

/** @internal */
export function taggedLogger(): TaggedLogger | null {
  return (taggedLoggerValue ??= TopLevel.Trails?.logger ?? null);
}

/**
 * @internal
 * @noRailsEquivalent PERMANENT
 */
export function _testCaseIdentity(separator = " - "): string {
  const currentTestName =
    (globalThis as { expect?: { getState?(): { currentTestName?: string } } }).expect?.getState?.()
      ?.currentTestName ?? "";
  const sep = currentTestName.lastIndexOf(" > ");
  if (sep === -1) return currentTestName;
  return `${currentTestName.slice(0, sep)}${separator}${currentTestName.slice(sep + 3)}`;
}
