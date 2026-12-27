// Instance variables Writebook's templates set for the layout to read
// (`@layout_class` in app/views/**/*.html.erb), and `book_user_access_path`,
// which app/views/books/accesses/_{editor,none,reader}.html.erb call. Writebook's
// config/routes.rb draws no such route and nothing renders those partials.
declare module "@blazetrails/actionview" {
  interface Base {
    layoutClass?: string;
    bookUserAccessPath(...args: unknown[]): string;
  }
}

export {};
