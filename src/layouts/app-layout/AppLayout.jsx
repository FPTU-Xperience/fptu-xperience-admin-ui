import './AppLayout.css';
import './WorkspaceDesign.css';
import { useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { Check, ShieldAlert, X } from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext.jsx';
import { navigationFor, navigationItemFor, searchNavigationFor } from '../../routes/navigation.js';
import { IconButton } from '../../components/ui/index.js';
import { NotificationsModal, SearchModal } from '../../components/modals/index.js';
import Sidebar from '../../components/common/sidebar/Sidebar.jsx';
import Topbar from '../topbar/Topbar.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import GuidedHelp from '../../components/guided-help/GuidedHelp.jsx';
import HelpChat from '../../components/help-chat/HelpChat.jsx';
import { askAdminHelp, resolveAdminHelpTarget } from '../../components/help-chat/help-targets.js';
import { adminGuidePlan } from '../../components/guided-help/guide-plans.js';
import api, { session } from '../../services/api.js';
import { useNotificationInbox } from '../../services/notification-inbox.js';

const notificationsApi = api.notifications;
const helpChatEnabled = import.meta.env.VITE_HELP_CHAT_ENABLED === 'true';

export default function AppLayout({ children }) {
  const { user } = useAuth();
  const chatSession = session.read()?.id;
  const { role, season, setSeason, toast, dismissToast } = useWorkspace();
  const admin = role === 'SYSTEM_ADMIN';
  const nav = navigationFor(admin);
  const location = useLocation();
  const navigationType = useNavigationType();
  const view = new URLSearchParams(location.search).get('view');
  useLayoutEffect(() => {
    if (navigationType === 'POP' || location.hash || document.querySelector('dialog[open]')) return;
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.getElementById('main-content')?.focus({ preventScroll: true });
  }, [location.pathname, view]);

  const [mobile, setMobile] = useState(false);
  const [compact, setCompact] = useState(false);
  const [search, setSearch] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const inbox = useNotificationInbox(notificationsApi, user?.id);
  const current = navigationItemFor(location.pathname, location.state) || nav[0];

  useEffect(() => {
    document.title = `${current?.label || 'Dashboard'} | ClubHub Admin`;
    setMobile(false);
  }, [location.pathname, location.search, current?.label]);

  useEffect(() => {
    const listener = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobile(false);
        setSearch(true);
      }
      if (e.key === 'Escape') setMobile(false);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  useLayoutEffect(() => {
    if (!mobile) return;
    const wide = window.matchMedia('(min-width: 1024px)');
    if (wide.matches) {
      setMobile(false);
      return;
    }
    const closeOnWide = () => {
      if (wide.matches) setMobile(false);
    };
    wide.addEventListener('change', closeOnWide);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
      wide.removeEventListener('change', closeOnWide);
    };
  }, [mobile]);

  return (
    <div className="app-layout-content" data-compact={compact}>
      {/* Skip link */}
      <a
        href="#main-content"
        className="app-layout-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main-content')?.focus();
        }}
      >
        Đến nội dung chính
      </a>

      {/* Mobile backdrop */}
      {mobile && (
        <button
          className="app-layout-button"
          aria-label="Đóng điều hướng"
          onClick={() => setMobile(false)}
        />
      )}

      {/* Sidebar */}
      <Sidebar nav={nav} mobile={mobile} onClose={() => setMobile(false)} />

      {/* Main content area */}
      <div className="app-layout-content-2">
        <Topbar
          admin={admin}
          current={current}
          season={season}
          compact={compact}
          onToggleSidebar={() => setCompact((value) => !value)}
          onSeasonChange={setSeason}
          onOpenMenu={() => setMobile(true)}
          onOpenSearch={() => {
            setMobile(false);
            setSearch(true);
          }}
          onOpenNotifications={() => setNotifications(true)}
          unreadNotifications={inbox.unreadCount}
        >
          <GuidedHelp
            inline
            plan={adminGuidePlan(location.pathname, role)}
            routeKey={location.pathname + location.search}
            accountKey={user?.id}
          />
          {helpChatEnabled && <HelpChat key={JSON.stringify([user?.id, role, chatSession?.length === 36 ? chatSession : null])}
            conversationScope={/^[\da-f-]{36}$/i.test(chatSession ?? '') ? role + ':' + chatSession : undefined}
            ask={(question, signal) => askAdminHelp(api, location, question, signal)}
            resolveTarget={(button) => resolveAdminHelpTarget(admin, button)} />}
        </Topbar>

        <main id="main-content" tabIndex={-1} className="app-layout-main">
          {children}

          {/* Footer */}
          <footer className="app-layout-footer">
            <span>© 2026 FPTU Xperience</span>
            <span>Trải nghiệm hôm nay. Giá trị ngày mai.</span>
          </footer>
        </main>
      </div>

      {/* Toast notification */}
      {toast && (
        <div
          role={toast.type === 'error' ? 'alert' : 'status'}
          className={`app-layout-content-3 ${
            toast.type === 'error'
              ? 'app-layout-content-state-active'
              : 'app-layout-content-state-inactive'
          }`}
        >
          {toast.type === 'error' ? <ShieldAlert size={19} /> : <Check size={19} />}
          <span
            className={
              toast.type === 'error' ? 'app-layout-text-active' : 'app-layout-text-inactive'
            }
          >
            {toast.message}
          </span>
          <IconButton icon={X} label="Đóng thông báo" onClick={dismissToast} />
        </div>
      )}

      {/* Modals */}
      {search && <SearchModal nav={searchNavigationFor(admin)} onClose={() => setSearch(false)} />}
      {notifications && <NotificationsModal inbox={inbox} campusWorkspace={!admin} onClose={() => setNotifications(false)} />}
    </div>
  );
}
