const SETUPS = [
  "./build-templates.ts",
  "./isolation/global-setup.ts",
  "../../../solid-cable/test/support/build-templates.ts",
  "../../../solid-queue/test/support/build-templates.ts",
  "../../../solid-cache/test/support/build-templates.ts",
  "../../../actionmailbox/test/support/build-templates.ts",
  "../../../actiontext/test/support/build-templates.ts",
  "../../../stimulus/test/support/build-templates.ts",
  "../../../jbuilder/test/support/build-templates.ts",
  "../../../devise/test/support/build-templates.ts",
  "../../../devise-invitable/test/support/build-templates.ts",
  "../../../devise-security/test/support/build-templates.ts",
  "../../../devise-webauthn/test/support/build-templates.ts",
  "../../../paper-trail/test/support/build-templates.ts",
  "../../../strong-migrations/test/support/build-templates.ts",
  "../../../inertia/test/support/build-templates.ts",
  "../../../kaminari/test/support/build-templates.ts",
  "../../../responders/test/support/build-templates.ts",
  "../../../pundit/test/support/build-templates.ts",
  "../../../flipper/test/support/build-templates.ts",
  "../../../aasm/test/support/build-templates.ts",
];

export default async function setup(): Promise<() => Promise<void>> {
  const teardowns: (() => Promise<void>)[] = [];
  const teardownAll = async () => {
    for (const teardown of teardowns) await teardown();
  };
  try {
    for (const file of SETUPS) {
      const path = decodeURIComponent(new URL(file, import.meta.url).pathname);
      const { default: run } = (await import(path)) as {
        default: () => Promise<(() => Promise<void>) | undefined | void>;
      };
      const teardown = await run();
      if (teardown) teardowns.push(teardown);
    }
  } catch (error) {
    await teardownAll();
    throw error;
  }
  return teardownAll;
}
