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

1. Open `http://127.0.0.1:8080/login.html`, expand **Accounts** and choose **Log in as SME**. Meridian Goods opens on **Overview** with a Business Profile, policies and a claim waiting for a repair quotation.
2. Open the ticket from **Claim actions**. In **Amount claimed**, enter a fictional expense such as “Stockroom door repair” and an amount, then click **Save expenses**. Choose `stockroom-door-repair.pdf` and click **Share document**.
3. Return to `http://127.0.0.1:8080/login.html` in the same tab, expand **Accounts** and choose **Log in as Insurer**. Open the ticket and click **Resume review**. Choose a linked policy for each expense and enter the covered amount. To split an expense between policies, click **Add another policy**. Explain any reductions, enter each used policy's excess and record the decision.
4. Return to **Accounts** on the login page and choose **Log in as SME** to check the approved amount and reasons on the ticket. Use **Reset demo** there to restore the scenario.

Each browser session has its own sample data. The standard login and signup forms are available in demo mode. To test insurer invites in the same preview, add `--demo` to your usual insurer startup command.

## Sample accounting sync in Business Change Tracker

Open **Review & Renewal → Business Change Tracker → Connect accounting software** and choose **Connect sample Xero**. This local simulator uses a fictional organisation; it does not sign in to Xero, call its API or need credentials.

Choose the growth or original-figures scenario, then **Sync now**. The tracker compares sample annual revenue, equipment replacement value and inventory against your confirmed business information. Choose **Review synced figures → Confirm & reassess coverage** to update the records, generate applicable gap alerts and record the source in business change history. Other declarations, including headcount and locations, remain manual.

Enable the automatic-check checkbox to check once per minute while this page is open. Connection settings and the next check time persist in the existing workspace's browser storage. An overdue check runs when you reopen the page. Automatic checks pause during a draft review or reassessment, and **Disconnect** stops them. Repeated syncs use the same sample figures until you change the scenario; growth does not compound on every check. No checks run while the page is closed.

A future live connector would need server-side Xero OAuth and refresh-token handling, an organisation selection, and reviewed mappings from accounting reports to insurance exposure values. See [Xero's authorization flow](https://developer.xero.com/documentation/guides/oauth2/auth-flow) and [read-only scopes](https://developer.xero.com/documentation/guides/oauth2/scopes). Accounting book values should not automatically be treated as insured replacement values.

## Account access wireframe

Choose **Get started** to create an SME account or request an insurer invite. SME accounts register with their name, email and password. On first login, the preview checks the email domain. If it matches exactly one existing SME, it opens the access request screen. Otherwise, it opens business profile setup. Returning SME users with a business profile and insurer accounts with access go straight to their workspace's **Overview**. Account and organisation records last until the local preview stops. **Explore workspace** opens the sample SME pages without signing in.

With `--demo`, choose **SME (sample)** or **Insurer (sample invite)** to create a password-based sample account. Signup opens the role's workspace immediately, with Meridian Goods' business profile for SMEs and Harbour Assurance's Overview for insurers. Use the same browser and a fictional email to log in again or reset the sample password.

To test two accounts in one browser, open the same preview's **Log in** page in a new tab and sign in to the second account there. Each tab keeps its own account URL, so refreshing or logging out in one tab leaves the other account in place.

### Reset a password in the preview

With `node preview.mjs --demo`, enter the email of an account you created in the same browser during the current preview. This works for **SME (sample)**, **SME (business setup)** and **Insurer (sample invite)**. Type any OTP or leave all six boxes empty, then choose a new password. The preview saves the password and signs you in. An unregistered fictional email can walk through the screens. Accounts outside the demo browser session use an issued code.

To test an issued reset code:

1. Create an SME or insurer account and enter the same password in both password fields.
2. Open **Log in → Forgot password?** and enter that account's email. Click **Send reset code**.
3. In the Node terminal, find **Password reset email** for your address and copy the six-digit **Reset code**. Enter it on **Enter your reset code** and click **Verify code**.
4. On **Choose a new password**, enter and confirm the new password. Then log in with it. A successful reset signs that account out of its other tabs. Codes expire after 10 minutes and can be used once. Wait one minute before requesting a fresh code.

The terminal acts as the test inbox for issued codes. One-click sample logins open the shared sample workspace directly. To test saving a password, create an account with an email and password first.

### Set up an SME Business Profile

The owner enters the business name, UEN, industry and optional website once per SME. Business Profile links to Bizfile for the UEN and ACRA’s guide to registered business activities. Annual revenue range is optional in the **Risk & BCP Assessment** questionnaire.

After a member saves the assessment, **Account → Business profile** shows the next review date in place of **Start risk assessment**. The review is due on the one-year anniversary, or when the SME's industry changes. When a review is due, **Review risk assessment** opens the questionnaire. SME members can view the current results and previous assessment summaries from **Risk & BCP assessment** in the sidebar. The preview keeps signed-in assessments in Node memory until the server stops.

To test domain matching, save the profile from `owner@bright-harbour.example` and then log in as `teammate@bright-harbour.example`. If the teammate is already signed in and has no business profile, refresh their tab after the owner saves. Click **Request access**. On the owner’s account, open **Account → Team access requests** and approve the requester. On the second account, click **Check access** to open Overview and see the shared profile under **Account**. The preview uses an exact match against the owner’s signup email domain. When the domain cannot identify the SME, use **Join using a UEN** above the setup form. The join form asks only for the existing profile's UEN. The owner should confirm who is requesting access because the preview does not verify SME email addresses.

### Profile and name suggestions

Use **Account** at the bottom of the sidebar. Both roles can edit their display name and see their signup email under **Personal details**. For SMEs, the same page shows the **Business profile**. The owner can edit it and manage **Team access requests**. Insurers see their approved organisation and email domain under **Insurer details**.
To test the suggestions, enter `mei.tan@example.test` at signup and choose **Use Mei Tan**. After logging in as an SME, enter `https://bright-harbour.example` in **Business profile → Company website**, choose **Use Bright Harbour**, and save. Open **Account** to see the saved business name. For an insurer, redeem an invite and check that **Account** shows the invite's organisation.

Both suggestions are generated in the browser by reading the text of the email or website address. They require no external lookup. The Node preview stores signed-in users' display names and SME business profiles in memory. The public sample workspace keeps its own browser records.

### Request an insurer invite

For a walkthrough without a terminal invite, start `node preview.mjs --demo`. In **Get started**, choose **Insurer (sample invite)** and enter a fictional email. You can leave the invite field empty or type any code. This creates a sign-in in the sample Harbour Assurance workspace for that browser. **Reset demo** clears the sample sign-in and its associated workspace data.

Stop the previous preview with **Ctrl+C**. Start the preview with an approved insurer domain and its organisation name.

```powershell
node preview.mjs --insurer-domain harbour-assurance.example --organisation "Harbour Assurance"
```

To enable both insurer domains on one preview, run this in CMD or PowerShell.

```cmd
node preview.mjs 8080 --insurer "harbour-assurance.example=Harbour Assurance" --insurer "strait-mutual.example=Strait Mutual"
```

Open `http://127.0.0.1:8080` for the SME and both insurers. An insurer user requests an invite from the signup page, then copies the code for their address from the terminal. Harbour Assurance and Strait Mutual each have their own owner, team requests, and claims inbox.

1. Open the printed URL and select **Get started → Insurer**. Enter an email on the approved domain, such as `mei@harbour-assurance.example`, and click **Request invite code**. Enter the code printed for that email in the terminal and submit the signup form. The first account registered for that insurer becomes its owner and opens **Overview**.
2. In another tab, sign up as `daniel.lim@harbour-assurance.example` using that address's own invite code. On **Account**, click **Request access**.
3. In Mei's tab, open **Account → Team access requests**. Click **Refresh requests** if the page is already open, then **Approve** Daniel. The **Decline** button leaves the inbox locked and allows Daniel to request access again.
4. In Daniel's tab, click **Check access** to open **Claims inbox**. Both accounts see their insurer's claims. Only the first account can approve or decline team requests.

The server matches the exact approved domain, stores a hash of each code in memory, and ties it to its recipient. Redeeming the invite verifies the insurer's email for this walkthrough, and **Account → Insurer details** shows the verification status. Codes expire after 10 minutes, work once, and are replaced when the same address requests a fresh code. A different staff member on the approved domain can request a new code while the preview stays running.

The terminal stands in for email delivery during the walkthrough. A transactional email service can send the same code later. PostgreSQL can persist accounts and invite records across server restarts.

### Insurer claims walkthrough

The insurer sidebar also has **Policies**. **Catalogue** shows that insurer's cover in the same sample plans used by SME Insurance Options. **Issued policies** shows policy numbers, businesses, cover dates and the applicable plan terms after a signed-in SME completes sample checkout on the same preview. Use **Refresh** if the page was already open. A claim tied to an issued policy includes a link to that policy in the insurer's ticket details.

In **Catalogue**, click **Sync catalogue** to review a sample new product and a changed limit. Click **Publish changes**, then open **Insurance Options → All available** as the SME in the same preview. The new product has a **New** badge for 48 hours from publication and stays available after the badge expires. Catalogue changes live in Node memory until the preview stops. **Reset demo** also clears changes made through the sample accounts.

Use the same preview address and port for both tabs. In **Claims Centre**, save an incident from a signed-in SME account. **Review & submit** shows insurers whose policies match the incident category and were active on the incident date. The SME chooses which of those insurers receive a ticket. If there is no match, the incident stays as a draft. The server checks the match again before creating each ticket. A policy cancelled after the incident can still match that earlier date.

Use the two sample accounts to try an **Assets** claim with Harbour Assurance. For a separately registered test SME, first complete sample checkout to add cover for that business. **Explore workspace** supports practising the draft but shared tickets require a signed-in SME. In the insurer inbox, open the ticket using its number or the bell, click **Start review**, and request a document such as a repair quotation.

In the SME's Claims Centre, record a sample document and share it on the ticket. In the insurer inbox, the **Evidence checklist** shows received, requested and missing items. Sign in as an SME to share a JPEG, PNG or WebP. The insurer can click the photo under **Shared evidence** to enlarge it. Other documents display their name and type. Click **Resume review** to allocate covered amounts and record reasons against the linked policies. The preview prevents allocations from exceeding the expense amount, applies each policy's limit and excess once, and shows both breakdowns to the SME on the same ticket. Claims Centre can resend a ticket from the SME's browser, and image previews and review history are held in Node memory until the server stops.

After submission, the SME notification bell confirms each ticket and links directly to its details. The inbox also recognises the earlier sample organisation label `Harbour Assurance Demo`.

## Feature ownership

| Owner | Frontend | Backend feature folders |
| --- | --- | --- |
| Aiden · H5 | `frontend/features/risk-assessment/` | `backend/src/features/risk-assessment/` |
| Joel · H2 | `frontend/features/risk-xray/` | `backend/src/features/risk-xray/` |
| Pham · H4 | `frontend/features/insurance-options/` | `backend/src/features/insurance-options/` |
| Favian · H3 | Under `frontend/features/` see `authentication/`, `account-management/`, `insurance-management/` and `insurer-workspace/` | `backend/src/auth/`, `backend/src/routes/`, `backend/src/features/insurance-management/` and `backend/src/features/insurer-workspace/` |
| Chris · H1 | `frontend/features/review-renewal/` | `backend/src/features/review-renewal/` (future only) |

Shared navigation and initialisation live in `frontend/shared/main.js` and `app-shell.js`. Change site-wide styles in `frontend/shared/styles.css`. Put feature-specific behaviour and styles in the owning feature folder.

**My Policies & Gaps** has its own frontend folder in `frontend/features/policies-gaps/`.

### H3 code map

The login, signup, password reset and business profile HTML files stay in `frontend/` so existing links still work. Their scripts and page-specific styles live in [authentication](frontend/features/authentication/) and [account management](frontend/features/account-management/).

| Screen | Where to start | What to look for |
| --- | --- | --- |
| Login for both roles | [Login form](frontend/login.html), [form submission](frontend/features/authentication/auth.js), [account handler](backend/src/auth.js) | `logIn()` checks credentials. The [session manager](backend/src/auth/sessions.js) keeps a separate workspace URL for each account in the same browser. |
| Password reset | [Reset forms](frontend/features/authentication/password-reset.js), [reset handler](backend/src/auth/reset-handler.js) | The frontend steps through the request, verification and new password forms. The server handles sample and issued codes. |
| Account management | [Personal details](frontend/features/account-management/profile.js), [SME business profile](frontend/features/account-management/business-profile.js), [insurer access](frontend/features/account-management/insurer-access.js) | Both roles can edit personal details. SME owners manage the business profile and insurer owners approve staff requests. |
| SME Overview | [Dashboard](frontend/features/insurance-management/dashboard/dashboard.js), [claim records](frontend/features/insurance-management/claim-records.js) | Overview and Claims Centre share the rules for grouping claims and suggesting the next action. |
| SME Claims Centre | [Incident intake](frontend/features/insurance-management/claims/intake.js), [page controller](frontend/features/insurance-management/claims/claims.js), [claim display](frontend/features/insurance-management/claims/view.js) | Intake handles AI routing and draft creation. The controller handles filters and submission. [Expenses](frontend/features/insurance-management/claims/expenses.js) and [evidence](frontend/features/insurance-management/claims/evidence.js) handle their own forms. |
| Insurer Overview and access | [Overview](frontend/features/insurer-workspace/overview.js), [team access](frontend/features/account-management/insurer-access.js), [workspace routes](backend/src/routes/workspace.js) | The server checks account type and membership before serving [insurer pages](backend/src/views/insurer/). |
| Insurer claims inbox | [Inbox](frontend/features/insurer-workspace/claims/inbox.js), [ticket requests](frontend/features/insurer-workspace/claims/tickets.js), [decision form](frontend/features/insurer-workspace/claims/decision-form.js) | The inbox shows tickets and evidence. The form collects allocations and excesses for the selected ticket. |
| Policy catalogue and issued policies | [Policies page](frontend/features/insurer-workspace/policies/policies.js), [policy routes](backend/src/routes/policies.js) | Catalogue sync publishes sample products. Issued policies are the records used to match a claim to cover. |

#### Follow one claim through the code

1. In Claims Centre, `submitClaim()` checks policy matches. [Delivery](frontend/features/insurance-management/claims/delivery.js) sends a ticket for each selected insurer and returns the tickets the server confirmed.
2. The [claim routes](backend/src/routes/claims.js) check who can submit or review a ticket. [Preview delivery](backend/src/features/insurer-workspace/preview-delivery.js) stores tickets in memory and filters the inbox by insurer.
3. The insurer previews the payout with [`decisionFor()`](frontend/shared/claim-amounts.js). On submission, `recordReview()` runs the same calculation on the server using the stored expenses and policies.
4. In the SME tab, `pollReviews()` fetches updates and `updateReviews()` matches each decision to the claim and ticket number. The claim display shows the approved amount and reason.

## How the features connect

- Risk & BCP Assessment uses the business profile's industry to choose preparedness questions.
- Risk X-Ray records illustrative findings in `gaps`. My Policies & Gaps tracks those findings and their review history.
- Insurance Options compares fictional options. A choice there leaves the risk finding open until the user verifies coverage against a recorded policy.
- Overview shows separate Draft Claims and Open Claims counts and one next action for each claim that needs attention. The links open filtered claim records or a specific checklist.
- Use **Save draft** in Claims Centre to keep an incident and its preparation checklists in the browser, then add and save its claimed expenses. Under **Review & submit**, confirm the insurers suggested from the incident category and your policy records, then select the documents for each recipient. **Confirm & submit** creates one ticket per insurer. Submitted tickets show the insurer's review status and decision. **Remove** clears the local claim and updates the preview inbox after confirmation.
- Review & Renewal monitors confirmed business changes, compares asset exposure with recorded policy limits, and generates independent coverage-gap alerts and periodic reminders. Emails are simulated locally, with previews; no actual email is sent.

## Review & Renewal — Business Change Tracker

### Simulated policy renewal

In **Renewals due for review**, select **Review Renewal**. The summary shows the last completed business review, insurer, current limit and expiry, proposed annual renewal expiry, mock premium, and potential asset gaps. Use **Update business information** to return to the existing two-method tracker; reopen the renewal after confirming your update.

Choose **Renew existing coverage** or **Renew with recommended coverage adjustments**, then **Add renewal to cart**. Open **Cart → Proceed to checkout**, enter fictional billing/payment details and select **Record sample payment**. Adjustment is available when the selected policy's modelled equipment/stock exposure exceeds its limit. Other cover types retain their existing limit and require a separate terms review. Any remaining asset gaps are displayed and require acknowledgement before adding the renewal.

Adding to cart stores a pending selection in `renewalCart`; policy records change only after sample payment. The existing shared cart supports renewals alongside Insurance Options selections, including removal and a combined premium total. Payment updates the selected policy's `limit` and `renewal` in place. Confirmation history is stored in `reviewMonitor.renewalHistory` with a payment reference; alerts and coverage results refresh through shared reassessment logic. Teammate Risk X-Ray findings remain intact. Renewal alone does not complete a business check-in or reset its reminder schedule. Checkout rejects stale offers before changing policies. Leaving checkout or removing an item does not renew it; re-adding a policy replaces its pending selection.

New policy purchases made by a signed-in SME appear in the insurer's issued policy records. A simulated renewal updates the SME's browser records and history. The insurer's issued records and claim routing continue to use the issued policy terms.

The mock annual premium is 0.8% of the chosen coverage limit, with a SGD 300 minimum. The new expiry is 12 calendar months after current expiry, or today for an expired policy; a prior lapse is not backdated. No payment, insurer communication or actual renewal occurs.

To demonstrate: create an equipment value of 200000 with inventory 40000 against the default 150000 property limit, confirm the check-in, and open Review Renewal. Keeping coverage leaves a 90000 shortfall and requires acknowledgement; choosing the recommended 240000 limit clears that quantified asset gap. Confirm, then check Renewal history and the policy details page. Run `node --test tests/renewal.test.mjs` for renewal checks.

Open **Review & Renewal** in the sidebar, or `/features/review-renewal/index.html`. There are exactly two update methods: **Report Business Changes** (the enhanced existing check-in) and **Update Financial Data**. Both show a comparison before confirmation and use the same coverage reassessment. A check-in can be completed at any time, including with unchanged values.

### Files and reused components

- `frontend/features/review-renewal/index.html`, `review-renewal.js`, `review-renewal.css`: action cards, enhanced check-in, PDF update, confirmation, reassessment, preferences, renewals and histories.
- `frontend/shared/review-monitor.js`: business baseline, change detection, policy comparison, review calendar, notification deduplication and simulated email records. State is stored in `Shield.state.reviewMonitor`, with confirmed changes in the existing `Shield.state.changes` array. Existing records are preserved.
- `frontend/shared/main.js` and `app-shell.js`: reuse workspace storage and the existing notification bell; evaluate the schedule on open, every minute and when the tab becomes visible. Workspace HTML files load the monitor before `main.js`.
- `frontend/features/policies-gaps/policies.js`: accepts a `?policy=` link to open the affected policy's existing details view.
- Reuses Joel's `risk-xray/pdf-reader.js` and upload styles directly. His extraction rules, questionnaire, risk assessment, findings and report are unchanged. Only the common monitor script is added to his HTML shell.
- Reuses the account workspace's registered email, shared panel/form/table/badge styles, policy records, renewal list, date/currency helpers and `Shield.save()`. No suitable frontend email sender exists; every email here is a labelled local preview.

### Prototype assumptions

Review frequency supports **Monthly**, **Quarterly**, or **Custom → Every [1–120] months**. Custom intervals persist in browser storage and apply to reminder dates and the next review after reassessment.

- Initial sample business data: 12 employees, SGD 1,200,000 annual revenue, SGD 80,000 equipment/assets and SGD 40,000 inventory. Initial business and coverage review dates are shown as not yet completed; an existing saved next-check-in date is retained. Subsequent dates are calculated one or three calendar months after review completion, clamped at month end.
- The sample property policy has a SGD 150,000 limit. Property/contents cover is treated as a shared equipment-plus-inventory limit. Explicit equipment/stock cover is matched to its own exposure; an adequate specific policy is preferred. Otherwise the largest applicable recorded limit is used. Overlapping limits are not added together; cargo, cyber, temporary hire and expired policies cannot silently cover property exposure. Missing applicable cover is shown with a zero recorded limit.
- Policy records do not contain complete insured-item schedules, so these comparisons are illustrative. Revenue, staffing, locations, activities and operations produce relevant declaration/review recommendations, not automatic quantified gaps. Numeric changes of at least 20% are highlighted; this threshold does not decide whether there is a coverage gap.
- Uploaded PDFs are read locally using Joel's existing reader (which loads PDF.js from its existing CDN on first use). Financial figures are explicitly simulated and editable, rather than claimed to be extracted. PDF only, non-empty, maximum 10 MB. The sample update works without a PDF or extraction service. File contents are not stored or sent; only the document name is retained with confirmed changes.
- Signed-in users use their registered account email. In the public sample workspace, save a fictional notification email first. Without an address, an email preview is recorded as **Awaiting notification email**, then marked **Simulated delivery** when preferences are saved. No real email service or backend job runs.
- Reminders run only while the frontend is open or when reopened. **Simulate review becoming due** creates the reminder for the displayed scheduled date without advancing the real clock or changing policy expiry. The same scheduled date is not notified twice, even after completion; switch frequency or use a fresh sample workspace for repeated demonstrations.
- An unresolved policy gap has one notification, refreshed with current figures on reassessment. Its original email preview is retained. Reading does not resolve an alert. A successful reassessment resolves the periodic reminder; a gap resolves only when the reassessed exposure fits coverage. Resolved notifications remain in history, and a later recurring gap can generate a new alert.
- Coverage-gap and periodic notifications are independent and may be outstanding together. Completing a due review can leave a completed reminder alongside an outstanding gap in notification history. Tracker findings stay separate from Joel's initial Risk X-Ray findings.

### Demonstration and test steps

Run `node preview.mjs`, open **Explore workspace → Review & Renewal**, and save a fictional email such as `owner@example.test` under **Review preferences**. The figures below assume the default property limit of SGD 150,000 and inventory of SGD 40,000. **Overview → Restore sample data** resets the public sample workspace, including other sample features; use a separate browser profile if preserving existing demo records matters.

| Scenario | Steps | Expected result |
| --- | --- | --- |
| 1. Manual change with a gap | Report Business Changes → set equipment/assets to 120000 → Review changes → Confirm & reassess | Combined assets 160000 against the property limit 150000; 10000 shortfall, in-app alert and simulated email preview. |
| 2. Financial update with a gap | Update Financial Data → choose Asset growth → Use sample financial update (or select a readable PDF) → review/edit figures → Review detected changes → confirm | On fresh data, equipment 190000 and inventory 48000 produce exposure 238000 and an 88000 shortfall; source is Financial upload. |
| 3. Update without a gap | Report Business Changes → set equipment to 80000, inventory to 40000, revenue to 1500000 → review and confirm | Successful asset reassessment; revenue declaration recommendation, no new gap notification. Existing resolved gaps remain in history. |
| 4. Monthly reminder | Save Monthly → expand Prototype: simulate a scheduled review → Simulate review becoming due | Monthly in-app reminder and simulated email, even without a gap. Click again: no duplicate. |
| 5. Quarterly reminder | Complete the previous review, save Quarterly, then simulate due | Quarterly reminder and email preview. A still-outstanding reminder is retained rather than duplicated when frequency changes. |
| 6. Gap before scheduled date | Complete a review, note the future next-review date, then perform scenario 1 | Immediate gap alert regardless of the future schedule. |
| 7. Both alerts coexist | Leave a gap outstanding from scenario 1, then simulate the scheduled review becoming due | Both Coverage gap alert and Periodic review reminder appear under Outstanding alerts. |
| 8. Successful review advances schedule | Open either update method from a due reminder, confirm values within limits (or unchanged safe values) | Last coverage review becomes today; next date is today plus the saved monthly/quarterly interval. Reminder is completed and retained in history. |

Also check **Mark read / Mark unread**, email preview disclosures, recommendation details, the bell link, **Review affected coverage**, persistence after reload, and switching review frequency. Selecting a non-PDF, empty/oversized/scanned PDF or invalid numeric value should show an error without committing changes. **Back to edit** must not save a draft. Existing legacy changes remain visible.

Run the automated monitoring checks with:

```sh
node --test tests/review-monitor.test.mjs tests/review-integration.test.mjs
```

The 21 automated checks cover the eight flows plus the exact 80000 → 120000 equipment / 80000 policy / 40000 shortfall example, shared-limit accounting, unrelated and expired policies, recurrence/deduplication, date clamping, migration, invalid values and pending simulated email. Integration checks start the existing preview, fetch the page and its assets, verify script loading order, and exercise shared-state startup and bell integration. These checks do not replace visual browser testing; browser access was not approved in the implementation session.

## PostgreSQL integration plan

The team plans to use PostgreSQL for persistent storage. Both preview modes still use Node.js memory and browser storage. The root [package.json](package.json) lists `pg`, but the preview does not open a database connection.

For the persistent backend, read `DATABASE_URL` from the server environment (see [backend/.env.example](backend/.env.example)) and initialise a shared connection pool in [backend/src/db.js](backend/src/db.js). Keep versioned schema changes in [migrations](backend/db/migrations/) and fictional test records in [seeds](backend/db/seeds/). Keep demo sessions isolated from persistent records.

- Store account emails and password hashes in `users`, and SME and insurer records in `organisations`. A `memberships` row ties a user to an organisation and an approved role.
- Store each insurer invite's hash, intended email, organisation, expiry and redemption time in `insurer_invites`. Redeem the invite and create the membership in one transaction. Issue invites through an authorised contact at a verified insurer.
- Store production sessions server-side and use HTTPS cookies. The API should read the session and check the membership on each protected request.
- Use `claims` for the SME incident and `claim_shares` for each insurer ticket. Link expenses to the claim and document requests, decisions and policy allocations to the relevant ticket. Scope each query to the signed-in organisation.
