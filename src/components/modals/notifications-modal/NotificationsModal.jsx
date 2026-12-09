import './NotificationsModal.css';
import { Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button, Empty, Modal } from '../../ui/index.js';
import { date } from '../../../utils/format.js';
import { adminNotificationTarget } from '../../../services/notification-inbox.js';

export function NotificationsModal({ inbox, campusWorkspace, onClose }) {
  const { status, items, unreadCount, refresh, markRead, mutation, legacy, refreshError } = inbox;
  return (
    <Modal
      title="Thông báo"
      onClose={onClose}
    >
      <div className="notifications-modal-content">
        <div className="notifications-modal-actions">
          {unreadCount > 0 && !legacy && (
            <Button disabled={mutation?.busy} onClick={() => void markRead(null)}>Đọc tất cả</Button>
          )}
          {(status === 'ready' || status === 'empty') && <Button onClick={refresh}>Làm mới</Button>}
        </div>
        {refreshError && <p role="status">Chưa thể làm mới thông báo.</p>}
        {mutation?.error && <p role="alert">{mutation.error}</p>}
        {status === 'loading' && (
          <p role="status" className="notifications-modal-description">
            Đang tải thông báo…
          </p>
        )}
        {status === 'error' && (
          <Empty title="Không thể tải thông báo" description="Vui lòng thử lại.">
            <Button onClick={refresh}>Thử lại</Button>
          </Empty>
        )}
        {status === 'empty' && (
          <Empty
            title="Chưa có thông báo"
            description="Các cập nhật từ hệ thống sẽ xuất hiện tại đây."
          />
        )}
        {status === 'ready' && (
          <ul className="notifications-modal-list">
            {items.map((item) => {
              const id = item.id || item.notificationId;
              const target = adminNotificationTarget(item.targetPath, campusWorkspace);
              const timestamp = item.createdAtUtc || item.createdAt;
              const content = <>
                <h3>{item.title || item.subject || 'Cập nhật'}</h3>
                <p className="notifications-modal-description-2">{item.message || item.content}</p>
                <time className="notifications-modal-time" dateTime={timestamp}>{date(timestamp)}</time>
                {!item.isRead && <span className="notifications-modal-unread">Chưa đọc</span>}
              </>;
              return <li key={id} className="notifications-modal-item">
                <Bell size={18} className="notifications-modal-bell" aria-hidden="true" />
                <div className="notifications-modal-content-2">
                  {target ? <Link className="notifications-modal-target" to={target} onClick={() => {
                    if (!legacy && !item.isRead) void markRead(id);
                    onClose();
                  }}>{content}</Link> : content}
                  {!legacy && !item.isRead && (
                    <Button disabled={mutation?.busy} onClick={() => void markRead(id)}>Đánh dấu đã đọc</Button>
                  )}
                </div>
              </li>;
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}
