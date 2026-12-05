import { registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export type AndroidNotificationTarget = {
  kind: 'chat' | 'game' | 'offers';
  user?: string;
  gameId?: number;
  offerId?: number;
};

export type AndroidNotificationAction = {
  actionId: string;
  target: AndroidNotificationTarget;
};

interface SocketEvent {
  type: 'open' | 'message' | 'error' | 'close';
  data?: string;
  code?: number;
  reason?: string;
  wasClean?: boolean;
}

interface NativeFicsSocketPlugin {
  addListener(name: 'available', listener: (event: { id: string }) => void): Promise<PluginListenerHandle>;
  addListener(name: 'notificationAction', listener: (action: AndroidNotificationAction) => void): Promise<PluginListenerHandle>;
  connect(options: { id: string }): Promise<void>;
  authenticated(options: { id: string }): Promise<void>;
  send(options: { id: string; data: string }): Promise<void>;
  close(options: { id: string }): Promise<void>;
  dispose(options: { id: string }): Promise<void>;
  drain(options: { id: string }): Promise<{ events: SocketEvent[]; more: boolean }>;
  configureNotifications(options: { enabled: boolean }): Promise<void>;
}

export const nativeFicsSocket = registerPlugin<NativeFicsSocketPlugin>('FicsSocket');
