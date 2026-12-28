import { Files } from "@blazetrails/rack";
import { rbObjRespondTo, TopLevel } from "@blazetrails/ruby-compat/object";
import type { Pathname } from "@blazetrails/ruby-compat/pathname";
import type { App } from "../app.js";
import { BuildError } from "../errors.js";

type Headers = Record<string, string>;

export class File {
  private readonly app: Pick<App, "distPath" | "checkForErrorsBang">;

  constructor(app: Pick<App, "distPath" | "checkForErrorsBang">) {
    this.app = app;
  }

  isMountable(): boolean {
    return true;
  }

  toRack(): Files {
    return new Files(this.app.distPath().toString(), this.rackHeaders());
  }

  async indexHtml(): Promise<string> {
    if (this.indexFile().isExist()) {
      return this.indexFile().read();
    } else {
      return this.checkForErrorAndRaiseBang();
    }
  }

  /** @internal */
  private rackHeaders(): Headers {
    const config = TopLevel.Trails!.configuration as unknown as {
      publicFileServer: { headers?: Headers | null } | null;
      staticCacheControl: string;
    };

    if (
      rbObjRespondTo(config, "publicFileServer") &&
      config.publicFileServer &&
      config.publicFileServer.headers
    ) {
      return config.publicFileServer.headers;
    } else if (rbObjRespondTo(config, "staticCacheControl")) {
      return {
        "Cache-Control": config.staticCacheControl,
      };
    } else {
      return {};
    }
  }

  /** @internal */
  private async checkForErrorAndRaiseBang(): Promise<never> {
    await this.app.checkForErrorsBang();

    throw new BuildError("          EmberCLI failed to generate an `index.html` file.\n");
  }

  /** @internal */
  private indexFile(): Pathname {
    return this.app.distPath().join("index.html");
  }
}

import { defineConstants } from "@blazetrails/ruby-compat/classpath";
defineConstants([[() => File, null, "EmberCli::Deploy::File"]]);
