import './FeatureWorkspace.css';
import { EmbeddedPageContext } from './embedded-page.js';
export { useEmbeddedPage } from './embedded-page.js';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useEffect, useRef } from 'react';

export function useFeatureView(tabs) {
  const [search] = useSearchParams();
  return tabs.some((tab) => tab.id === search.get('view')) ? search.get('view') : tabs[0].id;
}
export default function FeatureWorkspace({
  title,
  description,
  tabs = [],
  active,
  headerAction,
  children,
}) {
  const location = useLocation();
  const tabList = useRef(null);
  useEffect(() => {
    const list = tabList.current;
    const link = list?.querySelector('[aria-current="page"]');
    if (!link) return;
    // Keep deep-linked sections visible without moving the page vertically.
    const item = link.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    if (item.left < bounds.left) list.scrollLeft += item.left - bounds.left;
    if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right;
  }, [active]);
  return (
    <section className="feature-workspace">
      <header className="feature-workspace-heading">
        <div>
          <h1>{title}</h1>
          {description && <span>{description}</span>}
        </div>
        {headerAction}
      </header>
      {tabs.length > 0 && (
        <nav ref={tabList} className="feature-workspace-tabs" aria-label={`Các mục ${title}`}>
          {tabs.map((tab) => (
            <Link
              key={tab.id}
              aria-current={active === tab.id ? 'page' : undefined}
              to={{
                pathname: location.pathname,
                search: (() => {
                  const next = new URLSearchParams(location.search);
                  next.delete('source');
                  next.delete('record');
                  next.set('view', tab.id);
                  return next.toString();
                })(),
              }}
            >
              {tab.icon && <tab.icon size={17} aria-hidden="true" />}
              {tab.label}
            </Link>
          ))}
        </nav>
      )}
      <EmbeddedPageContext.Provider value={true}>
        <div className="feature-workspace-body">{children}</div>
      </EmbeddedPageContext.Provider>
    </section>
  );
}
