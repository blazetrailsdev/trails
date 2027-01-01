import { FakeClient } from "@blazetrails/webauthn/fake-client.js";

const PACKAGES = /\/packages\/(devise-webauthn|webauthn|cbor|(tpm|android)-key-attestation)\//;
const CODE =
  /\b(Devise::Webauthn|WebAuthn::|COSE::|CBOR::|TPM::|AndroidKeyAttestation|(tpm|android)-key-attestation\/dist)/;
const CHECK_MS = 500;
const ROUTES = [
  ["GET", "/passkeys/new"],
  ["POST", "/passkey_authentication_options"],
  ["POST", "/passkey_registration_options"],
  ["GET", "/two_factor_authentication/new"],
  ["GET", "/second_factor_webauthn_credentials/new"],
  ["POST", "/security_key_authentication_options"],
  ["POST", "/security_key_registration_options"],
];

async function webauthnIn(urls, dist) {
  for (const url of urls) {
    if (!dist) {
      if (PACKAGES.test(url)) return url;
      continue;
    }
    if (!/\/assets\/[^?]+\.js$/.test(url) || url.includes("/preview/")) continue;
    const response = await fetch(url);
    if (!response.ok || !/javascript/.test(response.headers.get("content-type")))
      throw new Error(`${url} is not a script: ${response.status}`);
    if (CODE.test(await response.text())) return url;
  }
  return null;
}

/** Throws if one of `urls`, which `app` requested, holds a WebAuthn package. */
export async function requestsNoWebauthn(app, urls, dist) {
  const found = await webauthnIn(urls, dist);
  if (found) throw new Error(`${app} requested a WebAuthn package: ${found}`);
  console.log(`${app} requested no WebAuthn package`);
}

/**
 * Verifies a credential and a sign-in with it in the tab, for each algorithm, and checks that the
 * gem's script runs in the preview and in a new tab. In Chromium, a virtual authenticator then
 * answers `navigator.credentials` in both.
 */
export async function smokeDeviseWebauthn({
  context,
  page,
  app,
  engine,
  dist,
  requestedUrls,
  evaluate,
  imported,
  visit,
  flash,
}) {
  const loaded = [...requestedUrls].filter((url) => !/\/editor-|declarations/.test(url));
  const found = await webauthnIn(loaded, dist);
  if (!found) throw new Error("no WebAuthn package was found in what the gallery requested");
  console.log(`the gallery requested a WebAuthn package: ${found.split("/").pop()}`);

  const origin = new URL(page.url()).origin;
  const verify = (created, got, challenge, algorithm = "ES256") =>
    evaluate(
      `(async () => {
        const { RelyingParty } = ${imported("webauthn")};
        const party = new RelyingParty({
          allowedOrigins: [${JSON.stringify(origin)}], name: "Smoke", algorithms: ["${algorithm}"],
        });
        const challenge = ${JSON.stringify(challenge)};
        const created = party.verifyRegistration(${JSON.stringify(created)}, challenge);
        const stored = { publicKey: created.publicKey(), signCount: 0 };
        const signIn = async (response) => {
          const started = performance.now();
          await party.verifyAuthentication(response, challenge, undefined, () => stored);
          return performance.now() - started;
        };
        const got = ${JSON.stringify(got)};
        const times = [];
        for (let i = 0; i < 5; i++) times.push(await signIn(got));
        const forged = { ...got, response: { ...got.response, signature: got.other } };
        const refused = await signIn(forged).then(() => "accepted", (e) => e.constructor.name);
        return { ms: times.sort((a, b) => a - b)[2], refused };
      })()`,
    );
  const challenge = "c21va2UtdGVzdC1jaGFsbGVuZ2U";

  for (const algorithm of ["ES256", "RS256", "EdDSA"]) {
    const device = new FakeClient(origin);
    const created = device.create({ challenge, credentialAlgorithm: algorithm });
    const got = device.get({ challenge });
    got.other = device.get({ challenge }).response.signature;
    const { ms, refused } = await verify(created, got, challenge, algorithm);
    if (refused !== "SignatureVerificationError")
      throw new Error(`the tab's answer to a wrong ${algorithm} signature was ${refused}`);
    if (ms > CHECK_MS) throw new Error(`an ${algorithm} sign-in took ${ms}ms, over ${CHECK_MS}`);
    console.log(`the tab verifies an ${algorithm} sign-in in ${ms.toFixed(1)}ms`);
  }

  const drawn = await evaluate(
    `(async () => {
      const { Trails } = ${imported("trailties")};
      const { Devise } = ${imported("devise")};
      const { constSet } = ${imported("ruby-compat/include")};
      const { constGet } = ${imported("ruby-compat/variable")};
      const { TopLevel } = ${imported("ruby-compat/object")};
      constSet(TopLevel, "SmokeAccount", class SmokeAccount {
        static devise() {}
        static get deviseModules() {
          return ["passkeyAuthenticatable", "webauthnTwoFactorAuthenticatable"];
        }
      });
      const routes = new (Trails.application.routes().constructor)();
      routes.draw(function () { this.deviseFor("smoke_accounts"); });
      const drawn = [];
      for (const [verb, path] of ${JSON.stringify(ROUTES)}) {
        const { controller, action } = routes.recognizePath("/smoke_accounts" + path, { method: verb });
        const name = controller.split("/")[1].replace(/(^|[_-])(.)/g, (_, _sep, c) => c.toUpperCase());
        const found = await constGet(await constGet(TopLevel, "Devise"), name + "Controller");
        if (action in found.prototype) drawn.push(path);
      }
      delete Devise.mappings.smoke_account;
      return drawn;
    })()`,
  );
  const undrawn = ROUTES.filter(([, path]) => !drawn.includes(path));
  if (undrawn.length) throw new Error(`the gem does not answer ${undrawn.join(", ")}`);
  console.log("devise-webauthn's routes are drawn, and each leads to a controller that autoloads");

  const ceremony = async (view, where) => {
    const body = view.locator("body");
    const scripts = await body.evaluate(async () => {
      await globalThis.customElements.whenDefined("webauthn-create");
      return [...document.querySelectorAll("script[type=module]")].map(({ src }) => src);
    });
    if (!scripts.some((src) => /\/preview\/[^/]+\/vite-playground\/assets\//.test(src)))
      throw new Error(`${where} loaded webauthn.js from none of ${scripts.join(", ")}`);
    if (engine !== "chromium") return;
    const [created, got] = await body.evaluate(async (_, challenge) => {
      const { PublicKeyCredential, navigator } = globalThis;
      const creation = PublicKeyCredential.parseCreationOptionsFromJSON({
        challenge,
        rp: { name: "Smoke" },
        user: { id: "c21va2U", name: "smoke", displayName: "Smoke" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      });
      const created = (await navigator.credentials.create({ publicKey: creation })).toJSON();
      const request = PublicKeyCredential.parseRequestOptionsFromJSON({
        challenge,
        allowCredentials: [{ type: "public-key", id: created.id }],
      });
      const get = async () => (await navigator.credentials.get({ publicKey: request })).toJSON();
      const got = await get();
      return [created, { ...got, other: (await get()).response.signature }];
    }, challenge);
    const { refused } = await verify(created, got, challenge);
    if (refused !== "SignatureVerificationError")
      throw new Error(`a wrong signature from ${where} was ${refused}`);
  };
  const authenticator = async (target) => {
    if (engine !== "chromium") return null;
    const cdp = await context.newCDPSession(target);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
      },
    });
    return (method, params = {}) => cdp.send(`WebAuthn.${method}`, { authenticatorId, ...params });
  };
  const device = await authenticator(page);
  await ceremony(app, "the preview");
  const [popout] = await Promise.all([
    context.waitForEvent("page"),
    page.locator("#popout").click(),
  ]);
  await popout.locator("h1").first().waitFor();
  await authenticator(popout);
  await ceremony(popout, "a new tab");
  await popout.close();
  console.log(
    engine === "chromium"
      ? "webauthn.js and navigator.credentials work in the preview and in a new tab"
      : "webauthn.js runs in the preview and in a new tab",
  );

  await smokePasskeys({ page, app, device, visit, flash });
}

async function smokePasskeys({ page, app, device, visit, flash }) {
  const email = "ada@example.com";
  const open = async (path, selector) => {
    await visit(path);
    await app.locator(selector).first().waitFor();
  };
  await open("/passkeys", "h1:text-is('Passkeys')");
  await app.locator("section a", { hasText: "Sign up" }).click();
  const form = app.locator("form#new_passkey_user");
  for (const [name, value] of Object.entries({
    email,
    password: "analytical",
    passwordConfirmation: "analytical",
  })) {
    await form.locator(`input[name='passkey_user[${name}]']`).fill(value);
  }
  await form.locator("input[type=submit]").click();
  await app.locator(".status", { hasText: "no passkey yet" }).waitFor();
  await page.waitForFunction(
    () => document.title === "Passkeys · Devise gallery · trails playground",
  );
  console.log("the tab shows the gallery page's title");
  await app.locator("a", { hasText: "Add a passkey" }).click();
  const add = app.locator("webauthn-create input[type=submit]");
  const prompt = app.locator("[data-passkey-prompt]");
  await add.waitFor();
  const signOut = async () => {
    await app.locator(".account", { hasText: "passkey_user" }).locator("button").click();
    await flash("Signed out successfully");
  };

  if (!device) {
    const supported = await app.locator("body").evaluate(async () => {
      await globalThis.customElements.whenDefined("webauthn-create");
      const { navigator, PublicKeyCredential } = globalThis;
      return !!(navigator.credentials && PublicKeyCredential?.parseCreationOptionsFromJSON);
    });
    if (!supported)
      await prompt.filter({ hasText: "does not support passkeys or security keys" }).waitFor();
    if ((await add.isEnabled()) !== supported)
      throw new Error(`the button to add a passkey is wrong for supported = ${supported}`);
    await signOut();
    console.log(`the passkeys page opens, and its script finds passkeys supported: ${supported}`);
    return;
  }

  const cancelled = async (button) => {
    await device("setUserVerified", { isUserVerified: false });
    await button.click();
    await prompt.filter({ hasText: "prompt was cancelled" }).waitFor();
    await device("setUserVerified", { isUserVerified: true });
  };
  await app.locator("input[name=name]").fill("Smoke laptop");
  await cancelled(add);
  await add.click();
  await flash("Passkey created successfully.");
  await app.locator(".passkeys span", { hasText: "Smoke laptop" }).waitFor();

  const signIn = app.locator("webauthn-get input[type=submit]");
  const openSignIn = async () => {
    await open("/passkey-users/sign-in", "webauthn-get");
    await app.locator("body").evaluate(async () => {
      await globalThis.customElements.whenDefined("webauthn-get");
    });
  };
  await signOut();
  await openSignIn();
  await cancelled(signIn);
  await signIn.click();
  await flash("Signed in successfully");
  await app.locator(".account", { hasText: `passkey_user: ${email}` }).waitFor();

  await app.locator(".passkeys button", { hasText: "Remove" }).click();
  await flash("Passkey deleted successfully.");
  await signOut();
  await openSignIn();
  await signIn.click();
  await flash("Your passkey doesn't exist or is not valid.");

  const signInWithPassword = async () => {
    await open("/passkeys", "h1:text-is('Passkeys')");
    await open("/passkey-users/sign-in", "form#new_passkey_user");
    await form.locator("input[name='passkey_user[email]']").fill(email);
    await form.locator("input[name='passkey_user[password]']").fill("analytical");
    await form.locator("input[type=submit]").click();
  };
  await signInWithPassword();
  await flash("Signed in successfully");
  await app.locator("a", { hasText: "Add a security key" }).click();
  await add.waitFor();
  await app.locator("input[name=name]").fill("Smoke key");
  await add.click();
  await flash("Security Key created successfully.");
  await app.locator(".security-keys span", { hasText: "Smoke key" }).waitFor();
  await signOut();
  await signInWithPassword();
  await flash("Two-factor authentication is required to sign in.");
  await signIn.waitFor();
  if (await app.locator(".account", { hasText: "passkey_user" }).count())
    throw new Error("the password alone signed in an account with a security key");
  await signIn.click();
  await flash("Signed in successfully");
  await app.locator(".account", { hasText: `passkey_user: ${email}` }).waitFor();
  await signOut();
  console.log(
    "a passkey is added, signs in alone, and is refused once removed; cancelling is safe. " +
      "A security key is asked for after the password",
  );
}
