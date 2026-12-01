import type { CloudRole } from '../../cloud/cloudClient'

export interface OfficerNotesAccess {
  /** R4/R5: create, edit, delete and change note status. */
  canEdit: boolean;
  /** Every signed-in alliance member can submit a new request. */
  canRequest: boolean;
}

export function officerNotesAccess(role: CloudRole, signedIn: boolean): OfficerNotesAccess {
  const manager = role === 'r4' || role === 'r5';
  return {
    canEdit: manager,
    canRequest: signedIn && role !== 'viewer',
  };
}
