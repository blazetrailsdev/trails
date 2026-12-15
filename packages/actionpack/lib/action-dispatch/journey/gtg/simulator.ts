export type GtgState = ReadonlyArray<number | null>;

export interface TransitionTableLike {
  move(
    state: GtgState,
    string: string,
    token: string,
    startIndex: number,
    tokenMatchesDefault: boolean,
  ): GtgState;
  memo(state: number): readonly unknown[];
  isAccepting(state: number): boolean;
}

export class MatchData {
  readonly memos: readonly unknown[];

  constructor(memos: readonly unknown[]) {
    this.memos = memos;
  }
}

export class Simulator {
  static readonly STATIC_TOKENS: readonly (string | undefined)[] = (() => {
    const tokens: (string | undefined)[] = new Array(64);
    tokens[".".charCodeAt(0)] = ".";
    tokens["/".charCodeAt(0)] = "/";
    tokens["?".charCodeAt(0)] = "?";
    return Object.freeze(tokens);
  })();

  static readonly INITIAL_STATE: GtgState = Object.freeze([0, null]);

  readonly tt: TransitionTableLike;

  constructor(transitionTable: TransitionTableLike) {
    this.tt = transitionTable;
  }

  memos(string: string, onNoMatch: () => readonly unknown[]): readonly unknown[] {
    const STATIC_TOKENS = Simulator.STATIC_TOKENS;
    let state: GtgState = Simulator.INITIAL_STATE;

    let pos = 0;
    const eos = string.length;

    while (pos < eos) {
      const startIndex = pos;
      pos += 1;

      let token = STATIC_TOKENS[string.charCodeAt(startIndex)];
      if (token != null) {
        state = this.tt.move(state, string, token, startIndex, false);
      } else {
        while (pos < eos && STATIC_TOKENS[string.charCodeAt(pos)] == null) {
          pos += 1;
        }

        token = string.slice(startIndex, pos);
        state = this.tt.move(state, string, token, startIndex, true);
      }
    }

    const acceptanceStates: unknown[] = [];
    const statesCount = state.length;
    let i = 0;
    while (i < statesCount) {
      if (state[i + 1] == null) {
        const s = state[i]!;
        if (this.tt.isAccepting(s)) {
          acceptanceStates.push(...this.tt.memo(s));
        }
      }
      i += 2;
    }

    return acceptanceStates.length === 0 ? onNoMatch() : acceptanceStates;
  }
}
