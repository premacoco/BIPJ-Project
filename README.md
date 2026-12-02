# SME Shield AI

SME Shield AI is a school prototype for Singapore SMEs. The demo runs in the browser and uses fictional data. Use made-up information in all forms.

## Run the frontend

From the project root, run this command with Node.js installed:

```sh
node preview.mjs
```

Open http://127.0.0.1:8080/ and choose **View demo**. The frontend has no build step or dependencies. The server gives every page the same origin so demo records carry across features. You can also open `frontend/index.html` directly to preview the landing page.

The demo saves profile, policy, claim and review edits in browser storage when available. The demo stores no files. **Reset demo data** on the dashboard restores the sample records.

## Feature ownership

| Owner | Frontend | Backend folder for later |
| --- | --- | --- |
| Aiden · H5 | `frontend/features/risk-assessment/` | `backend/src/features/risk-assessment/` |
| Joel · H2 | `frontend/features/risk-xray/` | `backend/src/features/risk-xray/` |
| Pham · H4 | `frontend/features/insurance-options/` | `backend/src/features/insurance-options/` |
| Favian · H3 | `frontend/features/insurance-management/` | `backend/src/features/insurance-management/` |
| Chris · H1 | `frontend/features/reviews-alerts/` | `backend/src/features/reviews-alerts/` |

Shared navigation and initialisation live in `frontend/shared/main.js` and `app-shell.js`. Change site-wide styles in `frontend/shared/styles.css`. Put feature-specific behaviour and styles in the owning feature folder. The business profile uses a page-specific script in `frontend/`.

Favian's **Unified Insurance Management** feature contains **Overview** and **Claims Centre**, each with its own sidebar link. Open Claims Centre for one-time incident intake and insurer-specific draft checklists. The frontend files live together in `frontend/features/insurance-management/`.

**My Policies & Gaps** has its own frontend folder in `frontend/features/policies-gaps/`.

## How the features connect

- Risk & BCP Assessment uses the business profile's industry to choose preparedness questions.
- Risk X-Ray records simulated findings in `gaps`. My Policies & Gaps tracks those findings and their review history.
- Insurance Options compares fictional options. A choice there leaves the risk finding open until the user verifies coverage against a recorded policy.
- The Claims Centre prepares checklist items for each potentially relevant policy. Claim statuses are manually recorded in the demo.
- Reviews & Alerts tracks business changes locally and links to the existing assessment pages. No reminders are sent.

## Backend scaffold

The backend directories are reserved for a later Node.js and Express API using PostgreSQL via `pg`. The server, database connection, routes and migrations are placeholders. The frontend runs independently. `backend/.env.example` shows the expected configuration keys for later.
