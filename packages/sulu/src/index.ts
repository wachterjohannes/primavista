import {
  alignment,
  autoformat,
  blockElement,
  blockquote,
  codeBlock,
  formatting,
  headings,
  history,
  horizontalRule,
  inlineElement,
  internalLinks,
  language,
  links,
  lists,
  pasteCleanup,
  tables,
  voidElement,
  type AutoformatOptions,
  type DiscardedElement,
  type EditorOptions,
  type HeadingsOptions,
  type InlineFormat,
  type InternalLinkDialogState,
  type InternalLinksOptions,
  type Language,
  type LinkDialogState,
  type ListTag,
  type PrimavistaPlugin,
} from '@primavista/core';
import type { SuluEnterMode } from './enterMode';

export {
  htmlToSuluValue,
  stripParagraphs,
  suluValueToHtml,
  wrapParagraphs,
  type SuluEnterMode,
} from './enterMode';

type HeadingLevel = NonNullable<HeadingsOptions['levels']>[number];

/** Custom element Sulu's MarkupBundle resolves when it renders a page. */
export const SULU_LINK_TAG = 'sulu-link';
/** Attribute `LinkTag::validateAll` sets to `unpublished` or `removed` when content loads into the admin. */
export const SULU_VALIDATION_ATTRIBUTE = 'sulu-validation-state';
/** Sulu's CKEditor setup wrote `_self` on every new link. */
export const SULU_DEFAULT_TARGET = '_self';
/** Prefix of the translation keys in Sulu's `admin.*.json`. */
export const SULU_TRANSLATION_PREFIX = 'sulu_admin.primavista.';

/**
 * A text editor config as Sulu 3.1 defines it under
 * `sulu_admin.text_editor.configs`: the elements the editor may produce,
 * the attributes it may write, and the enter mode. Nothing in it is specific
 * to an editor implementation, which is why Primavista can be driven by it.
 */
export interface SuluTextEditorConfig {
  tags: ReadonlyArray<string>;
  attributes: ReadonlyArray<string>;
  enterMode: SuluEnterMode;
}

const HEADING_TAGS: ReadonlyArray<HeadingLevel> = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

/** Sulu's shipped `default` config: the toolbar Sulu had before configs existed. */
export const SULU_DEFAULT_CONFIG: SuluTextEditorConfig = {
  enterMode: 'p',
  tags: ['h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'a', 'table', 'code'],
  attributes: ['style'],
};

/** Sulu's shipped `mini` config: inline markup only, paragraphs as line breaks. */
export const SULU_MINI_CONFIG: SuluTextEditorConfig = {
  enterMode: 'br',
  tags: ['a', 'strong', 'i'],
  attributes: [],
};

/** Heading levels the select offered before configs, `h1` was opt-in through `formats`. */
export const SULU_DEFAULT_FORMATS: ReadonlyArray<HeadingLevel> = ['h2', 'h3', 'h4', 'h5', 'h6'];

/** Inline format per tag key of a Sulu config. Italic is `i`, the element CKEditor produced. */
const INLINE_FORMATS: ReadonlyArray<[string, InlineFormat]> = [
  ['strong', 'bold'],
  ['i', 'italic'],
  ['u', 'underline'],
  ['s', 'strikethrough'],
  ['sub', 'subscript'],
  ['sup', 'superscript'],
  ['code', 'code'],
];

/**
 * The config a Sulu 3.0 property resolves to. The deprecated `formats`
 * param replaces the heading tags of the default config, `enter_mode`
 * overrides the enter mode. Same rules as Sulu 3.1's `resolveTextEditorConfig`.
 */
export function suluConfigFromLegacyOptions(options: {
  formats?: ReadonlyArray<string> | null;
  enterMode?: SuluEnterMode | null;
}): SuluTextEditorConfig {
  const base = SULU_DEFAULT_CONFIG;
  const formats = options.formats?.filter(isHeadingLevel);
  return {
    enterMode: options.enterMode ?? base.enterMode,
    attributes: base.attributes,
    tags: formats === undefined || options.formats?.length === 0
      ? base.tags
      : [...base.tags.filter((tag) => !isHeadingLevel(tag)), ...formats],
  };
}

export type SuluLinksOptions = Omit<InternalLinksOptions, 'tag' | 'validationAttribute'>;

/**
 * The core's internal links in Sulu's format:
 * `<sulu-link href="uuid?query#anchor" provider="page" target="_self" title="…" sulu-validation-state="…">`.
 * Providers are Sulu's link types (pages, media, articles, …).
 */
export function suluLinks(options: SuluLinksOptions): PrimavistaPlugin {
  return internalLinks({
    defaultTarget: SULU_DEFAULT_TARGET,
    ...options,
    tag: SULU_LINK_TAG,
    validationAttribute: SULU_VALIDATION_ATTRIBUTE,
  });
}

export interface SuluPluginsOptions {
  /** The property's text editor config. Defaults to Sulu's `default` config. */
  config?: SuluTextEditorConfig;
  /** One entry per link type from Sulu's `linkTypeRegistry`, without `external`. */
  providers: InternalLinksOptions['providers'];
  /** Languages the `lang` menu offers, for example the system's localizations. */
  languages?: ReadonlyArray<Language>;
  /** Sulu's `LinkTypeOverlay` for the provider. Without it the toolbar shows a plain form. */
  openInternalLinkDialog?: (state: InternalLinkDialogState) => void;
  /** Sulu's `ExternalLinkTypeOverlay`. Without it the toolbar shows a plain form. */
  openExternalLinkDialog?: (state: LinkDialogState) => void;
  /** Label of the balloon under an internal link. Defaults to `provider: href`. */
  describeInternalLink?: InternalLinksOptions['describe'];
  /**
   * Markdown-style typing shortcuts, limited to what the config allows. Off by
   * default, Sulu's CKEditor setup did not load its Autoformat plugin.
   */
  autoformat?: boolean | AutoformatOptions;
  /**
   * Plugins of the project, appended after the config-driven ones and before
   * paste cleanup. Sulu 3.0 has no config to name a tag, so this is the way
   * to add `blockquote()` or a custom plugin there.
   */
  plugins?: ReadonlyArray<PrimavistaPlugin>;
}

/**
 * The plugin list of Sulu's `text_editor` field for a config. Every tag and
 * attribute of the config switches on the plugin that produces it, in the
 * order of Sulu's CKEditor toolbar: heading, inline formats, lists, links,
 * alignment, language, table, then the tags Sulu's CKEditor never shipped
 * but projects added as plugins: `blockquote`, `pre` (code block) and `hr`.
 * Paste cleanup comes last and lets pasted content keep only what the config
 * allows.
 */
export function suluPlugins(options: SuluPluginsOptions): PrimavistaPlugin[] {
  const config = options.config ?? SULU_DEFAULT_CONFIG;
  const tags = new Set(config.tags);
  const attributes = new Set(config.attributes);
  const plugins: PrimavistaPlugin[] = [history()];

  const levels = HEADING_TAGS.filter((tag) => tags.has(tag));
  if (levels.length > 0) plugins.push(headings({ levels }));

  const formats = INLINE_FORMATS.filter(([tag]) => tags.has(tag)).map(([, format]) => format);
  if (formats.length > 0) plugins.push(formatting({ formats }));

  const listTypes: ListTag[] = (['ul', 'ol'] as const).filter((tag) => tags.has(tag));
  if (listTypes.length > 0) plugins.push(lists({ types: listTypes }));

  if (tags.has('a')) {
    const external: Parameters<typeof links>[0] = { defaultTarget: SULU_DEFAULT_TARGET };
    if (options.openExternalLinkDialog) external.openDialog = options.openExternalLinkDialog;
    const internal: SuluLinksOptions = { providers: options.providers };
    if (options.openInternalLinkDialog) internal.openDialog = options.openInternalLinkDialog;
    if (options.describeInternalLink) internal.describe = options.describeInternalLink;
    plugins.push(links(external), suluLinks(internal));
  }

  // `align` is the key of an earlier draft of sulu/sulu#9091, kept for configs written against it.
  if (attributes.has('style') || attributes.has('align')) plugins.push(alignment());
  if (attributes.has('lang')) plugins.push(language(options.languages ? { languages: options.languages } : {}));
  if (tags.has('table')) plugins.push(tables());
  if (tags.has('blockquote')) plugins.push(blockquote());
  if (tags.has('pre')) plugins.push(codeBlock());
  if (tags.has('hr')) plugins.push(horizontalRule());
  if (options.autoformat) plugins.push(autoformat(options.autoformat === true ? {} : options.autoformat));
  plugins.push(...(options.plugins ?? []));

  plugins.push(pasteCleanup());

  return plugins;
}

/**
 * Whether a project element shows up in the toolbar. Sulu 3.1 passes a text
 * editor config and an element needs its tag in it. Sulu 3.0 has no such
 * config, the adapter then builds the default one, whose tag list says
 * nothing about the project, so every element is offered.
 */
export function offersElement(context: { hasConfig: boolean; config?: { tags?: ReadonlyArray<string> } | null }, tag: string): boolean {
  if (!context.hasConfig) return true;
  const tags = context.config?.tags;
  return !Array.isArray(tags) || tags.includes(tag);
}

/** One entry of `primavista_sulu.elements`, the way the bundle sends it to the admin. */
export interface SuluElement {
  tag: string;
  class?: string | null;
  attributes?: ReadonlyArray<string>;
  label: string;
  /** `inline` marks text, `block` wraps paragraphs and other blocks, `void` is a placeholder without content. */
  kind?: 'inline' | 'block' | 'void';
}

/**
 * The plugin for an element a project declares in the bundle config. A void
 * element shows its label in the editor, the stored element stays empty.
 */
export function suluElement({ tag, class: className, attributes = [], label, kind = 'inline' }: SuluElement): PrimavistaPlugin {
  const options = {
    name: className ? `${tag}-${className}` : tag,
    tag,
    attributes,
    toolbar: { label },
    ...(className ? { className } : {}),
  };
  if (kind === 'block') return blockElement(options);
  if (kind === 'void') return voidElement({ ...options, render: (element) => { element.textContent = label; } });
  return inlineElement(options);
}

/** A readable name for a discarded element: `mark.yellow`, or `h2[id]` when only attributes go. */
export function describeDiscarded({ tag, className, attributes }: DiscardedElement): string {
  return attributes ? `${tag}${className ? `.${className}` : ''}[${attributes.join(' ')}]` : `${tag}${className ? `.${className}` : ''}`;
}

/**
 * What the server removes on save from the elements the editor cannot keep.
 * Sulu's data mapper sanitizes every editor value of a document when it is
 * saved, also one of a locked field. A field lock therefore only protects what
 * the server allows. The rest goes on the next save, for example markup from
 * CKEditor days that neither the editor nor the server knows.
 */
export function serverRemoves(
  discarded: ReadonlyArray<DiscardedElement>,
  allowed: { tags: ReadonlyArray<string>; attributes: ReadonlyArray<string> },
): DiscardedElement[] {
  return discarded.filter((entry) =>
    entry.attributes ? entry.attributes.some((name) => !allowed.attributes.includes(name)) : !allowed.tags.includes(entry.tag),
  );
}

/**
 * The elements the plugins write that the server would strip on save. A
 * plugin declares its markup in `schema`, the server allows tags through the
 * text editor config and `primavista_sulu`. Elements outside of that lose
 * their markup without a message, so the adapter warns with this list.
 */
export function unallowedElements(plugins: ReadonlyArray<PrimavistaPlugin>, allowedTags: Iterable<string>): string[] {
  const allowed = new Set(allowedTags);
  const tags = new Set<string>();
  for (const plugin of plugins) {
    for (const element of plugin.schema?.elements ?? []) {
      if (!allowed.has(element.tag)) tags.add(element.tag);
    }
  }
  return [...tags];
}

/**
 * Options that make the editor read and write HTML exactly like Sulu's
 * CKEditor 5 setup did: tables wrapped in `<figure class="table">` with a
 * `<thead>`, empty paragraphs as `&nbsp;`, and the Sulu theme from
 * `@primavista/sulu/sulu.css`. Spread it into the editor options.
 */
export function suluPreset(): Pick<EditorOptions, 'theme' | 'html'> {
  return {
    theme: 'sulu',
    html: {
      tableWrapper: 'figure',
      tableHeadSection: true,
      emptyParagraph: 'nbsp',
    },
  };
}

/** `toolbar.bold` becomes `sulu_admin.primavista.toolbar.bold`, the key in Sulu's translation files. */
export function suluTranslationKey(key: string): string {
  return SULU_TRANSLATION_PREFIX + key;
}

function isHeadingLevel(value: string): value is HeadingLevel {
  return /^h[1-6]$/.test(value);
}
