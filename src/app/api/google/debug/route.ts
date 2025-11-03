/**
 * Google Calendar Debug Route
 * Test and diagnose Google Calendar integration issues
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerUser } from '@/lib/supabase-server';
import { getItemById } from '@/lib/database';
import { getUserConnectionStatus } from '@/lib/google/client';
import { itemToGoogleEvent, shouldSyncItem, stableEventId } from '@/lib/google/mapping';

export async function POST(request: NextRequest) {
  try {
    const user = await getServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });
    }

    const { itemId } = await request.json();

    if (!itemId) {
      return NextResponse.json({ error: 'Missing itemId' }, { status: 400 });
    }

    // Step 1: Check Google Calendar connection
    const connectionStatus = await getUserConnectionStatus(user.id);
    
    // Step 2: Fetch the item
    const item = await getItemById(itemId);
    
    if (!item) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    // Step 3: Check if item should sync
    const shouldSync = shouldSyncItem(item);

    // Step 4: Try to convert to Google event
    let googleEvent = null;
    let conversionError = null;
    
    try {
      googleEvent = itemToGoogleEvent(item);
    } catch (err) {
      conversionError = err instanceof Error ? err.message : 'Unknown error';
    }

    // Step 5: Get stable event ID
    const eventId = stableEventId(itemId);

    // Return diagnostic info
    return NextResponse.json({
      diagnostics: {
        step1_connection: {
          connected: connectionStatus.connected,
          calendarId: connectionStatus.calendarId,
          lastSynced: connectionStatus.lastSynced,
          status: connectionStatus.connected ? '✅ Connected' : '❌ Not connected',
        },
        step2_item: {
          found: true,
          id: item.id,
          type: item.type,
          title: item.title,
          hasEventDetails: !!item.event_details,
          hasReminderDetails: !!item.reminder_details,
          eventDetails: item.event_details || null,
          reminderDetails: item.reminder_details || null,
          archived: !!item.archived_at,
        },
        step3_shouldSync: {
          result: shouldSync,
          reason: !shouldSync 
            ? (item.type === 'note' 
                ? 'Notes are not synced to Google Calendar'
                : item.archived_at
                  ? 'Item is archived'
                  : item.type === 'event' && !item.event_details
                    ? 'Event has no event_details'
                    : item.type === 'reminder' && !item.reminder_details?.due_at
                      ? 'Reminder has no due date'
                      : 'Unknown reason')
            : 'Item is eligible for sync',
          status: shouldSync ? '✅ Should sync' : '❌ Should not sync',
        },
        step4_conversion: {
          success: !!googleEvent,
          error: conversionError,
          googleEvent: googleEvent ? {
            id: googleEvent.id,
            summary: googleEvent.summary,
            start: googleEvent.start,
            end: googleEvent.end,
            reminders: googleEvent.reminders,
          } : null,
          status: googleEvent ? '✅ Converted successfully' : '❌ Conversion failed',
        },
        step5_eventId: {
          stable_id: eventId,
          original_id: itemId,
        },
        recommendation: getRecommendation(connectionStatus, item, shouldSync, googleEvent),
      },
    });
  } catch (error) {
    console.error('Debug error:', error);
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Unknown error',
      stack: error instanceof Error ? error.stack : undefined,
    }, { status: 500 });
  }
}

function getRecommendation(
  connection: { connected: boolean },
  item: any,
  shouldSync: boolean,
  googleEvent: any
): string {
  if (!connection.connected) {
    return '🔧 Action needed: Connect your Google Calendar first. Go to settings and click "Connect Google Calendar"';
  }

  if (item.type === 'note') {
    return '📝 Notes are not synced to Google Calendar (by design). Only events and reminders with dates are synced.';
  }

  if (item.archived_at) {
    return '📦 This item is archived. Archived items are not synced to Google Calendar.';
  }

  if (item.type === 'event' && !item.event_details) {
    return '⚠️ This event has no start/end times. Add event_details with start_at and end_at dates.';
  }

  if (item.type === 'reminder' && !item.reminder_details?.due_at) {
    return '⚠️ This reminder has no due date. Add reminder_details with due_at date.';
  }

  if (!shouldSync) {
    return '❓ Item failed shouldSync check. See step3 reason above.';
  }

  if (!googleEvent) {
    return '❌ Failed to convert item to Google Calendar event. Check step4 error above.';
  }

  return '✅ Everything looks good! Item can be synced. Call syncItemCreate(itemId) or POST to /api/google/event/create';
}
