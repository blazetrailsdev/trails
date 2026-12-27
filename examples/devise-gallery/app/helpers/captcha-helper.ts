const digit = () => 1 + Math.floor(Math.random() * 9);

export const CaptchaHelper = {
  /** Keeps the answer in the session, for `ApplicationController#isValidCaptcha`. */
  async captchaSum(this: { session: { set(key: string, value: unknown): unknown } }) {
    const [a, b] = [digit(), digit()];
    await this.session.set("captcha", a + b);
    return `${a} + ${b}`;
  },
};
