import { $getRoot, $isElementNode, $isTextNode, PASTE_COMMAND, type LexicalNode } from 'lexical';
import { createEditor, type InternalLinkDialogState, type PrimavistaEditor } from '@primavista/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  htmlToSuluValue,
  describeDiscarded,
  offersElement,
  serverRemoves,
  stripParagraphs,
  SULU_DEFAULT_CONFIG,
  SULU_DEFAULT_FORMATS,
  SULU_MINI_CONFIG,
  suluConfigFromLegacyOptions,
  suluElement,
  suluLinks,
  suluPlugins,
  unallowedElements,
  suluPreset,
  suluTranslationKey,
  suluValueToHtml,
  wrapParagraphs,
} from '../src';

const providers = [
  { key: 'page', label: 'Page' },
  { key: 'media', label: 'Media' },
];

let active: { editor: PrimavistaEditor; container: HTMLElement } | null = null;

function mount(options: Parameters<typeof createEditor>[1] = {}): { editor: PrimavistaEditor; container: HTMLElement } {
  const container = document.createElement('div');
  document.body.appendChild(container);
  active = { editor: createEditor(container, options), container };
  return active;
}

afterEach(() => {
  active?.editor.destroy();
  active?.container.remove();
  active = null;
});

function ids(editor: PrimavistaEditor): string[] {
  return Array.from(editor.toolbar.element.querySelectorAll('[data-pv-item]')).map((el) => el.getAttribute('data-pv-item') ?? '');
}

function selectAll(editor: PrimavistaEditor): void {
  editor.lexical.update(
    () => {
      const texts: LexicalNode[] = [];
      const walk = (node: LexicalNode): void => {
        if ($isTextNode(node)) texts.push(node);
        if ($isElementNode(node)) node.getChildren().forEach(walk);
      };
      walk($getRoot());
      const first = texts[0];
      const last = texts[texts.length - 1];
      if (first && last && $isTextNode(first) && $isTextNode(last)) {
        const selection = first.select(0, 0);
        selection.focus.set(last.getKey(), last.getTextContentSize(), 'text');
      }
    },
    { discrete: true },
  );
}

/** A paste event as far as the paste cleanup reads it. */
function clipboardEvent(data: Record<string, string>): ClipboardEvent {
  const clipboardData = { types: Object.keys(data), files: [], getData: (type: string) => data[type] ?? '' };
  return { clipboardData, preventDefault: () => {} } as unknown as ClipboardEvent;
}

describe('sulu links', () => {
  it('round-trips sulu-link markup with the validation state', () => {
    const html =
      '<p>See <sulu-link href="abc-123?x=1#top" provider="page" target="_self" title="Home" sulu-validation-state="unpublished">home</sulu-link>.</p>';
    const { editor } = mount({ initialHtml: html, plugins: [suluLinks({ providers })] });
    expect(editor.getHtml()).toBe(html);
    const anchor = editor.contentElement.querySelector('a.pv-internal-link')!;
    expect(anchor.getAttribute('data-provider')).toBe('page');
    expect(anchor.getAttribute('data-validation-state')).toBe('unpublished');
  });

  it('writes _self on new links and hands the dialog to the host', () => {
    const openDialog = vi.fn();
    const { editor } = mount({ initialHtml: '<p>Contact</p>', plugins: [suluLinks({ providers, openDialog })] });
    selectAll(editor);
    editor.toolbar.element.querySelector<HTMLButtonElement>('[data-pv-item="internal-link"]')!.click();
    editor.toolbar.element.querySelector<HTMLButtonElement>('.pv-menu [data-pv-option="media"]')!.click();
    const state = openDialog.mock.calls[0]![0] as InternalLinkDialogState;
    expect(state.target).toBe('_self');
    state.apply({ href: 42, anchor: 'sec', target: state.target, title: 'Brochure' });
    expect(editor.getHtml()).toBe('<p><sulu-link href="42#sec" provider="media" target="_self" title="Brochure">Contact</sulu-link></p>');
  });
});

describe('sulu plugins', () => {
  it('builds the toolbar of the default config in the order of the CKEditor toolbar', () => {
    const { editor } = mount({ plugins: suluPlugins({ providers }) });
    expect(ids(editor)).toEqual([
      'undo',
      'redo',
      'block-type',
      'bold',
      'italic',
      'underline',
      'strikethrough',
      'subscript',
      'superscript',
      'code',
      'bullet-list',
      'numbered-list',
      'link',
      'internal-link',
      'align-left',
      'align-center',
      'align-right',
      'align-justify',
      'insert-table',
      'table-row-after',
      'table-column-after',
      'table-row-delete',
      'table-column-delete',
      'table-merge-cells',
      'table-split-cell',
      'table-delete',
    ]);
    const levels = Array.from(editor.toolbar.element.querySelectorAll<HTMLOptionElement>('[data-pv-item="block-type"] option')).map((o) => o.value);
    expect(levels).toEqual(['paragraph', ...SULU_DEFAULT_FORMATS]);
  });

  it('switches plugins on and off per tag and attribute', () => {
    const { editor } = mount({ plugins: suluPlugins({ providers, config: SULU_MINI_CONFIG }) });
    expect(ids(editor)).toEqual(['undo', 'redo', 'bold', 'italic', 'link', 'internal-link']);
  });

  it('adds block quote, code block and horizontal rule for their tags', () => {
    const config = { ...SULU_MINI_CONFIG, tags: ['blockquote', 'pre', 'hr'] };
    const { editor } = mount({ initialHtml: '<blockquote><p>q</p></blockquote><pre><code>c</code></pre><hr>', plugins: suluPlugins({ providers, config }) });
    expect(ids(editor)).toEqual(['undo', 'redo', 'blockquote', 'code-block', 'horizontal-rule']);
    expect(editor.getHtml()).toBe('<blockquote><p>q</p></blockquote><pre><code>c</code></pre><hr>');
  });

  it('appends the plugins of the project before paste cleanup', () => {
    const names = suluPlugins({ providers, plugins: [{ name: 'custom' }] }).map((p) => p.name);
    expect(names.slice(-2)).toEqual(['custom', 'paste-cleanup']);
  });

  it('adds alignment for the style attribute and the earlier align key', () => {
    for (const attribute of ['style', 'align']) {
      const names = suluPlugins({ providers, config: { ...SULU_MINI_CONFIG, attributes: [attribute] } }).map((p) => p.name);
      expect(names).toContain('alignment');
    }
    expect(suluPlugins({ providers, config: SULU_MINI_CONFIG }).map((p) => p.name)).not.toContain('alignment');
  });

  it('adds autoformat only on request', () => {
    expect(suluPlugins({ providers }).map((p) => p.name)).not.toContain('autoformat');
    expect(suluPlugins({ providers, autoformat: true }).map((p) => p.name)).toContain('autoformat');
    expect(suluPlugins({ providers, autoformat: { inline: false } }).map((p) => p.name)).toContain('autoformat');
  });

  it('adds the language menu for the lang attribute with the given languages', () => {
    const config = { ...SULU_DEFAULT_CONFIG, tags: ['ol', 'strong'], attributes: ['lang'] };
    const { editor } = mount({
      initialHtml: '<p>Hallo</p>',
      plugins: suluPlugins({ providers, config, languages: [{ code: 'de-AT', label: 'Deutsch (Österreich)' }] }),
    });
    expect(ids(editor)).toEqual(['undo', 'redo', 'bold', 'numbered-list', 'language']);
    selectAll(editor);
    editor.toolbar.element.querySelector<HTMLButtonElement>('[data-pv-item="language"]')!.click();
    const entries = Array.from(editor.toolbar.element.querySelectorAll<HTMLButtonElement>('.pv-menu-item')).map((e) => e.textContent);
    expect(entries).toEqual(['Deutsch (Österreich)', 'Remove language']);
    editor.toolbar.element.querySelector<HTMLButtonElement>('.pv-menu [data-pv-option="de-AT"]')!.click();
    expect(editor.getHtml()).toBe('<p><span lang="de-AT">Hallo</span></p>');
  });

  it('cleans pasted content down to what the config allows', () => {
    const { editor } = mount({ plugins: suluPlugins({ providers, config: SULU_MINI_CONFIG }) });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    const html =
      '<h2 class="title">Title</h2><p style="text-align:center"><span style="font-weight:700">Bold</span>, <u>underlined</u> and ' +
      '<span style="font-style:italic">italic</span></p><ul><li>Item</li></ul>';
    editor.lexical.dispatchCommand(PASTE_COMMAND, clipboardEvent({ 'text/html': html, 'text/plain': 'Title' }));
    expect(editor.getHtml()).toBe('<p>Title</p><p><strong>Bold</strong>, underlined and <em>italic</em></p><p>Item</p>');
  });

  it('keeps sulu links when only HTML is on the clipboard', () => {
    const { editor } = mount({ plugins: suluPlugins({ providers, config: SULU_DEFAULT_CONFIG }) });
    editor.lexical.update(() => $getRoot().selectEnd(), { discrete: true });
    const html = '<p>See <sulu-link href="abc-123" provider="page" target="_self" sulu-validation-state="unpublished">home</sulu-link>.</p>';
    editor.lexical.dispatchCommand(PASTE_COMMAND, clipboardEvent({ 'text/html': html, 'text/plain': 'See home.' }));
    expect(editor.getHtml()).toBe(html);
  });

  it('maps the legacy formats and enter_mode params to a config', () => {
    expect(suluConfigFromLegacyOptions({})).toEqual(SULU_DEFAULT_CONFIG);
    expect(suluConfigFromLegacyOptions({ formats: ['h1', 'h2', 'table'], enterMode: 'br' })).toEqual({
      enterMode: 'br',
      attributes: ['style'],
      tags: ['strong', 'i', 'u', 's', 'sub', 'sup', 'ul', 'ol', 'a', 'table', 'code', 'h1', 'h2'],
    });
    expect(suluConfigFromLegacyOptions({ formats: [] }).tags).toEqual(SULU_DEFAULT_CONFIG.tags);
    const { editor } = mount({
      initialHtml: '<h3>Three</h3>',
      plugins: suluPlugins({ providers, config: suluConfigFromLegacyOptions({ formats: ['h1', 'h2'] }) }),
    });
    const levels = Array.from(editor.toolbar.element.querySelectorAll<HTMLOptionElement>('[data-pv-item="block-type"] option')).map((o) => o.value);
    expect(levels).toEqual(['paragraph', 'h1', 'h2']);
    expect(editor.getHtml()).toBe('<p>Three</p>');
  });
});

describe('sulu preset', () => {
  it('writes CKEditor markup and uses the sulu theme', () => {
    const ck = '<figure class="table"><table><thead><tr><th>A</th></tr></thead><tbody><tr><td>1</td></tr></tbody></table></figure>';
    const { editor } = mount({ initialHtml: ck, ...suluPreset() });
    expect(editor.getHtml()).toBe(ck);
    expect(editor.element.classList.contains('pv-theme-sulu')).toBe(true);
  });
});

describe('enter mode and value mapping', () => {
  it('matches the Sulu algorithm', () => {
    expect(stripParagraphs('<p>only</p>')).toBe('only');
    expect(stripParagraphs('<p>a</p><p>b</p>')).toBe('<!--p-->a<!--/p--><br></br><!--p-->b<!--/p-->');
    expect(wrapParagraphs('only')).toBe('<p>only</p>');
    expect(wrapParagraphs('<!--p-->a<!--/p--><br></br><!--p-->b<!--/p-->')).toBe('<p>a</p><p>b</p>');
    expect(wrapParagraphs(stripParagraphs('<p>a <strong>b</strong></p><p>c</p>'))).toBe('<p>a <strong>b</strong></p><p>c</p>');
  });

  it('maps empty values both ways', () => {
    expect(suluValueToHtml(undefined)).toBe('');
    expect(suluValueToHtml('<p>x</p>')).toBe('<p>x</p>');
    expect(suluValueToHtml('a<br></br>', 'br')).toBe('<p>a<br></br></p>');
    expect(htmlToSuluValue('')).toBeUndefined();
    expect(htmlToSuluValue('<p>a</p><p>b</p>', 'br')).toBe('<!--p-->a<!--/p--><br></br><!--p-->b<!--/p-->');
  });

  it('prefixes translation keys', () => {
    expect(suluTranslationKey('toolbar.bold')).toBe('sulu_admin.primavista.toolbar.bold');
  });
});

describe('unallowedElements', () => {
  const mark = { name: 'mark', schema: { elements: [{ tag: 'mark' }] } };
  const aside = { name: 'aside', schema: { elements: [{ tag: 'aside' }, { tag: 'mark' }] } };

  it('lists the elements the server does not allow, once', () => {
    expect(unallowedElements([mark, aside], ['strong', 'aside'])).toEqual(['mark']);
  });

  it('is empty when every element is allowed or a plugin declares none', () => {
    expect(unallowedElements([mark, { name: 'plain' }], ['mark'])).toEqual([]);
  });
});

describe('offersElement', () => {
  it('offers every element without a text editor config, as in Sulu 3.0', () => {
    expect(offersElement({ hasConfig: false, config: { tags: ['p', 'strong'] } }, 'mark')).toBe(true);
  });

  it('follows the tag list of a real config, as in Sulu 3.1', () => {
    expect(offersElement({ hasConfig: true, config: { tags: ['p', 'mark'] } }, 'mark')).toBe(true);
    expect(offersElement({ hasConfig: true, config: { tags: ['p'] } }, 'mark')).toBe(false);
  });

  it('offers the element when a config lists no tags', () => {
    expect(offersElement({ hasConfig: true, config: {} }, 'mark')).toBe(true);
  });
});

describe('suluElement', () => {
  const plugins = [
    suluElement({ tag: 'mark', class: 'yellow', label: 'Highlight' }),
    suluElement({ tag: 'aside', class: 'note', attributes: ['data-tone'], label: 'Note', kind: 'block' }),
    suluElement({ tag: 'div', class: 'newsletter', label: 'Newsletter', kind: 'void' }),
  ];

  it('builds the kind the bundle config names and keeps its markup', () => {
    expect(plugins.map((plugin) => plugin.schema?.elements?.[0]?.kind ?? 'inline')).toEqual(['inline', 'block', 'void']);
    const { editor } = mount({ plugins: suluPlugins({ providers, plugins }), ...suluPreset() });
    const html = '<aside class="note" data-tone="info"><p>A <mark class="yellow">b</mark></p></aside><div class="newsletter"></div><p>c</p>';
    editor.setHtml(html);
    expect(editor.getHtml()).toBe(html);
  });

  it('shows the label of a void element in the editor only', () => {
    const { editor, container } = mount({ plugins: suluPlugins({ providers, plugins }) });
    editor.setHtml('<div class="newsletter"></div>');
    expect(container.querySelector('.newsletter')?.textContent).toBe('Newsletter');
    expect(editor.getHtml()).toBe('<div class="newsletter"></div>');
  });

  it('survives enter_mode br', () => {
    const { editor } = mount({ plugins: suluPlugins({ providers, plugins }), ...suluPreset() });
    const html = '<aside class="note"><p>a</p><p>b</p></aside><p>c</p>';
    editor.setHtml(suluValueToHtml(htmlToSuluValue(html, 'br'), 'br'));
    expect(editor.getHtml()).toBe(html);
  });
});

describe('discarded elements and the server', () => {
  const allowed = { tags: ['p', 'mark'], attributes: ['title'] };

  it('names an element and an attribute loss', () => {
    expect(describeDiscarded({ tag: 'mark', className: 'yellow', count: 1 })).toBe('mark.yellow');
    expect(describeDiscarded({ tag: 'h2', count: 1, attributes: ['id', 'lang'] })).toBe('h2[id lang]');
  });

  it('keeps what the server allows and removes the rest', () => {
    const kept = { tag: 'mark', count: 1 };
    const removedTag = { tag: 'iframe', count: 1 };
    const removedAttribute = { tag: 'p', count: 1, attributes: ['id'] };
    const keptAttribute = { tag: 'p', count: 1, attributes: ['title'] };
    expect(serverRemoves([kept, removedTag, removedAttribute, keptAttribute], allowed)).toEqual([removedTag, removedAttribute]);
  });
});
