# Putting the new SnapWild live

The new website and the new backend only work with each other. Do steps 1 to 7 in one sitting, when nobody is importing a card.

## Backend (signed in as the Trust's Google account)

1. Open the SnapWild Google Sheet and choose **File > Make a copy**. This is your backup.
2. In the original Sheet, open **Extensions > Apps Script**. Replace everything in the script file with the contents of `backend/SnapWild-backend.gs`, then save.
3. Choose `setupSnapWild` in the function list and press **Run**. Approve the permissions Google asks for.
4. Open the execution log and copy the **team passcode**. Share it privately with your team. Do not put it in this repository or in a public document.
5. Choose **Deploy > Manage deployments**, edit the current deployment, choose **New version**, and deploy. This keeps the same web address.
6. In the same window, archive every other deployment. Only the new version should stay reachable.

## Website

7. Commit and push the project to `main`. GitHub Pages updates in a few minutes. Reload the site and enter the passcode.

## Check it works

8. Import a small test card with one photo and one video larger than 8 MB. Confirm both open from the Gallery, then delete the two test records in Observations and their files in Drive.
9. Send yourself a report from **Reports > Email Report**.

If something is wrong, choose the previous version in **Manage deployments** and revert the website commit. Records are not lost; the new version only adds columns and sheets.

## After it is live

- **Drive access:** new photos and videos are private. Share the SnapWild Drive folder with each team member so the "Open in Drive" links work for them.
- **Older files:** run `countSharedMedia` in Apps Script to see how many files anyone with the link can open. Run `makeSharedMediaPrivate` to close them. Links already sent to outsiders will stop working.
- **Account check:** look through the Drive activity panel and the account's Sent mail for anything unexpected.
- **Cameras:** enter each camera under **Cameras**, with its dates and any days it was not working. Detection rates and the perch comparison need this.
- **Schedules:** open Email Report in each project and check the saved schedule.
- **Passcode:** run `changePasscode` if someone leaves the team.

## Automatic emails

- The downloaded and the emailed report are the same file: summaries, charts and statistics, without the list of single records. Export those from **Observations**.
- Reports go out within the hour chosen under **Reports > Email Report**. If Google is unavailable, SnapWild keeps trying and can still send up to 3 days late, for the original period.
- **Recent emails** in the same window shows what was sent, skipped or failed. Google also emails the script's owner when a scheduled run fails.
- SnapWild can tell when Google rejects an address, but not when an accepted email bounces later. Bounce messages go to the Trust's inbox.

## Uploads

- Before tagging a card, SnapWild asks whether to save files temporarily on the computer. **Yes** copies them to a `SnapWild temporary files` folder inside the folder you choose, and deletes each copy once it has uploaded. This needs Chrome or Edge on a computer. **No** uploads straight from the card, which must stay in until uploads finish.
- If the page is closed early, open SnapWild again and press **Allow access** if asked, or choose the same card again.
- If uploads fail with a permission error, run `allowAccess` in Apps Script and tick every box.

## False triggers

Files tagged **empty** or **human** are saved as false triggers, with that remark in the Notes column. They are left out of all animal figures and have their own section in Reports. To change a record either way, edit it in Observations and type an animal, `Empty` or `Human` as the species.

## Changing the code later

`Code.gs`, `stats.js` and `report.js` are combined into the backend file. After editing any of them, run `node tools/build-backend.js`, paste the result into Apps Script and deploy a new version.
