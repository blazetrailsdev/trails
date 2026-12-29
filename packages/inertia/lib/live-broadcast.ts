import { isPlainObject } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { rbObjIsProc, TopLevel, rbObjAsString } from "@blazetrails/ruby-compat/object";
import { constGet } from "@blazetrails/ruby-compat/variable";
import { BaseProp } from "./base-prop.js";
import { Current } from "./current.js";
import { LiveStream } from "./live-stream.js";
import { InertiaRails } from "./namespaces.js";
import { PropsResolver } from "./props-resolver.js";

interface BroadcastingServer {
  broadcast(name: string, message: unknown): unknown;
}

export const SOCKET_ID_HEADER = "X-Socket-Id";

export async function broadcast(
  live: unknown,
  {
    props = null,
    toOthers = false,
  }: { props?: Record<string, unknown> | Map<string, unknown> | null; toOthers?: boolean } = {},
): Promise<void> {
  if (!(props == null || props instanceof Map || isPlainObject(props))) {
    throw new ArgumentError("`props:` must be a hash of prop names to values");
  }

  await publish(LiveStream.names(live), {
    props: props && (await pushed(props)),
    socketId: toOthers ? currentSocketId() : null,
  });
}

export async function broadcastLater(
  live: unknown,
  { toOthers = false }: { toOthers?: boolean } = {},
): Promise<unknown> {
  return InertiaRails.LiveBroadcastJob!.performLater(
    LiveStream.names(live),
    toOthers ? currentSocketId() : null,
  );
}

export async function publish(
  names: string[],
  {
    props = null,
    socketId = null,
  }: { props?: Record<string, unknown> | null; socketId?: string | null } = {},
): Promise<void> {
  const message = {
    __inertia: {
      event: LiveStream.EVENT,
      ...(socketId != null ? { socketId } : {}),
      ...(props != null ? { props } : {}),
    },
  };
  const ActionCable = constGet(
    TopLevel,
    "ActionCable",
  ) as typeof import("@blazetrails/actioncable").ActionCable;
  for (const name of names)
    await (ActionCable.server() as BroadcastingServer).broadcast(name, message);
}

/** @internal */
export function currentSocketId(): string | null {
  return (Current.request?.headers.get(SOCKET_ID_HEADER) ?? null) as string | null;
}

/** @internal */
export async function pushed(
  props: Record<string, unknown> | Map<string, unknown>,
): Promise<Record<string, unknown>> {
  const resolved: Record<string, unknown> = {};
  for (const [key, value] of props instanceof Map ? props : Object.entries(props))
    resolved[key] = await resolve(value);
  return InertiaRails.configuration().propTransformer({ props: resolved });
}

/** @internal */
export async function resolve(value: unknown): Promise<unknown> {
  if (value instanceof BaseProp || rbObjIsProc(value)) {
    throw new ArgumentError("Broadcast props take values, not prop types or closures");
  }

  if (PropsResolver.isSerializer(value)) return resolve(await value.toInertia());

  value = await value;
  if (value instanceof Map || isPlainObject(value)) {
    const resolved: Record<string, unknown> = {};
    for (const [key, inner] of value instanceof Map ? value : Object.entries(value)) {
      resolved[rbObjAsString(key)] = await resolve(inner);
    }
    return resolved;
  } else if (Array.isArray(value)) {
    const resolved: unknown[] = [];
    for (const inner of value) resolved.push(await resolve(inner));
    return resolved;
  } else {
    return value;
  }
}

export const LiveBroadcast = {
  SOCKET_ID_HEADER,
  broadcast,
  broadcastLater,
  publish,
  currentSocketId,
  pushed,
  resolve,
};
InertiaRails.LiveBroadcast = LiveBroadcast;
