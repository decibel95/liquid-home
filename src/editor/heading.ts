import { html, nothing } from 'lit';
import type { CardKey } from '../const';
import type { RawConfig } from '../config';
import { normalizeConfig, pruneConfig, type HeadingRight, type NormalizedHeadingConfig } from '../cards/heading/config';
import { LiquidHomeListEditor } from './chips';
import type { TabDef } from './big';

/** Setup and Look (the prototype's heading editor has no tabs; the shared tab row keeps the docs link). */
const TABS: readonly TabDef[] = [
  ['setup', 'editor.tabSetup', 'entity'],
  ['look', 'editor.tabLook', 'look'],
];

/**
 * Heading card editor (P7-CHO-4, P7-TOK-3): the title, the style (Title or Subtitle), the icon, the path the title opens
 * (with a chevron), and the right side: None, Text (an entity), Figures (sensors) or Badges.
 */
export class LiquidHomeHeadingCardEditor extends LiquidHomeListEditor<NormalizedHeadingConfig> {
  protected readonly _card: CardKey = 'heading';

  protected override get _tabs(): readonly TabDef[] {
    return TABS;
  }

  protected _normalize(raw: RawConfig) {
    return normalizeConfig(raw);
  }

  protected _prune(c: NormalizedHeadingConfig) {
    return pruneConfig(c as never);
  }

  /** Glass only (the title has no glass behind it); badges bring blur and motion with them, so then the whole Look shows. */
  protected override _look(look: import('../config').LookConfig | undefined) {
    if (this._config?.right === 'badges') return super._look(look);
    const glass = look?.glass ?? 'theme';
    return this._seg(
      this._t('core.editor.glass'),
      glass,
      [
        ['theme', this._t('core.editor.glassAuto')],
        ['dark', this._t('core.editor.glassDark')],
        ['light', this._t('core.editor.glassLight')],
      ] as const,
      (g) => this._fire((c) => ({ ...c, look: { ...c.look, glass: g } })),
    );
  }

  protected _setup(cfg: NormalizedHeadingConfig): unknown {
    const rights: readonly (readonly [HeadingRight, string])[] = [
      ['none', this._t('heading.editor.rightNone')],
      ['text', this._t('heading.editor.rightText')],
      ['figures', this._t('heading.editor.rightFigures')],
      ['badges', this._t('heading.editor.rightBadges')],
    ];
    return [
      html`<label class="field">
        <span class="lbl">${this._t('heading.editor.title')}</span>
        <input type="text" .value=${cfg.title} @change=${(e: Event) => this._fire({ title: (e.target as HTMLInputElement).value })} />
        <span class="hint">${this._t('heading.editor.titleHint')}</span>
      </label>`,
      this._seg(this._t('heading.editor.style'), cfg.style, [
        ['title', this._t('heading.editor.styleTitle')],
        ['subtitle', this._t('heading.editor.styleSubtitle')],
      ] as const, (style) => this._fire({ style })),
      this._picker('icon', cfg.icon, {
        label: this._t('editor.icon'),
        placeholder: this._t('editor.iconHint'),
        onChange: (icon) => this._fire({ icon: icon?.trim() || undefined }),
      }),
      html`<label class="field">
        <span class="lbl">${this._t('heading.editor.navigationPath')}</span>
        <input type="text" data-nav .value=${cfg.navigation_path ?? ''} placeholder="/lovelace/living-room" @change=${(e: Event) => this._fire({ navigation_path: (e.target as HTMLInputElement).value.trim() || undefined })} />
        <span class="hint">${this._t('heading.editor.navigationHint')}</span>
      </label>`,
      this._seg(this._t('heading.editor.right'), cfg.right, rights, (right) => this._fire({ right })),
      cfg.right === 'text'
        ? this._picker('entity', cfg.text_entity, {
            label: this._t('heading.editor.textEntity'),
            domains: [],
            hint: this._t('heading.editor.textEntityHint'),
            onChange: (id) => this._fire({ text_entity: id }),
          })
        : nothing,
      cfg.right === 'figures'
        ? this._itemList({
            key: 'figures',
            label: this._t('heading.editor.figures'),
            addLabel: this._t('heading.editor.addFigure'),
            hint: this._t('heading.editor.figuresHint'),
            items: cfg.figures ?? [],
            domains: ['sensor', 'binary_sensor'],
            onChange: (items) => this._fire({ figures: items as string[] }),
          })
        : nothing,
      cfg.right === 'badges'
        ? this._itemList({
            key: 'badges',
            label: this._t('heading.editor.badges'),
            addLabel: this._t('chips.editor.addEntity'),
            hint: this._t('chips.editor.hint'),
            items: cfg.badges ?? [],
            domains: [],
            onChange: (badges) => this._fire({ badges }),
          })
        : nothing,
    ];
  }
}
