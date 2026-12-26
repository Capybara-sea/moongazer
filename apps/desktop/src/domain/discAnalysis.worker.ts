// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { analyzeDiscs, type DiscRequest } from "./discAnalysis"

self.onmessage = (event: MessageEvent<DiscRequest>) => {
  self.postMessage(analyzeDiscs(event.data))
}
