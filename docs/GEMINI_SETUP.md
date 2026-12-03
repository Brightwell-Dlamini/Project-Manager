# Connect Gemini (SM3 Intelligence)

The app reads **`GEMINI_API_KEY`** on the **server only** (never `VITE_`).

## Steps

1. Open [Google AI Studio](https://aistudio.google.com/apikey) (or Google Cloud Gemini API).
2. Create an API key.
3. In **Vercel** → your SM3 Flow project → **Settings → Environment Variables**:
   - Name: `GEMINI_API_KEY`
   - Value: your key
   - Environments: Production (and Preview if you test there)
4. **Redeploy** the project (env vars apply only after a new deployment).
5. In the app, try **Executive Brief** or **Daily Focus Plan** again.

## Local development

Add to `.env`:

```bash
GEMINI_API_KEY=your_key_here
```

Restart `npm run dev`.

## Notes

- Key must not use the `VITE_` prefix (that would expose it to the browser).
- If you see “API key invalid”, regenerate the key and update Vercel.
- Rate limits (429) mean wait a minute and retry.
