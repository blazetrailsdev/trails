import "../../constants.redis-shared-methods.generated.js";
import { Redis, VERSION } from "@blazetrails/redis";
import { rbCmpint } from "@blazetrails/ruby-compat/comparable";
import { Gem } from "@blazetrails/ruby-compat/gem";
import { rbObjIsKindOf } from "@blazetrails/ruby-compat/include";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";

/** @noRailsEquivalent PERMANENT */
export type RedisClient =
  Redis | { with<T>(block: (conn: Redis) => T | Promise<T>): T | Promise<T> };

/** @noRailsEquivalent PERMANENT */
export interface RedisSharedHost {
  /** @internal */
  _client: RedisClient;
  /** @internal */
  _clientHasCorrectWithMethod?: boolean;
}

async function withConnection<T>(
  this: RedisSharedHost,
  block: (conn: Redis) => T | Promise<T>,
): Promise<T> {
  if (isClientHasCorrectWithMethod.call(this)) {
    return await this._client.with(block);
  } else {
    return await block(this._client as Redis);
  }
}

function isClientHasCorrectWithMethod(this: RedisSharedHost): boolean {
  if (this._clientHasCorrectWithMethod !== undefined) return this._clientHasCorrectWithMethod;

  try {
    return (this._clientHasCorrectWithMethod =
      rbObjRespondTo(this._client, "with") &&
      (isClientIsConnectionPool.call(this) || isClientIsRedisThatHasWith.call(this)));
  } catch {
    return (this._clientHasCorrectWithMethod = false);
  }
}

function isClientIsConnectionPool(this: RedisSharedHost): boolean {
  return (
    TopLevel.ConnectionPool !== undefined && rbObjIsKindOf(this._client, TopLevel.ConnectionPool)
  );
}

function isClientIsRedisThatHasWith(this: RedisSharedHost): boolean {
  if (!rbObjIsKindOf(this._client, Redis)) return false;
  const version = new Gem.Version(VERSION);
  const minimum = new Gem.Version("4.7.0");
  return rbCmpint(version.compare(minimum), version, minimum) >= 0;
}

export const RedisShared = {
  /** @internal */
  withConnection,
  /** @internal */
  isClientHasCorrectWithMethod,
  /** @internal */
  isClientIsConnectionPool,
  /** @internal */
  isClientIsRedisThatHasWith,
};
