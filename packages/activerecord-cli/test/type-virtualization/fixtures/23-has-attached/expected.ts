export class User extends Base {
  declare static hasOneAttached: typeof import("@blazetrails/activestorage").Model.ClassMethods.hasOneAttached;
  declare avatar: import("@blazetrails/activestorage").One;
  declare setAvatar: (attachable: unknown) => Promise<void>;
  declare avatarAttachment: import("@blazetrails/activestorage").Attachment | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Attachment | null, ".withAttachedAvatar() in the controller, typed Preloaded<User, 'avatarAttachment'>">;
  declare avatarBlob: import("@blazetrails/activestorage").Blob | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Blob | null, ".includes('avatarBlob') in the controller, typed Preloaded<User, 'avatarBlob'>">;
  declare static withAttachedAvatar: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare coverPhoto: import("@blazetrails/activestorage").One;
  declare setCoverPhoto: (attachable: unknown) => Promise<void>;
  declare coverPhotoAttachment: import("@blazetrails/activestorage").Attachment | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Attachment | null, ".withAttachedCoverPhoto() in the controller, typed Preloaded<User, 'coverPhotoAttachment'>">;
  declare coverPhotoBlob: import("@blazetrails/activestorage").Blob | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Blob | null, ".includes('coverPhotoBlob') in the controller, typed Preloaded<User, 'coverPhotoBlob'>">;
  declare static withAttachedCoverPhoto: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare static hasManyAttached: typeof import("@blazetrails/activestorage").Model.ClassMethods.hasManyAttached;
  declare highlights: import("@blazetrails/activestorage").Many;
  declare setHighlights: (attachable: unknown) => Promise<void>;
  declare highlightsAttachments: import("@blazetrails/activerecord").AssociationProxy<import("@blazetrails/activestorage").Attachment>;
  declare highlightsBlobs: import("@blazetrails/activerecord").AssociationProxy<import("@blazetrails/activestorage").Blob>;
  declare static withAttachedHighlights: { <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]>; <__Class extends { prototype: import("@blazetrails/activerecord").Base }>(this: __Class): import("@blazetrails/activerecord").Relation<__Class["prototype"]> };
  declare protected _isAUser: void;

  static {
    this.hasOneAttached("avatar");
    this.hasOneAttached("coverPhoto");
    this.hasManyAttached("highlights");
  }
}
export interface User {
  id: string | number | bigint | null | undefined;
  constructor: typeof User;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    withAttachedAvatar<__Relation extends { _take?: User | { _retypes(): User } | null; model: abstract new (...args: any[]) => User | (import("@blazetrails/activerecord").Base & { _retypes(): User }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    withAttachedCoverPhoto<__Relation extends { _take?: User | { _retypes(): User } | null; model: abstract new (...args: any[]) => User | (import("@blazetrails/activerecord").Base & { _retypes(): User }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
    withAttachedHighlights<__Relation extends { _take?: User | { _retypes(): User } | null; model: abstract new (...args: any[]) => User | (import("@blazetrails/activerecord").Base & { _retypes(): User }) }>(this: __Relation): import("@blazetrails/activerecord").Relation<Extract<__Relation["_take"], InstanceType<__Relation["model"]>>, false, InstanceType<__Relation["model"]>>;
  }
}
