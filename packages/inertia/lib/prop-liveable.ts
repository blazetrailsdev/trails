import { Duration } from "@blazetrails/activesupport";
import { ArgumentError } from "@blazetrails/ruby-compat/argument-error";
import { LiveStream } from "./live-stream.js";

export interface LiveListener {
  channel: { name: string; type: "public" };
  events: string[];
}

export interface LiveMetadata {
  listeners: LiveListener[];
  throttle?: number;
}

export interface LiveableState {
  /** @internal */
  _liveStreams?: string[] | null;
  /** @internal */
  _liveThrottle?: number | null;
}

interface PropLiveableHost extends LiveableState {
  isLive: typeof isLive;
}

export function isLive(this: PropLiveableHost): boolean {
  return this._liveStreams != null;
}

export function liveMetadata(this: PropLiveableHost): LiveMetadata {
  const listeners = this._liveStreams!.map((name): LiveListener => ({
    channel: { name: LiveStream.signed(name), type: "public" },
    events: [LiveStream.EVENT],
  }));

  return {
    listeners,
    ...(this._liveThrottle != null ? { throttle: this._liveThrottle } : {}),
  };
}

/** @internal */
export function liveThrottleFrom(this: PropLiveableHost, throttle: unknown): number | null {
  if (throttle == null) return null;
  if (!this.isLive()) throw new ArgumentError("`throttle:` needs `live:`");

  return throttle instanceof Duration ? Math.round(throttle.toF() * 1000) : (throttle as number);
}

export const PropLiveable = { isLive, liveMetadata, liveThrottleFrom };
