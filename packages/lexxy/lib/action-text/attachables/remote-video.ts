import { extend } from "@blazetrails/activesupport";
import { Naming } from "@blazetrails/activemodel";

type Node = { get(name: string): string | null | undefined };

interface RemoteVideoAttributes {
  url?: string | null;
  contentType?: string | null;
  width?: string | null;
  height?: string | null;
  filename?: string | null;
}

export class RemoteVideo {
  static fromNode(node: Node): RemoteVideo | null {
    if (node.get("url") != null && RemoteVideo.isContentTypeIsVideo(node.get("content-type"))) {
      return new this(RemoteVideo.attributesFromNode(node));
    }
    return null;
  }

  /** @internal */
  private static isContentTypeIsVideo(contentType: unknown): boolean {
    return /^video(\/.+|$)/m.test(String(contentType ?? ""));
  }

  /** @internal */
  private static attributesFromNode(node: Node): RemoteVideoAttributes {
    return {
      url: node.get("url"),
      contentType: node.get("content-type"),
      width: node.get("width"),
      height: node.get("height"),
      filename: node.get("filename"),
    };
  }

  readonly url: string | null;
  readonly contentType: string | null;
  readonly width: string | null;
  readonly height: string | null;
  readonly filename: string | null;

  constructor(attributes: RemoteVideoAttributes = {}) {
    this.url = attributes.url ?? null;
    this.contentType = attributes.contentType ?? null;
    this.width = attributes.width ?? null;
    this.height = attributes.height ?? null;
    this.filename = attributes.filename ?? null;
  }

  attachablePlainTextRepresentation(caption: string | null): string {
    return `[${caption ?? this.filename ?? "Video"}]`;
  }

  toPartialPath(): string {
    return "action_text/attachables/remote_video";
  }
}

extend(RemoteVideo, Naming);
