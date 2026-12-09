import { include, type Extended, type Included } from "@blazetrails/activesupport";
import { ActionController } from "@blazetrails/actionpack";
import type { Controller as GearedPagination } from "@blazetrails/geared-pagination";
import { Broadcasts } from "@blazetrails/turbo/app/channels/turbo/streams/broadcasts.js";
import { StreamName } from "@blazetrails/turbo/app/channels/turbo/streams/stream-name.js";
import { AllowBrowser } from "./concerns/allow-browser.ts";
import {
  Authentication,
  type ClassMethods as AuthenticationClassMethods,
} from "./concerns/authentication.ts";
import { Authorization } from "./concerns/authorization.ts";
import { BlockBannedRequests } from "./concerns/block-banned-requests.ts";
import { SetCurrentRequest } from "./concerns/set-current-request.ts";
import { SetPlatform } from "./concerns/set-platform.ts";
import { TrackedRoomVisit } from "./concerns/tracked-room-visit.ts";
import { VersionHeaders } from "./concerns/version-headers.ts";
import { InlineScriptHashes } from "./concerns/inline-script-hashes.ts";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface ApplicationController
  extends
    Included<typeof Authentication>,
    Included<typeof BlockBannedRequests>,
    Included<typeof SetCurrentRequest>,
    Included<typeof SetPlatform>,
    Included<typeof TrackedRoomVisit>,
    Included<typeof VersionHeaders>,
    Included<typeof InlineScriptHashes>,
    Included<typeof Broadcasts> {
  ensureCanAdminister(): Promise<void>;
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class ApplicationController extends ActionController.Base {
  declare static allowUnauthenticatedAccess: Extended<
    typeof AuthenticationClassMethods
  >["allowUnauthenticatedAccess"];
  declare static allowBotAccess: Extended<typeof AuthenticationClassMethods>["allowBotAccess"];
  declare static requireUnauthenticatedAccess: Extended<
    typeof AuthenticationClassMethods
  >["requireUnauthenticatedAccess"];
  declare setPageAndExtractPortionFrom: (typeof GearedPagination)["setPageAndExtractPortionFrom"];
  declare currentPageFrom: (typeof GearedPagination)["currentPageFrom"];
  declare isGearedPage: (typeof GearedPagination)["isGearedPage"];
  declare currentPageParam: (typeof GearedPagination)["currentPageParam"];

  static {
    include(this, AllowBrowser);
    include(this, Authentication);
    include(this, Authorization);
    include(this, BlockBannedRequests);
    include(this, SetCurrentRequest);
    include(this, SetPlatform);
    include(this, TrackedRoomVisit);
    include(this, VersionHeaders);
    include(this, InlineScriptHashes);
    include(this, Broadcasts);
    include(this, StreamName);
  }
}
