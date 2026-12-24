import { useEffect, useRef, useState } from 'react';
import { watchNotificationInbox } from './notification-stream.js';

const loadingState = { status: 'loading', items: [], unreadCount: 0 };

export function adminNotificationTarget(path, campusWorkspace) {
  if (path === '/ctsv/semesters?view=rollover') return campusWorkspace ? path : '/admin/configuration?view=platform';
  if (!campusWorkspace || typeof path !== 'string') return null;
  if (path === '/ctsv/clubs?view=reports') return path;
  const match = /^\/(activity|activities|club|reports)\/([1-9]\d*)$/.exec(path);
  if (!match) return null;
  const [, kind, id] = match;
  switch (kind) {
    case 'activity': return `/ctsv/activities?view=club&activity=${id}`;
    case 'activities': return `/ctsv/activities?view=school&activity=${id}`;
    case 'club': return `/ctsv/clubs/${id}`;
    case 'reports': return `/ctsv/reports/${id}`;
    default: return null;
  }
}

export function useNotificationInbox(api, userId) {
  const [result, setResult] = useState(loadingState);
  const [mutation, setMutation] = useState(null);
  const refreshRef = useRef(null);
  const writing = useRef(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    let loading = false;
    let queued = false;
    setResult({ ...loadingState, userId });
    const refresh = async () => {
      if (loading) { queued = true; return; }
      loading = true;
      try {
        const value = await api.inbox(userId);
        if (!active) return;
        const rows = Array.isArray(value) ? value : value?.items;
        if (!Array.isArray(rows)) throw new Error('Invalid notification inbox response');
        const items = rows.filter((row) => row && (row.id || row.notificationId));
        const unreadCount = Number.isSafeInteger(value?.unreadCount) && value.unreadCount >= 0
          ? value.unreadCount : items.filter((row) => !row.isRead).length;
        setResult({ userId, status: items.length ? 'ready' : 'empty', items, unreadCount, legacy: value?.legacy });
      } catch (error) {
        if (!active) return;
        setResult((previous) => ![401, 403].includes(error?.status) && ['ready', 'empty'].includes(previous.status)
          ? { ...previous, refreshError: true } : { ...loadingState, userId, status: 'error' });
      } finally {
        loading = false;
        if (active && queued) {
          queued = false;
          void refresh();
        }
      }
    };

    refreshRef.current = refresh;
    void refresh();
    const stop = watchNotificationInbox(api.stream, refresh);
    return () => {
      active = false;
      refreshRef.current = null;
      writing.current = null;
      stop();
    };
  }, [api, userId]);

  const current = result.userId === userId ? result : loadingState;
  const markRead = async (id) => {
    if (!userId || writing.current || current.legacy) return;
    const operation = { userId };
    writing.current = operation;
    setMutation({ userId, busy: true });
    try {
      await api.markInboxRead(id);
      if (writing.current === operation) void refreshRef.current?.();
    } catch {
      if (writing.current === operation)
        setMutation({ userId, error: 'Không thể cập nhật trạng thái đã đọc. Vui lòng thử lại.' });
    } finally {
      if (writing.current === operation) {
        writing.current = null;
        setMutation((latest) => ({ ...latest, busy: false }));
      }
    }
  };

  return { ...current, refresh: () => { void refreshRef.current?.(); }, markRead,
    mutation: mutation?.userId === userId ? mutation : null };
}
