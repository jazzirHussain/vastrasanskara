import mongoose from 'mongoose';
import { forbidden, notFound } from '../../core/errors.js';
import { Order } from '../orders/model.js';
import { Invoice } from './model.js';

/** Staff who see money (admin, operations) work on every bill; designers only on their own orders' bills. */
export const seesAllBills = (user) => user.permissions.has('money.view');

/** A designer may bill only an order they are taking. Staff who see money pass. */
export async function assertTakesOrder(user, branchId, orderId) {
  if (seesAllBills(user)) return;
  const order = mongoose.isValidObjectId(orderId) ? await Order.findOne({ _id: orderId, branchId }, { designerId: 1 }).lean() : null;
  if (!order) throw notFound();
  if (String(order.designerId) !== user.id) throw forbidden();
}

/**
 * A designer may open, edit, issue or delete only a draft quotation on an order they are taking.
 * Issued bills are never open to designers (they cannot view bills). Staff who see money pass.
 */
export async function assertBillAccess(user, branchId, invoiceId, { draftOnly = true } = {}) {
  if (seesAllBills(user)) return;
  const invoice = mongoose.isValidObjectId(invoiceId)
    ? await Invoice.findOne({ _id: invoiceId, branchId }, { orderId: 1, status: 1 }).lean()
    : null;
  if (!invoice) throw notFound();
  if (draftOnly && invoice.status !== 'draft') throw forbidden();
  if (!invoice.orderId) throw forbidden(); // blank bills are for staff who see money
  await assertTakesOrder(user, branchId, invoice.orderId);
}
