import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import MarkdownRenderer from '@/services/markdownRenderer';

function render(content: string): string {
  return renderToStaticMarkup(React.createElement(MarkdownRenderer, { content }));
}

describe('MarkdownRenderer XSS, structure, and accessibility checks', () => {
  it.each([
    'javascript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
  ])('refuses to emit <a> for dangerous scheme %s', (badUrl) => {
    const html = render(`[Click me](${badUrl})`);
    expect(html).not.toContain('<a ');
    expect(html).not.toContain('href=');
    expect(html).toContain('Click me');
  });

  it('emits hardened anchor attributes for https links', () => {
    const html = render('[SEBI](https://sebi.gov.in)');
    expect(html).toContain('href="https://sebi.gov.in"');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
    expect(html).toContain('target="_blank"');
  });

  it('numbers nested ordered lists instead of turning them into bullets', () => {
    const html = render('1. Parent\n  1. Child A\n  2. Child B');
    expect(html).toContain('1.');
    expect(html).toContain('2.');
    expect(html).toContain('Child A');
    expect(html).toContain('Child B');
    expect(html).not.toContain('•');
  });

  it('handles unclosed code fences cleanly with keyboard-focusable region', () => {
    const html = render('```ts\nconst x = 1;');
    expect(html).toContain('const x = 1;');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label=');
  });

  it('wraps tables in a keyboard-focusable horizontal scroll region', () => {
    const html = render('| Fund | Return |\n| --- | --- |\n| Nifty 50 | 12% |');
    expect(html).toContain('<table');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Data table"');
  });
});
