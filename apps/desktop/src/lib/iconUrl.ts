// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { protocolUrl } from "./protocolUrl"

/** A game icon, served by the backend's icon protocol. */
export function iconUrl(icon: string) {
  return protocolUrl("icon", icon)
}
