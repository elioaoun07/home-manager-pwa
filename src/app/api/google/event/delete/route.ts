/**
 * Google Calendar Event Delete Route
 * Removes an event from Google Calendar
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getUserCalendarId, deleteEvent, getUserConnectionStatus } from '@/lib/google/client';
import { stableEventId } from '@/lib/google/mapping';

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
    
    // Get stable event ID and calendar ID
    const eventId = stableEventId(itemId);
    const calendarId = await getUserCalendarId(user.id);
    
    // Delete event from Google Calendar
    await deleteEvent(user.id, calendarId, eventId);
    
    return NextResponse.json({
      success: true,
      eventId,
    });
  } catch (error) {
    console.error('Google Calendar delete error:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return NextResponse.json(
      { error: `Failed to delete Google Calendar event: ${errorMessage}` },
      { status: 500 }
    );
  }
}
