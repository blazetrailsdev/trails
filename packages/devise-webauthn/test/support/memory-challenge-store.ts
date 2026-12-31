import type { ChallengePurpose, ChallengeStore } from "../../lib/webauthn.js";

export class MemoryChallengeStore implements ChallengeStore {
  static readonly challenges = new Map<ChallengePurpose, string>();

  static reset(): void {
    this.challenges.clear();
  }

  constructor(_request: object) {}

  write(purpose: ChallengePurpose, challenge: string): void {
    MemoryChallengeStore.challenges.set(purpose, challenge);
  }

  isPending(purpose: ChallengePurpose): boolean {
    return MemoryChallengeStore.challenges.has(purpose);
  }

  consume(purpose: ChallengePurpose): string | null {
    const challenge = MemoryChallengeStore.challenges.get(purpose) ?? null;
    MemoryChallengeStore.challenges.delete(purpose);
    return challenge;
  }
}
