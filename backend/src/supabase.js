
import { createClient } from '@supabase/supabase-js';
import ws from 'ws';

if (
  !process.env.SUPABASE_URL ||
  !process.env.SUPABASE_SERVICE_ROLE_KEY
) {
  console.warn(
    'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in backend/.env'
  );
}

export const supabase = createClient(
  process.env.SUPABASE_URL || '',
  process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },

    // WebSocket support for Node.js 20
    realtime: {
      transport: ws,
    },
  }
);
