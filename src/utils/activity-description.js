// ClubHub stores formatted descriptions as a versioned tree. The review
// summary displays its text through React, without interpreting HTML or links.
export function activityDescription(value) {
  const description = typeof value === 'string' ? value.trim() : '';
  const prefix = /^clubhub-rich-text:v1\r?\n/;
  if (!prefix.test(description)) return description;

  const blocks = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'section']);
  const inline = new Set(['strong', 'em', 'a']);
  function textOf(nodes, depth = 0) {
    if (!Array.isArray(nodes) || depth > 30) return '';
    return nodes.map((node) => {
      if (typeof node === 'string') return node;
      if (node?.tag === 'br') return '\n';
      if (!blocks.has(node?.tag) && !inline.has(node?.tag)) return '';
      const text = textOf(node?.children, depth + 1);
      return text && blocks.has(node?.tag) && !text.endsWith('\n') ? text + '\n' : text;
    }).join('');
  }
  try {
    return textOf(JSON.parse(description.replace(prefix, ''))).trim();
  } catch {
    return '';
  }
}
