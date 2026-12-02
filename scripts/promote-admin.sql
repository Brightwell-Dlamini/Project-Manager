-- Promote a workspace user to administrator.
-- Replace the email before running in the Supabase SQL editor.

UPDATE profiles
SET role = 'admin',
    updated_at = NOW()
WHERE email = 'you@company.com';

-- Verify:
-- SELECT id, email, full_name, role, is_active FROM profiles ORDER BY id;
