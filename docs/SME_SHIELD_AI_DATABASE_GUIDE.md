# SME Shield AI | PostgreSQL team guide

**Proposal v1 · premacoco/BIPJ-Project · H1–H5 · 30 December 2026**

Use this file to agree on table names and relationships before writing migrations. It is self-contained so each teammate can attach it to their AI assistant. The SQL below describes a proposed target schema. The current Node.js preview still uses memory and browser storage. This file does not connect the app to a database or change existing data.

## Copy this prompt with the file

> I am [name], working on [H1/H2/H3/H4/H5] in SME Shield AI. Read this guide and the actual code and migrations on my branch. My task is [specific change]. First list the tables I own, the shared tables I need, and the PK/FK joins involved. Flag conflicts with merged migrations or the current API before editing. Follow the agreed schema and work only on my task. Reuse shared services and tables. Propose cross-feature changes to the team first. Keep existing page URLs and the database-free demo working. Never run this whole reference schema against an existing database. Provide a migration and tests when my task requires them. Use fictional records and placeholders for credentials. Run node --test after project changes.

## Who owns what?

Proposed coordination roles. A table owner reviews changes to its schema. Other features can use its data through agreed backend functions.

| Lead | Feature and starting point | Writes | Reuses |
| --- | --- | --- | --- |
| Favian · H3 | Login, accounts, SME Overview, Claims Centre, insurer workspace. See backend/src/auth.js, backend/src/routes/ and frontend/features/insurer-workspace/ | 001 accounts, 002 catalogue and policy records, 004 claims, 008 notification service | Checkout line IDs, H1 review alerts, H2 gaps and H5 assessment summary |
| Pham · H4 | Insurance Options, bundle cart, sample payment. See frontend/features/insurance-options/ | 003 checkout | H3 products and policy issuance, H1 renewal offers, H2 finding codes |
| Chris · H1 | Review & Renewal. See frontend/shared/review-monitor.js and frontend/features/review-renewal/ | 005 reviews and renewals | H3 policy terms and alerts, H4 payment confirmation |
| Joel · H2 | Risk X-Ray and gap history. See frontend/features/risk-xray/ and frontend/features/policies-gaps/ | 006 scans, findings and gap history | H1 major changes, H3 policies, H4 checkout events |
| Aiden · H5 | Risk & BCP Assessment. See backend/src/features/risk-assessment/ | 007 assessments and answers | H3 SME industry, membership and notifications |

**Before coding,** confirm these owners, who maintains My Policies & Gaps, whether renewals will become authoritative server records, and whether the team wants the session and notification designs below. Record decisions in the shared branch. The matching merged migrations take precedence if this draft becomes outdated.

## Table finder

| Section | Tables |
| --- | --- |
| 001 · Identity | users, organisations, sme_profiles, insurer_profiles, memberships, access_requests, insurer_invites, password_resets, sessions, session_accounts |
| 002 · Insurance | insurance_products, product_covers, issued_policies, policy_terms |
| 003 · Checkout | orders, order_items, payments. Also adds issued_policies.order_item_id. |
| 004 · Claims | claims, claim_expenses, claim_documents, claim_checklist_items, claim_shares, claim_policies, shared_documents, document_requests, claim_events, claim_decisions, decision_items, decision_policies, decision_allocations |
| 005 · Reviews | review_preferences, business_reviews, business_changes, renewals |
| 006 · Risk X-Ray | risk_scans, scan_changes, risk_findings, finding_history |
| 007 · BCP | assessments, assessment_answers |
| 008 · Alerts | notifications, notification_recipients |

**Verification.** The reference SQL created 42 tables and 71 foreign keys in a disposable PostgreSQL 19 test environment. A fictional claim linked to a policy, document response and decision returned 45000 cents. The test transaction was rolled back. The integration checklist at the end covers work still needed when the application uses PostgreSQL.

## How to read the keys

- **PK** identifies one row. **FK** points to an existing parent key. **UNIQUE** prevents duplicates. A composite key uses all the listed columns together. A nullable FK means the link can be absent.
- **Example:** many claims can have the same `sme_id`. The FK is `claims.sme_id → sme_profiles.organisation_id → organisations.id`. Use the signed-in user's approved membership to determine the SME. A user ID and an organisation ID are different things.
- Everyone uses the same table definitions and types. Local rows can have different UUIDs. Look up seed records by stable codes such as UEN, domain or product code. Display references like POL-0001 and TKT-001-01 are not join keys.
- In the diagram, one parent can have zero or many children unless marked otherwise. This is a navigation map. The SQL sections specify all columns, optional links, primary keys, unique keys and foreign keys.

~~~mermaid
erDiagram
  users ||--o{ memberships : joins
  organisations ||--o{ memberships : has
  organisations ||--o| sme_profiles : SME
  organisations ||--o| insurer_profiles : insurer
  insurance_products ||--|{ product_covers : bundles
  insurer_profiles ||--o{ product_covers : provides
  sme_profiles ||--o{ orders : places
  orders ||--o{ order_items : contains
  orders ||--o{ payments : attempts
  order_items o|--o{ issued_policies : issues
  insurer_profiles ||--o{ issued_policies : underwrites
  sme_profiles ||--o{ issued_policies : holds
  issued_policies ||--|{ policy_terms : versions
  policy_terms ||--o{ renewals : quoted_from
  sme_profiles ||--o{ claims : reports
  claims ||--o{ claim_expenses : lists
  claims ||--o{ claim_documents : records
  claims ||--o{ claim_shares : sends
  insurer_profiles ||--o{ claim_shares : receives
  claim_shares ||--|{ claim_policies : links
  policy_terms ||--o{ claim_policies : applies
  claim_shares ||--o{ document_requests : requests
  claim_shares ||--o| claim_decisions : concludes
  claim_decisions ||--|{ decision_items : reviews
  claim_expenses ||--o{ decision_items : considered
  decision_items ||--o{ decision_allocations : splits
  sme_profiles ||--o{ business_reviews : confirms
  business_reviews ||--o{ business_changes : detects
  sme_profiles ||--o{ risk_scans : runs
  risk_scans o|--o{ risk_findings : flags
  risk_findings ||--o{ finding_history : logs
  sme_profiles ||--o{ assessments : completes
  assessments ||--|{ assessment_answers : includes
  organisations ||--o{ notifications : receives
  notifications ||--o{ notification_recipients : delivers
~~~

## Shared rules

1. Use PostgreSQL, lowercase snake_case and UUIDs for entities. Join tables can use composite PKs. Store dates as DATE and event times as TIMESTAMPTZ. Use the Singapore business date for incident, expiry and review comparisons.
2. All amounts are SGD. **BIGINT columns ending in _cents store integer cents.** S$500.00 = 50000. The existing claim calculations already use cents. The current policy limit and catalogue premium are dollars. Convert once at the boundary. For example, pass `limit_cents / 100` as the existing `policy.limit` to decisionFor(), which multiplies by 100 internally. Handle pg BIGINT strings explicitly and check safe integer bounds before JS arithmetic.
3. The backend scopes each operation to the authenticated organisation and role. Never use a name, URL or client-supplied organisation ID alone as permission. Check approved membership again on write. Use parameterised SQL. Keep passwords, reset codes, session tokens, database URLs and real evidence out of Git and AI prompts.
4. Default FK deletion behaviour is NO ACTION. Revoke memberships, retire products, cancel policies and archive submitted claims. Preserve history. Remove unsubmitted draft children before their parent inside a transaction. Never cascade a user deletion into claim or payment history.
5. SQL below is a reference for a fresh, empty PostgreSQL schema, in dependency order. Each numbered block is one proposed migration unit. Names and types are intentional. Fields without NOT NULL or a primary key may be empty. Application rules following the blocks are required too. Do not paste all blocks into every branch.

### 001 · Accounts and organisations · H3

Create an organisation and exactly one matching profile in a single transaction. An SME signup may exist before it creates or joins an organisation. Normalise email and domain to lowercase and UEN to uppercase. Access requests are history. Only approval creates or reactivates membership. A pending user cannot open the insurer inbox.

~~~sql
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(trim(email))),
  display_name text NOT NULL, password_hash text NOT NULL,
  verified_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('sme','insurer')),
  name text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, kind)
);
CREATE TABLE sme_profiles (
  organisation_id uuid PRIMARY KEY,
  kind text NOT NULL DEFAULT 'sme' CHECK (kind = 'sme'),
  uen text NOT NULL UNIQUE, industry text NOT NULL,
  ssic_code text, address text, website text,
  FOREIGN KEY (organisation_id, kind) REFERENCES organisations(id, kind)
);
CREATE TABLE insurer_profiles (
  organisation_id uuid PRIMARY KEY,
  kind text NOT NULL DEFAULT 'insurer' CHECK (kind = 'insurer'),
  approved_domain text NOT NULL UNIQUE,
  FOREIGN KEY (organisation_id, kind) REFERENCES organisations(id, kind)
);
CREATE TABLE memberships (
  organisation_id uuid REFERENCES organisations(id),
  user_id uuid REFERENCES users(id),
  role text NOT NULL CHECK (role IN ('owner','member')),
  approved_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz,
  PRIMARY KEY (organisation_id, user_id)
);
CREATE UNIQUE INDEX one_active_owner ON memberships(organisation_id)
  WHERE role = 'owner' AND revoked_at IS NULL;
CREATE TABLE access_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES organisations(id),
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL CHECK (status IN ('pending','approved','declined','cancelled')),
  requested_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz,
  decided_by uuid, FOREIGN KEY (organisation_id, decided_by)
    REFERENCES memberships(organisation_id, user_id)
);
CREATE UNIQUE INDEX one_pending_request ON access_requests(organisation_id,user_id)
  WHERE status = 'pending';
CREATE TABLE insurer_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  insurer_id uuid NOT NULL REFERENCES insurer_profiles(organisation_id),
  email text NOT NULL, code_hash text NOT NULL,
  expires_at timestamptz NOT NULL, consumed_at timestamptz
);
CREATE TABLE password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id), code_hash text NOT NULL,
  token_hash text, expires_at timestamptz NOT NULL, used_at timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL
);
CREATE TABLE session_accounts (
  session_id uuid REFERENCES sessions(id), user_id uuid REFERENCES users(id),
  PRIMARY KEY (session_id,user_id)
);
~~~

Store password algorithm, parameters and salt with the encoded hash. The session join preserves the current multi-tab demo. Revoking a login removes that user's links. Never enable the simulated reset bypass in a persistent environment.

### 002 · Product catalogue, issued cover and terms · H3 with H4

One product is a purchasable option. One cover is one provider's component of the option. A bundle can include different insurers. Issue one policy per purchased cover. Only that provider can edit its own component. Keep the existing product slug as product_code. Keep previous policy terms even after a catalogue edit or renewal.

~~~sql
CREATE DOMAIN coverage_category AS text
  CHECK (VALUE IN ('Cyber','Supply chain','Assets','Liability'));
CREATE TABLE insurance_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_code text NOT NULL UNIQUE, name text NOT NULL,
  premium_cents bigint NOT NULL CHECK (premium_cents >= 0),
  target_gap_codes text[] NOT NULL DEFAULT '{}', image_path text,
  clauses text[] NOT NULL DEFAULT '{}', exclusions text,
  published_at timestamptz, retired_at timestamptz
);
CREATE TABLE product_covers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES insurance_products(id),
  insurer_id uuid NOT NULL REFERENCES insurer_profiles(organisation_id),
  category coverage_category NOT NULL, name text NOT NULL,
  limit_cents bigint NOT NULL CHECK (limit_cents >= 0),
  UNIQUE (id,insurer_id)
);
CREATE TABLE issued_policies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  insurer_id uuid NOT NULL REFERENCES insurer_profiles(organisation_id),
  cover_id uuid, policy_number text NOT NULL, name text NOT NULL,
  category coverage_category NOT NULL, cancelled_on date,
  FOREIGN KEY (cover_id,insurer_id) REFERENCES product_covers(id,insurer_id),
  UNIQUE (insurer_id,policy_number), UNIQUE (id,sme_id,insurer_id),
  UNIQUE (id,sme_id)
);
CREATE TABLE policy_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id uuid NOT NULL REFERENCES issued_policies(id),
  starts_on date NOT NULL, expires_on date NOT NULL,
  limit_cents bigint NOT NULL CHECK (limit_cents >= 0),
  clauses text[] NOT NULL DEFAULT '{}', exclusions text,
  CHECK (starts_on <= expires_on), UNIQUE (policy_id,starts_on),
  UNIQUE (id,policy_id)
);
~~~

Imported or sample policies may lack cover_id. Reject overlapping terms while holding a lock on the policy. The frontend's policy.renewal means expires_on. Count 48 hours from publication for the New badge. The code arrays are stable catalogue tags, not row IDs for a specific SME.

### 003 · Cart, checkout and payment · H4

Use one order in cart status for the combined purchase and renewal cart. A line references either a product or a policy term being renewed. The checkout service verifies ownership, price, active coverage and successful payment before asking H3 to issue any cover. Never store card numbers or security codes.

~~~sql
CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  created_by uuid NOT NULL, FOREIGN KEY (sme_id,created_by)
    REFERENCES memberships(organisation_id,user_id),
  status text NOT NULL CHECK (status IN ('cart','pending','paid','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz
);
CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  product_id uuid REFERENCES insurance_products(id),
  renewal_term_id uuid REFERENCES policy_terms(id),
  price_cents bigint NOT NULL CHECK (price_cents >= 0),
  CHECK (num_nonnulls(product_id,renewal_term_id) = 1),
  UNIQUE (order_id,product_id), UNIQUE (order_id,renewal_term_id),
  UNIQUE (id,renewal_term_id)
);
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  reference text NOT NULL UNIQUE, amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  status text NOT NULL CHECK (status IN ('pending','succeeded','failed')),
  simulated boolean NOT NULL DEFAULT true, recorded_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_success_per_order ON payments(order_id) WHERE status = 'succeeded';
ALTER TABLE issued_policies ADD COLUMN order_item_id uuid REFERENCES order_items(id),
  ADD UNIQUE (order_item_id,cover_id),
  ADD CHECK (order_item_id IS NULL OR cover_id IS NOT NULL);
~~~

Migration 003 adds the purchase link after both tables exist. Validate the ordered product against the cover and the order SME against the policy SME. A repeated successful payment callback must return the existing result. A failed payment creates no coverage.

### 004 · Claim intake, tickets, evidence and decisions · H3

A claim belongs to one SME. A share is the ticket for one insurer. Never put a single insurer_id or final payout directly on claims. The same incident can have different outcomes. Scope a policy link to the ticket's SME and insurer. Only shared documents are visible to that insurer.

~~~sql
CREATE TABLE claims (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  claim_number text NOT NULL, category coverage_category NOT NULL,
  incident_on date NOT NULL, description text NOT NULL,
  draft_status text NOT NULL DEFAULT 'Draft',
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz, archived_at timestamptz,
  FOREIGN KEY (sme_id,created_by) REFERENCES memberships(organisation_id,user_id),
  UNIQUE (sme_id,claim_number), UNIQUE (id,sme_id)
);
CREATE TABLE claim_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL REFERENCES claims(id), description text NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 99999999999),
  UNIQUE (id,claim_id)
);
CREATE TABLE claim_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL REFERENCES claims(id),
  file_name text NOT NULL, document_type text NOT NULL, storage_key text,
  recorded_at timestamptz NOT NULL DEFAULT now(), UNIQUE (id,claim_id)
);
CREATE TABLE claim_checklist_items (
  claim_id uuid, sme_id uuid NOT NULL, policy_id uuid, label text,
  done boolean NOT NULL DEFAULT false, PRIMARY KEY (claim_id,policy_id,label),
  FOREIGN KEY (claim_id,sme_id) REFERENCES claims(id,sme_id),
  FOREIGN KEY (policy_id,sme_id) REFERENCES issued_policies(id,sme_id)
);
CREATE TABLE claim_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL, sme_id uuid NOT NULL,
  insurer_id uuid NOT NULL REFERENCES insurer_profiles(organisation_id),
  ticket_number text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'New' CHECK (status IN
    ('New','In review','Documents requested','Documents received','Review complete',
     'Approved','Partially approved','Declined')),
  FOREIGN KEY (claim_id,sme_id) REFERENCES claims(id,sme_id),
  UNIQUE (claim_id,insurer_id), UNIQUE (sme_id,ticket_number),
  UNIQUE (id,claim_id), UNIQUE (id,sme_id,insurer_id)
);
CREATE TABLE claim_policies (
  share_id uuid, policy_id uuid, term_id uuid NOT NULL,
  sme_id uuid NOT NULL, insurer_id uuid NOT NULL,
  PRIMARY KEY (share_id,policy_id),
  FOREIGN KEY (share_id,sme_id,insurer_id) REFERENCES claim_shares(id,sme_id,insurer_id),
  FOREIGN KEY (policy_id,sme_id,insurer_id) REFERENCES issued_policies(id,sme_id,insurer_id),
  FOREIGN KEY (term_id,policy_id) REFERENCES policy_terms(id,policy_id)
);
CREATE TABLE shared_documents (
  share_id uuid, document_id uuid, claim_id uuid NOT NULL,
  shared_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (share_id,document_id),
  FOREIGN KEY (share_id,claim_id) REFERENCES claim_shares(id,claim_id),
  FOREIGN KEY (document_id,claim_id) REFERENCES claim_documents(id,claim_id)
);
CREATE TABLE document_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES claim_shares(id),
  requested_name text NOT NULL, document_type text,
  requested_at timestamptz NOT NULL DEFAULT now(), response_document_id uuid,
  FOREIGN KEY (share_id,response_document_id) REFERENCES shared_documents(share_id,document_id)
);
CREATE TABLE claim_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id uuid NOT NULL REFERENCES claims(id), share_id uuid,
  actor_id uuid REFERENCES users(id), message text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (share_id,claim_id) REFERENCES claim_shares(id,claim_id)
);
CREATE TABLE claim_decisions (
  share_id uuid PRIMARY KEY REFERENCES claim_shares(id),
  reviewer_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (trim(reason) <> ''),
  decided_at timestamptz NOT NULL DEFAULT now(),
  claimed_cents bigint NOT NULL CHECK (claimed_cents > 0),
  covered_cents bigint NOT NULL CHECK (covered_cents BETWEEN 0 AND claimed_cents),
  approved_cents bigint NOT NULL CHECK (approved_cents BETWEEN 0 AND covered_cents)
);
CREATE TABLE decision_items (
  share_id uuid REFERENCES claim_decisions(share_id), expense_id uuid,
  claim_id uuid NOT NULL, reduction_reason text,
  PRIMARY KEY (share_id,expense_id),
  FOREIGN KEY (share_id,claim_id) REFERENCES claim_shares(id,claim_id),
  FOREIGN KEY (expense_id,claim_id) REFERENCES claim_expenses(id,claim_id)
);
CREATE TABLE decision_policies (
  share_id uuid REFERENCES claim_decisions(share_id), policy_id uuid,
  excess_cents bigint NOT NULL CHECK (excess_cents >= 0),
  PRIMARY KEY (share_id,policy_id),
  FOREIGN KEY (share_id,policy_id) REFERENCES claim_policies(share_id,policy_id)
);
CREATE TABLE decision_allocations (
  share_id uuid, expense_id uuid, policy_id uuid,
  covered_cents bigint NOT NULL CHECK (covered_cents > 0),
  PRIMARY KEY (share_id,expense_id,policy_id),
  FOREIGN KEY (share_id,expense_id) REFERENCES decision_items(share_id,expense_id),
  FOREIGN KEY (share_id,policy_id) REFERENCES decision_policies(share_id,policy_id)
);
CREATE INDEX insurer_inbox ON claim_shares(insurer_id,status,sent_at DESC);
CREATE INDEX sme_claim_list ON claims(sme_id,created_at DESC);
~~~

**Backend transaction rules**

- Submit only matching policies. Check category, SME, insurer and starts_on ≤ incident_on ≤ expires_on. Reject future incidents. If cancellation exists, require incident_on < cancelled_on. Link the term active on that date. A cancelled policy can still cover an earlier incident.
- A draft can have no shares. Fresh submissions need 1–10 expenses and at least one eligible share. Existing demo tickets may receive missing expenses once. Freeze expenses after submission except for that case. Use UUIDs across APIs and keep the current ticket reference as display text.
- Follow backend/src/features/insurer-workspace/preview-delivery.js. New → In review → Documents requested → Documents received → In review. Further requests are allowed while waiting or after responses arrive. All open requests must be answered before Documents received. In review can also end as Review complete without a payout decision.
- Lock the ticket, verify the reviewer is an active member of its insurer and recheck status. Use frontend/shared/claim-amounts.js decisionFor() on the server. Review every expense. Allocations for one expense cannot exceed the expense amount. Require a reason for any uncovered part. Record a zero-covered expense with a decision item and no allocation.
- For each used policy, sum allocations, cap at its historical limit, deduct excess once and floor at zero. Sum policy payouts. Zero means Declined, full claimed amount means Approved, otherwise Partially approved. Insert decision, items, policy excesses, allocations, event and notification and update status atomically. Each insurer reviews independently. A combined settlement across multiple insurers needs a separately agreed rule.
- Only the SME sees claim-level events. An insurer reads only events and shared documents on its own shares. File names may exist without content in the prototype. Store private object references for real files and authorise every download.

**Worked example.** Meridian Goods submits CLM-001 with a S$500 door repair. Harbour Assurance receives TKT-001-01. The SME answers a document request by linking the quotation to this ticket. An allocation of 50000 cents, sufficient limit and 5000 cents excess produces 45000 cents approved. The ticket is Partially approved. A second insurer would receive a different share ID and no automatic access to this quotation.

~~~sql
-- Example SME query. Bind $1 to the authorised SME UUID and $2 to the claim UUID.
SELECT c.claim_number, s.ticket_number, o.name AS insurer, s.status,
       d.approved_cents, d.reason
FROM claims c JOIN claim_shares s ON s.claim_id = c.id
JOIN organisations o ON o.id = s.insurer_id
LEFT JOIN claim_decisions d ON d.share_id = s.id
WHERE c.sme_id = $1 AND c.id = $2;
~~~

### 005 · Review and renewal · H1

Store a confirmed baseline as the first review. Record another review even when no fields change. Keep periodic reminders, business reviews and H5 assessments separate. This design proposes persistent renewal terms. Today the simulation updates browser records only.

~~~sql
CREATE TABLE review_preferences (
  sme_id uuid PRIMARY KEY REFERENCES sme_profiles(organisation_id),
  cadence text NOT NULL CHECK (cadence IN ('Monthly','Quarterly','Custom')),
  custom_months integer CHECK (custom_months BETWEEN 1 AND 120),
  CHECK (cadence <> 'Custom' OR custom_months IS NOT NULL),
  next_review_on date NOT NULL, notification_email text
);
CREATE TABLE business_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  completed_at timestamptz NOT NULL DEFAULT now(), source text NOT NULL,
  document_name text, business_snapshot jsonb NOT NULL,
  review_result jsonb NOT NULL, notes text
);
CREATE TABLE business_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES business_reviews(id),
  field_name text NOT NULL, previous_value jsonb, updated_value jsonb,
  major boolean NOT NULL DEFAULT false, UNIQUE (review_id,field_name)
);
CREATE TABLE renewals (
  order_item_id uuid PRIMARY KEY,
  previous_term_id uuid NOT NULL, policy_id uuid NOT NULL,
  new_term_id uuid UNIQUE, quoted_on date NOT NULL,
  choice text NOT NULL CHECK (choice IN ('existing','adjusted')),
  proposed_limit_cents bigint NOT NULL CHECK (proposed_limit_cents >= 0),
  proposed_expiry date NOT NULL, quote_snapshot jsonb NOT NULL,
  gap_acknowledged boolean NOT NULL DEFAULT false, completed_at timestamptz,
  FOREIGN KEY (order_item_id,previous_term_id) REFERENCES order_items(id,renewal_term_id),
  FOREIGN KEY (previous_term_id,policy_id) REFERENCES policy_terms(id,policy_id),
  FOREIGN KEY (new_term_id,policy_id) REFERENCES policy_terms(id,policy_id),
  CHECK (new_term_id IS NULL OR new_term_id <> previous_term_id),
  CHECK ((completed_at IS NULL) = (new_term_id IS NULL))
);
CREATE UNIQUE INDEX renew_once ON renewals(previous_term_id) WHERE completed_at IS NOT NULL;
~~~

Snapshot keys include employees, revenue_cents, equipment_cents, inventory_cents, locations, activities and operations. Results capture checks, shortfalls and recommendations at that time. Keep H1 shortfalls separate from H2 findings. At payment, recheck the quote date, business snapshot, SME, expiry, remaining gaps and policy terms. A successful renewal appends a new term without changing prior claims or completing a business check-in. Removing an unpaid line removes its pending renewal first.

### 006 · Risk X-Ray and My Policies & Gaps · H2

Retain a scan's inputs and evidence summary. A stable finding_code like cyber-recovery matches the catalogue's target_gap_codes. It is unique per SME, never globally. A cancellation can create a finding without a scan.

~~~sql
CREATE TABLE risk_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  scanned_at timestamptz NOT NULL DEFAULT now(), revenue_band text NOT NULL,
  growth_percent numeric(7,2) NOT NULL DEFAULT 0,
  trait_codes text[] NOT NULL, source_summary jsonb, UNIQUE (id,sme_id)
);
CREATE TABLE scan_changes (
  scan_id uuid REFERENCES risk_scans(id),
  change_id uuid REFERENCES business_changes(id), PRIMARY KEY (scan_id,change_id)
);
CREATE TABLE risk_findings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  scan_id uuid, finding_code text NOT NULL, category coverage_category NOT NULL,
  title text NOT NULL, severity text NOT NULL, evidence text, source text NOT NULL,
  uncovered_cents bigint NOT NULL CHECK (uncovered_cents >= 0),
  status text NOT NULL CHECK (status IN ('Open','In review','Verified addressed')),
  policy_id uuid, UNIQUE (sme_id,finding_code),
  FOREIGN KEY (scan_id,sme_id) REFERENCES risk_scans(id,sme_id),
  FOREIGN KEY (policy_id,sme_id) REFERENCES issued_policies(id,sme_id),
  CHECK (status <> 'Verified addressed' OR policy_id IS NOT NULL)
);
CREATE TABLE finding_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  finding_id uuid NOT NULL REFERENCES risk_findings(id),
  actor_id uuid REFERENCES users(id), message text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
~~~

Verify scan_changes links belong to the same SME. Preserve reviewed findings on rescans. A purchase can affect exposure. Only an explicit verification with a matching policy can mark a finding Verified addressed. A cancellation may reopen it.

### 007 · Risk and business continuity assessment · H5

Store one immutable response set per completion, including the industry and question version used. Keep the optional revenue range distinct from H1's financial figures and H2's revenue band.

~~~sql
CREATE TABLE assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sme_id uuid NOT NULL REFERENCES sme_profiles(organisation_id),
  completed_by uuid NOT NULL, completed_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  industry text NOT NULL, revenue_range text, questionnaire_version text NOT NULL,
  result_snapshot jsonb,
  FOREIGN KEY (sme_id,completed_by) REFERENCES memberships(organisation_id,user_id)
);
CREATE TABLE assessment_answers (
  assessment_id uuid REFERENCES assessments(id),
  position smallint CHECK (position BETWEEN 1 AND 4),
  question_text text NOT NULL,
  answer text NOT NULL CHECK (answer IN ('Yes','Partly','No','Unsure')),
  PRIMARY KEY (assessment_id,position)
);
CREATE INDEX assessment_history ON assessments(sme_id,completed_on DESC,created_at DESC);
~~~

Lock the SME row before checking the latest record. Save all four answers in the same transaction. Validate the income options against backend/src/features/risk-assessment/assessments.js. Convert an empty revenue range to NULL and back at the API boundary. Review is due on the next anniversary or immediately if the industry changes. Use February 28 for a leap-day anniversary in a non-leap year.

### 008 · Notifications · shared service coordinated by H3

Each feature creates events through one service. One event targets one organisation. Create separate events for the SME and insurer. Read state belongs to the recipient, while resolution belongs to the event.

~~~sql
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organisation_id uuid NOT NULL REFERENCES organisations(id),
  event_key text NOT NULL, event_type text NOT NULL,
  title text NOT NULL, message text NOT NULL, action_path text,
  created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz,
  UNIQUE (id,organisation_id)
);
CREATE UNIQUE INDEX one_open_event ON notifications(organisation_id,event_key)
  WHERE resolved_at IS NULL;
CREATE TABLE notification_recipients (
  notification_id uuid, organisation_id uuid NOT NULL, user_id uuid,
  read_at timestamptz, PRIMARY KEY (notification_id,user_id),
  FOREIGN KEY (notification_id,organisation_id) REFERENCES notifications(id,organisation_id),
  FOREIGN KEY (organisation_id,user_id) REFERENCES memberships(organisation_id,user_id)
);
~~~

Example keys are claim_decision/{share_uuid}, review_due/{due_date} and coverage_gap/{policy_uuid}/{field}. Keep stable keys for open alerts to avoid duplicates. Reading an alert does not resolve it. Resolve a shortfall when the gap closes. Store relative application paths without session identifiers. Check access again when opening a link.

## Merge and deployment checklist

1. **Agree once.** Each lead reviews their section and cross-feature links. Confirm the amount convention, category names and migration sequence. One teammate merges the shared base first. Do not create five competing copies of users, organisations or issued_policies.
2. **Develop locally.** Everyone has their own PostgreSQL instance, role, password and port. Keep DATABASE_URL in a private server environment. The root package lists pg. The planned pool belongs in backend/src/db.js. Browser code calls the Node API. Do not expose the database URL to the frontend.
3. **Version the schema.** Reserve one filename per change in backend/db/migrations/, such as 001_accounts.sql. Use the numbered blocks in order after review. 003 depends on 002, 005 on 003, 006 on 005. Keep a migration ledger with filename, checksum and applied time. No runner is assumed. Never edit applied migrations. Add a new migration for subsequent changes. Resolve conflicting numbers before merging.
4. **Seed reproducibly.** Use backend/db/seeds/ for fictional users, Meridian Goods, Harbour Assurance, Strait Mutual, Summit Digital, products and policies. Use stable seed keys or fixed fictional UUIDs. Test one stockroom claim plus an unrelated SME. Never merge classmates' local database dumps.
5. **Test before sharing.** Build a fresh disposable database from migrations, then test upgrading an older copy. Run node --test for the existing prototype. Add PostgreSQL integration tests separately. Existing preview tests alone cannot prove persistence or tenant isolation.
6. **Deploy once per environment.** Use a shared staging database before production. Back up existing records, review changes, apply migrations once with a migration role, and run the app with a restricted role. Keep sample seed data and the demo reset action separate from live records.

### Minimum integration tests

| Scenario | Required result |
| --- | --- |
| H3 account isolation | Pending staff cannot read tickets. Revoked users lose access. Two staff can mark notifications read independently. |
| H4 → H3 | A two-provider bundle issues the expected policies once. Retrying payment adds no duplicate. |
| H3 claim routing | A wrong SME, wrong insurer, future incident or cancellation effective on the incident date fails. Earlier eligible incidents still work. |
| H3 evidence | An unshared document or a response from another ticket cannot be fetched. |
| H3 decision | Two allocations on one expense cannot exceed its amount. Two expenses on one policy incur one excess. Duplicate decisions fail. |
| H1 → H4 → H3 | A stale renewal quote fails. A paid renewal creates one new term. A prior incident retains the historical limit. |
| H2 | Reassessment preserves verified findings and history. One SME cannot link another SME's policy. |
| H5 | Concurrent submissions produce one valid completion. A changed industry makes another assessment due. |
| Persistence | Restarting Node retains normal accounts and tickets. Resetting a demo leaves other sessions and persistent data untouched. |

**Scope** — The guide defines the shared relational model. Dashboard counters, filters, badges, search results, unconfirmed file previews and calculated recommendations can be derived or kept in the UI. Reporting, real payment processing, file storage and email delivery need separate implementation decisions.
