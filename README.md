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

Choose **Get started** to create an SME account or redeem an insurer invite. After SME signup, the login page confirms that the account was created. Log in to open the **Overview dashboard**, with **Log out** in the sidebar. Insurer signup and login open the protected **Claims inbox**. Account and session records last until the local preview stops. **Explore workspace** also opens the sample SME pages without signing in.

### Profile and name suggestions

Use **My profile** at the bottom of the sidebar. Both roles can edit their display name. The signup email and organisation are shown as read-only. The SME organisation comes from **Business Profile**, and the insurer organisation comes from its invite.

To test the suggestions, enter `mei.tan@example.test` at signup and choose **Use Mei Tan**. After logging in as an SME, enter `https://bright-harbour.example` in **Business Profile → Company website**, choose **Use Bright Harbour**, and save. Open **My profile** to see the saved business name. For an insurer, redeem an invite and check that **My profile** shows the invite's organisation.

Both suggestions are generated in the browser by reading the text of the email or website address. They require no external lookup. The Node preview stores the account name in memory, and the SME business details use the existing browser storage.

### Generate an insurer invite

Stop any running preview with **Ctrl+C** in its terminal. From the project root, run this command in PowerShell to start the preview on port 8080 with a fresh invite.

```powershell
node preview.mjs --invite insurer@example.test --organisation "Your test organisation"
```

The `--invite` flag supplies the recipient's email and tells `preview.mjs` to generate the code automatically using `randomBytes(24).toString('base64url')`. The server keeps the code's hash with the email and insurer organisation in memory. Once the preview starts, PowerShell shows these lines with the generated code in place of the placeholder.

```text
Preview available at http://127.0.0.1:8080/
Insurer invite ready for insurer@example.test
Invite code: <generated code>
```

Open the printed URL, select **Get started → Insurer**, and enter the printed email and code. Each invite works once. After signup, use **Log in** to return to the account. Restarting the preview clears the wireframe accounts and generates a fresh code when you use the same command. Use fictional credentials throughout.

If you started with `node preview.mjs`, rerun it with both flags above to generate an invite. If PowerShell says port 8080 is already in use, stop the previous preview in its terminal and rerun the command. The code prints after the server starts successfully.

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
