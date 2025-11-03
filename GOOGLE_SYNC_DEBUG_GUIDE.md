# 🔍 Debugging Google Calendar Sync - Quick Guide

## ✅ Changes Made

I've added:
1. **Debug logging** to your item creation
2. **Google Calendar sync** to both quick-add and full form
3. **Debug tool** at `/google-debug`

## 🧪 How to Test & Debug

### Step 1: Check Your Browser Console

When you create an item, you should now see:
```
✅ Created item: 550e8400-e29b-41d4-a716-446655440000 My Event Title
```

Copy that ID!

### Step 2: Use the Debug Tool

1. Go to: **http://localhost:3000/google-debug**
2. Paste the item ID
3. Click "Run Diagnostics"

The tool will tell you exactly what's wrong:
- ❌ Not connected to Google Calendar
- ❌ Item has no date/time
- ❌ Item is a note (notes don't sync)
- ❌ Item is archived
- ✅ Everything is fine!

### Step 3: Check Console for Sync Messages

After creating an item, check browser console for:

**Success:**
```
✓ Synced to Google Calendar: hm_550e8400e29b41d4a716446655440000
```

**Skipped (expected for notes):**
```
Google Calendar sync skipped: Item type does not require sync or missing date/time
```

**Not connected:**
```
Google Calendar sync skipped: Google Calendar not connected
```

**Error:**
```
Google Calendar sync error: [error details]
```

## 🔧 Common Issues & Solutions

### Issue 1: "Google Calendar not connected"
**Solution:** 
1. Go to Settings (or create a settings page)
2. Add this button:
   ```tsx
   <a href="/api/google/connect">
     <button>Connect Google Calendar</button>
   </a>
   ```
3. Click it and authorize Google

### Issue 2: "Item type does not require sync"
**Reasons:**
- You created a **note** (notes don't sync by design)
- Event has no `event_details` with dates
- Reminder has no `due_at` date

**Solution:** Make sure events/reminders have dates:
```tsx
// For events
await upsertEventDetails({
  item_id: newItem.id,
  start_at: '2025-11-03T10:00:00Z',
  end_at: '2025-11-03T11:00:00Z',
  all_day: false,
});

// For reminders
await upsertReminderDetails({
  item_id: newItem.id,
  due_at: '2025-11-03T15:00:00Z',
});
```

### Issue 3: No console messages at all
**Check:**
1. Open DevTools (F12)
2. Go to Console tab
3. Make sure no errors blocking execution
4. Try creating item again

## 📋 Testing Checklist

- [ ] Create an event with date → Check console for "✓ Synced"
- [ ] Create a reminder with due date → Check console for "✓ Synced"
- [ ] Create a note → Should skip (notes don't sync)
- [ ] Use `/google-debug` to test a specific item
- [ ] Check Google Calendar web or iOS app to see events

## 🎯 Quick Test Flow

1. **Connect Google Calendar** (if not already):
   ```
   http://localhost:3000/api/google/connect
   ```

2. **Create a test event**:
   - Type: Event
   - Title: "Test sync"
   - Start: Tomorrow at 2pm
   - End: Tomorrow at 3pm

3. **Check console** for:
   ```
   ✅ Created item: [id]
   ✓ Synced to Google Calendar: hm_[id]
   ```

4. **Verify in Google Calendar**:
   - Open calendar.google.com
   - Look for "Home Manager" calendar
   - Should see "Test sync" event

## 🔍 Debug Tool Features

Visit: `http://localhost:3000/google-debug`

**What it checks:**
1. ✅ Google Calendar connection status
2. ✅ Item exists in database
3. ✅ Item has required date/time fields
4. ✅ Item can be converted to Google event
5. ✅ Shows exact reason if sync would fail

**Example output:**
```
💡 Recommendation
✅ Everything looks good! Item can be synced.

✅ Step 1: Connection Status
Connected: Yes ✅
Calendar ID: abc123@group.calendar.google.com

✅ Step 2: Item Found
Type: event
Title: Team Meeting
Archived: No ✅

✅ Step 3: Sync Eligibility
Item is eligible for sync

✅ Step 4: Google Event Conversion
{
  "id": "hm_550e8400e29b41d4a716446655440000",
  "summary": "Team Meeting",
  "start": { "dateTime": "2025-11-03T10:00:00Z" },
  "end": { "dateTime": "2025-11-03T11:00:00Z" }
}
```

## 🚨 Still Not Working?

1. **Check Supabase logs** for database errors
2. **Check server logs** (terminal) for API errors
3. **Open `/api/google/status`** to verify connection
4. **Try sending test event**: POST to `/api/google/status` with `{"action":"test"}`

## 📞 Next Steps

Once sync is working:
1. Remove the debug console.logs if you want
2. Add Google Calendar settings to your UI
3. Test on iOS device to verify notifications
4. Celebrate! 🎉
