import { branchPatchSchema } from '@vs/shared/schemas/branch.js';
import { recordAudit } from '../../core/audit/service.js';
import { withTransaction } from '../../core/db.js';
import { businessRule, notFound, validationError } from '../../core/errors.js';
import { parseOrThrow } from '../../core/validate.js';
import { Branch } from './model.js';

export const BRANCH_FIELDS = ['name', 'legalName', 'gstin', 'stateCode', 'address', 'phone', 'email', 'website', 'logoKey', 'pan', 'bank', 'invoiceTerms', 'signatureKey', 'prefixes'];

function pick(branch) {
  const plain = typeof branch.toObject === 'function' ? branch.toObject() : branch;
  return Object.fromEntries(BRANCH_FIELDS.map((f) => [f, plain[f] ?? null]));
}

/** A GSTIN starts with its state code, so the branch's state must match it. */
export function assertStateMatchesGstin({ gstin, stateCode }) {
  if (gstin && gstin.slice(0, 2) !== stateCode) {
    throw businessRule('STATE_GSTIN_MISMATCH', 'The state code must match the first two digits of the GSTIN');
  }
}

/** Ids of every branch (for scheduled checks). */
export async function listBranchIds() {
  return (await Branch.find({}, { _id: 1 }).lean()).map((b) => b._id);
}

export async function getBranch(branchId, session) {
  const branch = await Branch.findById(branchId).session(session ?? null).lean();
  if (!branch) throw notFound();
  return branch;
}

/** Updates branch details (audited). The logo and signature must be uploads of this branch. */
export function updateBranch(branchId, patch, actor) {
  const changes = parseOrThrow(branchPatchSchema, patch);
  if (changes.logoKey && !changes.logoKey.startsWith(`${branchId}/branch_logo/`)) {
    throw validationError([{ path: 'logoKey', message: 'Upload the logo for this branch first' }]);
  }
  if (changes.signatureKey && !changes.signatureKey.startsWith(`${branchId}/branch_signature/`)) {
    throw validationError([{ path: 'signatureKey', message: 'Upload the signature for this branch first' }]);
  }
  return withTransaction(async (session) => {
    const branch = await Branch.findById(branchId).session(session);
    if (!branch) throw notFound();
    const before = pick(branch);
    assertStateMatchesGstin({ ...before, ...changes });

    branch.set(changes);
    branch.updatedBy = actor.userId;
    await branch.save({ session });
    await recordAudit(
      { branchId, entityType: 'branch', entityId: branchId, action: 'update', before, after: pick(branch), actor },
      session,
    );
    return branch.toObject();
  });
}
