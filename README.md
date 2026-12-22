# Everjoy Spaces website

The public website, a contact form that saves every enquiry, email alerts, and a private inbox at `/admin`.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer.

```
npm install
cp .env.example .env
npm start
```

Open http://localhost:3000. Before you start, set `ADMIN_PASSWORD` in `.env` to turn on the inbox at http://localhost:3000/admin.

## Settings

All settings are in `.env`, and each one is explained in `.env.example`.

| Setting | What it does |
| --- | --- |
| `ADMIN_PASSWORD` | Turns on the inbox. Use a long, unique password. |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Turn on email alerts for new enquiries. |
| `NOTIFY_TO` | Who gets the alerts. Default: hello@everjoyspaces.com |
| `DB_FILE` | Where enquiries are stored. |
| `TRUST_PROXY` | Set to `1` on most hosts (Render, Railway, Nginx). |

If an email alert fails, the enquiry is still saved in the inbox.

## Put it online

The site needs a host that runs Node.js and keeps files on a disk, such as Render, Railway or a VPS. Hosting for static files only will show the pages, but the form will not work.

1. Upload this folder, or push it to a Git repository the host can read.
2. Build command: `npm ci --omit=dev`. Start command: `npm start`. A `Dockerfile` is included if your host prefers one.
3. Add a persistent disk and point `DB_FILE` at it, for example `/data/everjoy.db`. Without one, enquiries are lost at each redeploy.
4. Add the settings above, with `TRUST_PROXY=1`.
5. Point www.everjoyspaces.com at the host and turn on HTTPS. The inbox password is only safe over HTTPS.

Back up the database file regularly, or download the CSV from the inbox.

## Where things are

- `public/`: the website. Text is in `index.html`, colours and layout in `css/site.css`.
- `public/img/logo*.svg`: the logo in four versions (one line or stacked, green or white).
- `server/`: the form API, database, email alerts and inbox access.
- `admin/`: the inbox page.
- `test/`: run with `npm test`.

Prices are in the "Packages" part of `public/index.html`. The phone number appears in `public/index.html`, `public/js/site.js` and `server/app.js`.

The fonts, Urbanist and Figtree, are free to use under the SIL Open Font License.
