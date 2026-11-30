import { GONE_ALERT_MESSAGE } from '../../lib/alerts';
import { formatAedAmount } from '../../lib/rentSplit';
import type { EnquiryKind, EnquiryStatus, NotificationType } from '../../types';

// What the Notifications rows say and how they look (v2 look, 2026-11-30): the message as parts with the key
// words bold, the colour of the round icon, and the "NEW" / "EARLIER" groups.

export interface Part { text: string; bold?: boolean }

export interface NotificationLike {
  type: NotificationType;
  is_read: boolean;
  actor?: { display_name?: string | null } | null;
  enquiry?: { kind?: EnquiryKind | null; residence?: { name: string } | null } | null;
  enquiry_status?: EnquiryStatus | null;
  residence?: { name: string } | null;
  old_price_aed?: number | null;
  new_price_aed?: number | null;
  place_title?: string;
}

const STATUS_MESSAGE: Partial<Record<EnquiryStatus, string>> = {
  contacted: 'is getting in touch with you',
  viewing_booked: 'booked your viewing',
  signed: 'confirmed your room. Time to plan the move.',
};

const b = (text: string): Part => ({ text, bold: true });
const t = (text: string): Part => ({ text });

export function notificationParts(n: NotificationLike): Part[] {
  if (n.type === 'new_place' || n.type === 'price_drop') {
    const name = n.residence?.name;
    if (!name) return [t(GONE_ALERT_MESSAGE)];
    const now = n.new_price_aed != null ? formatAedAmount(n.new_price_aed) : null;
    if (n.type === 'price_drop') {
      if (n.old_price_aed != null && n.new_price_aed != null && now) {
        const saved = n.old_price_aed - n.new_price_aed;
        if (saved > 0) return [b(name), t(' is '), b(`${formatAedAmount(saved)} cheaper: now ${now}`), t(' a month')];
        return [b(name), t(' changed its price: now '), b(now), t(' a month')];
      }
      return [b(name), t(' dropped its price')];
    }
    return now
      ? [t('New place that fits you: '), b(name), t(', from '), b(now), t(' a month')]
      : [t('New place that fits you: '), b(name)];
  }
  const name = n.actor?.display_name ?? 'Someone';
  if (n.type === 'follow') return [b(name), t(' started following you')];
  if (n.type === 'like') return [b(name), t(' liked your post')];
  if (n.type === 'comment') return [b(name), t(' commented on your post')];
  const residence = n.enquiry?.residence?.name ?? 'a residence';
  const residencePart = n.enquiry?.residence?.name ? b(residence) : t(residence);
  if (n.type === 'enquiry_new') {
    return [b(name), t(` sent a ${n.enquiry?.kind === 'viewing' ? 'viewing request' : 'question'} for `), residencePart];
  }
  if (n.type === 'enquiry_status') {
    return [residencePart, t(` ${(n.enquiry_status && STATUS_MESSAGE[n.enquiry_status]) ?? 'updated your enquiry'}`)];
  }
  return [b(name), t(` pinged you${n.place_title ? ` from ${n.place_title}` : ''}`)];
}

export const partsText = (parts: Part[]): string => parts.map((p) => p.text).join('');

// The round icon's colours: enquiries and new places in soft berry, price drops and community in mint.
export type NotificationTone = 'enquiry' | 'priceDrop' | 'newPlace' | 'community';

export function notificationTone(type: NotificationType): NotificationTone {
  if (type === 'enquiry_new' || type === 'enquiry_status') return 'enquiry';
  if (type === 'price_drop') return 'priceDrop';
  if (type === 'new_place') return 'newPlace';
  return 'community';
}

export interface NotificationGroup<T> { title: 'NEW' | 'EARLIER'; data: T[] }

// Unread (as loaded, before they are marked read) under "NEW", the rest under "EARLIER"; empty groups left out.
export function groupNotifications<T extends { is_read: boolean }>(rows: T[]): NotificationGroup<T>[] {
  const unread = rows.filter((r) => !r.is_read);
  const read = rows.filter((r) => r.is_read);
  return [
    ...(unread.length ? [{ title: 'NEW' as const, data: unread }] : []),
    ...(read.length ? [{ title: 'EARLIER' as const, data: read }] : []),
  ];
}
