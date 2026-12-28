import { legacyRoutes, navigationItemFor } from '../routes/navigation.js';

export function resolveBreadcrumb(pathname, search = '', state = null, admin = false) {
  const spaceLabel = admin ? 'Quản trị hệ thống' : 'Công tác sinh viên';
  const current = navigationItemFor(pathname, state);
  const sectionLabel = current?.label || 'Tổng quan';
  if (pathname.startsWith('/ctsv/reports/')) {
    return {
      spaceLabel,
      sectionLabel,
      tabLabel: 'Chi tiết hồ sơ',
    };
  }
  if (pathname.startsWith('/ctsv/clubs/')) {
    return {
      spaceLabel,
      sectionLabel,
      tabLabel: 'Chi tiết câu lạc bộ',
    };
  }
  const canonical = legacyRoutes[pathname] || '';
  const merged = new URLSearchParams(canonical.includes('?') ? canonical.split('?')[1] : '');
  const activeSearch = new URLSearchParams(search || '');
  for (const [key, value] of activeSearch) merged.set(key, value);
  const view = merged.get('view');
  const tabs = current?.tabs || [];
  const activeTab =
    tabs.length > 1
      ? tabs.find((tab) => tab.id === view) || tabs[0]
      : null;

  return {
    spaceLabel,
    sectionLabel,
    tabLabel: activeTab?.label || null,
  };
}
