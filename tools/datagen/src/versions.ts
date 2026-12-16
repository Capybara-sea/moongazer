// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** The game version an AnimeGameData commit message names, such as 7.3 in "CNRELWin7.3.0_R50044743". */
export function gameVersion(message: string): string | undefined {
  return /^[A-Za-z]+(\d+\.\d+)\.\d+_/.exec(message)?.[1]
}

/** Versions as numbers that are one apart only for two minor versions in a row. */
const order = (version: string) => {
  const [major = 0, minor = 0] = version.split(".").map(Number)
  return major * 1000 + minor
}

/**
 * The version of what the game data has and Snap.Metadata does not list yet: the game data's,
 * while Snap.Metadata's newest, of those in `listed`, is the one right before it. Otherwise it is
 * not known: further behind, they may be from a version in between (a new major version counts as
 * such, as nothing tells which minor version was the last before it); not behind, they are gaps.
 */
export function unlistedVersion(
  listed: Iterable<string>,
  game: string | undefined,
): string | undefined {
  if (game === undefined) return undefined
  const newest = Math.max(...[...listed].map(order))
  return order(game) - newest === 1 ? game : undefined
}
