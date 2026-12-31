import { afterEach, describe, expect, it } from 'vitest';
import { defaultPlugins } from '../src';
import { mount } from '../src/testing';

/*
 * Content from before Primavista has elements no plugin knows. They lose
 * their tag, but the words around them must stay apart.
 */
let active: ReturnType<typeof mount> | null = null;

afterEach(() => {
  active?.editor.destroy();
  active?.container.remove();
  active = null;
});

describe('whitespace around inline elements no plugin keeps', () => {
  it.each(['font', 'small', 'big', 'dfn', 'bdi', 'bdo', 'data', 'nobr', 'abbr', 'mark', 'q', 'cite', 'sulu-link', 'x-note'])('stays for <%s>', (tag) => {
    active = mount({ plugins: defaultPlugins() });
    active.editor.setHtml(`<p>one <${tag}>two</${tag}> three</p>`);
    expect(active.editor.getHtml()).toBe('<p>one two three</p>');
  });

  it('stays when the HTML is inserted', () => {
    active = mount({ plugins: defaultPlugins() });
    active.editor.insertHtml('one <font color="red">two</font> three');
    expect(active.editor.getHtml()).toContain('<p>one two three</p>');
  });
});
