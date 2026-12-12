import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.VITE_SUPABASE_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:5174');
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || 'anon-local-dev-placeholder';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
