// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/**
 * The URL of a custom protocol. Windows serves them from
 * http://<scheme>.localhost; Linux uses <scheme>://localhost. Getting this
 * wrong makes every image fail while the files are already cached.
 */
const HTTP_PROTOCOLS = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)

export function protocolUrl(scheme: string, path: string) {
  return HTTP_PROTOCOLS ? `http://${scheme}.localhost/${path}` : `${scheme}://localhost/${path}`
}
