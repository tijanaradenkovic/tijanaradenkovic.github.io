ACADEMIC PLANNER - how to put it on GitHub Pages

1. Open your site repository on GitHub (tijanaradenkovic.github.io).
2. Add file -> Upload files. Drag the whole "planer" folder (unzipped) onto the page.
   The files must end up in a folder called planer: index.html, manifest.webmanifest,
   sw.js, icon-192.png, icon-512.png, social.js, arxiv-radar.js, arxiv-embedding.js,
   calendar.js, calendar-ui.js and calendar.css.
3. Commit changes. After about a minute the planner is at:
   https://tijanaradenkovic.github.io/planer/
4. Open it in Chrome or Edge and click the install icon in the address bar to install it as an app.

Moving your data from the claude.ai version:
   old version -> Data -> Export JSON; new version -> Data -> Import JSON.

Keep the HTML, scripts, stylesheets and service worker together when updating the planner.
The app picks up the new version the next time it is opened with an internet connection.

Calendar

Choose Month, Week or Day. The week starts on Monday. Select a half-hour slot
or the plus sign on a month date. You can edit the start, end, room and link.
Use the date heading in Week to see a single day. On phones scroll sideways
for other weekdays. Select an event to edit it or open its full details.
Recurring planner events open their original series in Lectures & Seminars.

Calendar > Import .ics accepts a file or pasted calendar text. Review the
sessions, optionally filter by speaker or topic and choose Only matches,
then select Import selected. The preview does not edit your planner.
Sessions also appear under Lectures & Seminars as Conference session.
For conference dates and submission deadlines use Conferences & Visits.

The import copies events once. It skips existing UIDs, so a later import
does not overwrite edits. UTC and named time zones recognised by the browser
are converted to local time at import. Floating times use X-WR-TIMEZONE
when available, otherwise local time. Date-only entries stay on their dates.
The preview reports skipped entries including cancellations, unrecognised
zones and unsupported rules. Simple finite daily and weekly series expand
to separate sessions (up to 366 per rule). A single conference entry cannot
supply individual talks. Timed entries with no end or duration get one hour.
Files up to 5 MB can be previewed, up to 5,000 events. The planner stores
visits and sessions together within its existing 900,000-byte sync limit.

Run the planner checks from the repository root with Node.js
    node --test planer/tests/*.test.cjs
