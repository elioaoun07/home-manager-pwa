/**
 * Google Calendar Event Update Route
 * Updates an existing event in Google Calendar
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getItemById } from '@/lib/database';
import { getUserCalendarId, patchEvent, getUserConnectionStatus } from '@/lib/google/client';
import { buildEventPatch, stableEventId, shouldSyncItem } from '@/lib/google/mapping';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export async function POST(request: NextRequest) {
  try {
    // Get access token from Authorization header
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.replace('Bearer ', '');
    
    if (!token) {
      return NextResponse.json(
        { error: 'Unauthorized - Please sign in first' },
        { status: 401 }
      );
    }
    
    // Verify token and get user
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized - Invalid token' },
        { status: 401 }
      );
    }
    
    // Check if user has connected Google Calendar
    const connectionStatus = await getUserConnectionStatus(user.id);
    if (!connectionStatus.connected) {
      return NextResponse.json(
        { error: 'Google Calendar not connected' },
        { status: 400 }
      );
    }
    
    // Parse request body
    const { itemId } = await request.json();
    
    if (!itemId) {
      return NextResponse.json(
        { error: 'Missing itemId' },
        { status: 400 }
      );
    }
    
    // Fetch item from database
    const item = await getItemById(itemId);
    if (!item) {
      return NextResponse.json(
        { error: 'Item not found' },
        { status: 404 }
      );
    }
    
    // Check if item should be synced
    if (!shouldSyncItem(item)) {
      return NextResponse.json(
        { 
          success: true, 
          skipped: true,
          reason: 'Item type does not require sync or missing date/time'
        },
        { status: 200 }
      );
    }
    
    // Build partial update
    const partialUpdate = buildEventPatch(item);
    if (Object.keys(partialUpdate).length === 0) {
      return NextResponse.json(
        { error: 'No valid fields to update' },
        { status: 400 }
      );
    }
    
    // Get stable event ID and calendar ID
    const eventId = stableEventId(item.id);
    const calendarId = await getUserCalendarId(user.id);
    
    // Update event in Google Calendar
    const updatedEvent = await patchEvent(user.id, calendarId, eventId, partialUpdate);
    
    return NextResponse.json({
      success: true,
      eventId: updatedEvent.id,
      htmlLink: updatedEvent.htmlLink,
    });
  } catch (error) {
    console.error('Google Calendar update error:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return NextResponse.json(
      { error: `Failed to update Google Calendar event: ${errorMessage}` },
      { status: 500 }
    );
  }
}
