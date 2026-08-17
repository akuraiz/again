# Again

Again is a small offline-first PWA for recurring life tasks: chores, maintenance, renewals, care routines, and one-time things you do not want to keep in your head.

## Features

- Mobile-first Today, Loops, History, and Settings views
- Recurrence: one-time, daily, weekly, monthly, or custom day interval
- Completion history
- Search and active/all filtering
- Move due date to tomorrow or next week
- Light, dark, and system themes
- Local-first storage with JSON export/restore
- Installable PWA shell and offline caching
- iPhone Home Screen installation guidance
- Responsive desktop sidebar and mobile bottom navigation
- Safe-area support for modern iPhones

## Run locally

Because the service worker requires HTTP, serve the folder instead of double-clicking `index.html`.

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## Deploy to GitHub Pages

1. Create a GitHub repository.
2. Upload every file and the `icons/` folder from this package to the repository root.
3. In GitHub, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select the branch containing the app and the `/ (root)` folder.
6. Save. GitHub will publish the PWA over HTTPS.

For reliable iPhone installation, open the deployed HTTPS URL in Safari, tap **Share**, then **Add to Home Screen**.

## Data and privacy

Again stores app data in browser `localStorage`. Your data stays on the device/browser profile unless you explicitly export a JSON backup. There is no account, analytics SDK, remote database, or network API.

## Builder

Built by rksaa
