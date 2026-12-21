import { MerchantOrder } from '../types/erp';
import {
  registerDeviceForPush,
  dispatchAppPushEvent,
  detectPushEnvironment,
} from './pushClient';

// Safe Audio Chime Synthesizer using Web Audio API
export function playOrderNotificationChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(587.33, ctx.currentTime);
    gain1.gain.setValueAtTime(0.3, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.35);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
    gain2.gain.setValueAtTime(0.35, ctx.currentTime + 0.12);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(ctx.currentTime + 0.12);
    osc2.stop(ctx.currentTime + 0.65);
  } catch (err) {
    console.warn('Audio chime notice:', err);
  }
}

// Trigger Mobile Device Vibration
export function triggerMobileVibration() {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([200, 100, 200, 100, 300]);
    }
  } catch {}
}

export async function initFCM(): Promise<{
  supported: boolean;
  permission: NotificationPermission;
  token: string | null;
}> {
  const env = detectPushEnvironment();
  return {
    supported: env.supportsPush,
    permission: env.permission === 'unsupported' ? 'default' : env.permission,
    token: null,
  };
}

// Real Web Push permission & device registration (delegates to W3C Push API + VAPID backend)
export async function requestPushNotificationPermission(userId?: string): Promise<{
  granted: boolean;
  token: string | null;
  error?: string;
}> {
  const res = await registerDeviceForPush({
    userId: userId || 'usr_master_savoure',
    audience: 'admin',
  });
  return {
    granted: res.ok,
    token: res.ok ? 'webpush_registered' : null,
    error: res.error,
  };
}

// Real Server-Side OS Push Notification Dispatcher for New Merchant Orders
export async function dispatchOrderPushNotification(order: MerchantOrder): Promise<void> {
  playOrderNotificationChime();
  triggerMobileVibration();

  const title = `New Order: ${order.orderNumber}`;
  const body = `${order.merchantStoreName || order.merchantName} placed an order for R${order.total.toFixed(2)} (${order.items.length} items).`;

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('savoure_merchant_order_placed', { detail: order })
    );
  }

  await dispatchAppPushEvent({
    audience: 'admin',
    eventType: 'new_order',
    title,
    body,
    url: '/?view=admin&module=merchant-orders',
    tag: `order-${order.id}`,
    data: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      merchantName: order.merchantStoreName || order.merchantName,
      total: order.total,
    },
  });
}
