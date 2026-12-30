// These match the cloud-environments seed.
export const EMAIL = 'ada+clerk_test@example.com';
// A second member of the same household.
export const SECOND_EMAIL = 'alan+clerk_test@example.com';
export const PASSWORD = 'Seed-Cloud-Env-424242!';
export const HOUSEHOLD = 'Cloud Env Seed Household';

// Clerk reopens a member's last household at sign-in, so a test that makes,
// switches or deletes a household breaks another test signed in as the same
// member. Each test holds the lock of every member it signs in as.
export const LOCK = { ada: 'clerk:ada', alan: 'clerk:alan' } as const;
