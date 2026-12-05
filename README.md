# SME Shield AI

SME Shield AI is a school prototype for Singapore SMEs. The sample workspace runs in the browser and uses fictional data. Use made-up information in all forms.

## Run the frontend

From the project root, run this command with Node.js installed:

```sh
node preview.mjs
```

Open http://127.0.0.1:8080/ and choose **Explore workspace**. The frontend has no build step or dependencies. The server gives every page the same origin so sample records carry across features. You can also open `frontend/index.html` directly to preview the landing page.

The public workspace saves profile, policy, claim and review edits in browser storage when available. Supporting file names are stored locally. **Restore sample data** on the dashboard restores the sample records.

## Account access wireframe

Choose **Get started** to create an SME account or request an insurer invite. SME accounts register with their name, email and password. On first login, the preview checks the email domain. If it matches exactly one existing SME, it opens the access request screen. Otherwise, it opens business profile setup. Returning SME users with a business profile go straight to **Overview**. Insurer signup and login open the protected **Claims inbox**. Account and organisation records last until the local preview stops. **Explore workspace** opens the sample SME pages without signing in.

### Set up an SME Business Profile

The owner enters the business name, UEN, industry and optional website once per SME. Business Profile links to Bizfile for the UEN and ACRA’s guide to registered business activities. Annual revenue range is optional in the **Risk & BCP Assessment** questionnaire.

To test domain matching, save the profile from `owner@bright-harbour.example` and then log in as `teammate@bright-harbour.example`. Click **Request access**. On the owner’s account, open **Account → Team access requests** and approve the requester. On the second account, click **Check access** to open Overview with the existing profile. The preview uses an exact match against the owner’s signup email domain. Use **Join using a UEN** when the owner used a different domain, the domain matches several SMEs, or the email uses a common personal provider such as Gmail or Outlook. The owner should confirm who is requesting access because the preview does not verify SME email addresses.

### Profile and name suggestions

Use **Account** at the bottom of the sidebar. Both roles can edit their display name and see their signup email under **Personal details**. For SMEs, the same page shows the **Business profile**. The owner can edit it and manage **Team access requests**. Insurers see their approved organisation and email domain under **Insurer details**.

To test the suggestions, enter `mei.tan@example.test` at signup and choose **Use Mei Tan**. After logging in as an SME, enter `https://bright-harbour.example` in **Business profile → Company website**, choose **Use Bright Harbour**, and save. Open **Account** to see the saved business name. For an insurer, redeem an invite and check that **Account** shows the invite's organisation.

Both suggestions are generated in the browser by reading the text of the email or website address. They require no external lookup. The Node preview stores signed-in users' display names and SME business profiles in memory. The public sample workspace keeps its own browser records.

### Request an insurer invite

Stop the previous preview with **Ctrl+C**. Start the preview with an approved insurer domain and its organisation name.

```powershell
node preview.mjs --insurer-domain harbour-assurance.example --organisation "Harbour Assurance"
```

Open the printed URL and select **Get started → Insurer**. Enter `mei.tan@harbour-assurance.example` and click **Request invite code**. Copy the code from the preview terminal and use it with the same email to register. For a second account, use `daniel.lim@harbour-assurance.example` and request his own code. Both profiles display **Harbour Assurance** and its approved domain.

The server matches the exact approved domain, stores a hash of each code in memory, and ties it to its recipient. Codes expire after 10 minutes, work once, and are replaced when the same address requests a fresh code. A different staff member on the approved domain can request a new code while the preview stays running.

The terminal stands in for email delivery during the walkthrough. A transactional email service can send the same code later. PostgreSQL can persist accounts and invite records across server restarts.

### Insurer claims walkthrough

Use `--organisation "Harbour Assurance"` in the invite command to match the insurer on the sample commercial property policy. Open **Explore workspace → Claims Centre**, save an **Assets** incident, and submit a ticket for Harbour Assurance. Redeem the insurer invite or log in to open **Claims inbox**. In the inbox, open the new ticket using its number or the notification bell, start the review, then record a document request.

The preview server delivers sample tickets and review updates between browsers on the same preview address. Claims Centre shows each submitted ticket's status as set by its insurer. When an insurer requests a document, record a sample file in Claims Centre and share it on that ticket. The preview shares file names and types. The server's review state lasts until the preview stops. Reopening Claims Centre after a restart republishes the tickets saved in that SME browser.

After submission, the SME notification bell confirms each ticket and links directly to its details. The inbox also recognises the earlier sample organisation label `Harbour Assurance Demo`.

## Feature ownership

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
