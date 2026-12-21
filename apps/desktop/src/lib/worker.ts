// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Capybara_sea

/** One question to a worker that answers `{ answer }` or `{ error }`. */
export type Asked<T> = { answer: Promise<T>; stop: () => void }

/**
 * Asks a worker of its own, which ends with the answer or once stopped; a stopped one never
 * answers. A worker busy working something out hears nothing, so ending it is the way to stop it.
 */
export function askWorker<T>(make: () => Worker, question: unknown): Asked<T> {
  const worker = make()
  const answer = new Promise<T>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<{ answer: T } | { error: string }>) => {
      worker.terminate()
      if ("error" in data) reject(new Error(data.error))
      else resolve(data.answer)
    }
    worker.onerror = event => {
      worker.terminate()
      reject(new Error(event.message || "the worker did not start"))
    }
    worker.postMessage(question)
  })
  return { answer, stop: () => worker.terminate() }
}
