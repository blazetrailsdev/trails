import { Time } from "@blazetrails/date";

/** What a provider said about who signed in there. */
export interface Login {
  provider: string;
  uid: string;
  /** Empty when the provider sent none. */
  email: string;
  /** Whether the provider says that it checked the email. */
  isEmailVerified: boolean;
}

interface Session {
  get(key: string): unknown;
  set(key: string, value: unknown): unknown;
  delete(key: string): unknown;
}

const KEY = "devise.pending_login";
const MAX_AGE = 10 * 60;

/**
 * A login that waits in the session for an answer: a password to link it, or an email for a new account.
 * It belongs to whoever was signed in when it came, and Devise removes it at the next sign-in, as it
 * does every key that starts with `devise.`.
 */
export const PendingLogin = {
  async save(session: Session, login: Login, everythingId: number | null): Promise<void> {
    await session.set(KEY, { ...login, everythingId, at: Time.now().toI() });
  },

  async find(session: Session, everythingId: number | null): Promise<Login | null> {
    const pending = (await session.get(KEY)) as
      (Login & { everythingId: number | null; at: number }) | null | undefined;
    if (pending == null || pending.everythingId !== everythingId) return null;
    if (Time.now().toI() - pending.at > MAX_AGE) return null;
    const { provider, uid, email, isEmailVerified } = pending;
    return { provider, uid, email, isEmailVerified };
  },

  async clear(session: Session): Promise<void> {
    await session.delete(KEY);
  },
};
