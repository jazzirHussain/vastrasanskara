import { addDaysYmd, financialYear, istDate } from '@vs/shared/fy.js';
import { formatDocumentNumber } from '@vs/shared/billing.js';

// Drafts made before quotations existed get a number, in the order they were created, from the
// same counters the app uses (`doc:<branchId>:quotation:<fy>`). Drafts that already have one are
// skipped, so running it twice changes nothing. Issued bills are not touched.
export default {
  id: '002-quotation-numbers',
  async up(db) {
    const docs = db.collection('billingDocuments');
    const counters = db.collection('counters');
    const drafts = await docs
      .find({ type: 'invoice', status: 'draft', quotation: null }, { projection: { branchId: 1, createdAt: 1 } })
      .sort({ createdAt: 1, _id: 1 })
      .toArray();
    const branches = new Map();
    const branchInfo = async (branchId) => {
      const key = String(branchId);
      if (!branches.has(key)) {
        const branch = await db.collection('branches').findOne({ _id: branchId }, { projection: { prefixes: 1 } });
        const settings = await db.collection('settings').findOne({ branchId }, { projection: { values: 1 } });
        branches.set(key, {
          prefix: branch?.prefixes?.quotation || 'V/QO',
          validityDays: settings?.values?.quotationValidityDays ?? 7,
        });
      }
      return branches.get(key);
    };

    for (const draft of drafts) {
      const { prefix, validityDays } = await branchInfo(draft.branchId);
      const createdAt = draft.createdAt ?? new Date();
      const fyCode = financialYear(createdAt).code;
      const date = istDate(createdAt);
      const counter = await counters.findOneAndUpdate(
        { _id: `doc:${draft.branchId}:quotation:${fyCode}` },
        { $inc: { value: 1 } },
        { upsert: true, returnDocument: 'after' },
      );
      const quotation = {
        number: formatDocumentNumber(prefix, fyCode, counter.value),
        fyCode,
        date,
        validUntil: addDaysYmd(date, validityDays),
      };
      await docs.updateOne({ _id: draft._id, quotation: null }, { $set: { quotation } });
    }
  },
};
