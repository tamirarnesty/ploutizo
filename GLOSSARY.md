# Ploutizo — Household finance

Ploutizo tracks household money across members, accounts, and transactions. Settlement explains how much the household and each member owe on each credit card — not how much members owe each other.

## Language

### Household identity

**Household**:
The group that owns accounts, transactions, and members. A **household member** belongs to a household. Identity is the Clerk organization id. Identifiers named `Org*` and `orgId` in API and database code are the accepted code names for the household.
_Avoid_: Org, organisation (as the product name), tenant, workspace

**Household member**:
A person who belongs to a **household**. Assignees and account owners are always household members. All household members appear on every card in **card balances view** (personal balance may be $0); an unused member simply has no qualifying transactions.
_Avoid_: Active member (implies a separate inactive set), former member, user (for this role), org member

**Signed-in member**:
The person currently using the app. Identity is the Clerk user id. They may have no household yet (onboarding). One signed-in member can be a **household member** of several households; those are not the same id.
_Avoid_: User, account, session user, treating Clerk user id as the assignee id

**Active household**:
The household the **signed-in member** is currently working in. None during onboarding. Switching it is a tenancy boundary for household data.
_Avoid_: Current org, selected org, tenant context

**Access state**:
Whether the visitor is signed out, signed in with no household, or signed in with an **active household**.
_Avoid_: Auth status, session state

**Access policy**:
A navigation rule derived from **access state** alone: guest, signed-in, or active-household.
_Avoid_: Auth guard, route authorization

**Access working set**:
Household data the web app is treating as live for this **access state**. A change of **signed-in member** or **active household** loads a new page, and so does signing out. Edits a form has not saved are lost; **Review persistence** keeps its own.
_Avoid_: Session cache, identity-scoped query keys, hot-swap

**Household principal**:
The verified **signed-in member** and **active household** for an interactive household request. Derived only from verified identity claims. Future capabilities or role attach here; they are not a second identity.
_Avoid_: Tenant context, request user, treating a client-supplied household id as identity. See **Org context**.

**Org context** (code name `OrgContext`):
The org-bound capability the API mints once per request from the **household principal's** active household. Data modules need it to read or write household data. It carries no identity; the principal stays the identity.
_Avoid_: Tenant context, treating it as an identity

**OrgDb** / **OrgTx**:
Opaque org-bound database / transaction handles passed into data modules, opened only inside `apps/api/src/data/**`. An **OrgTx** is valid only inside its `withOrgTx` callback.
_Avoid_: Passing a bare org id to a data module, opening either handle outside `apps/api/src/data/**`

**systemDb**:
Privileged unscoped database handle for cross-household and global tables (`users`, webhooks, Clerk mirror, seeds, test fixtures, and creating an org row). Reading or updating the bound org's own `orgs` row goes through `data/orgs.ts` with an `OrgDb`. Never passed into data modules.
_Avoid_: Using it for household-scoped reads or writes

### Settlement domain

**Member ↔ card obligation**:
The primary settlement model. A household member (or the shared bucket on a card) owes an amount on a specific credit card account based on qualifying activity on that card. There is no member-to-member obligation in the domain; pairwise “who owes whom” is at most derived UI, never canonical truth.
_Avoid_: Member debt, pairwise balance, net settlement (as domain truth)

**Settlement-scoped account**:
A non-archived credit card account. Only these accounts participate in card balance, personal balance, shared balance, and settlement payments. Expenses and refunds on non-credit-card cashflow account types are cash outflows or inflows in the ledger only — they do not create or change settlement balances. **Archived** credit cards are omitted from **card balances view** and cannot receive new settlements; historical transactions remain in the ledger.
_Avoid_: Settleable account, balance account (too generic)

### Transaction routing (accounts)

**Archived account**:
An account that no longer accepts new activity after its archive date. Transactions dated on or before the archive date may remain valid history; transactions dated after the archive date must use an active account.
_Avoid_: Treating archive as deleting historical account activity

**Transaction account**:
The account referenced by `accountId` on a transaction; it is the account the row is recorded against before any optional counterpart account. Its role depends on transaction type: for a **Settlement** it is the **settlement-scoped account** being paid down, while for **Transfer** and **Contribution** it is the source side.
_Avoid_: Primary account, ledger activity account, account role

**Counterpart account**:
The account referenced by `counterpartAccountId` when a transaction has a second account. Its role depends on transaction type: for a **Transfer** it is the destination account, for a **Settlement** it is the funding account, and for a **Contribution** it is the investment destination.
_Avoid_: Secondary account, to account, settled account, using source or destination as a universal term

**Cashflow transaction account**:
The **transaction account** for expenses, refunds, and income. Expense and refund cashflow may be recorded on chequing, savings, prepaid cash, e-transfer, and credit card accounts; income may be recorded only on non-credit-card cashflow accounts. Investment accounts do not record cashflow transactions — money into investments is a **Contribution**.
_Avoid_: Investment expense, credit-card income, treating contribution as expense

**Transfer**:
An account-to-account move between non–credit-card accounts (e.g. chequing ↔ savings). Does not pay down a card and does not affect settlement balances. Card paydown is always **settlement**, not transfer.
_Avoid_: Card payment, chequing-to-card transfer (for paydown)

**Contribution**:
Money into an investment account only. Funding source is chequing or savings — not a credit card.
_Avoid_: Card-funded contribution, contribution to a chequing account

### Import language

**Import hub**:
The primary place for credit card import work. A household member uploads a statement, resumes or discards active drafts, and sees recent import outcomes here. It is not a subpage of the transaction list, and it is not where a draft is fully reviewed. Active-draft counts on the hub are live **review evaluation**, derived from current draft facts, not stored upload-time snapshots.
_Avoid_: Import wizard, import review page, treating Import as a transaction-list subpage, trusting persisted valid/invalid counts

**Import draft**:
A durable in-progress import for one **settlement-scoped account**. A household member can resume or discard it before confirm; **reviewed import values** persist on the draft, while checkbox **import set** selection is a session decision until **Continue**. Only one active import draft may exist for a credit card account at a time.
_Avoid_: Temporary upload, local preview, partial import, review-only buffer that is lost on leave

**Review import**:
The focused work of inspecting one **import draft** before final confirmation. During review, the user chooses which rows to include, corrects editable transaction fields, and satisfies import row requirements. Corrections become **reviewed import values** on the draft as review progresses; they are not held only until **Finalize import**.
_Avoid_: Processing import, inline draft preview, finalize-only save

**Import lifecycle**:
The credit card import flow is upload from the **Import hub**, server processing and **Initial import classification**, review/edit in **Review import**, server verification of the selected **Import set**, final confirmation in **Finalize import**, then bulk creation and recording of outcomes.
_Avoid_: One-step import, background import

**Import content profile**:
A reusable description of how to interpret a CSV layout: its columns, date tokens, amount/sign semantics, and any format-specific classification hints. A profile selects parsing semantics only; it does not identify the institution that produced a file or alter the selected destination account.
_Avoid_: Detected bank, file owner, source account

**Mapping-required upload**:
A readable CSV for which the server cannot safely select parsing semantics. The household member must select a compatible **Import content profile** or provide a one-time custom mapping before an **Import draft** is created. The mapping is not persisted after rows are normalized.
_Avoid_: Import file failure, unsupported upload

**Selected import row**:
An import draft row the user has explicitly chosen to include in the next confirm. Selected rows define the **import set**; they may still be unresolved during review, but must satisfy all **import row requirements** before confirm.
_Avoid_: Automatically included row, checked transaction

**Skipped import row**:
A finalized import outcome for a row that did not become a created or matched transaction. During **Review import**, exclusion is **selection** (`selectedForImport`); unselected rows are outside the **import set**. Skipped is recorded when the draft closes or a prepared set captures that outcome — it is not a persisted Review import status.
_Avoid_: Review status column, sticky skipped status, selected no-op row

**Import set**:
The selected import rows in one **import draft**. It is not the whole uploaded file; rows the user leaves unselected are outside the import set.
_Avoid_: Whole import file, all draft rows

**Import row requirement**:
A named condition a selected import row must satisfy before **Finalize import**. Requirements include normal transaction write rules, as if the row were being entered manually, plus import-specific review rules.
_Avoid_: Blocker, warning, UI status

**Import set ready**:
An import set with at least one selected row whose selected rows all satisfy their **import row requirements**. Only an import set ready state can move into **Finalize import**.
_Avoid_: File valid, draft complete

**Import finalize preview**:
The full-file outcome projection returned by **Continue** after **import set verification**: counts of rows that would be `created`, `matched`, `skipped`, or `invalid`, plus per-row preview detail. Held in the client session until **Finalize import**, back to **Review import**, or leaving import scope — not stored in Postgres.
_Avoid_: Prepared import set staging, durable selection, trusting a preview after draft edits without re-verifying

**Import set verification**:
The server-side requirement evaluation that confirms a selected **import set** can move from **Review import** to **Finalize import**. Verification uses the shared transaction requirements plus import-specific requirements and is repeated before bulk transaction creation.
_Avoid_: Client-only status check, trusting cached readiness

**Finalize import**:
The last confirmation checkpoint for an import draft. It shows the **Import finalize preview** from the session, then commits new transactions, records matched/no-op rows, skipped and invalid outcomes, and closes the draft. Confirm is idempotent: repeat requests after success return the same completed summary without creating further transactions.
_Avoid_: Partial confirm, background import

**Bill payment row**:
A credit card statement import row that represents paying down the card issuer. In Ploutizo this is a **Settlement**, not a refund, income, or transfer. Money in is a bill payment when its wording has the word "payment" or "paiement"; other money in is a refund. A file that states the type itself wins over the wording. The row reduces obligation on the card and matches an existing **Settlement** of the same amount on that card recorded within 7 days, whatever either one is called. The statement row proves the destination card was credited; the funding source is loose during import because card CSVs usually do not identify the paid-from account. A new bill payment row that does not match an existing settlement requires its funding account and **Pay toward** before confirm.
_Avoid_: Treating a card bill payment as a merchant refund, income, or transfer

**Auto-resolved import match**:
An imported row that Ploutizo aligns to one existing transaction on the same card without asking. An exact **External id** comes first. Otherwise the type and amount must agree, and: a purchase or refund names the same place within 3 days; a settlement is the only one within 7 days, whatever its wording. An existing transaction matches one row at most; one that an earlier import created or matched is only matched again by a line with that same date. A choice someone already made is never changed. The match is still shown in review, and a person can turn down any match that is not on an **External id**.
_Avoid_: Silent duplicate removal, matching different names by itself

**Matched import row**:
An imported row accepted as representing an existing transaction, either by external id or by matching criteria such as amount, date, description, and type. During **Review import**, **ready** rows start checked by household default; the user may uncheck before **Continue**. At finalize, an unselected matched row is recorded as skipped; an explicitly selected match finalizes as a no-op for transaction creation.
_Avoid_: Duplicate to import, new transaction

**Needs review import row**:
An imported row whose classification or match is uncertain enough that the user should inspect it before submit. Examples are a purchase with the same amount within 3 days but a different name, a settlement that fits more than one recorded settlement, a settlement of the same amount recorded 8 to 14 days away, and a similar name with a nearby amount on the same date.
_Avoid_: Import error (unless the row is invalid)

**Resolved import row**:
An imported row whose **import row requirements** are satisfied. Confirm is blocked while any selected row is unresolved.
_Avoid_: Confirmed row, imported row

**Import row status**:
A derived **review evaluation** used to present an import row during review (`ready`, `needs_review`, `invalid`). It is computed from durable draft facts plus external facts by the shared evaluator and is not persisted. It summarizes requirement evaluation for the row but is not the authority for whether the **import set** can move to **Finalize import**.
_Avoid_: Source of truth, eligibility flag, database status column, skipped as a review status

**Invalid import row**:
A CSV line the app cannot parse into a candidate transaction. It does not fail the whole file; it appears in review/history as invalid with a reason, is excluded from selection by default, and never becomes a transaction.
_Avoid_: Failed import, rejected file

**Import file failure**:
The upload is rejected when the file cannot be processed at all: corrupt/unreadable CSV, over size/row limits, or no importable data rows after a confirmed **Import content profile** or mapping. A **Mapping-required upload** is not an import file failure. Row-level problems do not fail the file.
_Avoid_: Partial file rejection

**Temporary source file**:
The original uploaded credit card statement file retained briefly after import so the system can audit and validate the import. It is not long-term financial history; durable import history comes from row-level provenance and resulting transactions.
_Avoid_: Permanent statement archive, source of truth

**Bill Payment category**:
A normal seeded category automatically assigned to **Settlement** transactions created or matched from imported **Bill payment rows**. It makes card paydown rows readable in transaction lists without making them spend; dashboard and budget spend remain governed by transaction type, not by category alone.
_Avoid_: Treating bill payment category as expense spend

**Classified import row**:
An imported row that has enough domain meaning to become a Ploutizo transaction using the same transaction model as manual entry. Classification includes the required transaction kind and attribution choices; tags, notes, and user-polished description details are refinements that may be changed during review or later.
_Avoid_: Partially classified ledger entry

**Initial import classification**:
The one-time server processing after a file upload and before **Review import** opens. It applies bill-payment type detection, merchant-rule description/category/tags/assignee values, and account-ownership assignee defaults to parsed rows so Review starts from the latest persisted values. Refund links and transaction matches are suggestions for the user to accept or override. Initial classification does not re-run in response to user edits; review changes remain authoritative. When an edit changes a suggestion’s inputs, the app recomputes that suggestion but never overwrites the user’s selection or confirmed decision. If the preserved decision is no longer valid, the row becomes unresolved and blocks Continue until ordinary Review interaction resolves it.
_Avoid_: Live rule reapplication, automatic overwrite during review

**Reviewed import value**:
The actual transaction value selected during **Review import**, either accepted from the parsed import row or edited by the user. Every parsed value is an editable initial value except the **External id**, which remains immutable provenance. Original import values remain provenance; reviewed values are what new transactions use. They persist on the **import draft** during review so a resumed draft shows the same corrections.
_Avoid_: Temporary override, display-only value, unsaved local-only edit

**Review persistence**:
The draft-scoped lifecycle of saving **reviewed import values** while the user is in **Review import**. Edits wait briefly so nearby changes save together, then the draft is **saving**, **saved**, or **failed**. A failed save keeps the user's edits and can be retried. **Continue** and leaving Review first commit any pending edits instead of waiting out the delay. Unsaved edits stay in the browser for the **signed-in member** who typed them, through signing out or switching household, and are sent when that member next opens the draft. No other member sees them. Finalizing or discarding the draft clears them. One **Review persistence** exists per **import draft** and ends when the draft's review ends.
_Avoid_: Autosave pipeline, paced mutation, persist queue, working-copy sync

**Raw import description**:
The original credit card statement description retained on every resulting transaction as `raw_description`, alongside the reviewed `description`. When the user does not edit the description during **Review import**, both fields contain the original statement description. When they do, `raw_description` remains the original value while `description` contains the user’s cleaned or corrected value. Later transaction editing surfaces and changes `description` only; `raw_description` remains import provenance.
_Avoid_: Alternate display description, canonical merchant name

**Import assignee default**:
For imported expense and refund rows, assignees default from the target credit card’s account ownership: one owner → personal transaction; multiple owners → shared transaction with equal split. A merchant rule assignee overrides this default when it matches.
_Avoid_: Defaulting to the uploading member, defaulting to all household members

**Single-account import**:
An import file assigned to exactly one target credit card account before or during upload. Credit card statement exports are expected to represent one account; assigning the whole file to one card keeps duplicate detection, statement matching, and row classification coherent.
_Avoid_: Multi-account import, chequing/savings statement import

**Credit card import transaction type**:
An import output transaction kind valid for a credit card statement row: **expense**, **refund**, or **settlement**. Credit card imports do not produce income, transfer, or contribution transactions.
_Avoid_: Generic ledger import type, any transaction type

**Expense/refund category requirement**:
Every expense and refund transaction must have a category. Settlements and other non-spend transaction kinds do not use expense/refund category classification.
_Avoid_: Import-only category requirement, optional spend category

**Ploutizo normalized import format**:
A household-facing CSV template for credit card imports when a bank-specific export is unavailable. Required columns: date, amount, description, type (`expense` | `refund` | `settlement`). Optional columns include external id, category, assignee hint, refund link hints, notes, and tags. The **Import hub** is the primary place to download the example file and format guide in v1.
_Avoid_: General-purpose ledger migration format

**Import history**:
The user-visible record of what happened to an uploaded file — draft, completed, or discarded — plus finalized outcome counts after **Finalize import**. It is not limited to successfully created transactions. History excludes incomplete **Review import** evaluation while still showing the batch lifecycle of discarded or otherwise closed imports.
_Avoid_: File archive, statement archive, reusing review status as history, history of only created transactions

**Completed import result**:
Durable batch-level facts recorded when Finalize succeeds: file/account/source identity, lifecycle state, total rows, outcome counts (created, matched, skipped, invalid), and timestamps. Distinct from **Review evaluation** and from temporary **prepared import set** staging. Implemented with Finalize (PLO-56).
_Avoid_: Copying review status columns into history, treating prepared staging as history

**Import transaction provenance**:
The durable link from a created or matched transaction back to its import batch and source identity (batch id, external id, raw description). Matched rows keep their relationship to the existing transaction so duplicate handling remains explainable.
_Avoid_: Using review status as provenance, retaining full dropped-row draft payloads as permanent history

**Import access** (v1):
Any household member may upload, review, and confirm credit card imports for any household credit card account. No role or account-ownership restriction.
_Avoid_: Admin-only import, per-member import permission

**External id** (import):
A bank-provided reference from a credit card statement row, stored on imported transactions when the format supplies one. It is immutable import provenance—the only import record value a user cannot edit. It is used as the primary duplicate key on re-import and as a durable link back to the original statement transaction for auditing. An external id is unique only among non-deleted transactions on the target credit card account, so an undone or soft-deleted import can be imported again. Two rows in the same import with the same external id are unresolved until the user selects one and leaves the other skipped. When no external id exists, exact agreement on transaction kind, date, amount, and raw description is the next duplicate identifier.
_Avoid_: Ploutizo transaction id, Clerk external id, household-wide bank reference matching

**Completed import**:
An import draft that has been fully processed once. Its history records the outcome count for every row: created, matched/no-op, skipped, or invalid. Selected processable rows may create transactions; skipped or invalid rows may help prefill later manual transaction entry, but they cannot be batch-processed again from the completed import.
_Avoid_: Partial draft, resumable leftover rows

### Settlement balances (credit cards)

**Card balance**:
The amount the household currently owes the card issuer on one credit card account (or credit held on that card). Signed: positive means owed to the issuer; negative means credit.
_Avoid_: Account balance, total owed, statement balance (unless speaking to the user about their issuer statement)

**Personal balance**:
One member’s attributed share on a card from single-assignee transactions only. Each member has their own personal balance per card.
_Avoid_: Member balance, individual balance, split amount

**Shared balance**:
The household’s attributed share on a card from multi-assignee transactions only. One shared balance per card, not per member.
_Avoid_: Shared pool, split total, household share

**Card balance identity**:
On every credit card, the sum of every **household member**’s personal balances plus **shared balance** always equals the card balance.

**Settlement**:
A transaction of type `settlement` that records paying down a credit card from a chequing or savings funding account. It is the explicit paydown type — not a generic `transfer`. Reduces obligation on the card (`accountId`); funding source is the counterpart account (`counterpartAccountId`). Distinct from the Settlement summary UI pane on the dashboard.
_Avoid_: Payoff, payment (unless speaking generically), using `transfer` for card paydown, funding settlement from cash/investment/credit card

**Settlement assignees** (API):
The list of household members on a settlement transaction — same attribution model as expenses and refunds. **One assignee** → **personal settlement** (reduces that member’s personal balance). **Two or more assignees** → **shared settlement** (reduces **shared balance**; server LRM split). A single-assignee settlement can never reduce shared. For shared settlements, assignees must match **shared participants** on that card (the members who appear on shared qualifying transactions there). Pay toward in the UI selects which settlement shape to create (which assignee set to send). `payerMemberId` is not used.
_Avoid_: Pay toward as API bucket field, payer alone as the sole API field

**Shared participant ids** (API):
Member ids returned per credit card for clients building a shared settlement (`assignees` length > 1). Derived from shared transactions on that card, scoped like balances — always a subset of **household members**.

**Qualifying transaction** (settlement balances):
An expense, refund, or settlement on a credit card that updates card, personal, and shared balances. Income, transfer, and contribution never do — including a `transfer` into a credit card; paydown must be recorded as **settlement**. Soft-deleted transactions are excluded — deletion removes their effect on balances (same direction as if the obligation never counted); if the card was already paid down, excluding a past expense can create **balance credit**.
_Avoid_: Balance transaction, settlement-eligible (verbose)

**Refund** (settlement):
A qualifying transaction that decreases obligation on the card (opposite sign from expense in balance math). May reverse a linked expense in full or in part; behaves like removing obligation, analogous to deleting an expense that had been counted.
_Avoid_: Reversal (use when speaking generically)

**Linked refund**:
A refund tied to an existing transaction or an expense selected in the same import. On create, fields default from the original (especially category and assignees) so spend classification and personal vs shared classification match the expense unless the user overrides. On edit, assignees can be changed; balance math always uses the refund row’s assignees (count 1 → personal, 2+ → shared). Unlinked refunds require at least one assignee and their own category at create time. During import, a refund may be auto-suggested as linked to an original expense on the same card; the user confirms or overrides before submit. A selected linked refund requires its target to be an existing accepted transaction or a same-import expense that will reach Finalize; otherwise it is unresolved until the link is cleared or its target is resolved. Linked refunds are full or partial reversals: their cumulative amount cannot exceed the original expense amount. Confirm creates a selected same-import expense before its linked refund within one atomic batch.
_Avoid_: Orphan refund, silent auto-link

**Personal transaction**:
A qualifying transaction with exactly one assignee. Its full signed amount applies to that member’s personal balance only.
_Avoid_: Individual transaction, solo assignee

**Shared transaction**:
A qualifying transaction with two or more assignees. Its full signed amount applies to shared balance only. Assignee split rows record who participated; they do not allocate shared obligation per member on the card.
_Avoid_: Split transaction, per-member share of a shared expense (for balances)

**Personal settlement**:
A settlement payment that reduces one member’s personal balance on a card (exactly one assignee on the settlement transaction). Amount may be less than the full owed balance (**partial settlement** allowed).
_Avoid_: Member payment, solo settle

**Partial settlement**:
A settlement for less than the outstanding amount on the chosen slice (personal or shared). Remaining obligation stays on the card. Overpayment is also allowed (creates **balance credit**).
_Avoid_: Full payoff required

**Shared settlement**:
A settlement payment that reduces the card’s shared balance (two or more assignees on the settlement transaction, equal split across shared participants). Distinct from **personal settlement** — same card, different bucket. **Partial settlement** allowed.
_Avoid_: Household payment, pool settle

**Financial institution**:
A seeded central catalog of issuers (Amex, CIBC, PC Financial, TD, RBC, Wealthsimple) referenced by accounts via `institutionId`. Household members choose from this fixed list when creating or editing accounts; there is no custom entry or catalog-management UI. Required for credit-card, chequing, savings, and investment accounts; optional for cash accounts (`prepaid_cash`, `e_transfer`). Being in the catalog does not imply a supported import format (RBC is selectable with no approved CSV). CSV import parses a content profile from file contents; it does not infer or compare institutions.
_Avoid_: Free-text institution, bank name as an unvalidated string, treating catalog membership as import support

**Account ownership**:
The household members who own an account (the member set on `account_members`). Ownership is that set — not a stored Personal/Shared label. Describes who uses the account; does not determine how individual transactions are classified for card balances. Every write requires at least one owner.
_Avoid_: Using ownership interchangeably with shared transaction, co-owners, treating Personal/Shared as a stored account label

**Statement due day**:
The day of the month (1–31) stored on a credit card account. Optional; blank means none. Non-credit-card accounts do not persist a statement due day. Distinct from **due date**.
_Avoid_: Due date (for this stored field), statement date, payment due day

**Due date**:
The next calendar occurrence of a credit card’s **statement due day**, shown on card balances. Short months clamp days 29–31 to the last day of the month.
_Avoid_: Using due date for the stored 1–31 field

**Assignee**:
A household member attributed to a transaction with a split amount. Every transaction must have one or more assignees so activity can always be attributed to members.
_Avoid_: Owner (use for account ownership), payer (use only when describing settlement payments)

**Transaction correction**:
Qualifying transactions may be edited freely in v1 (including assignees, amounts, links). Changing assignee count moves obligation between personal and shared buckets on the next balance read — never blocked. Balances are always derived from current rows, not frozen by bucket at post time.
_Avoid_: Locked attribution, immutable split

### Balance effects (qualifying transactions)

Expenses **increase** obligation (positive). Refunds and settlements **decrease** obligation (negative).

For a **personal transaction**, the full signed effect applies to that assignee’s personal balance.

For a **shared transaction**, the full signed effect applies to shared balance only. **Personal settlement** and **shared settlement** are separate actions because they reduce different buckets on the same card.

**Shared participants** (per card):
**Household members** who appear on at least one **shared transaction** on that card (same scope as settlement balances). Used when recording **shared settlement** (equal split across participants). Not the same as account owners; not every member is a shared participant until they share activity on that card.
_Avoid_: Co-owners (use account ownership), payers

**Pay toward**:
In the settle dialog, which slice the user is paying down (one member’s personal balance or **shared balance**). The app creates a settlement whose **assignees** match that choice: one member id for personal, all **shared participants** for shared. Classification is always by assignee count on the saved transaction, not a separate bucket flag.
_Avoid_: Settling for, pay toward as server-side enum

**Balance credit**:
A negative personal or shared balance (overpayment on that slice). Credits are first-class in v1 — same visibility as owed and zero: shown on the card balances grid and in Pay toward when non-zero; no special removal or hiding rules.
_Avoid_: Overpayment exception, hiding credit

**Display rules (settlement UI)**:
On the card balances grid, personal and shared chips are omitted when the balance is exactly zero; any owed or credit amount shows a chip. Owed balances show as positive amounts; **balance credit** shows as negative amounts with success styling. The settle dialog Pay toward rows use the same signed formatting for consistency. For households with more than two members, attribution chips wrap without truncation; the segment bar includes one segment per non-zero slice. Pay toward always lists every household member plus Shared with no cap (even when a slice is zero). Member ordering is stable (by `memberId` where roster order is not fixed); Shared is always last. The shared chip and bar segment use a neutral non-member color, not member palette slots and not muted/disabled styling.

**Settle entry point**:
The Card Balances Settle control opens a dropdown only; the settle dialog opens exclusively from choosing a menu item (a member or Shared). There is no direct dialog entry from the Settle button alone.

**Settle dialog field persistence**:
Opening from the action menu seeds pay toward, amount (positive owed only), paid-from default, and date. When the user changes pay toward inside the dialog, only the amount is recomputed from prefill rules; paid from, date, and notes keep any user edits. Paid-from defaults: the selected member’s personal chequing when paying toward a member; a multi-owner household account when paying toward Shared. In the settle dialog, every household member and Shared are always listed under Pay toward regardless of balance, because a settlement can be recorded even when nothing is owed (including increasing credit on personal or shared). The amount field prefills the outstanding owed balance only when that balance is positive; zero or credit prefills as zero and the user enters the payment amount.

**Settlement balance scope**:
All non-deleted qualifying transactions on each card, with no cutoff by transaction `date` and no filter from the dashboard date range. The card balances view is a **now** snapshot of obligation on each settlement-scoped account for the household — separate from period-based metrics and insights elsewhere on the dashboard.
_Avoid_: Statement period balance, monthly settlement, as-of balance

**Card balances view**:
Lists every non-archived credit card in the household, always showing the live **card balance** (owed, zero, or credit). Every **household member** appears on each card with their **personal balance**; **shared balance** appears once per card. Cards are never hidden for being at zero — only **archived** cards are omitted entirely. Signed amounts at a glance are the primary insight.
_Avoid_: Hiding zero-balance cards, statement snapshot table

**Card balances total**:
The signed sum of every **card balance** in the **card balances view**, shown once as **Total** in that view's header. Credit on one card nets against amounts owed on another.
_Avoid_: Total outstanding, account balance total, total balance card

**Dashboard period**:
The inclusive calendar-date window that scopes dashboard spend analytics (spend trend, spend by category). Either a **period shortcut** or an explicit custom from–to. It never affects **card balances**, the **card balances total**, the settlement summary, or recent transactions — those are always live.
_Avoid_: Filter, statement period, date filter on balances

**Period shortcut**:
A named rolling window re-resolved against today's date on every visit: MTD, 30d, 6m (last six calendar months including the current partial month), YTD, or All (no date limit). Only a custom from–to is stored as literal dates.
_Avoid_: Fixed month, saved dates for shortcuts

**Prior period**:
The window a **dashboard period** is compared against, chosen by its **period shortcut**. MTD, 6m, and YTD compare with the same stretch one month, six months, or one year earlier, keeping the end day (clamped to a shorter month; month-end to month-end). 30d and custom ranges compare with the immediately preceding window of equal length. **All** has no prior period.
_Avoid_: Last year, baseline

**Net spend**:
Expense amounts minus refund amounts within a **dashboard period**, attributed to each row's own category. Transfers, settlements, contributions, and income are excluded. Can be negative for a bucket.
_Avoid_: Total spend, gross spend, outflow

## Example dialogue

**Dev:** Tamir’s personal balance on Amex is $100 and shared is $50 — what’s the card balance?  
**Expert:** $150 if Emily’s personal is $0. Personal plus shared always equals the card balance.

**Dev:** Tamir pays $110 on a card where he personally owes $100.  
**Expert:** His personal balance goes to −$10 credit. The card balance drops by $110. Shared is unchanged unless they use Settle shared.

**Dev:** Can shared balance be negative?  
**Expert:** Yes — that’s **balance credit** on the shared slice, same rules as personal. Still visible on the grid and in Pay toward.

**Dev:** What do we call the dialog section where you pick Tamir, Emily, or Shared?  
**Expert:** **Pay toward** — who or what this payment reduces on the card. Each row is name + balance only.

**Dev:** Emily pays $200 from chequing for groceries — does that change settlement?  
**Expert:** No. Chequing expenses are outflows only. Only activity on **settlement-scoped accounts** (credit cards) affects balances.

**Dev:** Does the app track that Emily owes Tamir $80?  
**Expert:** No — **member ↔ card obligation** only. If the UI shows a pairwise summary, it’s derived from card data, not a separate domain.

**Dev:** Tamir and Emily split a $120 dinner on Amex — who owes what on the card?  
**Expert:** **Shared balance** +$120. Neither personal balance moves. Tamir uses **personal settlement** for his solo charges; **shared settlement** pays down the shared bucket.

**Dev:** Tamir moves $500 from chequing to savings — settlement?  
**Expert:** No — that’s a **transfer**. Paying the Amex bill from chequing is **settlement** (chequing → credit card).

**Dev:** Can they fund an RRSP contribution from the Visa?  
**Expert:** No — **contribution** is to investment only, from chequing or savings, not from a card.

**Dev:** User sets dashboard to “Last 30 days” — do card balances change?  
**Expert:** No — **settlement balance scope** is always through now. Period picker is for insights only.

**Dev:** Amex is paid off — hide it from card balances?  
**Expert:** No — **card balances view** keeps every non-archived card visible with $0 (or credit if overpaid).

**Dev:** Alex signs up but has not created or joined a household.  
**Expert:** He is a **signed-in member** with no **active household** — not a **household member** yet. That is onboarding.

**Dev:** Alex switches from one household to another.  
**Expert:** Same **signed-in member**, different **active household**. The **access working set** is discarded. Household data is always for the active household.

**Dev:** Alex is in the household but never uses the shared Amex — what shows?  
**Expert:** Alex still has a row with **personal balance** $0. **Shared balance** is one number for the card. He’s not a **shared participant** on that card until he’s on a **shared transaction** there.

**Dev:** Amex shows $100 owed; we delete a $30 expense still in that balance — new balance?  
**Expert:** $70 owed. If they had already **settled** $100, excluding the $30 expense leaves **balance credit** $30 on the card — same idea as a **refund** reversing obligation.

**Dev:** Refund for a shared $120 dinner — personal or shared bucket?  
**Expert:** **Linked refund** copies both assignees → shared −$120. If someone edits it to one assignee only, it becomes personal.
