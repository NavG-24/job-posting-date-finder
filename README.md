# Job Posting Date Finder

Shows when a job was posted, even when the career page hides the date.

## Install (Chrome or Edge)

1. Unzip it somewhere you will keep it (or, on GitHub, click **Code > Download ZIP** and unzip that).
2. Open `chrome://extensions` (or `edge://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and choose the folder that directly contains `manifest.json`.
5. Pin the icon from the puzzle-piece menu.

## Use

Open one job on a company's career site and click the icon.

- **Posted**: the site's own data says the job went live then.
- **Created**: when the posting was made. It may have gone live later.
- **Last edited**: shown for context, never used as the posting date.

If the site sends no date, the popup says so instead of guessing. **Check the web archive** then gives the earliest saved copy of the page. That button sends the job's address to archive.org; Chrome asks you before the first use.

## Where it looks

- The hiring system's public job data: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Workday, Oracle, Recruitee
- The hidden job data most career pages include for Google
- Data the page loads for itself, when it clearly belongs to the job you opened

It runs only when you click it, and collects nothing.

## Tests

`node --test test/unit.test.js` checks the date logic. `node test/e2e.js` runs the extension in Chromium and needs Playwright.

## Author

Made by [NavG-24](https://github.com/NavG-24), built with Claude.
