# SME Shield AI

SME Shield AI is a school prototype for Singapore SMEs. The sample workspace runs in the browser and uses fictional data. Use made-up information in all forms.

## Run the frontend

From the project root, run this command with Node.js installed:

```sh
node preview.mjs
```

Open http://127.0.0.1:8080/ and choose **Explore workspace**. The frontend has no build step or dependencies. The server gives every page the same origin so sample records carry across features. You can also open `frontend/index.html` directly to preview the landing page.

The public workspace saves profile, policy, claim and review edits in browser storage when available. Supporting file names are stored locally. **Restore sample data** on the dashboard restores the sample records.

### Show the claims demo

Start the local preview in demo mode.

```sh
node preview.mjs --demo
```

1. Open `http://127.0.0.1:8080/login.html` and choose **Log in as SME** under **Sample accounts**. Meridian Goods opens on **Overview** with a Business Profile, policies and a claim waiting for a repair quotation.
2. Use **Log in as Insurer** in the SME sidebar to open Harbour Assurance in a second tab. Both tabs use the same sample ticket.
3. In the SME tab, open the ticket from **Claim actions**, choose `stockroom-door-repair.pdf` and click **Share document**. In the insurer tab, open the ticket, click **Resume review** and record a decision. Check the decision in the SME tab.
4. Click **Reset demo** in the SME sidebar or on the login page to restore the scenario. Open both roles again after resetting.

Each browser session has its own sample data. The standard login and signup forms are available in demo mode. To test insurer invites in the same preview, add `--demo` to your usual insurer startup command.

## Account access wireframe

Choose **Get started** to create an SME account or request an insurer invite. SME accounts register with their name, email and password. On first login, the preview checks the email domain. If it matches exactly one existing SME, it opens the access request screen. Otherwise, it opens business profile setup. Returning SME users with a business profile go straight to **Overview**. Insurer accounts with access go straight to **Claims inbox**. Account and organisation records last until the local preview stops. **Explore workspace** opens the sample SME pages without signing in.

To test two accounts in one browser, open the same preview's **Log in** page in a new tab and sign in to the second account there. Each tab keeps its own account URL, so refreshing or logging out in one tab leaves the other account in place.

### Set up an SME Business Profile

The owner enters the business name, UEN, industry and optional website once per SME. Business Profile links to Bizfile for the UEN and ACRA’s guide to registered business activities. Annual revenue range is optional in the **Risk & BCP Assessment** questionnaire.

After a member saves the assessment, **Account → Business profile** shows the next review date in place of **Start risk assessment**. The review is due on the one-year anniversary, or when the SME's industry changes. When a review is due, **Review risk assessment** opens the questionnaire. SME members can view the current results and previous assessment summaries from **Risk & BCP assessment** in the sidebar. The preview keeps signed-in assessments in Node memory until the server stops.

To test domain matching, save the profile from `owner@bright-harbour.example` and then log in as `teammate@bright-harbour.example`. If the teammate is already signed in and has no business profile, refresh their tab after the owner saves. Click **Request access**. On the owner’s account, open **Account → Team access requests** and approve the requester. On the second account, click **Check access** to open Overview and see the shared profile under **Account**. The preview uses an exact match against the owner’s signup email domain. When the domain cannot identify the SME, use **Join using a UEN** above the setup form. The join form asks only for the existing profile's UEN. The owner should confirm who is requesting access because the preview does not verify SME email addresses.

### Profile and name suggestions

Use **Account** at the bottom of the sidebar. Both roles can edit their display name and see their signup email under **Personal details**. For SMEs, the same page shows the **Business profile**. The owner can edit it and manage **Team access requests**. Insurers see their approved organisation and email domain under **Insurer details**.
To test the suggestions, enter `mei.tan@example.test` at signup and choose **Use Mei Tan**. After logging in as an SME, enter `https://bright-harbour.example` in **Business profile → Company website**, choose **Use Bright Harbour**, and save. Open **Account** to see the saved business name. For an insurer, redeem an invite and check that **Account** shows the invite's organisation.

Both suggestions are generated in the browser by reading the text of the email or website address. They require no external lookup. The Node preview stores signed-in users' display names and SME business profiles in memory. The public sample workspace keeps its own browser records.

### Request an insurer invite

Stop the previous preview with **Ctrl+C**. Start the preview with an approved insurer domain and its organisation name.

```powershell
node preview.mjs --insurer-domain harbour-assurance.example --organisation "Harbour Assurance"
```

To enable both insurer domains on one preview, run this in CMD or PowerShell.

```cmd
node preview.mjs 8080 --insurer "harbour-assurance.example=Harbour Assurance" --insurer "strait-mutual.example=Strait Mutual"
```

Open `http://127.0.0.1:8080` for the SME and both insurers. An insurer user requests an invite from the signup page, then copies the code for their address from the terminal. Harbour Assurance and Strait Mutual each have their own owner, team requests, and claims inbox.

1. Open the printed URL and select **Get started → Insurer**. Enter an email on the approved domain, such as `mei@harbour-assurance.example`, and click **Request invite code**. Enter the code printed for that email in the terminal and submit the signup form. The first account registered for that insurer becomes its owner and opens **Claims inbox**.
2. In another tab, sign up as `daniel.lim@harbour-assurance.example` using that address's own invite code. On **Account**, click **Request access**.
3. In Mei's tab, open **Account → Team access requests**. Click **Refresh requests** if the page is already open, then **Approve** Daniel. The **Decline** button leaves the inbox locked and allows Daniel to request access again.
4. In Daniel's tab, click **Check access** to open **Claims inbox**. Both accounts see their insurer's claims. Only the first account can approve or decline team requests.

The server matches the exact approved domain, stores a hash of each code in memory, and ties it to its recipient. Codes expire after 10 minutes, work once, and are replaced when the same address requests a fresh code. A different staff member on the approved domain can request a new code while the preview stays running.

The terminal stands in for email delivery during the walkthrough. A transactional email service can send the same code later. PostgreSQL can persist accounts and invite records across server restarts.

### Insurer claims walkthrough

The insurer sidebar also has **Policies**. **Catalogue** shows that insurer's cover in the same sample plans used by SME Insurance Options. **Issued policies** shows policy numbers, businesses, cover dates and the applicable plan terms after a signed-in SME completes sample checkout on the same preview. Use **Refresh** if the page was already open. A claim tied to an issued policy includes a link to that policy in the insurer's ticket details.

In **Catalogue**, click **Sync catalogue** to review a sample new product and a changed limit. **Apply sample changes** updates the current catalogue page for the walkthrough. Reload the page to return to the original catalogue.

Use the same preview address and port for both tabs. For example, open the SME workspace and the insurer inbox on `http://127.0.0.1:8081`. Use `--organisation "Harbour Assurance"` in the invite command to match the insurer on the sample commercial property policy. Open **Explore workspace → Claims Centre**, save an **Assets** incident, and submit a ticket for Harbour Assurance. Log in as an insurer with inbox access, then open the new ticket using its number or the bell. Click **Start review** and request a document such as a repair quotation.

In the SME's Claims Centre, record a sample document and share it on the ticket. In the insurer inbox, open the ticket, click **Resume review**, then approve or decline the claim and record a reason. The SME sees the decision and its reason on the same ticket. The preview shares document names and types. If the server is missing a ticket still saved in the SME's browser, Claims Centre resends it. Review history is held in Node memory, and two preview processes do not share ticket data.

After submission, the SME notification bell confirms each ticket and links directly to its details. The inbox also recognises the earlier sample organisation label `Harbour Assurance Demo`.

## Business & Financial Data prototype

Open **Business & financial data** in the SME sidebar. Business name, UEN and industry are read from the existing Business Profile; use **Edit business profile** to change them. Save employee count, location count and main activities in this section.

Choose **Add financial record** for manual entry, or select/drop one PDF, CSV or XLSX (non-empty, up to 10 MB). Extraction is simulated: file contents are never read or uploaded, and every document fills the same fictional 2025 values. Review and correct the dates and amounts, tick the review confirmation, and save. Only document metadata is persisted. In the sample workspace, edit the existing 2025 record to demonstrate extraction, or change the period to add a new snapshot.

The latest record is selected by reporting end date. History supports view, edit and confirmed deletion. Editing amounts for the same period preserves its submission date; changing either period date creates a new snapshot. Duplicate periods are rejected. Compare any two records to see SGD and percentage changes; a zero baseline displays N/A. Asset components must not exceed total assets.

Sample workspaces start with fictional 2024 and 2025 snapshots. New signed-in SME workspaces start empty. Records use a separate, versioned localStorage entry scoped to `Shield.storageKey`, so they cannot overwrite policies, claims, review schedules or business change history. They persist across refreshes in the same browser. Existing **Restore sample data / Reset demo** controls do not reset this separate store; delete financial records through their history actions. No backend persistence or financial AI analysis is implemented.

The reusable repository is `frontend/shared/business-financial-data.js`. Load it after `shared/main.js` and use `ShieldFinancial.getBusiness()`, `getLatest()` and `getHistory()`. Records include reporting start/end, SGD amounts, source, optional document metadata, submission and update timestamps. Writes use `saveBusiness()`, `saveRecord()` and `deleteRecord()` and emit `shield-financial-change`. Reviews & Alerts shows availability, latest period and the last update across all financial records. Risk X-Ray is unchanged.

### Manual verification walkthrough

1. Run `node preview.mjs`, choose **Explore workspace**, then **Business & financial data**. Confirm two sample snapshots and the default 2024-to-2025 comparison.
2. Save employee/location counts and activities, refresh, and confirm persistence. Edit the existing Business Profile and confirm its name/UEN/industry appear here without re-entry.
3. Add a new reporting period manually; confirm its values, history entry and comparison options survive refresh. Try blank, negative and inconsistent asset amounts and an end date before the start date.
4. Edit a record's amounts and confirm its submission date stays the same. Change its reporting period and confirm the original snapshot remains. Try a duplicate reporting period and confirm a helpful error.
5. Edit the 2025 sample record, select or drop a PDF/CSV/XLSX, watch processing, correct a value, tick the review checkbox and save. Try an unsupported, empty or oversized file. Cancel during processing and confirm no record is created.
6. Open **Reviews & alerts** and confirm its summary links back to the new section. Confirm review scheduling, renewal alerts and business change history still work.
7. Delete records with confirmation. Once all are deleted, refresh both pages and confirm the empty states persist. A newly registered SME should also start empty.
8. Compare a record with a zero revenue value against another period; confirm the percentage change displays N/A. Check the page at a narrow viewport and navigate controls by keyboard.

## Feature ownership (existing modules)

| Owner | Frontend | Backend folder for later |
| --- | --- | --- |
| Aiden · H5 | `frontend/features/risk-assessment/` | `backend/src/features/risk-assessment/` |
| Joel · H2 | `frontend/features/risk-xray/` | `backend/src/features/risk-xray/` |
| Pham · H4 | `frontend/features/insurance-options/` | `backend/src/features/insurance-options/` |
| Favian · H3 | `frontend/features/insurance-management -Favian/` and `frontend/features/insurer-claims -Favian/` | `backend/src/features/insurance-management/` |
| Chris · H1 | `frontend/features/reviews-alerts/` | `backend/src/features/reviews-alerts/` |

Shared navigation and initialisation live in `frontend/shared/main.js` and `app-shell.js`. Change site-wide styles in `frontend/shared/styles.css`. Put feature-specific behaviour and styles in the owning feature folder. The business profile uses a page-specific script in `frontend/`.

Favian's **Unified Insurance Management** feature contains **Overview** and **Claims Centre**, each with its own sidebar link. Open Claims Centre for one-time incident intake and insurer-specific draft checklists. The SME frontend files live in `frontend/features/insurance-management -Favian/`. The insurer inbox, ticket details, and notifications use `frontend/features/insurer-claims -Favian/` and the protected template `backend/src/views/insurer/claims.html`.

**My Policies & Gaps** has its own frontend folder in `frontend/features/policies-gaps/`.

## How the features connect

- Risk & BCP Assessment uses the business profile's industry to choose preparedness questions.
- Risk X-Ray records illustrative findings in `gaps`. My Policies & Gaps tracks those findings and their review history.
- Insurance Options compares fictional options. A choice there leaves the risk finding open until the user verifies coverage against a recorded policy.
- Overview shows separate Draft Claims and Open Claims counts and one next action for each claim that needs attention. The links open filtered claim records or a specific checklist.
- Use **Save draft** in Claims Centre to keep an incident and its preparation checklists in the browser. Under **Review & submit**, confirm the insurers suggested from the incident category and your policy records, then select the documents for each recipient. **Confirm & submit** creates one ticket per insurer. Submitted tickets show read-only review statuses. **Remove** clears the local claim and updates the preview inbox after confirmation.
- Reviews & Alerts tracks business changes locally and links to the existing assessment pages. No reminders are sent.

## PostgreSQL integration plan

The preview's auth handler lives in `backend/src/auth.js`. For the persistent app, connect the Express API to PostgreSQL with `pg` and add versioned SQL migrations under `backend/db/migrations/`.

- Store account emails and password hashes in `users`, and SME and insurer records in `organisations`. A `memberships` row ties a user to an organisation and an approved role.
- Store each insurer invite's hash, intended email, organisation, expiry and redemption time in `insurer_invites`. Redeem the invite and create the membership in one transaction. Issue invites through an authorised contact at a verified insurer.
- Store production sessions server-side and use HTTPS cookies. The API should read the session and check the membership on each protected request.
- When claims are added, use `claims` and `claim_shares` to record which SME owns a claim and which insurer can see it. Scope each query to the signed-in organisation.
