// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import '../../src/index';
import { CARD_TYPES, TAGS } from '../../src/const';
import { ACTION_EDITOR_TAG, LiquidHomeActionBlock } from '../../src/editor/actions';
import { makeMediaHass } from '../cards/room/helpers';

/**
 * The action editor block's tag is defined lazily (not at import, so the import-time tags stay the documented list) but
 * always before the first render: in the constructor of the tile and badge editors, guarded by `customElements.get`.
 * The order of the tests matters: the first one runs before any editor exists in this file.
 */

type AnyEl = HTMLElement & Record<string, any>;

describe('the action editor block tag (lazy, guarded, before the first render)', () => {
  it('is not defined at import; making a tile editor defines it at once, before the editor is connected or rendered', () => {
    expect(customElements.get(ACTION_EDITOR_TAG)).toBeUndefined();
    const el = document.createElement(TAGS.tileEditor) as AnyEl;
    expect(el.isConnected).toBe(false);
    expect(el.shadowRoot?.childElementCount ?? 0).toBe(0);
    expect(customElements.get(ACTION_EDITOR_TAG)).toBe(LiquidHomeActionBlock);
  });

  it.each([
    [TAGS.tileEditor, { type: CARD_TYPES.tile, entity: 'light.ceiling_lights' }],
    [TAGS.badgeEditor, { type: CARD_TYPES.badge, entity: 'light.ceiling_lights' }],
  ])('%s: every block in the first render is already the upgraded element', async (tag, config) => {
    const el = document.createElement(tag) as AnyEl;
    el.hass = makeMediaHass().hass;
    el.setConfig(config);
    document.body.append(el);
    await el.updateComplete;
    const blocks = [...el.shadowRoot!.querySelectorAll(ACTION_EDITOR_TAG)];
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) expect(b).toBeInstanceOf(LiquidHomeActionBlock);
    el.remove();
  });

  it('is defined once: later editors (tile and badge) find it and do not define it again', () => {
    const define = vi.spyOn(customElements, 'define');
    for (const tag of [TAGS.tileEditor, TAGS.badgeEditor, TAGS.tileEditor]) document.createElement(tag);
    expect(define.mock.calls.filter(([name]) => name === ACTION_EDITOR_TAG)).toHaveLength(0);
    define.mockRestore();
  });
});
