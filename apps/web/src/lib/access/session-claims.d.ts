export {};

declare global {
  /**
   * Set under Sessions, Customize session token, in the Clerk dashboard. Keep
   * them few: a session cookie over 4 KB is dropped, which signs the member out.
   */
  interface CustomJwtSessionClaims {
    /** Null for a member with neither a full name nor a username. */
    memberName: string | null;
    memberImageUrl: string;
    householdName: string;
    householdImageUrl: string;
  }
}
