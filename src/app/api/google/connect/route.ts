/**
 * Google Calendar OAuth Connect Route
 * Initiates OAuth2 flow and redirects to Google
 */

import { NextRequest, NextResponse } from 'next/server';
import { getAuthUrl } from '@/lib/google/client';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

export async function GET(request: NextRequest) {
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
    const { data: { user }, error } = await supabase.auth.getUser(token);
    
    if (error || !user) {
      return NextResponse.json(
        { error: 'Unauthorized - Invalid token' },
        { status: 401 }
      );
    }
    
    // Generate state token to prevent CSRF
    const state = JSON.stringify({
      userId: user.id,
      timestamp: Date.now(),
    });
    
    // Get OAuth URL
    const authUrl = getAuthUrl(state);
    
    // Return URL for client-side redirect
    return NextResponse.json({ url: authUrl });
  } catch (error) {
    console.error('Google OAuth connect error:', error);
    
    return NextResponse.json(
      { error: 'Failed to initiate Google Calendar connection' },
      { status: 500 }
    );
  }
}
