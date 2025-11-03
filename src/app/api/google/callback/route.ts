/**
 * Google Calendar OAuth Callback Route
 * Handles OAuth2 callback, exchanges code for tokens, ensures calendar exists
 */

import { NextRequest, NextResponse } from 'next/server';
import { 
  exchangeCodeForTokens, 
  ensureUserCalendar, 
  storeUserTokens 
} from '@/lib/google/client';

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const code = searchParams.get('code');
    const state = searchParams.get('state');
    const error = searchParams.get('error');
    
    // Handle OAuth errors
    if (error) {
      console.error('Google OAuth error:', error);
      return NextResponse.redirect(
        new URL(`/?google_error=${encodeURIComponent(error)}`, request.url)
      );
    }
    
    if (!code) {
      return NextResponse.redirect(
        new URL('/?google_error=no_code', request.url)
      );
    }
    
    // Parse state to get user ID
    let userId: string;
    try {
      const stateData = JSON.parse(state || '{}');
      userId = stateData.userId;
      
      if (!userId) {
        throw new Error('Invalid state: missing userId');
      }
    } catch (err) {
      console.error('Invalid state parameter:', err);
      return NextResponse.redirect(
        new URL('/?google_error=invalid_state', request.url)
      );
    }
    
    // Exchange code for tokens
    console.log('Exchanging authorization code for tokens...');
    const { refreshToken, accessToken, expiresAt } = await exchangeCodeForTokens(code);
    
    // Store tokens first (before creating calendar, so getAccessToken works)
    console.log('Storing tokens temporarily...');
    await storeUserTokens(userId, refreshToken, accessToken, expiresAt, ''); // Empty calendar ID for now
    
    // Ensure user has a dedicated calendar
    console.log('Ensuring dedicated calendar exists...');
    const calendarId = await ensureUserCalendar(userId);
    
    // Update tokens with calendar ID
    console.log('Updating tokens with calendar ID...');
    await storeUserTokens(userId, refreshToken, accessToken, expiresAt, calendarId);
    
    console.log('✓ Google Calendar connected successfully');
    
    // Redirect back to home with success
    return NextResponse.redirect(
      new URL('/?google_connected=true', request.url)
    );
  } catch (error) {
    console.error('Google OAuth callback error:', error);
    
    const errorMessage = error instanceof Error ? error.message : 'unknown_error';
    
    return NextResponse.redirect(
      new URL(`/?google_error=${encodeURIComponent(errorMessage)}`, request.url)
    );
  }
}
