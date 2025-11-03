/**
 * Google Calendar Status Route
 * Returns connection status and allows testing
 */

import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { getUserConnectionStatus, getUserCalendarId, insertEvent } from '@/lib/google/client';
import { buildTestEvent } from '@/lib/google/mapping';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export async function GET(request: NextRequest) {
  try {
    // Get access token from Authorization header
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.replace('Bearer ', '');
    
    if (!token) {
      // Return not connected status instead of error for unauthenticated users
      return NextResponse.json({
        connected: false,
        error: 'Not authenticated',
        message: 'Please sign in to connect Google Calendar'
      });
    }
    
    // Verify token and get user
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      return NextResponse.json({
        connected: false,
        error: 'Invalid token',
        message: 'Please sign in again'
      });
    }
    
    // Get connection status
    const status = await getUserConnectionStatus(user.id);
    
    return NextResponse.json(status);
  } catch (error) {
    console.error('Google Calendar status error:', error);
    
    // Return graceful error response
    return NextResponse.json({
      connected: false,
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Failed to check Google Calendar connection'
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    // Get access token from Authorization header
    const authHeader = request.headers.get('authorization');
    const token = authHeader?.replace('Bearer ', '');
    
    if (!token) {
      return NextResponse.json(
        { 
          success: false,
          error: 'Not authenticated',
          message: 'Please sign in to use Google Calendar integration'
        },
        { status: 401 }
      );
    }
    
    // Verify token and get user
    const supabase = createClient(supabaseUrl, supabaseAnonKey);
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      return NextResponse.json(
        { 
          success: false,
          error: 'Invalid token',
          message: 'Please sign in again'
        },
        { status: 401 }
      );
    }
    
    const { action } = await request.json();
    
    if (action === 'test') {
      // Send a test event
      const status = await getUserConnectionStatus(user.id);
      
      if (!status.connected) {
        return NextResponse.json(
          { 
            success: false,
            error: 'Google Calendar not connected',
            message: 'Please connect your Google Calendar first'
          },
          { status: 400 }
        );
      }
      
      const calendarId = await getUserCalendarId(user.id);
      const testEvent = buildTestEvent(user.id);
      
      const createdEvent = await insertEvent(user.id, calendarId, testEvent);
      
      return NextResponse.json({
        success: true,
        message: 'Test event created! Check your iOS Calendar app in ~5 minutes.',
        eventId: createdEvent.id,
        htmlLink: createdEvent.htmlLink,
      });
    }
    
    return NextResponse.json(
      { 
        success: false,
        error: 'Invalid action',
        message: 'Unknown action requested'
      },
      { status: 400 }
    );
  } catch (error) {
    console.error('Google Calendar test error:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    return NextResponse.json(
      { 
        success: false,
        error: errorMessage,
        message: `Failed to send test event: ${errorMessage}`
      },
      { status: 500 }
    );
  }
}
