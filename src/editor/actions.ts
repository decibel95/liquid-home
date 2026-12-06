import { html, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { helpLink, LiquidActionEditorBase, type ActionEditorSpec, type ActionKey, type ActionValue } from '@decibel95/liquid-core';
import { DOCS_URL, type CardKey } from '../const';
import type { RawConfig } from '../config';
import { LiquidHomeEditor } from './base';
import { PICKER_TAGS } from './pickers';

/** One action editor (core ActionEditorSpec): its key, the actions offered, what an unset key means and its docs slug. */
export type ActionSpec = ActionEditorSpec;

/** The tag of Home's action editor block: core LiquidActionEditorBase under the `liquid-home-` prefix (D-5, D-9). */
export const ACTION_EDITOR_TAG = 'liquid-home-action-editor';

/**
 * Home's action editor block: core's (select, the fields of the picked action, the confirmation), with the (?) link of
 * Home's docs next to the label core draws from the spec key (RC3: renderHelp gets the translated label).
 */
export class LiquidHomeActionBlock extends LiquidActionEditorBase {
  /** The docs page of the card the block edits (tile or badge). */
  @property({ attribute: false }) card: CardKey = 'tile';

  protected override renderHelp(spec: ActionEditorSpec, label: string): unknown {
    return helpLink(DOCS_URL, this.card, spec.docs, label, (key, vars) => this.tr(key, vars));
  }
}

/**
 * Defined when the first editor with action fields is made, not at import, so the bundle's import-time tags stay the
 * documented list (test/register.test.ts). Guarded: a second bundle on the page reuses the first definition.
 */
function defineBlock(): void {
  if (!customElements.get(ACTION_EDITOR_TAG)) customElements.define(ACTION_EDITOR_TAG, LiquidHomeActionBlock);
}

/**
 * The editors with action fields (tile and badge): each action key is one core action editor block (D-9). The block
 * owns its fields and drafts and emits `value-changed` per key; this editor writes that key (undefined deletes it). A
 * change that leaves the value as it is emits nothing (core). The data draft lives in the block, so a block that stays
 * mounted keeps it (GD7-16).
 */
export abstract class LiquidHomeActionEditor<C extends RawConfig> extends LiquidHomeEditor<C> {
  constructor() {
    super();
    defineBlock();
  }

  /** The block of `spec.key`: the configured value (normalized, so a domain default reads as such), Home's strings and pickers. */
  protected _actionField(spec: ActionSpec): TemplateResult {
    const value = (this._config as RawConfig | undefined)?.[spec.key] as ActionValue | undefined;
    return html`<liquid-home-action-editor
      data-key=${spec.key}
      .hass=${this.hass}
      .t=${this._t}
      .card=${this._card}
      .spec=${spec}
      .value=${value}
      .tags=${PICKER_TAGS}
      @value-changed=${(e: CustomEvent<{ value?: ActionValue }>) => this._actionChanged(spec.key, e)}
    ></liquid-home-action-editor>`;
  }

  /** One block's change: that key only, stopped here so HA's dialog sees only config-changed. */
  private _actionChanged(key: ActionKey, e: CustomEvent<{ value?: ActionValue }>): void {
    e.stopPropagation();
    this._fire({ [key]: e.detail?.value } as RawConfig as Partial<C>);
  }
}
