import { Fiber } from "@blazetrails/ruby-compat/fiber";
import { rbObjIvarGet, rbObjIvarSet } from "@blazetrails/ruby-compat/object";
import type { Transition } from "./transition.js";

export class Owner {
  private _active = true;

  isActive(): boolean {
    return this._active;
  }

  retire(): void {
    this._active = false;
  }
}

type Claims = Map<string, Owner>;

export class TransitionClaim {
  static readonly Owner = Owner;

  static readonly CLAIMS_VARIABLE = "@_state_machine_transition_claims";
  static readonly OWNER_KEY = "state_machines_transition_owner";

  private _claims: Claims;
  private _attribute: string;
  private _owner: Owner;
  private _previousOwner: Owner | null;
  private _held: boolean;

  static claim(
    transitions: readonly Transition[],
    block: ((transition: Transition) => void) | null = null,
  ): TransitionClaim[] | null {
    const claimable = transitions.filter((transition) => transition.machine.claimsTransitions());
    const granted: TransitionClaim[] = [];
    let admitted = false;

    try {
      admitted = claimable
        .sort((a, b) => (a.attribute < b.attribute ? -1 : a.attribute > b.attribute ? 1 : 0))
        .every((transition) => {
          if (this.hold(transition, granted) !== null && this.isAtSource(transition)) return true;

          block?.(transition);
          return false;
        });
      return admitted ? granted : null;
    } finally {
      if (!admitted) this.release(granted);
    }
  }

  static release(claims: readonly TransitionClaim[]): void {
    for (const claim of [...claims].reverse()) claim.release();
  }

  /** @internal */
  private static hold(transition: Transition, granted: TransitionClaim[]): TransitionClaim | null {
    const previousOwner = Fiber.get<Owner>(this.OWNER_KEY);
    const owner = previousOwner?.isActive() ? previousOwner : new Owner();
    const { object, attribute } = transition;

    const claims = this.claimsFor(object);
    const holder = claims.get(attribute);
    if (holder !== undefined && holder.isActive() && holder !== owner) return null;

    const claim = new this(claims, attribute, owner, previousOwner, holder !== owner);
    granted.push(claim);
    claims.set(attribute, owner);
    Fiber.set(this.OWNER_KEY, owner);
    return claim;
  }

  /** @internal */
  private static isAtSource(transition: Transition): boolean {
    return transition.machine.states.matchBang(transition.object).name === transition.fromName;
  }

  /** @internal */
  private static claimsFor(object: object): Claims {
    return (rbObjIvarGet(object, this.CLAIMS_VARIABLE) ??
      rbObjIvarSet(object, this.CLAIMS_VARIABLE, new Map())) as Claims;
  }

  constructor(
    claims: Claims,
    attribute: string,
    owner: Owner,
    previousOwner: Owner | null,
    held: boolean,
  ) {
    this._claims = claims;
    this._attribute = attribute;
    this._owner = owner;
    this._previousOwner = previousOwner;
    this._held = held;
  }

  release(): void {
    Fiber.set(TransitionClaim.OWNER_KEY, this._previousOwner);

    if (this._owner !== this._previousOwner) this._owner.retire();
    if (this._held) this._claims.delete(this._attribute);
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([
  [() => TransitionClaim, null, "StateMachines::TransitionClaim"],
  [() => Owner, null, "StateMachines::TransitionClaim::Owner"],
]);
