# CC Queue Writer: install (about 5 minutes, once)

This turns on editing in the Command Center's Growth Queue page. Until it is installed the page is view only, and each item links to its row in the sheet.

1. Open the **Marketing** sheet (the one with the Action Tracker tab), signed in as the account that owns it (productions@).
2. Click **Extensions > Apps Script**. Delete what is in Code.gs and paste in [Code.gs](Code.gs). Save. Name the project "CC Queue Writer".
3. Click **Project Settings** (gear) > **Script Properties** > **Add script property**. Name `QUEUE_KEY`, value: a long random string (any 30+ letters and numbers). Save.
4. Click **Deploy > New deployment**. Type: **Web app**. Execute as: **Me**. Who has access: **Anyone**. Click **Deploy**, approve the permission screen, and copy the **Web app URL** (ends in `/exec`).
5. In the **Command Center Data** sheet, **Config** tab, add two rows:
   - `queue_write_url` = the Web app URL
   - `queue_write_key` = the same string as QUEUE_KEY
6. Reload the Command Center. The Growth Queue page shows **Editing on**.

To turn editing off again: delete the two Config rows, or archive the deployment.
