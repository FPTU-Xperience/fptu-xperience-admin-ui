import { createElement } from 'react';

const marker = /^clubhub-rich-text:v1\r?\n/;
const tags = new Set(['p', 'div', 'br', 'strong', 'em', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'a', 'section']);
const listTags = { disc: 'ul', circle: 'ul', square: 'ul', decimal: 'ol', 'lower-alpha': 'ol', 'lower-roman': 'ol' };

function safeLink(value) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function childrenOf(nodes, depth = 0) {
  if (!Array.isArray(nodes) || depth > 30) return [];
  return nodes.map((node, key) => {
    if (typeof node === 'string') return node;
    if (!tags.has(node?.tag)) return null;
    if (node.tag === 'br') return <br key={key} />;
    const children = childrenOf(node.children, depth + 1);
    if (node.tag === 'a') {
      const href = safeLink(node.href);
      return href ? <a key={key} href={href} target="_blank" rel="noopener noreferrer">{children}</a>
        : <span key={key}>{children}</span>;
    }
    const listStyle = Object.hasOwn(listTags, node.listStyle) && listTags[node.listStyle] === node.tag
      ? { listStyleType: node.listStyle } : undefined;
    return createElement(node.tag, { key, style: listStyle }, children);
  });
}

export default function ClosingReportText({ value }) {
  if (typeof value !== 'string' || !marker.test(value)) return <p className="closing-report-text">{value}</p>;
  let nodes;
  try {
    nodes = JSON.parse(value.replace(marker, ''));
  } catch {
    return null;
  }
  return <div className="closing-report-text">{childrenOf(nodes)}</div>;
}
