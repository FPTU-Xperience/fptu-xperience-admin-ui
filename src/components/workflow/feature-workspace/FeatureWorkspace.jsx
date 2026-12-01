import './FeatureWorkspace.css';
import { EmbeddedPageContext } from './embedded-page.js';
export { useEmbeddedPage } from './embedded-page.js';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../../../context/WorkspaceContext.jsx';

export function useFeatureView(tabs) {
  const [search] = useSearchParams();
  return tabs.some((tab) => tab.id === search.get('view')) ? search.get('view') : tabs[0].id;
}
export default function FeatureWorkspace({
  title,
  description,
  tabs,
  active,
  tabAction,
  children,
}) {
  const location = useLocation(),
    { season } = useWorkspace();
  return (
    <section className="feature-workspace">
      <header className="feature-workspace-heading">
        <div>
          <h1>{title}</h1>
          <span>{description}</span>
        </div>
        {season && <span className="feature-workspace-semester">Đang xem: {season}</span>}
      </header>
      <nav className="feature-workspace-tabs" aria-label={`Các mục ${title}`}>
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
            {tab.label}
          </Link>
        ))}
        {tabAction}
      </nav>
      <EmbeddedPageContext.Provider value={true}>
        <div className="feature-workspace-body">{children}</div>
      </EmbeddedPageContext.Provider>
    </section>
  );
}
