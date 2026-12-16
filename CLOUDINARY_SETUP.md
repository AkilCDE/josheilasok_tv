# Cloudinary & Supabase Setup Guide for Josulasok TV

Your project is already pre-configured in [`config.js`](config.js) with your Cloudinary cloud name (`bcjwnfam`), unsigned upload preset (`jusulasoktv`), and Supabase project URL + publishable key.

---

## Step-by-Step Cloudinary Setup (Connecting Videos & Thumbnails)

### Step 1: Create or Log In to Cloudinary
1. Go to [https://cloudinary.com](https://cloudinary.com) and sign in (or create a free account).
2. Open your **Dashboard** (or **Programmable Media → Dashboard**).
3. Copy your **Cloud Name** — yours is currently set to:
   - **Cloud Name:** `bcjwnfam`

### Step 2: Create an Unsigned Upload Preset
Because this project uses pure HTML, CSS, and JavaScript on the client side, Cloudinary requires an **Unsigned Upload Preset** so users can upload videos directly from the browser without exposing your Cloudinary API Secret.

1. Click the **Settings (gear icon)** at the bottom-left of the Cloudinary console.
2. Go to **Upload** (under *Product Environment Settings*) → scroll to **Upload presets**.
3. Click **Add upload preset**.
4. Configure these settings:
   - **Upload preset name:** `jusulasoktv` *(must match `CLOUDINARY_UPLOAD_PRESET` in `config.js`)*
   - **Signing Mode:** **Unsigned** *(critical! Signed mode will fail from browser JS)*
   - **Folder (optional):** `josulasok_tv` *(the app also organizes uploads into `josulasok_tv/videos` and `josulasok_tv/thumbnails`)*
   - **Allowed formats (optional):** leave blank for all, or restrict to `mp4,webm,mov,jpg,jpeg,png,webp`
5. Click **Save**.

### Step 3: Verify Video Upload Limits & Delivery Settings
1. On Cloudinary's free tier, single unsigned video uploads support up to **100 MB** (`MAX_VIDEO_SIZE_MB: 100` in `config.js`).
2. Under **Settings → Security**, make sure **Restricted media types** does *not* block `Video` or `Image` delivery.
3. No extra CORS setup is needed — Cloudinary's `https://api.cloudinary.com/v1_1/<cloud_name>/video/upload` endpoint natively accepts browser `POST` uploads with `FormData`.

### Step 4: Connect Cloudinary to Your Project
Everything is wired up in two places:
1. **[`config.js`](config.js)** holds your public settings:
   ```js
   window.APP_CONFIG = {
     APP_NAME: 'Josulasok TV',
     SUPABASE_URL: 'https://klmcgywssbfzjueqkecj.supabase.co',
     SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_AnscuiutYt2p4FW3mhHCGw_iRH5r9Wj',
     CLOUDINARY_CLOUD_NAME: 'bcjwnfam',
     CLOUDINARY_UPLOAD_PRESET: 'jusulasoktv',
     MAX_VIDEO_SIZE_MB: 100
   };
   ```
2. **[`app.js`](app.js)** sends uploaded videos to:
   - Video endpoint: `https://api.cloudinary.com/v1_1/bcjwnfam/video/upload`
   - Thumbnail endpoint (if user uploads a custom thumbnail): `https://api.cloudinary.com/v1_1/bcjwnfam/image/upload`
   - Auto-thumbnail: if the user doesn't pick a custom thumbnail, the app automatically generates a `.jpg` frame from the uploaded Cloudinary video URL (`/video/upload/so_1,f_jpg,q_auto,w_800/...jpg`).
   - Once Cloudinary returns `secure_url`, `public_id`, and `duration`, `app.js` saves the video record into your Supabase `videos` table.

---

## Optional Supabase Auth Tip (Instant Sign-Up)
Right now, your Supabase project has **Confirm Email** enabled (`mailer_autoconfirm: false`).
- With Confirm Email **ON**: new users receive a confirmation email before signing in.
- If you want users to sign up and upload **immediately without email verification**:
  1. Open your Supabase Dashboard → **Authentication → Providers → Email**.
  2. Turn **Confirm email** OFF and click **Save**.

## Security Reminder
- Never place `SUPABASE_SECRET_KEY`, your Postgres database password, or your Cloudinary `API Secret` in `config.js` or any browser-loaded `.js` file.
- Because you shared your `SUPABASE_SECRET_KEY` and database password in chat, consider rotating them later in **Supabase Dashboard → Project Settings → API / Database** for best security hygiene.

