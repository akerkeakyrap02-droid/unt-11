// Paste your Supabase project values here (Project Settings -> API).
// The anon key is meant to be public: Row Level Security protects the data.
// NEVER put the service_role key in this file.
export const SUPABASE_URL = "https://icyugnnxhuewghopvvqk.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_5c0GBe7J6PIcn21FqG-cWA_c63CwSON";
// Students without an email sign up with a username. Behind the scenes it becomes
// username@<this domain>. No email is ever sent to it (turn off "Confirm email" in Supabase).
export const USERNAME_EMAIL_DOMAIN = "students.englishtestprep.app";

// ---- Progress and reminder settings ----
export const WEAK_BELOW = 60;        // below this % = "Needs revision" (red)
export const STRONG_FROM = 80;       // this % and above = "Strong" (green)
export const MIN_TOPIC_ANSWERS = 5;  // fewer graded questions = not rated yet
export const NEW_DAYS = 7;           // how long a test is tagged "New"
