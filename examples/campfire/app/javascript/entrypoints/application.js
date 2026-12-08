// Configure your import map in config/importmap.rb. Read more: https://github.com/rails/importmap-rails
import "initializers/sentry"
import "@hotwired/turbo-rails"
import "initializers"

await customElements.whenDefined("lexxy-editor")
await import("controllers")
