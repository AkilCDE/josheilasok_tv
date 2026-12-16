# Josulasok TV — Secure Setup Guide (Cloudinary + Locked-Down Supabase)

## How Your Security Architecture Works

Even if a visitor opens **DevTools (Inspect / View Source / Network tab)**, they will **never** see:
- Your Supabase URL (`klmcgywssbfzjueqkecj.supabase.co`)
- Your Supabase keys or Postgres password
- Your Cloudinary cloud name (`bcjwnfam`) or upload preset (`jusulasoktv`)
- Your users' auth JWTs (stored in `HttpOnly; SameSite=Lax` cookies invisible to browser JavaScript)

All browser traffic talks **only** to your own server (`server.js`) at `/api/*`. In addition, your Supabase Postgres database is **locked down** (`REVOKE ALL` from `anon` and `authenticated`, plus forced RLS), so direct public queries against Supabase are rejected (`401 permission denied`).

---

## How to Run the Secure App

From `c:\josheilasok_tv`, run:

```powershell
node server.js
```

Then open [http://localhost:5179](http://localhost:5179) in your browser.
*(No `npm install` or external frameworks required — pure HTML, CSS, and Node.js JavaScript.)*

---

## Step-by-Step Cloudinary Setup (Private Server-Side `.env`)

1. **Create / Log In to Cloudinary**
   - Go to [https://cloudinary.com](https://cloudinary.com) and open **Programmable Media → Dashboard**.
   - Note your **Cloud Name** (`bcjwnfam`).
2. **Create an Upload Preset**
   - Click **Settings (gear icon)** → **Upload** → **Upload presets** → **Add upload preset**.
   - **Upload preset name:** `jusulasoktv`
   - **Signing Mode:** `Unsigned`
   - Click **Save**.
3. **Configure Private `.env` (Never Sent to the Browser)**
   - Your credentials live strictly inside `.env` (git-ignored via `.gitignore` and explicitly blocked from HTTP access by `server.js`):
     ```env
     PORT=5179
     SUPABASE_URL=https://klmcgywssbfzjueqkecj.supabase.co
     SUPABASE_PUBLISHABLE_KEY=...
     SUPABASE_SECRET_KEY=...
     CLOUDINARY_CLOUD_NAME=bcjwnfam
     CLOUDINARY_UPLOAD_PRESET=jusulasoktv
     MAX_VIDEO_SIZE_MB=100
     ```
4. **Rotate Shared Keys (Recommended Best Practice)**
   - If you ever shared your `SUPABASE_SECRET_KEY` or Postgres database password in chat or screenshots, rotate them in **Supabase Dashboard → Project Settings → API / Database**, then paste the new secret into `.env` and restart `node server.js`.
