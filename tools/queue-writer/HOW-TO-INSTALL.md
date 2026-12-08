# CC Queue Writer

Installed Dec 4 2026 as a container-bound Apps Script on the Marketing sheet (account productions@), project "CC Queue Writer", web app deployment "Growth Queue writer v1" (Execute as: Me, Who has access: Anyone). The key lives only in the script's Script Properties (QUEUE_KEY) and in Command Center Data > Config (queue_write_key). setup() wrote both, so nobody copied it by hand.

## To change the code
1. Open the Marketing sheet > Extensions > Apps Script, paste the new Code.gs, save.
2. Deploy > Manage deployments > edit "Growth Queue writer v1" > Version: New version > Deploy. The /exec address stays the same.

## To reinstall from scratch
1. Paste Code.gs into a new bound script on the Marketing sheet and save.
2. Deploy > New deployment > Web app, Execute as Me, access Anyone. Approve the Google Sheets permission.
3. Put the new /exec address in EXEC_URL, save, and run setup() once. It makes the key and fills queue_write_url and queue_write_key in Config.

To turn editing off: delete the two Config rows, or archive the deployment.

## Dec 8 2026: Film Partners edits
Code.gs now also handles ops partner_update and partner_add for the Film Partners tab. To turn on editing from the Business card, paste the new Code.gs and publish a New version of the existing deployment (steps above). Until then the card reads the sheet and the detail panel is view only.
