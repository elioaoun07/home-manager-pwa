/**
 * Google Calendar API Client
 * Server-side only - handles OAuth2 and Calendar API operations
 */

import { google, calendar_v3 } from 'googleapis';
import { createServiceRoleClient } from '../supabase-server';

// Type for OAuth2Client
type OAuth2Client = InstanceType<typeof google.auth.OAuth2>;

// Environment variables (server-side only)
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || '';
const ENCRYPTION_KEY = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || '';

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.warn('⚠️  Google Calendar integration: Missing credentials in environment variables');
}

// Crypto utilities for token encryption
import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 16;
const AUTH_TAG_LENGTH = 16;

/**
 * Encrypt a token for secure storage
 */
function encryptToken(token: string): string {
  if (!ENCRYPTION_KEY) throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY not configured');
  
  const key = Buffer.from(ENCRYPTION_KEY, 'hex');
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  
  let encrypted = cipher.update(token, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  
  const authTag = cipher.getAuthTag();
  
  // Format: iv:authTag:encryptedData
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted}`;
}

/**
 * Decrypt a stored token
 */
function decryptToken(encryptedToken: string): string {
  if (!ENCRYPTION_KEY) throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY not configured');
  
  const key = Buffer.from(ENCRYPTION_KEY, 'hex');
  const parts = encryptedToken.split(':');
  
  if (parts.length !== 3) throw new Error('Invalid encrypted token format');
  
  const iv = Buffer.from(parts[0], 'hex');
  const authTag = Buffer.from(parts[1], 'hex');
  const encrypted = parts[2];
  
  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  
  let decrypted = decipher.update(encrypted, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  
  return decrypted;
}

/**
 * Get configured OAuth2 client
 */
export function getOAuthClient(): OAuth2Client {
  return new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI
  );
}

/**
 * Generate OAuth2 authorization URL
 */
export function getAuthUrl(state?: string): string {
  const oauth2Client = getOAuthClient();
  
  return oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // Force to get refresh token
    scope: ['https://www.googleapis.com/auth/calendar'],
    state: state || undefined,
  });
}

/**
 * Exchange authorization code for tokens
 */
export async function exchangeCodeForTokens(code: string): Promise<{
  refreshToken: string;
  accessToken: string;
  expiresAt: Date;
}> {
  const oauth2Client = getOAuthClient();
  
  const { tokens } = await oauth2Client.getToken(code);
  
  if (!tokens.refresh_token) {
    throw new Error('No refresh token received. User may have already authorized.');
  }
  
  const expiresAt = new Date(Date.now() + (tokens.expiry_date || 3600 * 1000));
  
  return {
    refreshToken: tokens.refresh_token,
    accessToken: tokens.access_token || '',
    expiresAt,
  };
}

/**
 * Store Google tokens for a user (server-side with service role)
 */
export async function storeUserTokens(
  userId: string,
  refreshToken: string,
  accessToken: string,
  expiresAt: Date,
  calendarId: string
): Promise<void> {
  const supabase = createServiceRoleClient();
  const encryptedRefreshToken = encryptToken(refreshToken);
  
  const { error } = await supabase
    .from('google_calendar_tokens')
    .upsert({
      user_id: userId,
      google_refresh_token: encryptedRefreshToken,
      google_calendar_id: calendarId,
      google_access_token: accessToken,
      access_token_expires_at: expiresAt.toISOString(),
      is_active: true,
      last_synced_at: new Date().toISOString(),
    }, {
      onConflict: 'user_id'
    });
  
  if (error) throw error;
}

/**
 * Get stored tokens for a user
 */
async function getUserTokens(userId: string): Promise<{
  refreshToken: string;
  accessToken?: string;
  expiresAt?: Date;
  calendarId: string;
} | null> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from('google_calendar_tokens')
    .select('*')
    .eq('user_id', userId)
    .eq('is_active', true)
    .single();
  
  if (error || !data) return null;
  
  const refreshToken = decryptToken(data.google_refresh_token);
  
  return {
    refreshToken,
    accessToken: data.google_access_token || undefined,
    expiresAt: data.access_token_expires_at ? new Date(data.access_token_expires_at) : undefined,
    calendarId: data.google_calendar_id,
  };
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(userId: string): Promise<string> {
  const tokens = await getUserTokens(userId);
  if (!tokens) throw new Error('User not connected to Google Calendar');
  
  const oauth2Client = getOAuthClient();
  oauth2Client.setCredentials({
    refresh_token: tokens.refreshToken,
  });
  
  const { credentials } = await oauth2Client.refreshAccessToken();
  const newAccessToken = credentials.access_token;
  
  if (!newAccessToken) throw new Error('Failed to refresh access token');
  
  // Update cached access token
  const supabase = createServiceRoleClient();
  const expiresAt = new Date(Date.now() + (credentials.expiry_date || 3600 * 1000));
  
  await supabase
    .from('google_calendar_tokens')
    .update({
      google_access_token: newAccessToken,
      access_token_expires_at: expiresAt.toISOString(),
    })
    .eq('user_id', userId);
  
  return newAccessToken;
}

/**
 * Get valid access token (refresh if needed)
 */
export async function getAccessToken(userId: string): Promise<string> {
  const tokens = await getUserTokens(userId);
  if (!tokens) throw new Error('User not connected to Google Calendar');
  
  // Check if cached token is still valid (with 5min buffer)
  if (tokens.accessToken && tokens.expiresAt) {
    const now = new Date();
    const expiresWithBuffer = new Date(tokens.expiresAt.getTime() - 5 * 60 * 1000);
    
    if (now < expiresWithBuffer) {
      return tokens.accessToken;
    }
  }
  
  // Token expired or missing, refresh it
  return refreshAccessToken(userId);
}

/**
 * Get authenticated Calendar API client for a user
 */
async function getCalendarClient(userId: string): Promise<calendar_v3.Calendar> {
  const accessToken = await getAccessToken(userId);
  
  const oauth2Client = getOAuthClient();
  oauth2Client.setCredentials({
    access_token: accessToken,
  });
  
  return google.calendar({ version: 'v3', auth: oauth2Client });
}

/**
 * Get user's calendar ID (from storage)
 */
export async function getUserCalendarId(userId: string): Promise<string> {
  const tokens = await getUserTokens(userId);
  if (!tokens) throw new Error('User not connected to Google Calendar');
  
  console.log('� Full tokens from database:', {
    hasRefreshToken: !!tokens.refreshToken,
    hasAccessToken: !!tokens.accessToken,
    calendarId: tokens.calendarId,
    calendarIdLength: tokens.calendarId?.length,
    calendarIdType: typeof tokens.calendarId
  });
  
  if (!tokens.calendarId) {
    throw new Error('Calendar ID not found in database - please reconnect Google Calendar');
  }
  
  // Check if calendar ID looks valid (Google calendar IDs are usually 26-64 chars and end with @group.calendar.google.com or are just email addresses)
  if (tokens.calendarId.length > 100) {
    console.error('❌ Calendar ID is suspiciously long:', tokens.calendarId.length, 'chars');
    throw new Error('Invalid calendar ID format - please reconnect Google Calendar');
  }
  
  console.log('📅 Using calendar ID:', tokens.calendarId);
  
  return tokens.calendarId;
}

/**
 * Ensure user has a dedicated calendar, create if missing
 */
export async function ensureUserCalendar(userId: string): Promise<string> {
  const calendar = await getCalendarClient(userId);
  const calendarName = 'Home Manager';
  
  // Try to find existing calendar
  const { data: calendarList } = await calendar.calendarList.list();
  const existing = calendarList.items?.find(
    cal => cal.summary === calendarName && cal.accessRole === 'owner'
  );
  
  if (existing?.id) {
    console.log(`✓ Found existing calendar: ${existing.id}`);
    return existing.id;
  }
  
  // Create new calendar
  console.log('Creating new Home Manager calendar...');
  const { data: newCalendar } = await calendar.calendars.insert({
    requestBody: {
      summary: calendarName,
      description: 'Auto-synced from Home Manager PWA for iOS notifications',
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
  });
  
  console.log('📅 Raw calendar response:', JSON.stringify(newCalendar, null, 2));
  
  if (!newCalendar.id) throw new Error('Failed to create calendar');
  
  console.log(`✓ Created calendar: ${newCalendar.id}`);
  return newCalendar.id;
}

// ============================================================================
// Calendar Event Operations (with retry logic)
// ============================================================================

interface RetryOptions {
  maxRetries?: number;
  initialDelay?: number;
  maxDelay?: number;
}

/**
 * Retry wrapper with exponential backoff and jitter
 */
async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const { maxRetries = 3, initialDelay = 1000, maxDelay = 10000 } = options;
  
  let lastError: Error | null = null;
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: unknown) {
      lastError = error as Error;
      
      // Check if error is retryable
      const statusCode = (error as { code?: number }).code;
      const isRetryable = statusCode === 429 || (statusCode && statusCode >= 500);
      
      if (!isRetryable || attempt === maxRetries) {
        throw error;
      }
      
      // Exponential backoff with jitter
      const delay = Math.min(
        initialDelay * Math.pow(2, attempt) + Math.random() * 1000,
        maxDelay
      );
      
      console.log(`Retry attempt ${attempt + 1}/${maxRetries} after ${delay}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw lastError;
}

/**
 * Insert event into Google Calendar (idempotent by eventId)
 */
export async function insertEvent(
  userId: string,
  calendarId: string,
  event: calendar_v3.Schema$Event
): Promise<calendar_v3.Schema$Event> {
  const calendar = await getCalendarClient(userId);
  
  const startTime = Date.now();
  
  try {
    const result = await withRetry(async () => {
      const { data } = await calendar.events.insert({
        calendarId,
        requestBody: event,
      });
      return data;
    });
    
    const latency = Date.now() - startTime;
    console.log(`✓ Google Calendar insert: ${event.id} (${latency}ms)`);
    
    return result;
  } catch (error) {
    console.error(`✗ Google Calendar insert failed: ${event.id}`, error);
    throw error;
  }
}

/**
 * Update event in Google Calendar
 */
export async function patchEvent(
  userId: string,
  calendarId: string,
  eventId: string,
  partial: Partial<calendar_v3.Schema$Event>
): Promise<calendar_v3.Schema$Event> {
  const calendar = await getCalendarClient(userId);
  
  const startTime = Date.now();
  
  try {
    const result = await withRetry(async () => {
      const { data } = await calendar.events.patch({
        calendarId,
        eventId,
        requestBody: partial,
      });
      return data;
    });
    
    const latency = Date.now() - startTime;
    console.log(`✓ Google Calendar patch: ${eventId} (${latency}ms)`);
    
    return result;
  } catch (error) {
    console.error(`✗ Google Calendar patch failed: ${eventId}`, error);
    throw error;
  }
}

/**
 * Delete event from Google Calendar
 */
export async function deleteEvent(
  userId: string,
  calendarId: string,
  eventId: string
): Promise<void> {
  const calendar = await getCalendarClient(userId);
  
  const startTime = Date.now();
  
  try {
    await withRetry(async () => {
      await calendar.events.delete({
        calendarId,
        eventId,
      });
    });
    
    const latency = Date.now() - startTime;
    console.log(`✓ Google Calendar delete: ${eventId} (${latency}ms)`);
  } catch (error) {
    // 404 is ok - event already deleted
    if ((error as { code?: number }).code === 404) {
      console.log(`✓ Google Calendar delete: ${eventId} (already deleted)`);
      return;
    }
    
    console.error(`✗ Google Calendar delete failed: ${eventId}`, error);
    throw error;
  }
}

/**
 * Get user's Google Calendar connection status
 */
export async function getUserConnectionStatus(userId: string): Promise<{
  connected: boolean;
  calendarId?: string;
  lastSynced?: Date;
}> {
  const supabase = createServiceRoleClient();
  const { data, error } = await supabase
    .from('google_calendar_tokens')
    .select('google_calendar_id, last_synced_at, is_active')
    .eq('user_id', userId)
    .single();
  
  if (error || !data) {
    return { connected: false };
  }
  
  return {
    connected: data.is_active,
    calendarId: data.google_calendar_id,
    lastSynced: data.last_synced_at ? new Date(data.last_synced_at) : undefined,
  };
}

/**
 * Disconnect user's Google Calendar
 */
export async function disconnectUserCalendar(userId: string): Promise<void> {
  const supabase = createServiceRoleClient();
  const { error } = await supabase
    .from('google_calendar_tokens')
    .update({ is_active: false })
    .eq('user_id', userId);
  
  if (error) throw error;
}

// Export calendar client getter for advanced usage
export { getCalendarClient };
