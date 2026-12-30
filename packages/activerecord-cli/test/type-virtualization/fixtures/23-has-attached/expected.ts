export class User extends Base {
  declare static hasOneAttached: typeof import("@blazetrails/activestorage").Model.ClassMethods.hasOneAttached;
  declare avatar: import("@blazetrails/activestorage").One;
  declare setAvatar: (attachable: unknown) => Promise<void>;
  declare avatarAttachment: import("@blazetrails/activestorage").Attachment | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Attachment | null, ".withAttachedAvatar() in the controller, typed Preloaded<User, 'avatarAttachment'>">;
  declare avatarBlob: import("@blazetrails/activestorage").Blob | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Blob | null, ".includes('avatarBlob') in the controller, typed Preloaded<User, 'avatarBlob'>">;
  declare static withAttachedAvatar: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare coverPhoto: import("@blazetrails/activestorage").One;
  declare setCoverPhoto: (attachable: unknown) => Promise<void>;
  declare coverPhotoAttachment: import("@blazetrails/activestorage").Attachment | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Attachment | null, ".withAttachedCoverPhoto() in the controller, typed Preloaded<User, 'coverPhotoAttachment'>">;
  declare coverPhotoBlob: import("@blazetrails/activestorage").Blob | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Blob | null, ".includes('coverPhotoBlob') in the controller, typed Preloaded<User, 'coverPhotoBlob'>">;
  declare static withAttachedCoverPhoto: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare static hasManyAttached: typeof import("@blazetrails/activestorage").Model.ClassMethods.hasManyAttached;
  declare highlights: import("@blazetrails/activestorage").Many;
  declare setHighlights: (attachable: unknown) => Promise<void>;
  declare highlightsAttachments: import("@blazetrails/activerecord").AssociationProxy<import("@blazetrails/activestorage").Attachment>;
  declare highlightsBlobs: import("@blazetrails/activerecord").AssociationProxy<import("@blazetrails/activestorage").Blob>;
  declare static withAttachedHighlights: { <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model>; <__Model extends import("@blazetrails/activerecord").Base>(this: { prototype: __Model }): import("@blazetrails/activerecord").Relation<__Model> };
  declare protected _isAUser: void;

  static {
    this.hasOneAttached("avatar");
    this.hasOneAttached("coverPhoto");
    this.hasManyAttached("highlights");
  }
}
export interface User {
  constructor: typeof User;
}

declare module "@blazetrails/activerecord" {
  interface RelationScopes<T extends import("@blazetrails/activerecord").Base> {
    withAttachedAvatar<__Record extends __Model, __Model extends User>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    withAttachedCoverPhoto<__Record extends __Model, __Model extends User>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
    withAttachedHighlights<__Record extends __Model, __Model extends User>(this: { _take?: __Record | null; model: new (...args: any[]) => __Model }): import("@blazetrails/activerecord").Relation<__Record, false, __Model>;
  }
}
