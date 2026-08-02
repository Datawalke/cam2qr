# Changelog

## 1.4.0 — 2026-08-02

### Changed

- **The React hook now applies live-tunable option changes to the running scanner.** React
  re-evaluates the options object on every render, so `useQrScanner({ dedupeWindowMs })` fed
  from state looked reactive and silently was not — the value was frozen at scanner creation
  and the caller had to reach for `scanner.update()` to discover why nothing happened. The
  `QrScannerUpdate` set (`maxScansPerSecond`, `scanRegion`, `tryInverted`, `tryHarder`,
  `maxDownscale`, `dedupeWindowMs`, `stopOnDecode`, `multiple`, `structuredAppend`) is now
  pushed through on change, compared by value so an inline options literal does not thrash,
  and without touching the camera. Options that *cannot* change without reacquiring the
  camera (`camera`, `useWorker`, `useNativeDetector`, `pauseOnHidden`) are still fixed at
  creation — `setCamera()` and remounting remain the ways to change those. The Vue
  composable and Svelte action take their options object once by design and are unchanged.

### Documentation

- **`dedupeWindowMs` documented as a since-last-*seen* window.** The README table and the
  option's JSDoc both described it as "quiet period before the same payload fires again",
  which reads as "re-fires every 1.5s while held". It does not: every frame the code stays in
  view refreshes its timer, so a code held steadily in front of the camera fires exactly
  once and has to leave the frame for a full window before it can fire again. The behavior is
  unchanged and was already covered by unit tests — only the public docs were misleading.
  Adds a "How deduping works" section spelling out both non-obvious consequences.

## 1.2.0 — 2026-07-31

### Fixed

- **`pauseOnHidden` resumed a scanner the caller had deliberately paused.** Hiding the page
  auto-pauses and claims the suspension; an explicit `pause()` while already paused returned
  early without taking that claim over, so coming back to the page resumed decoding anyway.
  Setting the React/Vue/Svelte `paused` prop while the tab was backgrounded was silently
  discarded — the scanner came forward decoding and firing `onDecode`. `pause()`, `resume()`
  and `stop()` now take ownership of the suspension, so only the automatic pause is
  automatically undone. (`stop()` also no longer leaks a stale claim into the next
  `start()`.) The whole visibility path had no test coverage: the scanner suite runs in the
  `node` environment, where `document` is undefined.
- **`setTorch()` / `setZoom()` rejected instead of resolving `false`.** The capability probe
  was guarded but `applyConstraints` was not, so devices that advertise a torch and then
  refuse the constraint (routine on Android), or a track that has ended, produced a rejected
  promise against a documented "resolves false when unsupported, no throw" contract — an
  unhandled rejection in both bundled demos, which call it exactly as the README shows.
  `getCapabilities()` likewise no longer propagates a throw from `getCapabilities()` on an
  ended track.
- **`scanRegion` corner points were offset by the requested region rather than the captured
  one.** The frame grabber clamps the region to the video bounds and the scanner offset
  results by the raw request, so any region that ran off the frame, or carried a fractional
  origin (a centered square computed from `videoWidth` commonly does), reported corner points
  that did not match the video — enough to place an overlay outside the frame entirely.
- **Destroying the decode runner left in-flight scans unsettled.** `destroy()` dropped the
  pending map without rejecting its promises, so `QrScanner.tick()` awaited forever, retained
  the captured frame, and never ran its cleanup — one leaked promise and frame per
  mount/unmount cycle. In-flight scans now reject with `DecodeError('runner-failed')`.
- **A degenerate structured-append header silently swallowed the symbol.** The header is
  RS-protected but not otherwise validated, so a miscorrection could yield one addressing no
  reachable slot (a one-symbol "sequence", or an index past the end). Those went to the
  assembler and were withheld forever: a symbol that decoded fine never fired, with no error
  either. They are now emitted on their own.
- **`setCamera()` issued during the async startup window was silently ignored.** `this.stream`
  is not assigned yet at that point, so the call recorded the new options and returned while
  the in-flight `getUserMedia` continued with the old constraints — the scanner came up on
  the previous camera and both promises reported success. The switch now supersedes the
  in-flight acquisition.
- `parseContent` no longer drops the last field of a WiFi payload that is not
  `;`-terminated. The `;;` terminator is conventional, not universal, and losing the field
  took the SSID with it, degrading `WIFI:S:mynet` to plain text.
- `decode()` now throws `RangeError` on NaN, infinite, fractional, or negative dimensions.
  The buffer-length guard is a comparison, and comparisons against NaN are false, so such
  input slipped through and reported "no code found" for what is really a caller bug.

## 1.1.1 — 2026-07-17

### Fixed

- **Camera stream leak when teardown raced startup.** `getUserMedia` is async; a
  `destroy()` (or `stop()`) issued while `start()` or `setCamera()` was still awaiting the
  camera left the freshly acquired stream running with no owner — the camera LED stayed
  on — and the late-resolving `start()` resurrected the destroyed scanner (recreating its
  decode pipeline and `visibilitychange` listener with no remaining teardown path). Stream
  acquisitions now carry a generation token that `stop()`, `destroy()`, and any newer
  acquisition invalidate: a superseded acquisition stops the stream it received and bails.
  This fired on every scanner mount under React StrictMode's dev double-mount, and in
  production whenever a user left the scanner screen shortly after opening it.
- A `getUserMedia` failure during `setCamera()` no longer strands the scanner in a phantom
  `scanning` state with no stream and no decode loop. It now tears down cleanly (emitting
  `stop`) and rejects with the typed `CameraError`; a later `start()` recovers.
- A `pause()` requested during the async startup window no longer lingers after `stop()`;
  the next `start()` comes up scanning as expected.

## 1.1.0 — 2026-07-16

### Changed

- **The scanner's `error` event — and the hook/composable/action `error` state — now emits
  `ScannerError = CameraError | DecodeError` instead of `CameraError` only.** Decode-runner
  faults (a frame failing to decode, the Web Worker crashing) previously surfaced as
  `CameraError` with code `stream-failed`; they are now `DecodeError`, so "camera died" and
  "a frame failed to decode" are distinguishable. **Breaking (minor):** consumers matching
  exhaustively on the camera `error.code` values must account for decode codes too — match
  on `error.name` or `instanceof` to tell the two flavors apart.

### Added

- `paused` option on the React hook, Vue composable, and Svelte action: suspend and resume
  decoding without releasing the camera — no black-flash or permission churn, unlike
  toggling `enabled`. Reactive and correct from the first render.

### Fixed

- `cam2qr/react`, `cam2qr/vue`, and `cam2qr/svelte` now resolve (module and types) under
  classic Node resolution — CRA 5 / webpack without `exports` support, Jest, TS < 5 —
  via directory `package.json` stubs; modern resolvers keep using the `exports` map.
- Importing the library no longer throws `ReferenceError: TextEncoder is not defined`
  under jsdom/Jest: the module-level `TextEncoder` is created lazily.
- A decode Worker that constructed but failed to load (404, CSP, offline) no longer
  rejects every scan forever; it falls back to inline decoding, retrying the in-flight
  scan — matching the native-detector fallback behavior.
- `pause()` no longer silently no-ops when called during the async camera startup window.

## 1.0.0 — 2026-07-12

Initial release.
