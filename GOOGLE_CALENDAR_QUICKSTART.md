# Google Calendar Integration - Quick Start

## ⚡ Quick Setup (5 minutes)

### 1. Google Cloud Console

```
1. Go to: https://console.cloud.google.com/
2. Create project → Enable "Google Calendar API"
3. Credentials → Create OAuth 2.0 Client ID
4. Set redirect URI: http://localhost:3000/api/google/callback
5. Copy Client ID & Secret
```

### 2. Environment Variables

Add to `.env.local`:

```bash
GOOGLE_CLIENT_ID=your_id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/google/callback
GOOGLE_TOKEN_ENCRYPTION_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
```

### 3. Database Migration

```bash
# Run in Supabase SQL Editor
supabase\migrations\20251102000000_add_google_calendar_integration.sql
```

### 4. Update Item Handlers

```tsx
import { syncItemCreate, syncItemUpdate, syncItemDelete } from '@/lib/google/sync';

// After creating an item
const newItem = await createItem(itemData);
syncItemCreate(newItem.id); // Fire and forget

// After updating an item
await updateItem(itemId, updates);
syncItemUpdate(itemId);

// Before deleting an item
await syncItemDelete(itemId);
await deleteItem(itemId);
```

### 5. Add Settings UI

```tsx
// Simple connect button
<a href="/api/google/connect">
  <button>Connect Google Calendar</button>
</a>
```

## 🎯 That's it!

Users can now:
1. Click "Connect Google Calendar" → grant permission
2. Create/edit events in your app
3. Receive native iOS popup alerts (via Google Calendar sync)

---

## Testing

```tsx
import { sendTestEvent } from '@/lib/google/sync';

// Send test notification (fires in 5 min)
const result = await sendTestEvent();
alert(result.message);
```

---

## iOS Setup (tell users)

1. iOS Settings → Calendar → Accounts → Add Google
2. Sign in with same Google account
3. Enable Calendar sync
4. Done! Native alerts will now work

---

## Full Documentation

See `GOOGLE_CALENDAR_INTEGRATION.md` for:
- Complete API reference
- Security details
- Troubleshooting
- Production checklist
