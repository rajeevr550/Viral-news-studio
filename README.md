# Bihar Samvad — ViralNews Studio AI

Hindi & Hinglish Digital Newsroom Studio with AI Viral Post Generation, Story-Matched 1080×1350 News Graphic Card Designer, Live Auto-News Feed, Auto-Post Scheduler, Facebook Page Graph API Direct Publishing, and Admin Control Center.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY` (and optional `FACEBOOK_PAGE_ID`, `FACEBOOK_PAGE_ACCESS_TOKEN`, `ADMIN_PASSCODE`):
   ```bash
   cp .env.example .env
   ```
3. Run development server (port 3000):
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```

## Security Notes

- Keep `.env` and `data/` out of version control (already listed in `.gitignore`).
- Manage Facebook Page ID, Access Token, Auto-Post mode, and Studio defaults securely inside the **Admin Panel** tab.
