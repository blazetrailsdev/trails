import { rbCallSuper } from "@blazetrails/ruby-compat/include";
import { vite } from "../server.js";
import type { ScreenshotHelperHost } from "./screenshot-helper.js";

export interface SetupAndTeardownHost extends ScreenshotHelperHost {
  /**
   * @internal
   * @noRailsEquivalent PERMANENT
   */
  _context?: { close(): Promise<void> };
  takeFailedScreenshot(): Promise<void>;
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
    await this._context?.close();
    await Promise.allSettled(vite.pendingRequests);
  } finally {
    this._context = undefined;
    this._page = undefined;
    await rbCallSuper(this, afterTeardown);
  }
}

export const SetupAndTeardown = { beforeTeardown, afterTeardown };
