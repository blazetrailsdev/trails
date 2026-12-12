import { DescendantsTracker } from "@blazetrails/activesupport";
import { Exception } from "@blazetrails/ruby-compat/exception";
import { constSet } from "@blazetrails/ruby-compat/include";
import { kernelThrow } from "@blazetrails/ruby-compat/kernel-catch";
import { TopLevel } from "@blazetrails/ruby-compat/object";
import { RuntimeError } from "@blazetrails/ruby-compat/runtime-error";
import type { AssociationProxy } from "../../lib/associations/collection-proxy.js";
import type { BestHardback } from "./hardback.js";
import type { Book } from "./book.js";
import type { Categorization } from "./categorization.js";
import type { Category } from "./category.js";
import type { Comment } from "./comment.js";
import type { Essay } from "./essay.js";
import type { LazyReader } from "./reader.js";
import type { Member } from "./member.js";
import type { OrderedTag } from "./tag.js";
import type { Owner } from "./owner.js";
import type { Post } from "./post.js";
import type { PostWithDefaultInclude } from "./post.js";
import type { PostWithSpecialCategorization } from "./post.js";
import type { PostWithWhereDefaultScope } from "./post.js";
import type { PublishedBook } from "./book.js";
import { Rating } from "./rating.js";
import type { SerializedPost } from "./post.js";
import type { SpecialCategorization } from "./categorization.js";
import type { SpecialPost } from "./post.js";
import type { SpecialPostWithDefaultScope } from "./post.js";
import type { StiPost } from "./post.js";
import type { Subscriber } from "./subscriber.js";
import type { Subscription } from "./subscription.js";
import type { Tag } from "./tag.js";
import type { Tagging } from "./tagging.js";
import type { Topic } from "./topic.js";
import type { VerySpecialComment } from "./comment.js";
import { Base } from "../../lib/base.js";
import type { CollectionProxy } from "../../lib/associations/collection-proxy.js";
import type { FirstPost } from "./post.js";

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class Author extends Base {
  declare posts: AssociationProxy<Post>;
  declare serializedPosts: AssociationProxy<SerializedPost>;
  declare verySpecialComments: AssociationProxy<VerySpecialComment>;
  declare postsWithComments: AssociationProxy<Post>;
  declare popularGroupedPosts: AssociationProxy<Post>;
  declare postsWithCommentsSortedByCommentId: AssociationProxy<Post>;
  declare postsSortedById: AssociationProxy<Post>;
  declare postsSortedByIdLimited: AssociationProxy<Post>;
  declare postsWithCategories: AssociationProxy<Post>;
  declare postsWithCommentsAndCategories: AssociationProxy<Post>;
  declare postsWithSpecialCategorizations: AssociationProxy<PostWithSpecialCategorization>;
  declare comments: AssociationProxy<Comment>;
  declare commentsWithOrder: AssociationProxy<Comment>;
  declare noJoinsComments: AssociationProxy<Comment>;
  declare commentsWithForeignKey: AssociationProxy<Comment>;
  declare noJoinsCommentsWithForeignKey: AssociationProxy<Comment>;
  declare members: AssociationProxy<Member>;
  declare noJoinsMembers: AssociationProxy<Member>;
  declare orderedMembers: AssociationProxy<Member>;
  declare noJoinsOrderedMembers: AssociationProxy<Member>;
  declare ratings: AssociationProxy<Rating>;
  declare goodRatings: AssociationProxy<Rating>;
  declare noJoinsRatings: AssociationProxy<Rating>;
  declare noJoinsGoodRatings: AssociationProxy<Rating>;
  declare commentsContainingTheLetterE: AssociationProxy<Comment>;
  declare commentsWithOrderAndConditions: AssociationProxy<Comment>;
  declare commentsWithInclude: AssociationProxy<Comment>;
  declare commentsForFirstAuthor: AssociationProxy<Comment>;
  declare commentsOnFirstPosts: AssociationProxy<Comment>;
  declare thinkingPosts: AssociationProxy<Post>;
  declare welcomePosts: AssociationProxy<Post>;
  declare welcomePostsWithOneComment: AssociationProxy<Post>;
  declare welcomePostsWithComments: AssociationProxy<Post>;
  declare commentsDesc: AssociationProxy<Comment>;
  declare unorderedComments: AssociationProxy<Comment>;
  declare funkyComments: AssociationProxy<Comment>;
  declare orderedUniqComments: AssociationProxy<Comment>;
  declare orderedUniqCommentsDesc: AssociationProxy<Comment>;
  declare readonlyComments: AssociationProxy<Comment>;
  declare specialPosts: AssociationProxy<SpecialPost>;
  declare specialPostComments: AssociationProxy<Comment>;
  declare specialPostsWithDefaultScope: AssociationProxy<SpecialPostWithDefaultScope>;
  declare postsWithWhereDefaultScope: AssociationProxy<PostWithWhereDefaultScope>;
  declare commentsOnPostsWithWhereDefaultScope: AssociationProxy<Comment>;
  declare stiPosts: AssociationProxy<StiPost>;
  declare stiPostComments: AssociationProxy<Comment>;
  declare specialNonexistentPosts: AssociationProxy<SpecialPost>;
  declare specialNonexistentPostComments: AssociationProxy<Comment>;
  declare nonexistentComments: AssociationProxy<Comment>;
  declare helloPosts: AssociationProxy<Post>;
  declare helloPostComments: AssociationProxy<Comment>;
  declare postsWithNoComments: AssociationProxy<Post>;
  declare postsWithNoComments_2: AssociationProxy<Post>;
  declare helloPostsWithHashConditions: AssociationProxy<Post>;
  declare helloPostCommentsWithHashConditions: AssociationProxy<Comment>;
  declare otherPosts: AssociationProxy<Post>;
  declare postsWithCallbacks: AssociationProxy<Post>;
  declare postsWithThrownCallbacks: AssociationProxy<Post>;
  declare postsWithProcCallbacks: AssociationProxy<Post>;
  declare postsWithMultipleCallbacks: AssociationProxy<Post>;
  declare unchangeablePosts: AssociationProxy<Post>;
  declare categorizations: AssociationProxy<Categorization>;
  declare categories: AssociationProxy<Category>;
  declare namedCategories: AssociationProxy<Category>;
  declare specialCategorizations: AssociationProxy<SpecialCategorization>;
  declare specialCategories: AssociationProxy<Category>;
  declare generalCategorizations: AssociationProxy<Categorization>;
  declare generalPosts: AssociationProxy<Post>;
  declare specialCategoriesWithConditions: AssociationProxy<Category>;
  declare nonspecialCategoriesWithConditions: AssociationProxy<Category>;
  declare categoriesLikeGeneral: AssociationProxy<Category>;
  declare categorizedPosts: AssociationProxy<Post>;
  declare uniqueCategorizedPosts: AssociationProxy<Post>;
  declare nothings: AssociationProxy<Base>;
  declare authorFavorites: AssociationProxy<AuthorFavorite>;
  declare favoriteAuthors: AssociationProxy<Author>;
  declare taggings: AssociationProxy<Tagging>;
  declare taggings_2: AssociationProxy<Tagging>;
  declare tags: AssociationProxy<Tag>;
  declare orderedTags: AssociationProxy<OrderedTag>;
  declare postCategories: AssociationProxy<Category>;
  declare taggingTags: AssociationProxy<Tag>;
  declare similarPosts: AssociationProxy<Post>;
  declare orderedPosts: AssociationProxy<Post>;
  declare distinctTags: AssociationProxy<Tag>;
  declare tagsWithPrimaryKey: AssociationProxy<Tag>;
  declare books: AssociationProxy<Book>;
  declare bestHardbacks: AssociationProxy<BestHardback>;
  declare publishedBooks: AssociationProxy<PublishedBook>;
  declare unpublishedBooks: AssociationProxy<Book>;
  declare subscriptions: AssociationProxy<Subscription>;
  declare subscribers: AssociationProxy<Subscriber>;
  declare distinctSubscribers: AssociationProxy<Subscriber>;
  declare essays: AssociationProxy<Essay>;
  declare essayCategories: AssociationProxy<Category>;
  declare essayOwners: AssociationProxy<Owner>;
  declare essays_2: AssociationProxy<Essay>;
  declare essayCategories_2: AssociationProxy<Category>;
  declare categoryPostComments: AssociationProxy<Comment>;
  declare miscPosts: AssociationProxy<Post>;
  declare miscPostFirstBlueTags: AssociationProxy<Tag>;
  declare miscPostFirstBlueTags_2: AssociationProxy<Tag>;
  declare postsWithDefaultInclude: AssociationProxy<PostWithDefaultInclude>;
  declare commentsOnPostsWithDefaultInclude: AssociationProxy<Comment>;
  declare postsWithSignature: AssociationProxy<Post>;
  declare postsMentioningAuthor: AssociationProxy<Post>;
  declare commentsOnPostsMentioningAuthor: AssociationProxy<Comment>;
  declare commentsMentioningAuthor: AssociationProxy<Comment>;
  declare postsWithExtension: AssociationProxy<Post>;
  declare postsWithExtensionAndInstance: AssociationProxy<Post>;
  declare topPosts: AssociationProxy<Post>;
  declare otherTopPosts: AssociationProxy<Post>;
  declare topics: AssociationProxy<Topic>;
  declare topicsWithoutType: AssociationProxy<Topic>;
  declare lazyReadersSkimmersOrNot: AssociationProxy<LazyReader>;
  declare lazyReadersSkimmersOrNot_2: AssociationProxy<LazyReader>;
  declare lazyReadersSkimmersOrNot_3: AssociationProxy<LazyReader>;
  declare author_address_extra_id: number;
  declare author_address_id: number;
  declare name: string;
  declare organization_id: string;
  declare owned_essay_id: string;

  declare firstPosts: CollectionProxy<FirstPost>;

  static namedExtension = {
    author() {
      return "lifo";
    },
    greeting() {
      return "hello :)";
    },
  };

  declare postLog: string[];

  static {
    this.hasMany("posts");
    this.hasMany("serializedPosts");
    this.hasOne("post");
    this.hasMany("verySpecialComments", { through: "posts" });
    this.hasMany(
      "postsWithComments",
      function () {
        return this.includes(":comments");
      },
      { className: "Post" },
    );
    this.hasMany(
      "popularGroupedPosts",
      function () {
        return this.includes(":comments")
          .group("type")
          .having("SUM(legacy_comments_count) > 1")
          .select("type");
      },
      { className: "Post" },
    );
    this.hasMany(
      "postsWithCommentsSortedByCommentId",
      function () {
        return this.includes(":comments").order("comments.id");
      },
      { className: "Post" },
    );
    this.hasMany(
      "postsSortedById",
      function () {
        return this.order(":id");
      },
      { className: "Post" },
    );
    this.hasMany(
      "postsSortedByIdLimited",
      function () {
        return this.order("posts.id").limit(1);
      },
      {
        className: "Post",
      },
    );
    this.hasMany(
      "postsWithCategories",
      function () {
        return this.includes(":categories");
      },
      {
        className: "Post",
      },
    );
    this.hasMany(
      "postsWithCommentsAndCategories",
      function () {
        return this.includes(":comments", ":categories").order("posts.id");
      },
      { className: "Post" },
    );
    this.hasMany("postsWithSpecialCategorizations", { className: "PostWithSpecialCategorization" });
    this.hasOne(
      "postAboutThinking",
      function () {
        return this.where("posts.title like '%thinking%'");
      },
      {
        className: "Post",
      },
    );
    this.hasOne(
      "postAboutThinkingWithLastComment",
      function () {
        return this.where("posts.title like '%thinking%'").includes(":lastComment");
      },
      { className: "Post" },
    );

    this.hasMany("comments", {
      through: "posts",
      extend: {
        ratings(this: any) {
          return Rating.joins("comment").merge(this);
        },
      },
    });
    this.hasMany(
      "commentsWithOrder",
      function () {
        return this.orderedByPostId();
      },
      {
        through: "posts",
        source: "comments",
      },
    );
    this.hasMany("noJoinsComments", {
      through: "posts",
      disableJoins: true,
      source: "comments",
    });

    this.hasMany("commentsWithForeignKey", {
      through: "posts",
      source: "comments",
      foreignKey: "post_id",
    });
    this.hasMany("noJoinsCommentsWithForeignKey", {
      through: "posts",
      disableJoins: true,
      source: "comments",
      foreignKey: "post_id",
    });

    this.hasMany("members", {
      through: "commentsWithOrder",
      source: "origin",
      sourceType: "Member",
    });
    this.hasMany("noJoinsMembers", {
      through: "commentsWithOrder",
      source: "origin",
      sourceType: "Member",
      disableJoins: true,
    });
    this.hasMany(
      "orderedMembers",
      function () {
        return this.order({ id: "desc" });
      },
      {
        through: "commentsWithOrder",
        source: "origin",
        sourceType: "Member",
      },
    );
    this.hasMany(
      "noJoinsOrderedMembers",
      function () {
        return this.order({ id: "desc" });
      },
      {
        through: "commentsWithOrder",
        source: "origin",
        sourceType: "Member",
        disableJoins: true,
      },
    );

    this.hasMany("ratings", { through: "comments" });
    this.hasMany(
      "goodRatings",
      function () {
        return this.where("ratings.value > 5").order({ id: "asc" });
      },
      {
        through: "comments",
        source: "ratings",
      },
    );
    this.hasMany("noJoinsRatings", {
      through: "noJoinsComments",
      disableJoins: true,
      source: "ratings",
    });
    this.hasMany(
      "noJoinsGoodRatings",
      function () {
        return this.where("ratings.value > 5").order({ id: "asc" });
      },
      { through: "comments", source: "ratings", disableJoins: true },
    );

    this.hasMany("commentsContainingTheLetterE", { through: "posts", source: "comments" });
    this.hasMany(
      "commentsWithOrderAndConditions",
      function () {
        return this.order("comments.body").where("comments.body like 'Thank%'");
      },
      { through: "posts", source: "comments" },
    );
    this.hasMany(
      "commentsWithInclude",
      function () {
        return this.includes(":post").where({ posts: { type: "Post" } });
      },
      { through: "posts", source: "comments" },
    );
    this.hasMany(
      "commentsForFirstAuthor",
      function () {
        return this.forFirstAuthor();
      },
      {
        through: "posts",
        source: "comments",
      },
    );

    this.hasMany("firstPosts");
    this.hasMany(
      "commentsOnFirstPosts",
      function () {
        return this.order("posts.id desc, comments.id asc");
      },
      {
        through: "firstPosts",
        source: "comments",
      },
    );
    this.hasOne("firstPost");
    this.hasOne(
      "commentOnFirstPost",
      function () {
        return this.order("posts.id desc, comments.id asc");
      },
      {
        through: "firstPost",
        source: "comments",
      },
    );

    this.hasMany(
      "thinkingPosts",
      function () {
        return this.where({ title: "So I was thinking" });
      },
      {
        dependent: "deleteAll",
        className: "Post",
      },
    );
    this.hasMany(
      "welcomePosts",
      function () {
        return this.where({ title: "Welcome to the weblog" });
      },
      {
        className: "Post",
      },
    );
    this.hasMany(
      "welcomePostsWithOneComment",
      function () {
        return this.where({ title: "Welcome to the weblog" }).where({ comments_count: 1 });
      },
      { className: "Post" },
    );
    this.hasMany(
      "welcomePostsWithComments",
      function () {
        return this.where({ title: "Welcome to the weblog" }).where("legacy_comments_count > 0");
      },
      { className: "Post" },
    );

    this.hasMany(
      "commentsDesc",
      function () {
        return this.order("comments.id DESC");
      },
      {
        through: "postsSortedById",
        source: "comments",
      },
    );
    this.hasMany(
      "unorderedComments",
      function () {
        return this.unscope(":order").distinct();
      },
      {
        through: "postsSortedByIdLimited",
        source: "comments",
      },
    );
    this.hasMany("funkyComments", { through: "posts", source: "comments" });
    this.hasMany(
      "orderedUniqComments",
      function () {
        return this.distinct().order("comments.id");
      },
      {
        through: "posts",
        source: "comments",
      },
    );
    this.hasMany(
      "orderedUniqCommentsDesc",
      function () {
        return this.distinct().order("comments.id DESC");
      },
      {
        through: "posts",
        source: "comments",
      },
    );
    this.hasMany(
      "readonlyComments",
      function () {
        return this.readonly();
      },
      {
        through: "posts",
        source: "comments",
      },
    );

    this.hasMany("specialPosts");
    this.hasMany("specialPostComments", { through: "specialPosts", source: "comments" });
    this.hasMany("specialPostsWithDefaultScope", { className: "SpecialPostWithDefaultScope" });

    this.hasMany("postsWithWhereDefaultScope", { className: "PostWithWhereDefaultScope" });
    this.hasMany("commentsOnPostsWithWhereDefaultScope", {
      through: "postsWithWhereDefaultScope",
      source: "comments",
    });

    this.hasMany("stiPosts", { className: "StiPost" });
    this.hasMany("stiPostComments", { through: "stiPosts", source: "comments" });

    this.hasMany(
      "specialNonexistentPosts",
      function () {
        return this.where("posts.body = 'nonexistent'");
      },
      {
        className: "SpecialPost",
      },
    );
    this.hasMany(
      "specialNonexistentPostComments",
      function () {
        return this.where({ "comments.post_id": 0 });
      },
      {
        through: "specialNonexistentPosts",
        source: "comments",
      },
    );
    this.hasMany("nonexistentComments", { through: "posts" });

    this.hasMany(
      "helloPosts",
      function () {
        return this.where("posts.body = 'hello'");
      },
      { className: "Post" },
    );
    this.hasMany("helloPostComments", { through: "helloPosts", source: "comments" });
    this.hasMany(
      "postsWithNoComments",
      function () {
        return this.where({ "comments.id": null }).includes(":comments");
      },
      { className: "Post" },
    );
    this.hasMany(
      "postsWithNoComments_2",
      function () {
        return this.leftJoins(":comments").where({ "comments.id": null });
      },
      { className: "Post" },
    );

    this.hasMany(
      "helloPostsWithHashConditions",
      function () {
        return this.where({ body: "hello" });
      },
      {
        className: "Post",
      },
    );
    this.hasMany("helloPostCommentsWithHashConditions", {
      through: "helloPostsWithHashConditions",
      source: "comments",
    });

    this.hasMany("otherPosts", { className: "Post" });
    this.hasMany("postsWithCallbacks", {
      className: "Post",
      beforeAdd: "logBeforeAdding",
      afterAdd: "logAfterAdding",
      beforeRemove: "logBeforeRemoving",
      afterRemove: "logAfterRemoving",
    });
    this.hasMany("postsWithThrownCallbacks", {
      className: "Post",
      beforeAdd: "throwAbort",
      afterAdd: "ensureNotCalled",
      beforeRemove: "throwAbort",
      afterRemove: "ensureNotCalled",
    });
    this.hasMany("postsWithProcCallbacks", {
      className: "Post",
      beforeAdd: (o: any, r: any) => o.postLog.push(`before_adding${r.id ?? "<new>"}`),
      afterAdd: (o: any, r: any) => o.postLog.push(`after_adding${r.id ?? "<new>"}`),
      beforeRemove: (o: any, r: any) => o.postLog.push(`before_removing${r.id ?? ""}`),
      afterRemove: (o: any, r: any) => o.postLog.push(`after_removing${r.id ?? ""}`),
    });
    this.hasMany("postsWithMultipleCallbacks", {
      className: "Post",
      beforeAdd: [
        "logBeforeAdding",
        (o: any, r: any) => o.postLog.push(`before_adding_proc${r.id ?? "<new>"}`),
      ],
      afterAdd: [
        "logAfterAdding",
        (o: any, r: any) => o.postLog.push(`after_adding_proc${r.id ?? "<new>"}`),
      ],
    });
    this.hasMany("unchangeablePosts", {
      className: "Post",
      beforeAdd: "raiseException",
      afterAdd: "logAfterAdding",
    });

    this.hasMany("categorizations", function () {});
    this.hasMany("categories", { through: "categorizations" });
    this.hasMany("namedCategories", { through: "categorizations" });

    this.hasMany("specialCategorizations");
    this.hasMany("specialCategories", { through: "specialCategorizations", source: "category" });
    this.hasOne("specialCategory", { through: "specialCategorizations", source: "category" });

    this.hasMany(
      "generalCategorizations",
      function () {
        return this.joins(":category").where({ "categories.name": "General" });
      },
      { className: "Categorization" },
    );
    this.hasMany("generalPosts", { through: "generalCategorizations", source: "post" });

    this.hasMany(
      "specialCategoriesWithConditions",
      function () {
        return this.where({ categorizations: { special: true } });
      },
      { through: "categorizations", source: "category" },
    );
    this.hasMany(
      "nonspecialCategoriesWithConditions",
      function () {
        return this.where({ categorizations: { special: false } });
      },
      { through: "categorizations", source: "category" },
    );

    this.hasMany(
      "categoriesLikeGeneral",
      function () {
        return this.where({ name: "General" });
      },
      {
        through: "categorizations",
        source: "category",
        className: "Category",
      },
    );

    this.hasMany("categorizedPosts", { through: "categorizations", source: "post" });
    this.hasMany(
      "uniqueCategorizedPosts",
      function () {
        return this.distinct();
      },
      {
        through: "categorizations",
        source: "post",
      },
    );

    this.hasMany("nothings", { through: "kateggorizatons", className: "Category" });

    this.hasMany("authorFavorites");
    this.hasMany(
      "favoriteAuthors",
      function () {
        return this.order("name");
      },
      { through: "authorFavorites" },
    );

    this.hasMany("taggings", { through: "posts", source: "taggings" });
    this.hasMany("taggings_2", { through: "posts", source: "tagging" });
    this.hasMany("tags", { through: "posts" });
    this.hasMany("orderedTags", { through: "posts" });
    this.hasMany("postCategories", { through: "posts", source: "categories" });
    this.hasMany("taggingTags", { through: "taggings", source: "tag" });

    this.hasMany(
      "similarPosts",
      function () {
        return this.distinct();
      },
      {
        through: "tags",
        source: "taggedPosts",
      },
    );
    this.hasMany(
      "orderedPosts",
      function () {
        return this.distinct();
      },
      {
        through: "orderedTags",
        source: "taggedPosts",
      },
    );
    this.hasMany(
      "distinctTags",
      function () {
        return this.select("DISTINCT tags.*").order("tags.name");
      },
      {
        through: "posts",
        source: "tags",
      },
    );

    this.hasMany("tagsWithPrimaryKey", { through: "posts" });

    this.hasMany("books");
    this.hasMany("bestHardbacks", {
      through: "books",
      source: "formatRecord",
      sourceType: "BestHardback",
    });
    this.hasMany("publishedBooks", { className: "PublishedBook" });
    this.hasMany(
      "unpublishedBooks",
      function () {
        return this.where({ status: ["proposed", "written"] });
      },
      {
        className: "Book",
      },
    );
    this.hasOne(
      "unreadListing",
      function () {
        return this.unread();
      },
      {
        className: "Book",
        foreignKey: "last_read",
      },
    );
    this.hasOne(
      "readingListing",
      function () {
        return this.reading();
      },
      {
        className: "Book",
        foreignKey: "last_read",
      },
    );
    this.hasMany("subscriptions", { through: "books" });
    this.hasMany(
      "subscribers",
      function () {
        return this.order("subscribers.nick");
      },
      {
        through: "subscriptions",
      },
    );
    this.hasMany(
      "distinctSubscribers",
      function () {
        return this.select("DISTINCT subscribers.*").order("subscribers.nick");
      },
      { through: "subscriptions", source: "subscriber" },
    );

    this.hasOne("essay", { primaryKey: "name", as: "writer" });
    this.hasOne("essayCategory", { through: "essay", source: "category" });
    this.hasOne("essayOwner", { through: "essay", source: "owner" });

    this.hasOne("essay_2", { primaryKey: "name", className: "Essay", foreignKey: "author_id" });
    this.hasOne("essayCategory_2", { through: "essay_2", source: "category" });

    this.hasMany("essays", { primaryKey: "name", as: "writer" });
    this.hasMany("essayCategories", { through: "essays", source: "category" });
    this.hasMany("essayOwners", { through: "essays", source: "owner" });

    this.hasMany("essays_2", { primaryKey: "name", className: "Essay", foreignKey: "author_id" });
    this.hasMany("essayCategories_2", { through: "essays_2", source: "category" });

    this.belongsTo("ownedEssay", { primaryKey: "name", className: "Essay" });
    this.hasOne("ownedEssayCategory", { through: "ownedEssay", source: "category" });

    this.belongsTo("authorAddress", { dependent: "destroy" });
    this.belongsTo("authorAddressExtra", { dependent: "delete", className: "AuthorAddress" });

    this.belongsTo("publishedAuthor", {
      className: "PublishedAuthor",
      foreignKey: "published_author_id",
      optional: true,
    });

    this.hasMany("categoryPostComments", { through: "categories", source: "postComments" });

    this.hasMany(
      "miscPosts",
      function () {
        return this.where({ posts: { title: ["misc post by bob", "misc post by mary"] } });
      },
      { className: "Post" },
    );
    this.hasMany("miscPostFirstBlueTags", { through: "miscPosts", source: "firstBlueTags" });

    this.hasMany(
      "miscPostFirstBlueTags_2",
      function () {
        return this.where({ posts: { title: ["misc post by bob", "misc post by mary"] } });
      },
      { through: "posts", source: "firstBlueTags_2" },
    );

    this.hasMany("postsWithDefaultInclude", { className: "PostWithDefaultInclude" });
    this.hasMany("commentsOnPostsWithDefaultInclude", {
      through: "postsWithDefaultInclude",
      source: "comments",
    });

    this.hasMany(
      "postsWithSignature",
      function (record: any) {
        return this.where(
          this.model.arelTable.get("title").matches(`%by ${record.name.toLowerCase()}%`),
        );
      },
      { className: "Post" },
    );
    this.hasMany(
      "postsMentioningAuthor",
      function (record: any) {
        return this.where(
          this.model.arelTable.get("body").matches(`%${record?.name?.toLowerCase() ?? ""}%`),
        );
      },
      { className: "Post" },
    );
    this.hasMany("commentsOnPostsMentioningAuthor", {
      through: "postsMentioningAuthor",
      source: "comments",
    });
    this.hasMany(
      "commentsMentioningAuthor",
      function (record: any) {
        return this.where(
          this.model.arelTable.get("body").matches(`%${record.name.toLowerCase()}%`),
        );
      },
      { through: "posts", source: "comments" },
    );

    this.hasOne(
      "recentPost",
      function () {
        return this.order({ id: "desc" });
      },
      { className: "Post" },
    );
    this.hasOne("recentResponse", { through: "recentPost", source: "comments" });

    this.hasMany(
      "postsWithExtension",
      function () {
        return this.order(":title");
      },
      { className: "Post" },
    );
    this.hasMany(
      "postsWithExtensionAndInstance",
      function (_record: any) {
        return this.order(":title");
      },
      {
        className: "Post",
      },
    );

    this.hasMany(
      "topPosts",
      function () {
        return this.order({ id: "asc" });
      },
      { className: "Post" },
    );
    this.hasMany(
      "otherTopPosts",
      function () {
        return this.order({ id: "asc" });
      },
      { className: "Post" },
    );

    this.hasMany("topics", { primaryKey: "name", foreignKey: "author_name" });
    this.hasMany(
      "topicsWithoutType",
      function () {
        return this.select("id", "title", "author_name");
      },
      {
        className: "Topic",
        primaryKey: "name",
        foreignKey: "author_name",
      },
    );

    this.hasMany("lazyReadersSkimmersOrNot", { through: "posts" });
    this.hasMany("lazyReadersSkimmersOrNot_2", {
      through: "postsWithNoComments",
      source: "lazyReadersSkimmersOrNot",
    });
    this.hasMany("lazyReadersSkimmersOrNot_3", {
      through: "postsWithNoComments_2",
      source: "lazyReadersSkimmersOrNot",
    });

    this.validates("name", { presence: true });

    this.afterInitialize(function (this: Author) {
      this.postLog = [];
    });
  }

  label() {
    return `${this.id}-${this.name}`;
  }

  social() {
    return ["twitter", "github"];
  }

  /** @internal */
  private throwAbort(_: unknown): void {
    kernelThrow(":abort");
  }

  /** @internal */
  private ensureNotCalled(_: unknown): never {
    throw new RuntimeError("unhandled exception");
  }

  /** @internal */
  private logBeforeAdding(object: Base): void {
    this.postLog.push(`before_adding${object.id ?? "<new>"}`);
  }

  /** @internal */
  private logAfterAdding(object: Base): void {
    this.postLog.push(`after_adding${object.id ?? ""}`);
  }

  /** @internal */
  private logBeforeRemoving(object: Base): void {
    this.postLog.push(`before_removing${object.id ?? ""}`);
  }

  /** @internal */
  private logAfterRemoving(object: Base): void {
    this.postLog.push(`after_removing${object.id ?? ""}`);
  }

  /** @internal */
  private raiseException(object: unknown): never {
    throw new Exception("You can't add a post");
  }
}
constSet(TopLevel, "Author", Author);
DescendantsTracker.registerSubclass(Base, Author);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface Author {
  get post(): Post | null | Promise<Post | null>;
  set post(value: Post | null);
  get postAboutThinking(): Post | null | Promise<Post | null>;
  set postAboutThinking(value: Post | null);
  get postAboutThinkingWithLastComment(): Post | null | Promise<Post | null>;
  set postAboutThinkingWithLastComment(value: Post | null);
  get firstPost(): FirstPost | null | Promise<FirstPost | null>;
  set firstPost(value: FirstPost | null);
  get commentOnFirstPost(): Comment | null | Promise<Comment | null>;
  set commentOnFirstPost(value: Comment | null);
  get specialCategory(): Category | null | Promise<Category | null>;
  set specialCategory(value: Category | null);
  get unreadListing(): Book | null | Promise<Book | null>;
  set unreadListing(value: Book | null);
  get readingListing(): Book | null | Promise<Book | null>;
  set readingListing(value: Book | null);
  get essay(): Essay | null | Promise<Essay | null>;
  set essay(value: Essay | null);
  get essayCategory(): Category | null | Promise<Category | null>;
  set essayCategory(value: Category | null);
  get essayOwner(): Owner | null | Promise<Owner | null>;
  set essayOwner(value: Owner | null);
  get essay_2(): Essay | null | Promise<Essay | null>;
  set essay_2(value: Essay | null);
  get essayCategory_2(): Category | null | Promise<Category | null>;
  set essayCategory_2(value: Category | null);
  get ownedEssay(): Essay | null | Promise<Essay | null>;
  set ownedEssay(value: Essay | null);
  get ownedEssayCategory(): Category | null | Promise<Category | null>;
  set ownedEssayCategory(value: Category | null);
  get authorAddress(): AuthorAddress | null | Promise<AuthorAddress | null>;
  set authorAddress(value: AuthorAddress | null);
  get authorAddressExtra(): AuthorAddress | null | Promise<AuthorAddress | null>;
  set authorAddressExtra(value: AuthorAddress | null);
  get publishedAuthor(): PublishedAuthor | null | Promise<PublishedAuthor | null>;
  set publishedAuthor(value: PublishedAuthor | null);
  get recentPost(): Post | null | Promise<Post | null>;
  set recentPost(value: Post | null);
  get recentResponse(): Comment | null | Promise<Comment | null>;
  set recentResponse(value: Comment | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuthorAddress extends Base {
  static destroyedAuthorAddressIds: number[] = [];

  static {
    this.hasOne("author");
    this.beforeDestroy(function (this: AuthorAddress) {
      AuthorAddress.destroyedAuthorAddressIds.push(this.id as number);
    });
  }
}
constSet(TopLevel, "AuthorAddress", AuthorAddress);
DescendantsTracker.registerSubclass(Base, AuthorAddress);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuthorAddress {
  get author(): Author | null | Promise<Author | null>;
  set author(value: Author | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuthorFavorite extends Base {
  declare author_id: number;
  declare favorite_author_id: number;

  static {
    this.belongsTo("author");
    this.belongsTo("favoriteAuthor", { className: "Author" });
  }
}
constSet(TopLevel, "AuthorFavorite", AuthorFavorite);
DescendantsTracker.registerSubclass(Base, AuthorFavorite);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuthorFavorite {
  get author(): Author | null | Promise<Author | null>;
  set author(value: Author | null);
  get favoriteAuthor(): Author | null | Promise<Author | null>;
  set favoriteAuthor(value: Author | null);
}

// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export class AuthorFavoriteWithScope extends Base {
  static {
    this._tableName = "author_favorites";
    this.defaultScope(function () {
      return this.order({ id: "asc" });
    });
    this.belongsTo("author");
    this.belongsTo("favoriteAuthor", { className: "Author" });
  }
}
constSet(TopLevel, "AuthorFavoriteWithScope", AuthorFavoriteWithScope);
DescendantsTracker.registerSubclass(Base, AuthorFavoriteWithScope);
// eslint-disable-next-line @typescript-eslint/no-unsafe-declaration-merging
export interface AuthorFavoriteWithScope {
  get author(): Author | null | Promise<Author | null>;
  set author(value: Author | null);
  get favoriteAuthor(): Author | null | Promise<Author | null>;
  set favoriteAuthor(value: Author | null);
}

export class PublishedAuthor extends Base {
  declare books: AssociationProxy<PublishedBook>;

  static tableName = "authors";

  static {
    this.hasMany("books", { className: "PublishedBook", foreignKey: "author_id" });
  }
}
constSet(TopLevel, "PublishedAuthor", PublishedAuthor);
DescendantsTracker.registerSubclass(Base, PublishedAuthor);
