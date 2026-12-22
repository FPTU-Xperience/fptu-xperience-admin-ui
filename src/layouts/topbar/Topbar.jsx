import './Topbar.css';
import { Bell, ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { IconButton } from '../../components/ui/index.js';
import ContextBar from '../context-bar/ContextBar.jsx';
import { useAuth, CAMPUS_OPTIONS } from '../../context/AuthContext.jsx';

export default function Topbar({
  admin,
  compact,
  onToggleSidebar,
  children,
  current,
  season,
  onSeasonChange,
  onOpenMenu,
  onOpenSearch,
  onOpenNotifications,
  unreadNotifications = 0,
}) {
  const { user } = useAuth();
  const campus = CAMPUS_OPTIONS.find((item) => item.code === user?.campusCode);
  return (
    <header className="topbar-header">
      {/* Breadcrumb */}
      <div className="topbar-content">
        <span className="topbar-text">
          <IconButton icon={Menu} label="Mở điều hướng" aria-controls="app-sidebar" onClick={onOpenMenu} />
        </span>
        <IconButton
          className="topbar-toggle"
          icon={compact ? PanelLeftOpen : PanelLeftClose}
          label={compact ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
          aria-expanded={!compact}
          aria-controls="app-sidebar"
          onClick={onToggleSidebar}
        />
        <span className="topbar-text-2">{admin ? 'Quản trị hệ thống' : 'Công tác sinh viên'}</span>
        <ChevronRight size={14} className="topbar-chevron-right" />
        <strong className="topbar-value">{current?.label}</strong>
      </div>

      {/* Actions */}
      <div className="topbar-content-2">
        {/* Quick search */}
        <button aria-label="Tìm nhanh" onClick={onOpenSearch} className="topbar-button">
          <Search size={16} />
          <span className="topbar-text-3">Tìm chức năng</span>
          <kbd className="topbar-shortcut">
            {/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'}
          </kbd>
        </button>
        <ContextBar admin={admin} season={season} onSeasonChange={onSeasonChange} />
        <span className="topbar-text-4" />
        {children}

        {/* Notifications */}
        <button
          className="topbar-button-2"
          aria-label={unreadNotifications ? `Thông báo, ${unreadNotifications} chưa đọc` : 'Thông báo'}
          onClick={onOpenNotifications}
        >
          <Bell size={19} />
          {unreadNotifications > 0 && <span className="topbar-notification-count" aria-hidden="true">
            {unreadNotifications > 99 ? '99+' : unreadNotifications}
          </span>}
        </button>

        {/* Campus */}
        <span className="topbar-text-5">
          <span className="topbar-text-6" />
          {campus ? (campus.code === 'GLOBAL' ? campus.name : `FPTU ${campus.shortName}`) : 'Campus chưa cập nhật'}
        </span>
      </div>
    </header>
  );
}
