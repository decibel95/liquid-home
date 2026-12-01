import { expect, test, type Page } from 'playwright/test';
import { api, card, mountDevice, mountSensor, mountTile, openSensors, pathOf, report, reveal, spark } from './support/sensors';

/**
 * The history hub (plan 2.1.2, 2.14; GD14, GD15) seen from the websocket side: the built bundle on
 * test/e2e/pages/sensors.html over a scriptable connection. Subscription counts, the 5 s grace, the warm snapshot after
 * it, the rebuild after a reconnect with a fresh start_time, the fast retry after unknown_command, and the off-screen skip.
 * The clock is Playwright's (time flows and `runFor` jumps ahead), so the 5 s, 60 s and retry timers need no real wait.
 */
const T = 'sensor.multisensor_temperature';
const H = 'sensor.multisensor_humidity';
const P = 'sensor.multisensor_pressure';
const W = 'sensor.multisensor_power';
const FOUR = [T, H, P, W];

async function clocked(page: Page, query = ''): Promise<string[]> {
  await page.clock.install();
  return openSensors(page, query);
}

const open = async (page: Page) => (await report(page)).open;
const openEntities = async (page: Page) => (await open(page)).map((s) => s.entity).sort();
const run = (page: Page, ms: number) => page.clock.runFor(ms);

test.describe('subscription counts (GD15)', () => {
  test('12 sensor cards on 4 entities open 4 history streams, each with { resubscribe: false }', async ({ page }) => {
    const errors = await clocked(page);
    for (let i = 0; i < 12; i++) await mountSensor(page, { entity: FOUR[i % 4], width: 400 });
    await expect.poll(() => openEntities(page)).toEqual([H, P, T, W].sort());
    const subs = (await report(page)).subs;
    expect(subs).toHaveLength(4);
    for (const s of subs) expect(s.resubscribe, s.entity).toBe(false);
    expect(errors).toEqual([]);
  });

  test('tiles and a device on the same entities share those streams; only the rows nobody else draws add one each', async ({ page }) => {
    await clocked(page);
    for (let i = 0; i < 12; i++) await mountSensor(page, { entity: FOUR[i % 4], width: 400 });
    for (const e of FOUR) await mountTile(page, { entity: e, width: 220 });
    await expect.poll(async () => (await open(page)).length).toBe(4);
    // The Multisensor card draws 7 measurement rows in Sensors (Configuration and Diagnostic are folded): 4 of them are shared.
    await mountDevice(page, { device: 'multisensor', width: 400, id: 'dev' });
    await expect.poll(async () => (await open(page)).length).toBe(7);
    // Opening Diagnostic adds its two measurement rows (signal strength, link quality).
    await card(page, 'dev').locator('button.shead[aria-controls="fold-diagnostic"]').click();
    await expect.poll(async () => (await open(page)).length).toBe(9);
    expect((await report(page)).subs, 'no entity is subscribed twice').toHaveLength(9);
  });

  test('another window of the same entity is another key: 24 h and 12 h open two streams', async ({ page }) => {
    await clocked(page);
    await mountSensor(page, { entity: T, width: 400 });
    await mountSensor(page, { entity: T, config: { hours_to_show: 12 }, width: 400 });
    await expect.poll(async () => (await open(page)).length).toBe(2);
    const starts = (await open(page)).map((s) => s.start).sort((a, b) => a - b);
    expect(starts[1]! - starts[0]!, '12 h apart').toBeGreaterThan(11.9 * 3_600_000);
  });
});

test.describe('grace and warm snapshot (GD15, GD6)', () => {
  test('after the last card leaves the stream stays open for 5 s and closes after; a card back within 5 s opens nothing new', async ({ page }) => {
    await clocked(page);
    const id = await mountSensor(page, { entity: T, width: 400 });
    await expect.poll(async () => (await open(page)).length).toBe(1);
    await api(page, (s, id) => s.remove(id), id);
    await run(page, 4000);
    let r = await report(page);
    expect(r.open, 'still open 4 s after the last card left').toHaveLength(1);
    expect(r.subs[0]!.unsubscribeCalls).toBe(0);
    const back = await mountSensor(page, { entity: T, width: 400 });
    await expect(spark(page, back)).toHaveAttribute('aria-label', /from .* to /);
    r = await report(page);
    expect(r.subs, 'the grace key was reused, nothing new was opened').toHaveLength(1);
    // Leaves again: now it really closes after the grace.
    await api(page, (s, id) => s.remove(id), back);
    await run(page, 5600);
    await expect.poll(async () => (await report(page)).subs[0]!.unsubscribeCalls).toBe(1);
    expect((await report(page)).open).toHaveLength(0);
  });

  test('re-acquired after the grace the key opens a new stream, but the warm line is on screen at once (no empty flash)', async ({ page }) => {
    await clocked(page);
    const id = await mountSensor(page, { entity: T, width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    const line = await pathOf(page, id);
    await api(page, (s, id) => s.remove(id), id);
    await run(page, 6000);
    await expect.poll(async () => (await report(page)).open.length).toBe(0);
    // The new stream's first answer is held back: what shows is the warm snapshot.
    await api(page, (s) => {
      s.conn.hold = true;
    });
    const again = await mountSensor(page, { entity: T, width: 400 });
    await expect.poll(async () => (await report(page)).subs.length).toBe(2);
    await expect(spark(page, again)).toHaveAttribute('aria-label', /from .* to /);
    expect(await pathOf(page, again), 'the warm line, not the empty block').not.toBe('');
    expect((await pathOf(page, again)).length).toBeGreaterThan(40);
    expect(line.length).toBeGreaterThan(40);
    await api(page, (s) => s.conn.release());
    await expect(spark(page, again)).toHaveAttribute('aria-label', /from .* to /);
  });

  test('the warm snapshot is dropped after 60 s: a card then starts with the empty block', async ({ page }) => {
    await clocked(page);
    const id = await mountSensor(page, { entity: T, width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    await api(page, (s, id) => s.remove(id), id);
    await run(page, 5500);
    await run(page, 61_000);
    await api(page, (s) => {
      s.conn.hold = true;
    });
    const again = await mountSensor(page, { entity: T, width: 400 });
    await expect(spark(page, again)).toHaveAttribute('aria-label', /no history in the last 24 hours/);
    expect(await pathOf(page, again)).toBe('');
  });
});

test.describe('reconnect (GD6, GD15)', () => {
  test('disconnected drops the streams without calling them; ready subscribes afresh with a later start_time, and the line stays on screen meanwhile', async ({ page }) => {
    const errors = await clocked(page);
    const id = await mountSensor(page, { entity: T, width: 400 });
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    const first = (await report(page)).subs[0]!;
    // The 60 s tick slid the window while 90 s went by; the line is read once the socket is down.
    await run(page, 90_000);
    await api(page, (s) => s.conn.disconnect());
    await run(page, 3000);
    const line = await pathOf(page, id);
    expect(line.length).toBeGreaterThan(40);
    let r = await report(page);
    expect(r.subs, 'nothing was subscribed while the socket was down').toHaveLength(1);
    expect(r.attemptsWhileDown).toBe(0);
    expect(r.subs[0]!.unsubscribeCalls, 'the old unsubscribe is never called (ids restart on the new socket)').toBe(0);
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    // The first answer of the rebuilt stream is held back: the old line must stay (no empty flash).
    await api(page, (s) => {
      s.conn.hold = true;
      s.conn.reconnect();
    });
    await expect.poll(async () => (await report(page)).subs.length).toBe(2);
    r = await report(page);
    const second = r.subs[1]!;
    expect(second.resubscribe).toBe(false);
    expect(second.start, 'a fresh start_time, 90 s later').toBeGreaterThan(first.start + 85_000);
    expect(second.socket).toBeGreaterThan(first.socket);
    expect(await pathOf(page, id), 'the old line is still drawn while the rebuild is pending').toBe(line);
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    await api(page, (s) => s.conn.release());
    await expect.poll(() => pathOf(page, id)).not.toBe('');
    r = await report(page);
    expect(r.open).toHaveLength(1);
    expect(r.attemptsWhileDown).toBe(0);
    expect(errors).toEqual([]);
  });

  test('a card mounted while the socket is down subscribes only after ready', async ({ page }) => {
    await clocked(page);
    await api(page, (s) => s.conn.disconnect());
    const id = await mountSensor(page, { entity: T, width: 400 });
    await run(page, 3000);
    let r = await report(page);
    expect(r.subs).toHaveLength(0);
    expect(r.attemptsWhileDown).toBe(0);
    await api(page, (s) => s.conn.reconnect());
    await expect.poll(async () => (await report(page)).open.length).toBe(1);
    r = await report(page);
    expect(r.attemptsWhileDown).toBe(0);
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
  });
});

test.describe('history not loaded yet (unknown_command)', () => {
  const attempts = async (page: Page) => (await report(page)).subs.length;

  test('retries after 2, 4 and 8 s, then draws the line once history answers', async ({ page }) => {
    await clocked(page);
    await api(page, (s) => {
      s.conn.historyError = { code: 'unknown_command', message: 'Unknown command.' };
    });
    const id = await mountSensor(page, { entity: T, width: 400 });
    await expect.poll(() => attempts(page)).toBe(1);
    await expect(spark(page, id)).toHaveAttribute('aria-label', /no history/);
    await run(page, 1500);
    expect(await attempts(page), '1.5 s: not yet').toBe(1);
    await run(page, 800);
    await expect.poll(() => attempts(page), { message: '2.3 s: first retry' }).toBe(2);
    await run(page, 3500);
    expect(await attempts(page), '5.8 s: second retry (4 s later) not yet').toBe(2);
    await run(page, 800);
    await expect.poll(() => attempts(page), { message: '6.6 s: second retry' }).toBe(3);
    await run(page, 7000);
    expect(await attempts(page), '13.6 s: third retry (8 s later) not yet').toBe(3);
    await run(page, 1000);
    await expect.poll(() => attempts(page), { message: '14.6 s: third retry' }).toBe(4);
    // History is loaded now: the next retry (16 s later) draws the line.
    await api(page, (s) => {
      s.conn.historyError = null;
    });
    await run(page, 16_500);
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    expect(await pathOf(page, id)).not.toBe('');
  });

  test('retries at once when hass.config.components gains history', async ({ page }) => {
    await clocked(page);
    await api(page, (s) => {
      s.conn.historyError = { code: 'unknown_command', message: 'Unknown command.' };
      s.setComponents(['recorder']);
    });
    const id = await mountSensor(page, { entity: T, width: 400 });
    await expect.poll(() => attempts(page)).toBe(1);
    await api(page, (s) => {
      s.conn.historyError = null;
      s.setComponents(['recorder', 'history']);
    });
    // No timer ran: the new component list alone retried.
    await expect(spark(page, id)).toHaveAttribute('aria-label', /from .* to /);
    expect(await attempts(page)).toBe(2);
  });
});

test.describe('off-screen skip and the once-per-frame notification (GD14)', () => {
  /** A card on screen (`a`), a spacer of 2400 px and a card below it (`b`), both on the temperature entity. */
  async function twoCards(page: Page) {
    await openSensors(page);
    const a = await mountSensor(page, { entity: T, width: 400, id: 'a' });
    await api(page, (s) => s.spacer());
    const b = await mountSensor(page, { entity: T, width: 400, id: 'b' });
    await expect(spark(page, a)).toHaveAttribute('aria-label', /from .* to /);
    await expect(spark(page, b)).toHaveAttribute('aria-label', /from .* to /);
    await page.waitForTimeout(500);
    return { a, b };
  }
  const pushPoints = (page: Page, n: number) =>
    page.evaluate((count) => {
      const s = (window as unknown as { __s: { conn: { push(id: string, v: string): number } } }).__s;
      for (let i = 0; i < count; i++) s.conn.push('sensor.multisensor_temperature', String(21 + i / 10));
    }, n);
  const frames = (page: Page, n: number) => page.evaluate((count) => new Promise<void>((done) => { let i = 0; const f = () => (++i >= count ? done() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

  test('a card outside the viewport redraws 0 times for live points and once when it scrolls in', async ({ page }) => {
    const { a, b } = await twoCards(page);
    const b0 = await api(page, (s, id) => s.updates(id), b);
    const a0 = await api(page, (s, id) => s.updates(id), a);
    await pushPoints(page, 25);
    await frames(page, 4);
    expect(await api(page, (s, id) => s.updates(id), b), 'off-screen: no redraw').toBe(b0);
    expect(await api(page, (s, id) => s.updates(id), a), 'on-screen card does redraw').toBeGreaterThan(a0);
    const before = await pathOf(page, b);
    await reveal(page, b);
    await frames(page, 4);
    expect(await api(page, (s, id) => s.updates(id), b) - b0, 'one redraw on entry').toBe(1);
    expect(await pathOf(page, b), 'the entry redraw carries the live points collected meanwhile').not.toBe(before);
    // Out again: silent again.
    const b1 = await api(page, (s, id) => s.updates(id), b);
    await page.evaluate(() => scrollTo(0, 0));
    await frames(page, 3);
    await pushPoints(page, 10);
    await frames(page, 3);
    expect(await api(page, (s, id) => s.updates(id), b)).toBe(b1);
  });

  test('without IntersectionObserver the same card redraws for live points (the skip is what keeps it quiet)', async ({ page }) => {
    await openSensors(page, 'ro=0');
    await mountSensor(page, { entity: T, width: 400, id: 'a' });
    await api(page, (s) => s.spacer());
    const b = await mountSensor(page, { entity: T, width: 400, id: 'b' });
    await expect(spark(page, b)).toHaveAttribute('aria-label', /from .* to /);
    await page.waitForTimeout(500);
    const b0 = await api(page, (s, id) => s.updates(id), b);
    await pushPoints(page, 25);
    await frames(page, 4);
    expect(await api(page, (s, id) => s.updates(id), b)).toBeGreaterThan(b0);
  });

  test('25 live points in one task notify the visible card once, not 25 times', async ({ page }) => {
    const { a } = await twoCards(page);
    await frames(page, 3);
    const a0 = await api(page, (s, id) => s.updates(id), a);
    await pushPoints(page, 25);
    await frames(page, 4);
    expect(await api(page, (s, id) => s.updates(id), a) - a0).toBe(1);
  });

  test('live points arrive at most once per frame over a second of 1 point per 10 ms', async ({ page }) => {
    const { a } = await twoCards(page);
    const a0 = await api(page, (s, id) => s.updates(id), a);
    const frameCount = await page.evaluate(
      () =>
        new Promise<number>((done) => {
          const s = (window as unknown as { __s: { conn: { push(id: string, v: string): number } } }).__s;
          let frames = 0;
          const tick = () => frames++;
          const loop = () => {
            tick();
            requestAnimationFrame(loop);
          };
          requestAnimationFrame(loop);
          let n = 0;
          const timer = setInterval(() => {
            s.conn.push('sensor.multisensor_temperature', String(22 + (n++ % 7) / 10));
            if (n >= 100) {
              clearInterval(timer);
              setTimeout(() => done(frames), 100);
            }
          }, 10);
        }),
    );
    const updates = (await api(page, (s, id) => s.updates(id), a)) - a0;
    expect(updates, `${updates} updates in ${frameCount} frames`).toBeLessThanOrEqual(frameCount);
    expect(updates).toBeGreaterThan(0);
  });
});
