/**
 * Google Calendar Event Mapping
 * Transforms app items to Google Calendar events with stable IDs
 */

import { calendar_v3 } from 'googleapis';
import { createHash } from 'crypto';
import type { ItemWithDetails } from '@/types';

/**
 * Generate stable Google Calendar event ID from app item ID
 * Google requires: base32hex chars [0-9a-v] only, 5-1024 chars, no hyphens/underscores
 * @see https://developers.google.com/calendar/api/v3/reference/events/insert
 */
export function stableEventId(appItemId: string): string {
  // 1) Start with lowercase
  let s = appItemId.toLowerCase();
  
  // 2) Strip dashes and any characters not in [0-9a-v]
  s = s.replace(/-/g, '').replace(/[^0-9a-v]/g, '');
  
  // 3) Ensure length is valid (5-1024 chars)
  // If too short or invalid, hash deterministically to valid hex (subset of allowed chars)
  if (s.length < 5 || s.length > 1024) {
    s = createHash('sha1').update(appItemId).digest('hex'); // 40 chars, [0-9a-f]
  }
  
  return s;
}

/**
 * Build Google Calendar event from app item data
 */
export function toGoogleEvent(input: {
  uid: string;
  title: string;
  notes?: string;
  startISO?: string;
  endISO?: string;
  timeZone: string;
  rrule?: string;
  allDay?: boolean;
  location?: string;
}): calendar_v3.Schema$Event {
  const eventId = stableEventId(input.uid);
  
  // Build start/end time objects
  let start: calendar_v3.Schema$EventDateTime;
  let end: calendar_v3.Schema$EventDateTime;
  
  if (input.allDay) {
    // All-day events use date format (YYYY-MM-DD)
    const startDate = input.startISO ? input.startISO.split('T')[0] : new Date().toISOString().split('T')[0];
    
    // For all-day events, end date is exclusive (next day)
    const endDate = input.endISO 
      ? input.endISO.split('T')[0]
      : new Date(new Date(startDate).getTime() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    
    start = { date: startDate };
    end = { date: endDate };
  } else {
    // Timed events use dateTime with timeZone
    const startDateTime = input.startISO || new Date().toISOString();
    const endDateTime = input.endISO || new Date(new Date(startDateTime).getTime() + 60 * 60 * 1000).toISOString();
    
    start = {
      dateTime: startDateTime,
      timeZone: input.timeZone,
    };
    
    end = {
      dateTime: endDateTime,
      timeZone: input.timeZone,
    };
  }
  
  // Build the event
  const event: calendar_v3.Schema$Event = {
    id: eventId,
    summary: input.title,
    description: input.notes || undefined,
    start,
    end,
    location: input.location || undefined,
    
    // iOS popup alert at event start time
    reminders: {
      useDefault: false,
      overrides: [
        {
          method: 'popup',
          minutes: 0, // At event start
        },
      ],
    },
    
    // Store original app item ID for auditing
    extendedProperties: {
      private: {
        hm_uid: input.uid,
      },
    },
  };
  
  // Add recurrence rule if provided
  if (input.rrule) {
    event.recurrence = [`RRULE:${input.rrule}`];
  }
  
  return event;
}

/**
 * Build Google Calendar event from database item
 */
export function itemToGoogleEvent(item: ItemWithDetails): calendar_v3.Schema$Event | null {
  // Only sync events and reminders with dates
  if (item.type === 'note') {
    return null; // Notes don't get synced
  }
  
  // Determine time zone (fallback to system timezone)
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  
  // Event type
  if (item.type === 'event' && item.event_details) {
    const event = item.event_details;
    
    return toGoogleEvent({
      uid: item.id,
      title: item.title,
      notes: item.description || undefined,
      startISO: event.start_at,
      endISO: event.end_at,
      timeZone,
      allDay: event.all_day,
      location: event.location_text || undefined,
      rrule: item.recurrence_rule?.rrule || undefined,
    });
  }
  
  // Reminder type
  if (item.type === 'reminder' && item.reminder_details?.due_at) {
    const reminder = item.reminder_details;
    const dueDate = new Date(reminder.due_at);
    
    // Estimate duration (default 30 min if not specified)
    const estimateMs = (reminder.estimate_minutes || 30) * 60 * 1000;
    const endDate = new Date(dueDate.getTime() + estimateMs);
    
    return toGoogleEvent({
      uid: item.id,
      title: item.title,
      notes: item.description || undefined,
      startISO: dueDate.toISOString(),
      endISO: endDate.toISOString(),
      timeZone,
      allDay: false,
      rrule: item.recurrence_rule?.rrule || undefined,
    });
  }
  
  // Item doesn't have date/time info
  return null;
}

/**
 * Build partial update for Google event
 */
export function buildEventPatch(item: ItemWithDetails): Partial<calendar_v3.Schema$Event> {
  const fullEvent = itemToGoogleEvent(item);
  if (!fullEvent) return {};
  
  // Extract only the fields that can change
  return {
    summary: fullEvent.summary,
    description: fullEvent.description,
    start: fullEvent.start,
    end: fullEvent.end,
    location: fullEvent.location,
    recurrence: fullEvent.recurrence,
    reminders: fullEvent.reminders,
  };
}

/**
 * Check if item should be synced to Google Calendar
 */
export function shouldSyncItem(item: ItemWithDetails): boolean {
  // Don't sync notes
  if (item.type === 'note') return false;
  
  // Don't sync archived items
  if (item.archived_at) return false;
  
  // Events must have event_details
  if (item.type === 'event' && !item.event_details) return false;
  
  // Reminders must have a due date
  if (item.type === 'reminder' && !item.reminder_details?.due_at) return false;
  
  return true;
}

/**
 * Extract alerts/reminders from item for Google Calendar
 * (Optional: if you want to use item.alerts instead of default popup at start)
 */
export function buildGoogleReminders(item: ItemWithDetails): { useDefault: boolean; overrides?: calendar_v3.Schema$EventReminder[] } {
  // Default: popup at event start
  const defaultReminder: { useDefault: boolean; overrides?: calendar_v3.Schema$EventReminder[] } = {
    useDefault: false,
    overrides: [
      {
        method: 'popup',
        minutes: 0,
      },
    ],
  };
  
  // If item has custom alerts, use those
  if (item.alerts && item.alerts.length > 0) {
    const overrides: calendar_v3.Schema$EventReminder[] = [];
    
    for (const alert of item.alerts) {
      if (!alert.active) continue;
      
      // Convert relative alerts
      if (alert.kind === 'relative' && alert.offset_minutes) {
        overrides.push({
          method: 'popup',
          minutes: alert.offset_minutes,
        });
      }
    }
    
    if (overrides.length > 0) {
      return {
        useDefault: false,
        overrides,
      };
    }
  }
  
  return defaultReminder;
}

/**
 * Build test event for verification
 */
export function buildTestEvent(userId: string): calendar_v3.Schema$Event {
  const now = new Date();
  const in5Minutes = new Date(now.getTime() + 5 * 60 * 1000);
  const in10Minutes = new Date(now.getTime() + 10 * 60 * 1000);
  
  return toGoogleEvent({
    uid: `test_${userId}_${Date.now()}`,
    title: '🔔 Home Manager Test Alert',
    notes: 'If you see this popup on your iOS device, the integration is working!',
    startISO: in5Minutes.toISOString(),
    endISO: in10Minutes.toISOString(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    allDay: false,
  });
}
