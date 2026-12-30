# Job Posting Date Finder

Shows when a job was posted, even when the career page hides the date. It also finds jobs that fit your resume and drafts the applications, which wait for your approval.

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

## Find jobs and draft applications

Click the icon, then **Find matching jobs**.

1. **Resume and details**: add a resume (PDF, .docx or text). You can keep several and switch between them. Check the details it read.
2. **Matches**: set roles, posting age, experience, places and remote, then press **Find jobs**. It checks each company's own careers site, one by one. Open **Companies searched** to add or remove companies. Tick the ones you like and press **Prepare applications**.
3. **Applications**: each form opens in its own tab, filled in. Answer what's left, then press **Approve and submit** on the page. Nothing is submitted without that click.

It leaves these for you: gender, race, veteran and disability questions, consent boxes, essays, passwords, and "not a robot" checks. On Workday, sign in first. Each step then fills itself as you reach it, including your work history, education, skills, resume and websites. Check the jobs under **Work history** first; only ticked ones are added.

**Education** has an option to keep your GPA private. It is on to start with: your GPA then only filters out jobs that ask for a higher one, and is never put on a form.

Your resume, details and answers stay in your browser. They go to a company's site only when a draft is filled in there.

There are no job boards or aggregators involved: jobs are read from, and applications go through, each company's own careers pages. That covers Amazon, Apple, Google and Microsoft, and careers pages running on Workday, Greenhouse, Lever, Ashby, Oracle, SmartRecruiters, Eightfold and iCIMS. For any other site, open the application form yourself, click the icon and choose **Fill this application**.

**Privacy and safety**

- No accounts, keys, servers or tracking. Your resume is saved in your browser profile, unencrypted, so anyone who can use your computer account could read it.
- Details are filled in only on the job's own site and the hiring systems listed above. Other frames on the page get nothing, and if a draft tab moves to a different site, it waits for you to press **Fill this page**.
- Web pages can't press **Approve and submit** or read your saved details.

PDF reading uses [PDF.js](https://github.com/mozilla/pdf.js) (Apache 2.0). Fonts are Londrina Solid, Nunito Sans and Gaegu (Open Font License).

## Where it looks for dates

- The hiring system's public job data: Greenhouse, Lever, Ashby, SmartRecruiters, Workable, Workday, Oracle, Recruitee
- The hidden job data most career pages include for Google
- Data the page loads for itself, when it clearly belongs to the job you opened

The date check runs only when you click it. Nothing is collected.

## Tests

`node --test test/unit.test.js test/match.test.js test/sites.test.js` checks the date and matching logic. `test/workday.e2e.js` goes through a Workday-style application, and `test/apply.e2e.js` drafts and submits applications on sample forms. `node test/e2e.js` runs the extension in Chromium and needs Playwright.

## Author

Made by [NavG-24](https://github.com/NavG-24), built with Claude.
