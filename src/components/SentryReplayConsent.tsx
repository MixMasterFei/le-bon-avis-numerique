"use client"

import { useEffect, useSyncExternalStore } from "react"
import * as Sentry from "@sentry/nextjs"
import {
  getCookieConsent,
  getServerCookieConsent,
  subscribeCookieConsent,
} from "@/lib/cookie-consent"

/**
 * Session Replay only with the visitor's audience-measurement consent.
 *
 * Even in error-only mode, the replay integration keeps the last minute of
 * activity in a buffer and sends it when an error occurs — so it must not run
 * before a choice or after a refusal. Error reports themselves stay on (no
 * recording, no cookie). The integration is added once consent is given and
 * stopped when it is withdrawn.
 */
export function SentryReplayConsent() {
  const consent = useSyncExternalStore(subscribeCookieConsent, getCookieConsent, getServerCookieConsent)
  const allowed = consent.preferences.analytics

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return
    const replay = Sentry.getReplay()
    if (allowed) {
      if (!replay) Sentry.addIntegration(Sentry.replayIntegration())
      else replay.startBuffering()
    } else if (replay) {
      void replay.stop()
    }
  }, [allowed])

  return null
}
