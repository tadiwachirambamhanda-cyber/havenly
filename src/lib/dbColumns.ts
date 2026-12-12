// The columns the app may read, named one by one (never `*`) because the database grants them per column
// (supabase/migrations/20261212100000_privacy_and_moderation.sql). A `*` on these tables is refused.

// Every profile column a signed-in student may read: everything except is_admin.
export const PROFILE_COLUMNS =
  'id, username, display_name, bio, avatar_url, cover_url, university, interests, current_streak, longest_streak, last_active_date, has_completed_onboarding, created_at';

// What everyone in an enquiry's group may read: the place, the dates and the status. The organiser's phone,
// message, budget and viewing time, and the deal money, come only through enquiry_full (owner and team).
export const ENQUIRY_SHARED_COLUMNS =
  'id, user_id, residence_id, room_type_id, kind, move_in_month, duration_months, status, status_updated_at, created_at, group_id';

// A brand as students see it: no contact email (the team reads that through admin_brands).
export const BRAND_COLUMNS = 'id, name, logo_url, category, description, is_active, created_at';
