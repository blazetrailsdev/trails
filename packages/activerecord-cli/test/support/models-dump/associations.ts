interface Expected {
  readonly declared: readonly string[];
  readonly inferred?: readonly string[];
}

export const associations: Readonly<Record<string, Expected>> = {
  Author: {
    declared: [
      'hasOne("authorProfile")',
      'hasMany("books")',
      'hasMany("editorBooks", { className: "Book", foreignKey: "editor_id" })',
      'hasAndBelongsToMany("authorBooks", { className: "Book", foreignKey: "contributor_id", joinTable: "book_contributors" })',
      'hasAndBelongsToMany("mentors", { associationForeignKey: "mentor_id", className: "Author", foreignKey: "student_id", joinTable: "mentorships" })',
      'hasAndBelongsToMany("students", { associationForeignKey: "student_id", className: "Author", foreignKey: "mentor_id", joinTable: "mentorships" })',
    ],
    inferred: ['hasMany("comments")', 'hasAndBelongsToMany("tags")'],
  },
  AuthorProfile: { declared: ['belongsTo("author")'] },
  Book: {
    declared: [
      'belongsTo("author")',
      'belongsTo("editor", { className: "Author", optional: true })',
      'hasAndBelongsToMany("contributors", { associationForeignKey: "contributor_id", className: "Author", joinTable: "book_contributors" })',
      'hasAndBelongsToMany("tags")',
    ],
  },
  Comment: {
    declared: [],
    inferred: [
      'belongsTo("author")',
      'belongsTo("reviewer", { optional: true, polymorphic: true })',
      'belongsTo("subject", { polymorphic: true })',
    ],
  },
  Subject: { declared: [] },
  Tag: {
    declared: ['hasAndBelongsToMany("books")'],
    inferred: ['hasAndBelongsToMany("authors")'],
  },
};

export const skipped = ["book_views", "imports"];
