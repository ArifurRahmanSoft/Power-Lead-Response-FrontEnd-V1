const ALLOWED_TAGS = new Set([
  'P',
  'BR',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'A',
  'PRE',
  'CODE',
]);

function safeHref(value: string): string | null {
  const trimmed = value.trim();
  if (/^mailto:/i.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/**
 * A deliberately small second-pass email sanitizer. It never permits images,
 * forms, embeds, styles, event handlers, scripts, or navigation of the parent app.
 * Angular's own HTML sanitizer still runs when the returned value is bound.
 */
export function sanitizeEmailHtml(value: string): string {
  if (!value) return '';
  if (typeof DOMParser === 'undefined') return `<pre>${escapeHtml(value)}</pre>`;

  const document = new DOMParser().parseFromString(value, 'text/html');
  for (const element of Array.from(document.body.querySelectorAll('*')).reverse()) {
    if (!ALLOWED_TAGS.has(element.tagName)) {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }

    const source = element.tagName === 'A' ? valueForAnchor(element) : null;
    for (const attribute of Array.from(element.attributes)) element.removeAttribute(attribute.name);
    if (element.tagName !== 'A') continue;

    const href = source ? safeHref(source) : null;
    if (!href) continue;
    element.setAttribute('href', href);
    if (/^https?:/i.test(href)) {
      element.setAttribute('target', '_blank');
      element.setAttribute('rel', 'noopener noreferrer');
      element.setAttribute('referrerpolicy', 'no-referrer');
    }
  }
  return document.body.innerHTML;
}

function valueForAnchor(element: Element): string | null {
  const original = Array.from(element.attributes).find(
    (attribute) => attribute.name.toLowerCase() === 'href',
  );
  return original?.value ?? null;
}
