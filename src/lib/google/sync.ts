/**
 * Google Calendar Sync Helpers
 * Client-side utilities for syncing items to Google Calendar
 */

import { supabase } from '../supabase';

/**
 * Get auth headers for API requests
 */
async function getAuthHeaders(): Promise<HeadersInit> {
  const { data: { session } } = await supabase.auth.getSession();
  
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
  };
  
  if (session?.access_token) {
    headers['Authorization'] = `Bearer ${session.access_token}`;
  }
  
  return headers;
}

/**
 * Sync item to Google Calendar after creation
 * Non-blocking - logs errors but doesn't throw
 */
export async function syncItemCreate(itemId: string): Promise<void> {
  try {
    const headers = await getAuthHeaders();
    
    const response = await fetch('/api/google/event/create', {
      method: 'POST',
      headers,
      body: JSON.stringify({ itemId }),
    });

    if (!response.ok) {
      const error = await response.json();
      console.warn('Google Calendar sync failed:', error);
      return;
    }

    const result = await response.json();
    
    if (result.skipped) {
      console.log('Google Calendar sync skipped:', result.reason);
    } else {
      console.log('✓ Synced to Google Calendar:', result.eventId);
    }
  } catch (error) {
    console.error('Google Calendar sync error:', error);
  }
}

/**
 * Sync item update to Google Calendar
 * Non-blocking - logs errors but doesn't throw
 */
export async function syncItemUpdate(itemId: string): Promise<void> {
  try {
    const headers = await getAuthHeaders();
    
    const response = await fetch('/api/google/event/update', {
      method: 'POST',
      headers,
      body: JSON.stringify({ itemId }),
    });

    if (!response.ok) {
      const error = await response.json();
      console.warn('Google Calendar update failed:', error);
      return;
    }

    const result = await response.json();
    
    if (result.skipped) {
      console.log('Google Calendar update skipped:', result.reason);
    } else {
      console.log('✓ Updated in Google Calendar:', result.eventId);
    }
  } catch (error) {
    console.error('Google Calendar update error:', error);
  }
}

/**
 * Delete item from Google Calendar
 * Non-blocking - logs errors but doesn't throw
 */
export async function syncItemDelete(itemId: string): Promise<void> {
  try {
    const headers = await getAuthHeaders();
    
    const response = await fetch('/api/google/event/delete', {
      method: 'POST',
      headers,
      body: JSON.stringify({ itemId }),
    });

    if (!response.ok) {
      const error = await response.json();
      console.warn('Google Calendar delete failed:', error);
      return;
    }

    const result = await response.json();
    console.log('✓ Deleted from Google Calendar:', result.eventId);
  } catch (error) {
    console.error('Google Calendar delete error:', error);
  }
}

/**
 * Get Google Calendar connection status
 */
export async function getGoogleCalendarStatus(): Promise<{
  connected: boolean;
  calendarId?: string;
  lastSynced?: Date;
  error?: string;
  message?: string;
} | null> {
  try {
    const headers = await getAuthHeaders();
    
    const response = await fetch('/api/google/status', { headers });
    
    const data = await response.json();
    
    return {
      connected: data.connected || false,
      calendarId: data.calendarId,
      lastSynced: data.lastSynced ? new Date(data.lastSynced) : undefined,
      error: data.error,
      message: data.message,
    };
  } catch (error) {
    console.error('Failed to get Google Calendar status:', error);
    return {
      connected: false,
      error: error instanceof Error ? error.message : 'Network error',
      message: 'Unable to check Google Calendar connection',
    };
  }
}

/**
 * Send test event to verify iOS notifications
 */
export async function sendTestEvent(): Promise<{ success: boolean; message: string }> {
  try {
    const headers = await getAuthHeaders();
    
    const response = await fetch('/api/google/status', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'test' }),
    });

    const data = await response.json();
    
    if (!response.ok) {
      return {
        success: false,
        message: data.error || 'Failed to send test event',
      };
    }

    return {
      success: true,
      message: data.message || 'Test event sent!',
    };
  } catch (error) {
    return {
      success: false,
      message: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
