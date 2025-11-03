# Google Calendar Integration Guide

## Overview

This integration enables **one-way synchronization** from the Home Manager PWA to Google Calendar, specifically designed to trigger **native iOS popup alerts** even when offline. 

**Key Features:**
- ✅ Server-side only (secure token management)
- ✅ Idempotent operations (no duplicates on retry)
- ✅ Automatic calendar creation per user
- ✅ Native iOS notifications via Google Calendar sync
- ✅ Support for events, reminders, and recurring items
- ✅ Retry logic with exponential backoff

**Architecture:** App → Google Calendar (one-way mirror, no webhooks)

---

## Prerequisites

### 1. Google Cloud Project Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project (or select existing)
3. Enable the **Google Calendar API**:
   - Navigate to **APIs & Services** → **Library**
   - Search for "Google Calendar API"
   - Click **Enable**

### 2. OAuth 2.0 Credentials

1. Navigate to **APIs & Services** → **Credentials**
2. Click **Create Credentials** → **OAuth client ID**
3. Configure consent screen if prompted:
   - User Type: **External** (for testing) or **Internal** (for organization)
   - App name: **Home Manager PWA**
   - Scopes: Add `https://www.googleapis.com/auth/calendar`
4. Create OAuth client ID:
   - Application type: **Web application**
   - Name: **Home Manager PWA**
   - Authorized redirect URIs:
     ```
     http://localhost:3000/api/google/callback
     https://yourdomain.com/api/google/callback
     ```
5. Copy the **Client ID** and **Client Secret**

### 3. Generate Encryption Key

For secure token storage, generate a 256-bit encryption key:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Copy the output (64-character hex string).

---

## Installation

### 1. Environment Variables

Create `.env.local` (copy from `.env.example`):

```bash
# Google OAuth 2.0 Credentials
GOOGLE_CLIENT_ID=your_client_id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=your_64_character_hex_key
```

### 2. Database Migration

Run the Supabase migration:

```bash
# If using Supabase CLI
supabase db push

# Or run the SQL directly in Supabase Studio
# File: supabase/migrations/20251102000000_add_google_calendar_integration.sql
```

This creates:
- `google_calendar_tokens` table (stores encrypted refresh tokens)
- `google_event_id` column in `items` table (tracking)
- RLS policies for secure token access

### 3. Dependencies

Already installed:
```bash
pnpm add googleapis
```

---

## Usage

### User Flow: Connect Google Calendar

1. **Navigate to Settings** (create a settings page if you don't have one)
2. Add a **"Connect Google Calendar"** button:

```tsx
// Example settings component
'use client';

export function GoogleCalendarSettings() {
  const handleConnect = () => {
    window.location.href = '/api/google/connect';
  };

  return (
    <button onClick={handleConnect}>
      Connect Google Calendar
    </button>
  );
}
```

3. User clicks → redirected to Google OAuth
4. User grants permission
5. Redirected back to `/settings?google_connected=true`

### Check Connection Status

```tsx
'use client';

import { useEffect, useState } from 'react';

export function GoogleCalendarStatus() {
  const [status, setStatus] = useState<{
    connected: boolean;
    calendarId?: string;
    lastSynced?: string;
  } | null>(null);

  useEffect(() => {
    fetch('/api/google/status')
      .then(res => res.json())
      .then(setStatus);
  }, []);

  if (!status) return <div>Loading...</div>;

  if (status.connected) {
    return (
      <div>
        ✓ Connected to Google Calendar
        <br />
        Calendar ID: {status.calendarId}
        {status.lastSynced && (
          <>
            <br />
            Last synced: {new Date(status.lastSynced).toLocaleString()}
          </>
        )}
      </div>
    );
  }

  return <div>Not connected</div>;
}
```

### Send Test Event

```tsx
'use client';

export function SendTestEvent() {
  const handleTest = async () => {
    const response = await fetch('/api/google/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'test' }),
    });

    const data = await response.json();
    alert(data.message || data.error);
  };

  return (
    <button onClick={handleTest}>
      Send Test Event
    </button>
  );
}
```

---

## Integration with Item CRUD

### Create Item → Mirror to Google

After creating an item, mirror it to Google Calendar:

```tsx
// In your item creation handler
async function handleCreateItem(itemData: Partial<Item>) {
  // 1. Create item in database
  const newItem = await createItem(itemData);
  
  // 2. Add event/reminder details
  if (itemData.type === 'event') {
    await upsertEventDetails({
      item_id: newItem.id,
      start_at: itemData.startISO,
      end_at: itemData.endISO,
      all_day: itemData.allDay || false,
    });
  }
  
  // 3. Mirror to Google Calendar (async, don't block UI)
  fetch('/api/google/event/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId: newItem.id }),
  }).catch(err => console.error('Google sync failed:', err));
  
  return newItem;
}
```

### Update Item → Update Google Event

```tsx
async function handleUpdateItem(itemId: string, updates: Partial<Item>) {
  // 1. Update item in database
  await updateItem(itemId, updates);
  
  // 2. Update event/reminder details if needed
  // ...
  
  // 3. Mirror update to Google Calendar
  fetch('/api/google/event/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  }).catch(err => console.error('Google sync failed:', err));
}
```

### Delete Item → Delete Google Event

```tsx
async function handleDeleteItem(itemId: string) {
  // 1. Delete from Google Calendar first
  await fetch('/api/google/event/delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ itemId }),
  });
  
  // 2. Delete from database
  await deleteItem(itemId);
}
```

---

## API Routes Reference

### `GET /api/google/connect`
- Initiates OAuth flow
- Redirects to Google consent screen

### `GET /api/google/callback`
- Handles OAuth callback
- Exchanges code for tokens
- Creates/finds dedicated calendar
- Stores encrypted tokens
- Redirects to `/settings?google_connected=true`

### `POST /api/google/event/create`
- **Body:** `{ itemId: string }`
- Creates/updates event in Google Calendar (idempotent)
- Returns: `{ success: boolean, eventId: string }`

### `POST /api/google/event/update`
- **Body:** `{ itemId: string }`
- Updates existing event
- Returns: `{ success: boolean, eventId: string }`

### `POST /api/google/event/delete`
- **Body:** `{ itemId: string }`
- Deletes event from Google Calendar
- Returns: `{ success: boolean }`

### `GET /api/google/status`
- Returns connection status
- Response: `{ connected: boolean, calendarId?: string, lastSynced?: Date }`

### `POST /api/google/status`
- **Body:** `{ action: "test" }`
- Sends test event (fires in 5 minutes)
- Returns: `{ success: boolean, message: string }`

---

## How It Works

### Event ID Generation (Idempotency)

Events use stable IDs derived from the app's item ID:
```typescript
stableEventId("550e8400-e29b-41d4-a716-446655440000")
// → "hm_550e8400e29b41d4a716446655440000"
```

This ensures:
- ✅ Same item → same event ID
- ✅ Retries don't create duplicates
- ✅ Updates target the correct event

### Event Mapping

```typescript
// Event items
{
  id: "uuid",
  type: "event",
  title: "Team Meeting",
  event_details: {
    start_at: "2025-11-03T10:00:00Z",
    end_at: "2025-11-03T11:00:00Z",
    all_day: false,
  }
}
// ↓
{
  id: "hm_uuid",
  summary: "Team Meeting",
  start: { dateTime: "2025-11-03T10:00:00Z", timeZone: "America/New_York" },
  end: { dateTime: "2025-11-03T11:00:00Z", timeZone: "America/New_York" },
  reminders: {
    useDefault: false,
    overrides: [{ method: "popup", minutes: 0 }]
  }
}
```

### Reminders → Events

Reminders are converted to calendar events:
```typescript
// Reminder with due date
{
  type: "reminder",
  title: "Buy groceries",
  reminder_details: {
    due_at: "2025-11-03T15:00:00Z",
    estimate_minutes: 30
  }
}
// ↓
{
  summary: "Buy groceries",
  start: { dateTime: "2025-11-03T15:00:00Z" },
  end: { dateTime: "2025-11-03T15:30:00Z" }, // +30 min
  reminders: { ... }
}
```

### iOS Notification Flow

1. **Event created** in Google Calendar
2. **iOS syncs** with Google Calendar (automatic if account added)
3. **Notification scheduled** locally on device
4. **Alert fires** at event time (even offline!)

**Important:** User must add Google account to iOS Calendar app for sync to work.

---

## Security

### Token Storage
- ✅ Refresh tokens encrypted with AES-256-GCM
- ✅ Encryption key stored server-side only
- ✅ Access tokens cached with expiry tracking
- ✅ RLS policies restrict token access to owner

### OAuth Flow
- ✅ State parameter prevents CSRF
- ✅ Offline access for refresh tokens
- ✅ Scopes limited to calendar only

### API Authorization
- ✅ All routes require authentication
- ✅ User can only access their own calendar
- ✅ No client-side Google API calls

---

## Troubleshooting

### "Missing credentials" error
- Check `.env.local` has all Google variables
- Verify Client ID/Secret are correct
- Ensure encryption key is 64 characters (hex)

### "No refresh token received"
- User may have already authorized
- Revoke access: https://myaccount.google.com/permissions
- Try connecting again with `prompt=consent`

### Events not showing on iOS
- User must add Google account to iOS Settings → Calendar
- Check calendar sync is enabled for Google account
- Calendar name: "Home Manager"

### "Failed to create calendar"
- Check Google Calendar API is enabled
- Verify OAuth scopes include calendar access
- Check API quota in Google Cloud Console

### Duplicate events
- Should not happen (idempotent by design)
- Check stable event IDs are consistent
- Verify `google_event_id` is stored correctly

---

## Production Checklist

- [ ] Update `GOOGLE_REDIRECT_URI` to production domain
- [ ] Add production URI to Google Cloud Console
- [ ] Set OAuth consent screen to "Published" status
- [ ] Generate new `GOOGLE_TOKEN_ENCRYPTION_KEY` for production
- [ ] Run database migration in production Supabase
- [ ] Test OAuth flow end-to-end
- [ ] Verify iOS notifications work
- [ ] Monitor API quota usage in Google Cloud Console
- [ ] Set up error logging/monitoring
- [ ] Document user setup instructions (add Google account to iOS)

---

## iOS User Setup Instructions

**To receive notifications:**

1. Open iOS **Settings**
2. Scroll to **Calendar**
3. Tap **Accounts**
4. Tap **Add Account** → **Google**
5. Sign in with the same Google account used in the app
6. Enable **Calendars** sync
7. Done! Notifications will now appear as native iOS alerts

---

## Monitoring & Logs

All Google API calls log:
- ✓ Success: `Google Calendar insert: hm_uuid (123ms)`
- ✗ Failure: `Google Calendar insert failed: hm_uuid [error details]`

Check server logs for:
- Latency (should be < 1s)
- Retry attempts (429 or 5xx errors)
- Authentication failures

---

## Advanced: Custom Reminders

By default, all events get a popup at start time. To use custom reminders from `item.alerts`:

```typescript
// In mapping.ts, update toGoogleEvent
import { buildGoogleReminders } from './mapping';

const event = {
  ...
  reminders: buildGoogleReminders(item), // Uses item.alerts
};
```

---

## Rate Limits

Google Calendar API quotas (per project):
- **Queries per day:** 1,000,000
- **Queries per 100 seconds per user:** 500

Our implementation includes:
- ✅ Exponential backoff on 429 errors
- ✅ Jitter to prevent thundering herd
- ✅ Max 3 retries per request

---

## Support

For issues:
1. Check server logs for detailed errors
2. Verify environment variables
3. Test with `/api/google/status` (test event)
4. Check Google Cloud Console → APIs & Services → Credentials
5. Review Supabase logs for database errors

---

## License

Same as main project.
