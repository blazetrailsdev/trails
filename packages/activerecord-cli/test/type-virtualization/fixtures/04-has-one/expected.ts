export class User extends Base {
  static {
    this.hasOne("profile");
  }
}
export interface User {
  get profile(): Profile | null | import("@blazetrails/activerecord").AssociationNotLoaded<Profile | null, ".includes('profile') in the controller, typed Preloaded<User, 'profile'>">;
  set profile(value: Profile | null);
  constructor: typeof User;
}

