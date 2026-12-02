# SM3 Flow — Onboarding (Phase 5)

Manual, invite-first onboarding for internal teams. Automated invitation email is not required for pilot.

## For administrators

1. Open **Team & Access**.
2. Create an invitation: email (must match the account they will use), role, department.
3. Send a short message:

```
Subject: SM3 Flow access

You have been invited to SM3 Flow.

1. Open: https://sm3-flow.vercel.app
2. Sign in with this email (password account or Google, same address).
3. If you are new, use Create account, then confirm email if asked.

Questions: <support contact>
```

4. Confirm they appear under Team after first successful sign-in.
5. Adjust role/department if needed.

## Access policies

| Policy | Behaviour |
|--------|-----------|
| Open | Anyone who can create a Supabase account may join as member (not recommended for production) |
| Invite-only | `require_invite = true` — only invited emails |
| Domain allowlist | `allowed_domains` includes e.g. `company.com` |
| Invite + domain | Invitation **or** allowed domain |

## First user

If the profiles table is empty, the first successful sign-in is auto-assigned **admin** and department Leadership.

## Troubleshooting

| Symptom | Likely cause |
|---------|----------------|
| Access restricted after sign-in | Missing invite and/or domain not allowed |
| Auth configuration required | Missing `VITE_SUPABASE_URL` / anon key |
| Email confirmation loop | Check Supabase Auth email templates and spam |
| Google button fails | Provider not enabled or redirect URL missing in Supabase |
