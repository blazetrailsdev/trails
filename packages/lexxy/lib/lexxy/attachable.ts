import { MissingAttachable } from "@blazetrails/actiontext/attachables/missing-attachable.js";
import { rbCallSuper } from "@blazetrails/ruby-compat";
import { RemoteVideo } from "../action-text/attachables/remote-video.js";

type Node = Parameters<typeof RemoteVideo.fromNode>[0];

export const Attachable = {
  async fromNode(this: object, node: Node): Promise<unknown> {
    const attachable = await rbCallSuper(this, Attachable.fromNode, node);

    if (attachable instanceof MissingAttachable) {
      return RemoteVideo.fromNode(node) ?? attachable;
    } else {
      return attachable;
    }
  },
};
