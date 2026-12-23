# Everjoy Spaces website

The public website, a contact form that saves every enquiry, email alerts, customer accounts with a project portal, and private team pages at `/admin`.

## Customer accounts

- Customers create an account at `/signup` and sign in at `/login`.
- Their project page at `/portal` has tabs for flat details, address, location, quotation, revised quotation, scope, additional scope, latest update, live updates, watch live, and comments and instructions.
- Your team fills in quotations, scope, updates with photos and the camera link from **/admin > Customers**.
- Forgotten passwords: reset them from the customer's page in `/admin`.
- Site photos are stored next to the database, in `uploads/`. Back up that folder with the database.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22.13 or newer.

```
npm install
cp .env.example .env
npm start
```

Open http://localhost:3000. Before you start, set `ADMIN_PASSWORD` in `.env`, and `TRUST_PROXY=0` since there's no proxy on your computer, to turn on the inbox at http://localhost:3000/admin.

## Settings

All settings are in `.env`, and each one is explained in `.env.example`.

| Setting | What it does |
| --- | --- |
| `ADMIN_PASSWORD` | Turns on the inbox. Use a long, unique password. |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Turn on email alerts for new enquiries. |
| `NOTIFY_TO` | Who gets the alerts. Default: hello@everjoyspaces.com |
| `DB_FILE` | Where enquiries are stored. `~/` means your home folder. |
| `TRUST_PROXY` | `1` on Hostinger, Render and Nginx. `0` with no proxy. |

If an email alert fails, the enquiry is still saved in the inbox.

## Put it online

The site needs a host that runs Node.js and keeps the enquiries database between updates. Hosting for static files only shows the pages, but the form won't work.

### On Hostinger

1. In hPanel, go to **Websites > Add Website > Push your code, we host it**.
2. Choose **Connect with GitHub**, allow access to this repository, select it and click **Deploy**.
3. Check the settings:
   - Framework: **Express**
   - Node.js version: **24**
   - Entry file: `server/index.js`
   - Package manager: **npm**. Leave the build command empty.
4. In the environment variables, enter a long `ADMIN_PASSWORD`. Keep `DB_FILE=~/everjoy-data/everjoy.db` and `TRUST_PROXY=1`.
5. Click **Deploy**, then connect the domain www.everjoyspaces.com to the app.

Every push to `main` updates the live site. Enquiries stay in `~/everjoy-data`, outside the folders Hostinger replaces on each update.

### On Render (set up in `render.yaml`)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/anandarvindmishra-bit/Everjoyspaces)

1. Click the button above, or in Render choose **New > Blueprint** and pick this repository.
2. When Render asks, enter a long `ADMIN_PASSWORD` for the enquiries inbox. Fill in the `SMTP_` settings to get email alerts, or leave them empty for now.
3. Create the site. It runs on Render's paid Starter plan with a 1 GB disk, so enquiries survive restarts and updates.
4. In the service's **Settings > Custom Domains**, add www.everjoyspaces.com and follow Render's DNS steps. Render adds HTTPS for you.

Every push to `main` updates the live site.

### Elsewhere

Build with `npm ci --omit=dev` and start with `npm start`, or use the `Dockerfile`. Put `DB_FILE` on a persistent disk, set `TRUST_PROXY=1` behind a proxy, and turn on HTTPS: the inbox password is only safe over HTTPS.

Back up the database file regularly, or download the CSV from the inbox.

## Where things are

- `public/`: the website. Text is in `index.html`, colours and layout in `css/site.css`.
- `public/img/logo*.svg`: the logo in four versions (one line or stacked, green or white).
- `server/`: the form API, database, email alerts and inbox access.
- `admin/`: the inbox page.
- `test/`: run with `npm test`.

Prices are in the "Packages" part of `public/index.html`. The phone number appears in `public/index.html`, `public/js/site.js` and `server/app.js`.

The fonts, Urbanist and Figtree, are free to use under the SIL Open Font License.
