import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { rbInspect } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import { vite } from "../server.js";
import type { ScreenshotHelperHost } from "./screenshot-helper.js";

export interface SetupAndTeardownHost extends ScreenshotHelperHost {
  takeFailedScreenshot(): Promise<void>;
}

async function resetSessionsBang(): Promise<void> {
  const closed = await Promise.allSettled([...vite.contexts].map((context) => context.close()));
  vite.contexts.clear();
  const expiresAt = performance.now() + 60_000;
  while (vite.pendingRequests.size > 0) {
    if (performance.now() > expiresAt) {
      const uris = [...vite.pendingRequests].map(({ url }) => url);
      throw new RuntimeError(`Requests did not finish in 60 seconds: ${rbInspect(uris)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  for (const result of closed) if (result.status === "rejected") throw result.reason;
}

/** @internal */
export async function beforeTeardown(this: SetupAndTeardownHost): Promise<void> {
  try {
    await this.takeFailedScreenshot();
  } finally {
    await rbCallSuper(this, beforeTeardown);
  }
}

/** @internal */
export async function afterTeardown(this: SetupAndTeardownHost): Promise<void> {
  try {
    await resetSessionsBang();
  } finally {
    await rbCallSuper(this, afterTeardown);
  }
}

export const SetupAndTeardown = { beforeTeardown, afterTeardown };
