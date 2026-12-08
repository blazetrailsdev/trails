export class User extends Base {
  declare static hasOneAttached: typeof import("@blazetrails/activestorage").Model.ClassMethods.hasOneAttached;
  declare avatar: import("@blazetrails/activestorage").One;
  declare setAvatar: (attachable: unknown) => Promise<void>;
  declare avatarAttachment: import("@blazetrails/activestorage").Attachment | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Attachment | null, ".withAttachedAvatar() in the controller, typed Preloaded<User, 'avatarAttachment'>">;
  declare avatarBlob: import("@blazetrails/activestorage").Blob | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Blob | null, ".includes('avatarBlob') in the controller, typed Preloaded<User, 'avatarBlob'>">;
  declare static withAttachedAvatar: () => import("@blazetrails/activerecord").Relation<User>;
  declare coverPhoto: import("@blazetrails/activestorage").One;
  declare setCoverPhoto: (attachable: unknown) => Promise<void>;
  declare coverPhotoAttachment: import("@blazetrails/activestorage").Attachment | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Attachment | null, ".withAttachedCoverPhoto() in the controller, typed Preloaded<User, 'coverPhotoAttachment'>">;
  declare coverPhotoBlob: import("@blazetrails/activestorage").Blob | null | import("@blazetrails/activerecord").AssociationNotLoaded<import("@blazetrails/activestorage").Blob | null, ".includes('coverPhotoBlob') in the controller, typed Preloaded<User, 'coverPhotoBlob'>">;
  declare static withAttachedCoverPhoto: () => import("@blazetrails/activerecord").Relation<User>;
  declare static hasManyAttached: typeof import("@blazetrails/activestorage").Model.ClassMethods.hasManyAttached;
  declare highlights: import("@blazetrails/activestorage").Many;
  declare setHighlights: (attachable: unknown) => Promise<void>;
  declare highlightsAttachments: import("@blazetrails/activerecord").AssociationProxy<import("@blazetrails/activestorage").Attachment>;
  declare highlightsBlobs: import("@blazetrails/activerecord").AssociationProxy<import("@blazetrails/activestorage").Blob>;
  declare static withAttachedHighlights: () => import("@blazetrails/activerecord").Relation<User>;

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
    withAttachedAvatar(this: import("@blazetrails/activerecord").Relation<User, boolean> | import("@blazetrails/activerecord").CollectionProxy<User>): import("@blazetrails/activerecord").Relation<User>;
    withAttachedCoverPhoto(this: import("@blazetrails/activerecord").Relation<User, boolean> | import("@blazetrails/activerecord").CollectionProxy<User>): import("@blazetrails/activerecord").Relation<User>;
    withAttachedHighlights(this: import("@blazetrails/activerecord").Relation<User, boolean> | import("@blazetrails/activerecord").CollectionProxy<User>): import("@blazetrails/activerecord").Relation<User>;
  }
}
