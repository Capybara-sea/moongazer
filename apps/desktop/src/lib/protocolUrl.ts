// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

import { WINDOWS } from "@/lib/platform"

/**
 * The URL of a custom protocol. Windows serves them from
 * http://<scheme>.localhost; Linux uses <scheme>://localhost. Getting this
 * wrong makes every image fail while the files are already cached.
 */
export function protocolUrl(scheme: string, path: string) {
  return WINDOWS ? `http://${scheme}.localhost/${path}` : `${scheme}://localhost/${path}`
}
