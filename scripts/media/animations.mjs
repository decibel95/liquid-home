import { join } from 'node:path';
import { newPage, openScene } from './browser.mjs';
import { startCapture } from './capture.mjs';
import { encodeGif, encodeWebp, mb } from './encode.mjs';
import { centerOf, pointer, sleep } from './input.mjs';

const HOLD = 450;

const slider = 'liquid-home-light-card .lc-slider';
const coverSlider = 'liquid-home-cover-card .lc-slider';
const seekSlider = 'liquid-home-media-card .lc-slider-h';
const sparkline = 'liquid-home-sensor-card .lc-spark-scrub';

/**
 * Reusable interaction segments. Every one ends in the state it started in, so any sequence
 * of them loops without a jump.
 */
export const steps = {
  /** Drag the brightness pill up by about 60 % of its height and back down to where it started (relative drag). */
  async dragSlider(page, p, selector = slider) {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) throw new Error(`No box for ${selector}`);
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.8;
    const up = box.height * 0.6;
    await p.dragThrough([{ x, y }, { x, y: y - up * 0.5 }, { x, y: y - up }, { x, y: y - up * 0.5 }, { x, y }], 360);
    await sleep(600);
  },
  /** Drag the position bar to the right by about 30 % of its width, glide a little back, and let go (one media_seek). */
  async dragSeek(page, p, selector = seekSlider) {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) throw new Error(`No box for ${selector}`);
    const x = box.x + box.width * 0.3;
    const y = box.y + box.height / 2;
    const to = box.width * 0.3;
    await p.dragThrough([{ x, y }, { x: x + to * 0.7, y }, { x: x + to * 1.1, y }, { x: x + to, y }], 380);
    await sleep(1400);
  },
  /** Glide over the sparkline from its left to its right edge and back to the middle, pause on the way, then leave it (live again). */
  async scrubLine(page, p, selector = sparkline) {
    const box = await page.locator(selector).first().boundingBox();
    if (!box) throw new Error(`No box for ${selector}`);
    const y = box.y + box.height / 2;
    const at = (f) => box.x + box.width * f;
    await p.move(at(0.04), y, 600);
    await sleep(500);
    await p.move(at(0.4), y, 1500);
    await sleep(700);
    await p.move(at(0.96), y, 1800);
    await sleep(700);
    await p.move(at(0.55), y, 1000);
    await sleep(500);
    await p.move(at(0.55), y + 120, 500);
    await sleep(700);
  },
};

/**
 * Animation definitions: name -> { scene, first?(page) -> {x, y}, run(page, p), pointer?, webpMax? }.
 */
export const ANIMATIONS = {
  'light-drag': {
    scene: 'light',
    first: (page) => centerOf(page, slider).then((c) => ({ x: c.x + 120, y: c.y + 120 })),
    run: (page, p) => steps.dragSlider(page, p),
  },
  // The cover pill dragged and let go where it started (nothing is sent: the release equals the held position).
  'cover-drag': {
    scene: 'cover',
    first: (page) => centerOf(page, coverSlider).then((c) => ({ x: c.x + 120, y: c.y + 120 })),
    run: (page, p) => steps.dragSlider(page, p, coverSlider),
  },
  // The media card position bar dragged forward and let go: one seek, then the bar keeps ticking from the new position.
  'media-seek': {
    scene: 'media',
    query: { live: '1' },
    first: (page) => centerOf(page, seekSlider).then((c) => ({ x: c.x - 40, y: c.y + 90 })),
    run: (page, p) => steps.dragSeek(page, p),
  },
  // The sensor card line scrubbed: the pointer glides over it, the readout and the subline follow, then it returns to live.
  'sensor-scrub': {
    scene: 'sensor',
    query: { single: '1' },
    first: (page) => centerOf(page, sparkline).then((c) => ({ x: c.x, y: c.y + 110 })),
    run: (page, p) => steps.scrubLine(page, p),
  },
};

export async function renderAnimations(browser, base, out, only = []) {
  console.log('Animations');
  for (const [name, def] of Object.entries(ANIMATIONS)) {
    if (only.length && !only.includes(name)) continue;
    const page = await newPage(browser);
    try {
      await openScene(page, base, { scene: def.scene, theme: 'light', lang: 'en', cursor: '1', ...(def.query ?? {}) });
      await page.waitForTimeout(1200);
      const p = await pointer(page, def.first ? await def.first(page) : { x: -50, y: -50 });
      const cap = await startCapture(page, name);
      await sleep(HOLD + 300);
      if (def.pointer !== false) await p.show();
      await def.run(page, p);
      if (def.pointer !== false) await p.hide();
      await sleep(HOLD + 300);
      const done = await cap.stop();
      const gif = await encodeGif(done, join(out, `${name}.gif`));
      const webp = await encodeWebp(done, join(out, `${name}.webp`), def.webpMax ? { maxBytes: def.webpMax } : {});
      console.log(`  ${name}: ${done.frames.length} frames, gif ${gif.width}px ${gif.fps}fps ${mb(gif.size)} MB, webp ${webp.width}px ${webp.fps}fps ${mb(webp.size)} MB`);
    } finally {
      await page.context().close();
    }
  }
}
