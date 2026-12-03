# Google Sign-In setup (Supabase Auth)

SM3 Flow already calls Supabase `signInWithOAuth({ provider: 'google' })`. You only need to enable Google in Supabase and Google Cloud.

## 1. Google Cloud Console

1. Open [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials.
2. Create **OAuth client ID** → Application type **Web application**.
3. **Authorized JavaScript origins**
   - `http://localhost:3000` (local)
   - `https://sm3-flow.vercel.app` (production)
4. **Authorized redirect URIs** (must match Supabase callback):
   - `https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback`
5. Copy the **Client ID** and **Client Secret**.

## 2. Supabase Dashboard

1. **Authentication → Providers → Google** → Enable.
2. Paste Client ID and Client Secret → Save.
3. **Authentication → URL Configuration**
   - **Site URL:** `https://sm3-flow.vercel.app`
   - **Redirect URLs** include:
     - `https://sm3-flow.vercel.app`
     - `https://sm3-flow.vercel.app/**`
     - `http://localhost:3000` (if testing locally)

## 3. App side

No code change required once the provider is enabled. The sign-in screen **Continue with Google** button uses the same origin as `redirectTo`.

If Google is disabled in Supabase, the app shows a clear error and email/password still works.

## 4. First Google user in an existing workspace

- If **invite-only** is on, create an invitation for that Google account **email** first (exact match).
- Or add their domain under **allowed domains**, or turn off require-invite for open join.
- First user ever in an empty `profiles` table still becomes **admin** automatically.
