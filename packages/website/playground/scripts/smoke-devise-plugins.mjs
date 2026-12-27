/**
 * Goes through one flow for each plugin whose page has its own account type, and changes the
 * language. `sent` runs an action that sends mail, and returns the tab the message opens in.
 */
export async function smokeDevisePlugins({ app, visit, flash, sent, signOut }) {
  const startedAt = Date.now();
  const submit = async (scope, fields, view = app) => {
    const form = view.locator(`main form:has(input[name^='${scope}['])`);
    for (const [name, value] of Object.entries(fields)) {
      await form.locator(`input[name='${scope}[${name}]']`).fill(value);
    }
    await form.locator("input[type=submit]").click();
  };
  const follow = async (message, link, text) => {
    await message.frameLocator("iframe").locator("a", { hasText: link }).click();
    await message.locator(".flash", { hasText: text }).waitFor();
  };
  const demo = (name) => app.locator(".demo button", { hasText: name }).click();

  const member = { email: "katherine@example.com" };
  await visit("/members/sign-up");
  const magic = await sent(() => submit("member", member));
  await follow(magic, "Log in to my account", "Signed in successfully");
  await magic.locator(".account", { hasText: member.email }).waitFor();
  await magic.close();
  await signOut(member);
  console.log("a magic link signs in");

  await visit("/language");
  await app.locator(".locales button", { hasText: "Français" }).click();
  await app.locator("[aria-pressed=true][lang=fr]").waitFor();
  await visit("/members/sign-in");
  await app.locator("h2", { hasText: "Connexion" }).waitFor();
  const french = await sent(() => submit("member", member));
  await follow(french, "Me connecter à mon compte", "Connecté(e).");
  await french.locator(".locales button", { hasText: "English" }).click();
  await french.locator("[aria-pressed=true][lang=en]").waitFor();
  await french.close();
  await signOut(member);
  console.log("a page, its notice and its message change to French, and back to English");

  const guest = { password: "orbital-mechanics", passwordConfirmation: "orbital-mechanics" };
  await visit("/teammates/sign-in");
  await submit("teammate", { email: "grace@example.com", password: "nanosecond" });
  await flash("Signed in successfully");
  await visit("/teammates/invitation/new");
  const invitation = await sent(() => submit("teammate", member));
  await signOut({ email: "grace@example.com" });
  await invitation.frameLocator("iframe").locator("a", { hasText: "Accept invitation" }).click();
  await submit("teammate", guest, invitation);
  await invitation.locator(".flash", { hasText: "Your password was set successfully" }).waitFor();
  await invitation.locator(".account", { hasText: member.email }).waitFor();
  await invitation.close();
  await signOut(member);
  console.log("an invitation is accepted from its message");

  const email = "margaret@example.com";
  const leave = async () => {
    await visit("/language");
    await app.locator("h1", { hasText: "Language switcher" }).waitFor();
  };
  const strict = async () => {
    await leave();
    await visit("/strict-account");
    await app.locator(".recorded").waitFor();
  };
  await visit("/admins/sign-in");
  await submit("admin", { email, password: "Apollo-11" });
  await flash("Signed in successfully");
  await strict();
  await demo("Expire my password");
  const password = "Gemini-12";
  const changed = await sent(() =>
    submit("admin", { currentPassword: "Apollo-11", password, passwordConfirmation: password }),
  );
  await changed.close();
  await flash("Your new password is saved");
  console.log("an expired password is replaced");

  await strict();
  await demo("Ask me for a code");
  const code = await app.locator("code.code").textContent();
  await app.locator("main a", { hasText: "Go on to the strict account" }).click();
  await submit("admin", { paranoid_verification_code: code });
  await flash("Verification code accepted");
  await strict();
  console.log("a verification code opens the page it held back");

  await demo("Sign in on another device");
  await app.locator("main a", { hasText: "Back to the strict account" }).click();
  await flash("Your login credentials were used in another browser");
  console.log("a sign-in on another device ends the session");

  const fail = async () => {
    await leave();
    await visit("/admins/sign-in");
    await submit("admin", { email, password: "wrong" });
    await app.locator(".flash.alert").waitFor();
  };
  for (let i = 1; i < 5; i++) await fail();
  await (await sent(fail)).close();
  await visit("/admins/unlock/new");
  const sum = await app.locator("label[for=captcha]").textContent();
  const [a, b] = sum.match(/\d+/g).map(Number);
  await app.locator("#captcha").fill(String(a + b));
  await app.locator("#security_question_answer").fill("Laika");
  const unlock = await sent(() => submit("admin", { email }));
  await follow(unlock, "Unlock my account", "Your account has been unlocked successfully");
  await unlock.close();
  console.log("a security question and a sum send the message that unlocks an account");
  console.log(`the plugins' flows took ${Math.round((Date.now() - startedAt) / 1000)}s`);
}
