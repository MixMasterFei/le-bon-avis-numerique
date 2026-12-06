import * as Sentry from "@sentry/nextjs"

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,

  // Performance Monitoring — sample 10% of transactions in production
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.1 : 1.0,

  // Session Replay — only when an error occurs (the random 1 % sample of all
  // visits was turned off on 6 Dec 2026), and only with audience-measurement
  // consent: the replay integration is NOT registered here, because its error
  // buffer records the last minute of activity before any cookie choice.
  // SentryReplayConsent (root layout) adds it after consent, stops it on refusal.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,

  // Only send errors in production
  enabled: process.env.NODE_ENV === "production",
})
