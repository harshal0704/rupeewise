import React, { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../services/api';
import { useAuth } from './AuthContext';

export type NotificationType = 'info' | 'success' | 'warning' | 'error' | 'price_alert' | 'tax';

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  type: NotificationType;
  actionUrl?: string | null;
  read: boolean;
  isLocal?: boolean;
  timestamp: Date;
}

interface NotificationContextType {
  notifications: AppNotification[];
  unreadCount: number;
  loading: boolean;
  refresh: () => Promise<void>;
  addNotification: (
    title: string,
    message: string,
    type?: NotificationType,
    actionUrl?: string | null
  ) => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearAll: () => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

function mapFromApi(raw: Record<string, unknown>): AppNotification {
  return {
    id: String(raw.id ?? ''),
    title: String(raw.title ?? 'Notification'),
    message: String(raw.message ?? ''),
    type: (typeof raw.type === 'string' ? raw.type : 'info') as NotificationType,
    actionUrl: typeof raw.actionUrl === 'string' ? raw.actionUrl : null,
    read: Boolean(raw.isRead),
    timestamp: raw.createdAt ? new Date(String(raw.createdAt)) : new Date(),
  };
}

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const { user } = useAuth();
  const [persisted, setPersisted] = useState<AppNotification[]>([]);
  const [local, setLocal] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!user?.id) {
      setPersisted([]);
      return;
    }
    setLoading(true);
    try {
      const res = await api.notifications.list();
      setPersisted((res.notifications ?? []).map(mapFromApi));
    } catch {
      // Offline / unconfigured — keep local notifications.
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const notifications = useMemo(() => {
    const merged = [...local, ...persisted];
    return merged.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
  }, [local, persisted]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const addNotification = useCallback(
    (
      title: string,
      message: string,
      type: NotificationType = 'info',
      actionUrl?: string | null
    ) => {
      const entry: AppNotification = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        message,
        type,
        actionUrl: actionUrl ?? null,
        read: false,
        isLocal: true,
        timestamp: new Date(),
      };
      setLocal((prev) => [entry, ...prev].slice(0, 20));
    },
    []
  );

  const markAsRead = useCallback(
    (id: string) => {
      if (id.startsWith('local-')) {
        setLocal((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
        return;
      }
      setPersisted((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
      void api.notifications.markRead(id).catch(() => undefined);
    },
    []
  );

  const markAllAsRead = useCallback(() => {
    setLocal((prev) => prev.map((n) => ({ ...n, read: true })));
    setPersisted((prev) => prev.map((n) => ({ ...n, read: true })));
    if (user?.id) void api.notifications.markAllRead().catch(() => undefined);
  }, [user?.id]);

  const clearAll = useCallback(() => {
    setLocal([]);
    setPersisted([]);
    if (user?.id) void api.notifications.clearAll().catch(() => undefined);
  }, [user?.id]);

  const value = useMemo(
    () => ({
      notifications,
      unreadCount,
      loading,
      refresh,
      addNotification,
      markAsRead,
      markAllAsRead,
      clearAll,
    }),
    [notifications, unreadCount, loading, refresh, addNotification, markAsRead, markAllAsRead, clearAll]
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
};

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (context === undefined) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
};
