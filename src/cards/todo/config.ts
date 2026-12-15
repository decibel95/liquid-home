import { CARD_TYPES, CONFIG_VERSION } from '../../const';
import { defaultLook, pruneDefaults, withLook, type LookConfig, type RawConfig } from '../../config';
import { migrateConfig } from '../../migrate';
import { normalizeCompleted, type TodoCompleted } from '../../todos/model';

/** `todo.*` entity ids. */
export const isTodoEntity = (id: unknown): id is string => typeof id === 'string' && /^todo\.[a-z0-9_]+$/.test(id);

/** The todo card config. */
export interface TodoCardConfig {
  type: string;
  entity: string;
  name?: string;
  /** The Completed section: `collapsed` (a header with a count, opened on tap) or `hidden`. */
  completed?: TodoCompleted;
  /** The plus button in the header and the add field it opens. */
  show_add?: boolean;
  /** The due date of an item. */
  show_due?: boolean;
  look?: LookConfig;
  config_version?: number;
}

/** A config after normalizeConfig(): every option the card reads is filled in. */
export type NormalizedTodoConfig = Required<Pick<TodoCardConfig, 'type'>> & Omit<TodoCardConfig, 'entity' | 'completed' | 'show_add' | 'show_due'> & {
  entity: string;
  completed: TodoCompleted;
  show_add: boolean;
  show_due: boolean;
  look: Required<LookConfig>;
  config_version: number;
};

export const defaultConfig = {
  type: CARD_TYPES.todo,
  entity: '',
  completed: 'collapsed' as TodoCompleted,
  show_add: true,
  show_due: true,
  look: defaultLook,
  config_version: CONFIG_VERSION,
};

/** Migrated config with every default filled in (unknown keys are kept). */
export function normalizeConfig(raw: RawConfig): NormalizedTodoConfig {
  const cfg = migrateConfig({ type: defaultConfig.type, ...raw });
  return {
    ...cfg,
    type: cfg.type,
    entity: isTodoEntity(cfg.entity) ? cfg.entity : '',
    ...(typeof cfg.name === 'string' && cfg.name.trim() ? { name: cfg.name } : { name: undefined }),
    completed: normalizeCompleted(cfg.completed),
    show_add: cfg.show_add !== false,
    show_due: cfg.show_due !== false,
    look: withLook(cfg.look && typeof cfg.look === 'object' ? cfg.look : undefined),
    config_version: typeof cfg.config_version === 'number' ? cfg.config_version : CONFIG_VERSION,
  };
}

export const pruneConfig = (config: TodoCardConfig): Partial<TodoCardConfig> => pruneDefaults(config, defaultConfig);
