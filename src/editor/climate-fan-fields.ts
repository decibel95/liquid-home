import { html, type TemplateResult } from 'lit';
import type { FanLabels } from '../climate/ui/fan-row';

/** What the Fan modes switch and the labels choice of the cluster and tile editors need from their editor. */
export interface FanFieldsInput {
  t: (key: string, vars?: Record<string, string | number>) => string;
  seg: (label: string, opts: [FanLabels, string][], current: FanLabels, pick: (v: FanLabels) => void) => TemplateResult;
  show: boolean;
  labels: FanLabels;
  /** Some climate entity of the card offers fan modes: without it the switch cannot be turned on. */
  supported: boolean;
  /** Replaces the "not supported" line (the cluster: "2 of 3 rooms"). */
  note?: string;
  set: (patch: { show_fan_modes?: boolean; fan_labels?: FanLabels }) => void;
}

/** The Fan modes switch (show_fan_modes, off by default) and the Fan labels choice (fan_labels, automatic by default). */
export function fanFields(i: FanFieldsInput): TemplateResult {
  const label = i.t('editor.fanModes');
  const on = i.show && i.supported;
  return html`<div class="row">
      <span class="grow name">${label}</span>
      <span class="hint">${i.note ?? (i.supported ? i.t('editor.fanModesHint') : i.t('editor.notSupported'))}</span>
      <button
        class="sw ${on ? 'on' : ''}"
        role="switch"
        aria-checked=${on ? 'true' : 'false'}
        aria-label=${label}
        ?disabled=${!i.supported}
        @click=${() => i.set({ show_fan_modes: !i.show })}
      >
        <span></span>
      </button>
    </div>
    ${i.seg(
      i.t('editor.fanLabels'),
      [
        ['auto', i.t('editor.fanLabelsAuto')],
        ['full', i.t('editor.fanLabelsFull')],
      ],
      i.labels,
      (v) => i.set({ fan_labels: v }),
    )}
    <span class="hint">${i.t('editor.fanLabelsHint')}</span>`;
}
