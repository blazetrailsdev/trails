import { type Included } from "@blazetrails/activesupport";

/** @internal */
export const Immutable = {
  isMutable(): boolean {
    return false;
  },
};

export type Immutable = Included<typeof Immutable>;
