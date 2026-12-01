import mongoose from 'mongoose';
import { MARKETING_PLATFORMS } from '@vs/shared';
import { commonFields } from '../../core/commonFields.js';

const { ObjectId } = mongoose.Schema.Types;

const count = { type: Number, min: 0, default: null };
const required = { type: Number, min: 0, required: true };

// One social account's numbers for one week, as the marketing team reported them. Not personal data.
const marketingWeekSchema = new mongoose.Schema({
  branchId: { type: ObjectId, ref: 'Branch', required: true },
  // IST business date of the Monday of the week.
  weekStart: { type: String, required: true },
  platform: { type: String, enum: MARKETING_PLATFORMS, required: true },
  // Lower-case with one leading @ (normaliseHandle).
  handle: { type: String, required: true },
  posts: required,
  reels: required,
  stories: count,
  followersGained: required,
  totalFollowers: required,
  reelViews: required,
  reach: count,
  interactions: count,
  leads: required,
  notes: { type: String, default: '' },
  upload: {
    by: { type: ObjectId, ref: 'User', default: null },
    at: { type: Date, required: true },
    fileName: { type: String, default: '' },
  },
});
marketingWeekSchema.plugin(commonFields);
// One row per account (platform and handle: one name can be on Instagram and Facebook) per week.
marketingWeekSchema.index({ branchId: 1, platform: 1, handle: 1, weekStart: 1 }, { name: 'account_week', unique: true });
marketingWeekSchema.index({ branchId: 1, weekStart: -1 }, { name: 'by_week' });

export const MarketingWeek = mongoose.model('MarketingWeek', marketingWeekSchema, 'marketingWeeks');
