// The ClubHub activity detail renderer uses this same versioned document format.
const marker = /^clubhub-rich-text:v1\r?\n/;
const prefix = 'clubhub-rich-text:v1\n';
const blocks = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'section']);
const tags = new Set([...blocks, 'br', 'strong', 'em', 'a']);
const aliases = { b: 'strong', i: 'em' };
const fileId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const listTypes = { disc: 'ul', circle: 'ul', square: 'ul', decimal: 'ol', 'lower-alpha': 'ol', 'lower-roman': 'ol' };

export function activityDescriptionLink(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function clean(nodes, depth = 0) {
  if (!Array.isArray(nodes) || depth > 30) return [];
  return nodes.flatMap((node) => {
    if (typeof node === 'string') return [node];
    if (typeof node?.file === 'string' && fileId.test(node.file)) return [{ file: node.file }];
    if (!tags.has(node?.tag)) return [];
    const { tag } = node;
    const children = clean(node.children, depth + 1);
    if (tag === 'a') {
      const href = activityDescriptionLink(node.href);
      return href ? [{ tag, href, children }] : children;
    }
    if (tag === 'section') {
      const name = typeof node.name === 'string' ? node.name.trim().slice(0, 200) : '';
      return name && children.length ? [{ tag, name, children }] : children;
    }
    return [{ tag, children, ...(listTypes[node.listStyle] === tag ? { listStyle: node.listStyle } : {}) }];
  });
}

function read(value) {
  if (typeof value !== 'string' || !marker.test(value)) return null;
  try {
    return clean(JSON.parse(value.replace(marker, '')));
  } catch {
    return [];
  }
}

export function activityDescriptionText(value) {
  const nodes = read(value);
  if (!nodes) return value ?? '';
  const text = (items) => items.map((node) => typeof node === 'string' ? node
    : node.tag === 'br' ? '\n' : text(node.children || []) + (blocks.has(node.tag) ? '\n' : '')).join('');
  return text(nodes).trim();
}

function renderNode(node) {
  if (typeof node === 'string') return document.createTextNode(node);
  if (node.file) {
    const file = document.createElement('span');
    file.dataset.editorialFile = node.file;
    file.contentEditable = 'false';
    file.textContent = 'Tệp đã đính kèm';
    return file;
  }
  const element = document.createElement(node.tag);
  if (node.href) element.href = node.href;
  if (node.name) element.dataset.editorialFolder = node.name;
  if (node.listStyle) element.dataset.editorialList = node.listStyle;
  element.append(...node.children.map(renderNode));
  return element;
}

export function loadActivityDescription(root, value) {
  root.replaceChildren(...(read(value) ?? (value ?? '').split('\n').map((line) => ({ tag: 'p', children: [line] }))).map(renderNode));
}

function fromDom(root, includeFiles, depth = 0) {
  if (depth > 30) return [];
  return [...root.childNodes].flatMap((node) => {
    if (node.nodeType === 3) return node.data ? [node.data] : [];
    if (node.nodeType !== 1 || node.matches('script, style, iframe, object, template')) return [];
    if (node.dataset.editorialFile) return includeFiles ? [{ file: node.dataset.editorialFile }] : [];
    const tag = aliases[node.localName] || node.localName;
    const children = fromDom(node, includeFiles, depth + 1);
    if (!tags.has(tag)) return children;
    return [{ tag, children, ...(tag === 'a' && { href: node.getAttribute('href') }),
      ...(tag === 'section' && { name: node.dataset.editorialFolder }),
      ...(node.dataset.editorialList && { listStyle: node.dataset.editorialList }) }];
  });
}

export function serializeActivityDescription(root) {
  return prefix + JSON.stringify(clean(fromDom(root, true)));
}

export function activityClipboardHtml(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const safe = document.createElement('div');
  safe.append(...clean(fromDom(template.content, false)).map(renderNode));
  return safe.innerHTML;
}
