import { createClient } from '@supabase/supabase-js';

const supabaseUrl = __LEARN_TWIN_SUPABASE_URL__;
const supabaseAnonKey = __LEARN_TWIN_SUPABASE_ANON_KEY__;

export const supabase = supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;
