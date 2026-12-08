import { sanitizeEmailHtml } from './safe-email-html';

describe('sanitizeEmailHtml', () => {
  it('removes active and remote content while preserving safe email formatting', () => {
    const result = sanitizeEmailHtml(
      '<p onclick="bad()">Hello <strong>there</strong></p><img src="https://tracker.invalid/pixel"><script>alert(1)</script><form><input></form>',
    );
    expect(result).toContain('<p>Hello <strong>there</strong></p>');
    expect(result).not.toContain('onclick');
    expect(result).not.toContain('<img');
    expect(result).not.toContain('<script');
    expect(result).not.toContain('<form');
    expect(result).not.toContain('<input');
  });

  it('hardens external links and rejects unsafe protocols', () => {
    const result = sanitizeEmailHtml(
      '<a href="https://example.com/path">Safe</a><a href="javascript:alert(1)">Unsafe</a>',
    );
    expect(result).toContain('href="https://example.com/path"');
    expect(result).toContain('target="_blank"');
    expect(result).toContain('rel="noopener noreferrer"');
    expect(result).not.toContain('javascript:');
  });
});
