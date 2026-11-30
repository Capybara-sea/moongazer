// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { useEffect, useState } from "react"

/** The current time, refreshed every `everyMs`, for countdowns and "5 minutes ago". */
export function useNow(everyMs = 60_000) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    // A page shown again after being hidden starts from a stale time.
    setNow(before => (Date.now() - before < 1000 ? before : Date.now()))
    const timer = setInterval(() => setNow(Date.now()), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
  return now
}
