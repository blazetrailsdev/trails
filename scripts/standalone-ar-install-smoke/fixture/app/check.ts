import { Post } from "./models/post.js";
import { User } from "./models/user.js";

export const name: string = new User().name;
export const title: string = new Post().title;
