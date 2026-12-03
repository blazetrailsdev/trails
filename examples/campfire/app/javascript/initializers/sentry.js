import * as Sentry from "@sentry/browser"

const dsn = document.querySelector('meta[name="sentry-dsn"]')?.content

if (dsn) {
  Sentry.init({
    dsn,
    release: document.querySelector('meta[name="sentry-release"]')?.content || undefined,
    dataCollection: { userInfo: false, cookies: false }
  })
}
