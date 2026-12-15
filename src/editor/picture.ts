import { html } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type NormalizedPictureConfig } from '../cards/picture/config';
import type { PictureRatio } from '../cameras/picture';
import { LiquidHomeMediaEditor } from './camera';

/** Picture card editor: Setup (entity, image URL, name, aspect ratio and state badge), Actions and Look tabs. */
export class LiquidHomePictureCardEditor extends LiquidHomeMediaEditor<NormalizedPictureConfig> {
  protected readonly _card: CardKey = 'picture';

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedPictureConfig) {
    return pruneConfig(c as never);
  }

  protected _setup(cfg: NormalizedPictureConfig): unknown {
    const ratios: readonly (readonly [PictureRatio, string])[] = [
      ['auto', this._t('picture.editor.ratioAuto')],
      ['4:3', '4:3'],
      ['16:9', '16:9'],
      ['1:1', '1:1'],
    ];
    return [
      this._picker('entity', cfg.entity || undefined, {
        label: this._t('editor.entity'),
        domains: ['image', 'camera', 'person', 'sensor', 'binary_sensor'],
        onChange: (id) => this._fire({ entity: id ?? '' }),
      }),
      html`<span class="hint">${this._t('picture.editor.entityHint')}</span>`,
      html`<label class="field">
        <span class="lbl">${this._t('picture.editor.image')}</span>
        <input type="text" .value=${cfg.image} @change=${(e: Event) => this._fire({ image: (e.target as HTMLInputElement).value.trim() })} />
        <span class="hint">${this._t('picture.editor.imageHint')}</span>
      </label>`,
      this._name(cfg.name, cfg.entity),
      this._seg(this._t('picture.editor.ratio'), cfg.aspect_ratio, ratios, (aspect_ratio) => this._fire({ aspect_ratio })),
      this._switch(this._t('picture.editor.showState'), cfg.show_state, () => this._fire({ show_state: !cfg.show_state }), this._t('picture.editor.showStateHint')),
    ];
  }
}
