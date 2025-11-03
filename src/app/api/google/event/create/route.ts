/**
 * Google Calendar Event Create Route
 * Mirrors a new item to Google Calendar
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createServiceRoleClient } from '@/lib/supabase-server';
import { getUserCalendarId, insertEvent, getUserConnectionStatus } from '@/lib/google/client';
import { itemToGoogleEvent, shouldSyncItem } from '@/lib/google/mapping';
import type { ItemWithDetails } from '@/types';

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
    
    // Fetch item from database using service role client (bypasses RLS)
    const adminSupabase = createServiceRoleClient();
    const { data: item, error: itemError } = await adminSupabase
      .from('items')
      .select(`
        *,
        event_details!event_details_item_id_fkey (*),
        reminder_details!reminder_details_item_id_fkey (*)
      `)
      .eq('id', itemId)
      .eq('user_id', user.id) // Still verify ownership
      .single();
    
    if (itemError || !item) {
      return NextResponse.json(
        { error: 'Item not found' },
        { status: 404 }
      );
    }
    
    // Check if item should be synced
    if (!shouldSyncItem(item as ItemWithDetails)) {
      return NextResponse.json(
        { 
          success: true, 
          skipped: true,
          reason: 'Item type does not require sync or missing date/time'
        },
        { status: 200 }
      );
    }
    
    // Convert to Google Calendar event
    const googleEvent = itemToGoogleEvent(item as ItemWithDetails);
    if (!googleEvent) {
      return NextResponse.json(
        { error: 'Failed to convert item to Google event' },
        { status: 400 }
      );
    }
    
    // Get user's calendar ID
    const calendarId = await getUserCalendarId(user.id);
    
    // Insert event into Google Calendar (idempotent by stable event ID)
    const createdEvent = await insertEvent(user.id, calendarId, googleEvent);
    
    // Store the Google event ID in the item for tracking
    if (createdEvent.id) {
      await adminSupabase
        .from('items')
        .update({ google_event_id: createdEvent.id })
        .eq('id', itemId)
        .eq('user_id', user.id);
    }
    
    return NextResponse.json({
      success: true,
      eventId: createdEvent.id,
      htmlLink: createdEvent.htmlLink,
    });
  } catch (error) {
    console.error('Google Calendar create error:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return NextResponse.json(
      { error: `Failed to create Google Calendar event: ${errorMessage}` },
      { status: 500 }
    );
  }
}
