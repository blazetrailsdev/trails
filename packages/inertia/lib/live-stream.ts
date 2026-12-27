import {
  isPlainObject,
  presence,
  SecurityUtils,
  toParam,
  Tryable,
} from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { Base64 } from "@blazetrails/ruby-compat/base64";
import { JSON } from "@blazetrails/ruby-compat/json";
import { rbInspect, rtest, TopLevel } from "@blazetrails/ruby-compat/object";
import { OpenSSL } from "@blazetrails/ruby-compat/openssl";
import { rbStrRpartition } from "@blazetrails/ruby-compat/string/sub";
import type { Application } from "@blazetrails/trailties";
import { InertiaRails } from "./namespaces.js";

export const PREFIX = "inertia";
export const EVENT = "refresh";

export function names(live: unknown): string[] {
  let streams: unknown[];
  if (isPlainObject(live)) {
    const keys = Object.keys(live);
    if (!(keys.length === 1 && keys[0] === "streams")) {
      throw new ArgumentError(
        `A \`live:\` hash only takes \`streams:\`, got [${keys.map((key) => `:${key}`).join(", ")}]`,
      );
    }
    if (!(Array.isArray(live.streams) && live.streams.some((stream) => rtest(stream)))) {
      throw new ArgumentError("`streams:` must be a non-empty array");
    }

    streams = live.streams;
  } else {
    streams = [live];
  }

  return streams.map((streamable) => `${PREFIX}:${namePart(streamable)}`);
}

export function option(streamables: unknown[], streams: unknown): unknown {
  if (streamables.some((streamable) => rtest(streamable)) && rtest(streams)) {
    throw new ArgumentError("Pass streams as arguments or as `streams:`, not both");
  }

  return streams == null ? streamables : { streams };
}

export function signed(name: string): string {
  const encoded = Base64.urlsafeEncode64(JSON.dump(name));
  return `${encoded}--${signature(encoded)}`;
}

export function verified(signedName: unknown): string | null {
  if (typeof signedName !== "string") return null;

  const [encoded, , digest] = rbStrRpartition(signedName, "--");
  if (!SecurityUtils.secureCompare(digest, signature(encoded))) return null;

  const name = JSON.parse(Base64.urlsafeDecode64(encoded)) as string;
  return name.startsWith(`${PREFIX}:`) ? name : null;
}

/** @internal */
export function namePart(streamable: unknown): string {
  if (Array.isArray(streamable)) {
    if (streamable.length === 0) {
      throw new ArgumentError("A live stream needs at least one streamable");
    }

    return streamable.map((part) => namePart(part)).join(":");
  } else if (streamable == null) {
    throw new ArgumentError(`Can't name a live stream after ${rbInspect(streamable)}`);
  } else {
    const gidParam = Tryable.try(streamable, "toGidParam");
    return String(rtest(gidParam) ? gidParam : toParam(streamable));
  }
}

/** @internal */
export function signature(value: string): string {
  return OpenSSL.HMAC.hexdigest("SHA256", secret(), value);
}

/** @internal */
export function secret(): string | Uint8Array {
  return (
    presence(InertiaRails.configuration().liveStreamsSecret as string | null) ??
    (TopLevel.Trails!.application as unknown as Application)
      .keyGenerator()
      .generateKey("inertia_rails/live_streams")
  );
}

export const LiveStream = {
  PREFIX,
  EVENT,
  names,
  option,
  signed,
  verified,
  namePart,
  signature,
  secret,
};
