// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { QrScanner } from '../../src/scanner/scanner.js';
import {
  makeFakeMediaDevices,
  makeFakeStream,
  makeFakeTrack,
  makeFakeVideo,
  makeManualInternals,
} from '../helpers/camera-fakes.js';

/**
 * The whole `pauseOnHidden` path needs a `document`, so it went untested under
 * the suite's default node environment. Ownership of a suspension is the thing
 * worth pinning down: the automatic hidden-page pause may only resume what it
 * paused itself.
 */

function setVisibility(value: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => value,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

async function startScanner(options: Record<string, unknown> = {}) {
  const mediaDevices = makeFakeMediaDevices(makeFakeStream(makeFakeTrack()));
  const { internals } = makeManualInternals({ mediaDevices });
  const scanner = new QrScanner(makeFakeVideo(), options, internals);
  await scanner.start();
  return scanner;
}

const stateOf = (scanner: QrScanner): string => (scanner as unknown as { state: string }).state;

describe('pauseOnHidden', () => {
  it('pauses while the page is hidden and resumes when it comes back', async () => {
    setVisibility('visible');
    const scanner = await startScanner({ pauseOnHidden: true });
    expect(stateOf(scanner)).toBe('scanning');

    setVisibility('hidden');
    expect(stateOf(scanner)).toBe('paused');

    setVisibility('visible');
    expect(stateOf(scanner)).toBe('scanning');
    scanner.destroy();
  });

  it('leaves an explicitly paused scanner paused when the page comes back', async () => {
    setVisibility('visible');
    const scanner = await startScanner({ pauseOnHidden: true });

    setVisibility('hidden');
    // The caller pauses while the page is backgrounded — e.g. the React/Vue/
    // Svelte `paused` prop flipping true. It reads as a no-op state-wise, but
    // it takes over the suspension.
    scanner.pause();
    setVisibility('visible');

    expect(stateOf(scanner)).toBe('paused');
    scanner.destroy();
  });

  it('honors a resume() issued while the page is hidden', async () => {
    setVisibility('visible');
    const scanner = await startScanner({ pauseOnHidden: true });

    setVisibility('hidden');
    scanner.resume();
    expect(stateOf(scanner)).toBe('scanning');

    // The handler no longer owns the suspension, so returning changes nothing.
    setVisibility('visible');
    expect(stateOf(scanner)).toBe('scanning');
    scanner.destroy();
  });

  it('does not carry a hidden-page pause across stop()/start()', async () => {
    setVisibility('visible');
    const scanner = await startScanner({ pauseOnHidden: true });
    setVisibility('hidden');
    scanner.stop();

    setVisibility('visible');
    await scanner.start();
    // The stale claim would have resumed a scanner the caller then paused.
    scanner.pause();
    setVisibility('hidden');
    setVisibility('visible');
    expect(stateOf(scanner)).toBe('paused');
    scanner.destroy();
  });

  it('ignores visibility changes when pauseOnHidden is false', async () => {
    setVisibility('visible');
    const scanner = await startScanner({ pauseOnHidden: false });
    setVisibility('hidden');
    expect(stateOf(scanner)).toBe('scanning');
    scanner.destroy();
  });
});
