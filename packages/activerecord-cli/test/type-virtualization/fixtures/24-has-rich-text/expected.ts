export class Message extends Base {
  declare content: import("@blazetrails/actiontext/rich-text.js").RichText;
  declare isContent: () => Promise<boolean>;
  declare setContent: (body: unknown) => Promise<void>;
  declare richTextContent: import("@blazetrails/actiontext/rich-text.js").RichText | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/actiontext/rich-text.js").RichText | null, ".withRichTextContent() in the controller, typed Preloaded<Message, 'richTextContent'>">;
  declare static withRichTextContent: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static withRichTextContentAndEmbeds: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isAMessage: void;

  static {
    this.hasRichText("content");
  }
}
export interface Message {
  constructor: typeof Message;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    withRichTextContent<__Record extends __Model, __Model extends Message>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    withRichTextContentAndEmbeds<__Record extends __Model, __Model extends Message>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
