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
  id: string | number | bigint | null | undefined;
  constructor: typeof Message;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    withRichTextContent<__Relation extends { _take?: Message | { _retypes(): Message } | null; model: abstract new (...args: any[]) => Message | (import("@blazetrails/activerecord").Base & { _retypes(): Message }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    withRichTextContentAndEmbeds<__Relation extends { _take?: Message | { _retypes(): Message } | null; model: abstract new (...args: any[]) => Message | (import("@blazetrails/activerecord").Base & { _retypes(): Message }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
