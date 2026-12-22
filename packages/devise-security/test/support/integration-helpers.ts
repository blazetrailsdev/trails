import type { IntegrationTest } from "@blazetrails/actionpack/testing";
import type { User } from "../dummy/app/models/user.js";

type Session = Pick<IntegrationTest, "post">;

interface Host extends IntegrationTest {
  newUserSessionPath(): string;
}

export const IntegrationHelpers = {
  async signIn(
    this: Host,
    user: User,
    session: Session = this.integrationSession as unknown as Session,
  ): Promise<void> {
    await session.post(this.newUserSessionPath(), {
      params: { user: { email: user.email, password: user.password } },
    });
  },

  async failedSignIn(this: Host, user: User, session: Session): Promise<void> {
    await session.post(this.newUserSessionPath(), {
      params: { user: { email: user.email, password: "bad-password" } },
    });
  },
};

export interface IntegrationHelpers {
  signIn(user: User, session?: Session): Promise<void>;
  failedSignIn(user: User, session: Session): Promise<void>;
}
