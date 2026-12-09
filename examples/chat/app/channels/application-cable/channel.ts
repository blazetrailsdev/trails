import { Base } from "@blazetrails/actioncable/channel/base";
import type { User } from "../../models/user.ts";

export class Channel extends Base {
  declare currentUser: () => User;
}
