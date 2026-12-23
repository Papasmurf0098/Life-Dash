# Life Dash

Life Dash is a private, local-first personal command center for priorities, projected shift earnings, and take-home budgeting. It is a single React + TypeScript progressive web app designed for desktop and mobile.

## Modules

- **Overview** surfaces the most useful signals from every module without mixing their accounting.
- **Quick Capture** opens the existing Quick Capture app inside Life Dash with its inbox, planning, and goal tools. Use **Open Quick Capture in a new tab** to open it directly.
- **Shift Tracker** logs shifts, compares pay and plans earnings against a weekly goal.
- **Take-home Budget** plans expenses and tracks only money that actually reached you.
- **Backup & restore** exports or restores Shifts, Budget, and archived Bulletin items in one versioned JSON file. Use the Quick Capture backup tools for captures.

## Shift earnings model

Shift Tracker calculates a pre-tax projection for each shift:

```text
projected earnings = tips + (hours worked x $12.00)
                     - (optional food sales x 2%)
                     - (optional liquor sales x 8%)
```

The hourly base is derived automatically. Food and liquor sales are optional and used only to estimate tip-out. Projected earnings never post to Budget; take-home pay must be recorded deliberately in the Budget module.

Use **Log shift** to enter decimal hours or clock times with an unpaid break. An earlier clock-out counts as the next day. The shift belongs to its start date. Record gross tips as one amount or as cash and card. **Reuse shift** copies section, service and time into a new entry.

The Friday–Thursday chart opens the selected day’s shifts or starts a new entry for an empty day. **Set goal** tracks pre-tax pay through today. **Planner** estimates gross tips needed over the remaining shifts using the same rates.

**History** and **Insights** share filters. Tip rate uses gross tips divided by combined sales on shifts with both sales fields recorded and positive total sales. Tips per guest uses shifts with guest counts. Cash and card totals use split entries. The eight-week trend and month projection use all shifts.

**Export filtered CSV** follows the visible history. **Export all JSON** saves every shift. Import can add new shifts by ID or replace history after preview. **Undo** reverses the last change until dismissed, another change or leaving the tracker. The full Life Dash backup also includes the weekly goal.

## Local development

Requires Node.js 22 or newer.

```bash
npm ci
npm run dev
```

Quality checks:

```bash
npm run lint
npm run test:run
npm run build
```

## Data and privacy

Life Dash stores data in the browser's `localStorage`. It preserves the original storage keys so data from the earlier standalone modules continues to load. Data does not leave the device unless a backup file is downloaded and moved by the user.

Quick Capture uses its own local storage keys. On GitHub Pages, both views use the same site and can access the same data within the same browser storage context. If you use a separate installed copy or browser, export a Quick Capture backup from that copy and import it where you want to use those entries. Archived Bulletin items are included in Life Dash backups and do not import automatically.

## Deployment

The GitHub Actions workflow validates pull requests and deploys the built `dist` directory to GitHub Pages on pushes to `main`. Vite automatically uses the repository subpath in GitHub Actions and `/` during local development.
