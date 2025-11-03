/**
 * Google Calendar Settings Component
 * Example implementation for settings page
 */

'use client';

import { useEffect, useState } from 'react';
import { getGoogleCalendarStatus, sendTestEvent } from '@/lib/google/sync';
import { supabase } from '@/lib/supabase';

export function GoogleCalendarSettings() {
  const [status, setStatus] = useState<{
    connected: boolean;
    calendarId?: string;
    lastSynced?: Date;
    error?: string;
    message?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  // Load connection status
  useEffect(() => {
    loadStatus();
  }, []);

  const loadStatus = async () => {
    setLoading(true);
    const result = await getGoogleCalendarStatus();
    setStatus(result);
    setLoading(false);
  };

  const handleConnect = async () => {
    // Get current session token
    const { data: { session } } = await supabase.auth.getSession();
    
    if (!session) {
      alert('Please sign in first');
      return;
    }
    
    // Redirect to OAuth flow with token
    const connectUrl = new URL('/api/google/connect', window.location.origin);
    
    // Open in new window/tab with Authorization header via fetch, then redirect
    try {
      const response = await fetch(connectUrl.toString(), {
        headers: {
          'Authorization': `Bearer ${session.access_token}`,
        },
      });
      
      if (response.redirected || response.ok) {
        const data = await response.json();
        if (data.url) {
          window.location.href = data.url;
        }
      } else {
        const error = await response.json();
        alert(error.error || 'Failed to connect');
      }
    } catch (err) {
      console.error('Connect error:', err);
      alert('Failed to connect to Google Calendar');
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);

    const result = await sendTestEvent();
    setTestResult(result.message);
    setTesting(false);
  };

  if (loading) {
    return (
      <div className="p-4 border rounded-lg">
        <div className="animate-pulse">Loading Google Calendar status...</div>
      </div>
    );
  }

  // Show error/message if not authenticated
  if (status?.error || status?.message) {
    return (
      <div className="p-4 border rounded-lg space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">Google Calendar</h3>
            <p className="text-sm text-gray-600">
              Sync events to get native iOS notifications
            </p>
          </div>
        </div>

        {status?.message && (
          <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg text-sm text-yellow-800">
            ℹ️ {status.message}
          </div>
        )}

        {!status?.connected && (
          <button
            onClick={handleConnect}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Connect Google Calendar
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="p-4 border rounded-lg space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Google Calendar</h3>
          <p className="text-sm text-gray-600">
            Sync events to get native iOS notifications
          </p>
        </div>

        {status?.connected ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800">
              ✓ Connected
            </span>
          </div>
        ) : (
          <button
            onClick={handleConnect}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            Connect Google Calendar
          </button>
        )}
      </div>

      {status?.connected && (
        <>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Calendar ID:</span>
              <span className="font-mono text-xs">{status.calendarId}</span>
            </div>
            {status.lastSynced && (
              <div className="flex justify-between">
                <span className="text-gray-600">Last synced:</span>
                <span>{status.lastSynced.toLocaleString()}</span>
              </div>
            )}
          </div>

          <div className="border-t pt-4">
            <button
              onClick={handleTest}
              disabled={testing}
              className="w-full px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 disabled:opacity-50"
            >
              {testing ? 'Sending...' : 'Send Test Notification'}
            </button>

            {testResult && (
              <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm">
                {testResult}
              </div>
            )}
          </div>

          <div className="text-xs text-gray-500 space-y-1">
            <p className="font-medium">iOS Setup Required:</p>
            <ol className="list-decimal list-inside space-y-1">
              <li>Open iOS Settings → Calendar → Accounts</li>
              <li>Add your Google account</li>
              <li>Enable Calendar sync</li>
              <li>Done! Notifications will appear as native alerts</li>
            </ol>
          </div>
        </>
      )}
    </div>
  );
}
