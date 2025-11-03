/**
 * Google Calendar Debug Page
 * Test your Google Calendar integration
 */

'use client';

import { useState } from 'react';
import { getGoogleCalendarStatus } from '@/lib/google/sync';

export default function GoogleDebugPage() {
  const [itemId, setItemId] = useState('');
  const [diagnostics, setDiagnostics] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runDiagnostics = async () => {
    if (!itemId.trim()) {
      setError('Please enter an item ID');
      return;
    }

    setLoading(true);
    setError(null);
    setDiagnostics(null);

    try {
      const response = await fetch('/api/google/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ itemId: itemId.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        setError(data.error || 'Failed to run diagnostics');
        return;
      }

      setDiagnostics(data.diagnostics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  const checkConnection = async () => {
    setLoading(true);
    try {
      const status = await getGoogleCalendarStatus();
      alert(
        status?.connected
          ? `✅ Connected to Google Calendar\nCalendar ID: ${status.calendarId}`
          : '❌ Not connected to Google Calendar'
      );
    } catch (err) {
      alert('Error checking connection');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-4xl mx-auto">
        <div className="bg-white rounded-lg shadow-lg p-6">
          <h1 className="text-2xl font-bold mb-2">🔍 Google Calendar Debug Tool</h1>
          <p className="text-gray-600 mb-6">
            Test why an item wasn't synced to Google Calendar
          </p>

          {/* Connection Check */}
          <div className="mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
            <h2 className="font-semibold mb-2">Step 1: Check Connection</h2>
            <button
              onClick={checkConnection}
              disabled={loading}
              className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 disabled:opacity-50"
            >
              Check Google Calendar Connection
            </button>
          </div>

          {/* Item Diagnostics */}
          <div className="mb-6">
            <h2 className="font-semibold mb-2">Step 2: Test Item Sync</h2>
            <p className="text-sm text-gray-600 mb-3">
              Enter the ID of the item you created (check browser console or database)
            </p>
            
            <div className="flex gap-2 mb-4">
              <input
                type="text"
                value={itemId}
                onChange={(e) => setItemId(e.target.value)}
                placeholder="e.g., 550e8400-e29b-41d4-a716-446655440000"
                className="flex-1 px-3 py-2 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={runDiagnostics}
                disabled={loading || !itemId.trim()}
                className="px-6 py-2 bg-green-600 text-white rounded hover:bg-green-700 disabled:opacity-50"
              >
                {loading ? 'Testing...' : 'Run Diagnostics'}
              </button>
            </div>
          </div>

          {/* Error Display */}
          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-800 font-medium">❌ Error</p>
              <p className="text-red-700 text-sm mt-1">{error}</p>
            </div>
          )}

          {/* Diagnostics Results */}
          {diagnostics && (
            <div className="space-y-4">
              {/* Recommendation */}
              <div className="p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <p className="font-semibold text-yellow-900 mb-1">💡 Recommendation</p>
                <p className="text-yellow-800 text-sm">{diagnostics.recommendation}</p>
              </div>

              {/* Step 1: Connection */}
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold mb-2">
                  {diagnostics.step1_connection.status} Step 1: Connection Status
                </h3>
                <div className="text-sm space-y-1">
                  <p>
                    <span className="font-medium">Connected:</span>{' '}
                    {diagnostics.step1_connection.connected ? 'Yes ✅' : 'No ❌'}
                  </p>
                  {diagnostics.step1_connection.calendarId && (
                    <p>
                      <span className="font-medium">Calendar ID:</span>{' '}
                      <code className="bg-gray-100 px-1 rounded text-xs">
                        {diagnostics.step1_connection.calendarId}
                      </code>
                    </p>
                  )}
                </div>
              </div>

              {/* Step 2: Item Details */}
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold mb-2">✅ Step 2: Item Found</h3>
                <div className="text-sm space-y-1">
                  <p>
                    <span className="font-medium">Type:</span> {diagnostics.step2_item.type}
                  </p>
                  <p>
                    <span className="font-medium">Title:</span> {diagnostics.step2_item.title}
                  </p>
                  <p>
                    <span className="font-medium">Archived:</span>{' '}
                    {diagnostics.step2_item.archived ? 'Yes ⚠️' : 'No ✅'}
                  </p>
                  {diagnostics.step2_item.hasEventDetails && (
                    <div className="mt-2 p-2 bg-gray-50 rounded">
                      <p className="font-medium">Event Details:</p>
                      <pre className="text-xs mt-1 overflow-x-auto">
                        {JSON.stringify(diagnostics.step2_item.eventDetails, null, 2)}
                      </pre>
                    </div>
                  )}
                  {diagnostics.step2_item.hasReminderDetails && (
                    <div className="mt-2 p-2 bg-gray-50 rounded">
                      <p className="font-medium">Reminder Details:</p>
                      <pre className="text-xs mt-1 overflow-x-auto">
                        {JSON.stringify(diagnostics.step2_item.reminderDetails, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              </div>

              {/* Step 3: Should Sync */}
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold mb-2">
                  {diagnostics.step3_shouldSync.status} Step 3: Sync Eligibility
                </h3>
                <p className="text-sm">{diagnostics.step3_shouldSync.reason}</p>
              </div>

              {/* Step 4: Conversion */}
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold mb-2">
                  {diagnostics.step4_conversion.status} Step 4: Google Event Conversion
                </h3>
                {diagnostics.step4_conversion.error && (
                  <p className="text-sm text-red-600 mb-2">
                    Error: {diagnostics.step4_conversion.error}
                  </p>
                )}
                {diagnostics.step4_conversion.googleEvent && (
                  <div className="mt-2 p-2 bg-gray-50 rounded">
                    <p className="font-medium text-sm">Google Calendar Event:</p>
                    <pre className="text-xs mt-1 overflow-x-auto">
                      {JSON.stringify(diagnostics.step4_conversion.googleEvent, null, 2)}
                    </pre>
                  </div>
                )}
              </div>

              {/* Step 5: Event ID */}
              <div className="border rounded-lg p-4">
                <h3 className="font-semibold mb-2">✅ Step 5: Stable Event ID</h3>
                <p className="text-sm">
                  <span className="font-medium">Google Event ID:</span>{' '}
                  <code className="bg-gray-100 px-1 rounded text-xs">
                    {diagnostics.step5_eventId.stable_id}
                  </code>
                </p>
              </div>
            </div>
          )}

          {/* How to Get Item ID */}
          <div className="mt-6 p-4 bg-gray-50 border rounded-lg">
            <h3 className="font-semibold mb-2">📝 How to get the Item ID?</h3>
            <ol className="text-sm space-y-1 list-decimal list-inside">
              <li>Open browser DevTools (F12)</li>
              <li>Go to Console tab</li>
              <li>Create an item in your app</li>
              <li>
                Add this to your item creation code:{' '}
                <code className="bg-white px-2 py-1 rounded">console.log('Created item:', newItem.id)</code>
              </li>
              <li>Copy the ID from console and paste it above</li>
            </ol>
          </div>

          {/* Quick Links */}
          <div className="mt-6 flex gap-3">
            <a
              href="/"
              className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700"
            >
              Back to App
            </a>
            <a
              href="/"
              className="px-4 py-2 bg-gray-600 text-white rounded hover:bg-gray-700"
            >
              Back to App
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
