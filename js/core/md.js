/* md.js — a small, safe Markdown renderer. All text is HTML-escaped first; only a fixed set of
 * constructs is turned back into markup, and every URL goes through an allow-list. */
import { esc, safeUrl, safeImageRef } from './util.js';

function inline(s) {
  const codes = [];
  let out = esc(s).replace(/`([^`]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  out = out
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, src) => {
      const ref = safeImageRef(src.replace(/&amp;/g, '&'));
      if (!ref) return '';
      return /^idb:/.test(ref)
        ? `<img data-ref="${esc(ref)}" alt="${alt}" loading="lazy" decoding="async">`
        : `<img src="${esc(ref)}" alt="${alt}" loading="lazy" decoding="async">`;
    })
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, href) => {
      const u = safeUrl(href.replace(/&amp;/g, '&'));
      if (!u) return text;
      const ext = /^https?:/i.test(u);
      return `<a href="${esc(u)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
    })
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\s][^_]*)_/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/==([^=]+)==/g, '<mark>$1</mark>');
  return out.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

export function renderMarkdown(src, { idPrefix = 'sec' } = {}) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const html = [];
  const headings = [];
  let i = 0;
  let hcount = 0;
  const isList = (l) => /^\s*([-*•]|\d+[.)])\s+/.test(l);
  const isBlockStart = (l) => /^(#{1,4})\s|^```|^>\s?|^---+\s*$|^\s*([-*•]|\d+[.)])\s+/.test(l);

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (/^```/.test(line)) {
      const lang = line.slice(3).trim().replace(/[^a-z0-9+-]/gi, '');
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      html.push(`<pre class="code"${lang ? ` data-lang="${esc(lang)}"` : ''} dir="ltr"><code>${esc(buf.join('\n'))}</code></pre>`);
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      const level = Math.min(4, h[1].length + 1);
      const id = `${idPrefix}-${++hcount}`;
      const text = h[2].trim();
      headings.push({ id, text, level });
      html.push(`<h${level} id="${id}">${inline(text)}</h${level}>`);
      i++;
      continue;
    }
    if (/^---+\s*$/.test(line)) { html.push('<hr>'); i++; continue; }
    if (/^>\s?/.test(line)) {
      const buf = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ''));
      const note = buf[0] && /^\[!(note|tip|warning)\]/i.exec(buf[0]);
      if (note) buf.shift();
      html.push(`<blockquote${note ? ` class="callout callout-${note[1].toLowerCase()}"` : ''}>${buf.map((b) => b.trim() ? `<p>${inline(b)}</p>` : '').join('')}</blockquote>`);
      continue;
    }
    if (isList(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const buf = [];
      while (i < lines.length && isList(lines[i])) {
        const raw = lines[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, '');
        const task = raw.match(/^\[( |x)\]\s+(.*)$/i);
        buf.push(task ? `<li class="task${task[1].toLowerCase() === 'x' ? ' done' : ''}">${inline(task[2])}</li>` : `<li>${inline(raw)}</li>`);
      }
      html.push(`<${ordered ? 'ol' : 'ul'}>${buf.join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    const img = line.trim().match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/);
    if (img) {
      html.push(`<figure class="md-figure media">${inline(line.trim())}${img[1] ? `<figcaption>${esc(img[1])}</figcaption>` : ''}</figure>`);
      i++;
      continue;
    }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) buf.push(inline(lines[i++]));
    if (buf.length) html.push(`<p>${buf.join('<br>')}</p>`);
    else i++;
  }
  return { html: html.join('\n'), headings };
}

/* plain paragraphs for simple multi-line text fields */
export function paragraphs(text) {
  return String(text || '').split(/\n{2,}|\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${esc(p)}</p>`).join('');
}
