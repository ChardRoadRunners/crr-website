# Championship sheet script

`form.gs` is the Apps Script in the championship sheet (**CRR Championship
2026**, Extensions → Apps Script, file `Code.gs`). It adds the sheet's
**Championship** menu:

- **Create results form**: makes the season's Google Form and links it to the
  sheet's Form responses tab. Run it once, when there is no form yet.
- **Update form lists**: refreshes the form's name and race dropdowns from the
  Runners and Races tabs. Run it whenever a runner or a race is added or renamed.

It does no scoring. The points are all formulas on the sheet's tabs, and the
website only reads the finished Standings tab (see `docs/results.md`).

## Keep this copy and the sheet the same

The script runs from the copy pasted into the sheet, not from this file. This
file is the record, so the next person can see what is there and why.

- Change it here first, in a pull request.
- Paste it into the sheet (replace everything in `Code.gs`, save, reload the
  sheet).
- Merge once it is live, so this copy never describes a script the sheet isn't
  running.

## 2027

The 2027 rules need the form to offer three bonuses (marathon, ultra and
Seaton parkrun volunteering), read from the Bonus table on the 2027 Settings
tab, and to ask for the date of each bonus event. That version is not here yet
on purpose: it only works with the 2027 Settings layout, so it goes in at the
January switch-over, in the same step as the 2027 formulas.
