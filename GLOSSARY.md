# Glossary

## Language

### Household identity

**Household**:
The group that owns accounts, transactions, and members. A **household member** belongs to a household. Identity is the Clerk organization id.
_Avoid_: Org, organisation (as the product name), tenant, workspace. Identifiers named `Org*` and `orgId` in API and database code are the accepted code names for the household.

**Household principal**:
The verified **signed-in member** and **active household** for an interactive household request. Derived only from verified identity claims. Future capabilities or role attach here; they are not a second identity.
_Avoid_: Tenant context, tenant, workspace, request user, treating a client-supplied household id as identity. See **Org context** — a capability minted from the principal, not an identity.

**Org context** (code name `OrgContext`):
The org-bound capability the API mints once per request from the **household principal's** active household. Data modules need it to read or write household data. It carries no identity; the principal stays the identity.
