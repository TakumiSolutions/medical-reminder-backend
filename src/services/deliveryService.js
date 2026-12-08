import { env } from '../config/env.js';
import { hasBranches } from '../config/permissions.js';
import { whatsappConfigFor } from '../config/whatsapp.js';
import { db } from '../db/knex.js';
import * as accessRepository from '../repositories/accessRepository.js';
import * as auditRepository from '../repositories/auditRepository.js';
import * as deliveryRepository from '../repositories/deliveryRepository.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/errors.js';
import { canTransition, canViewTeamDeliveries } from './deliveryRules.js';
import { sendDeliveryTemplate } from './whatsappClient.js';

const STATUS_LABEL = {
  pending: 'Pending',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  failed: 'Failed',
  cancelled: 'Cancelled',
};
const FINAL = new Set(['delivered', 'cancelled']);

const staffScope = (auth) => auth.roles.includes('superadmin') ? null : auth.branchIds ?? [];

export function listFilterStaff(auth) {
  if (!canViewTeamDeliveries(auth)) throw forbidden();
  return deliveryRepository.listFilterStaff(staffScope(auth));
}

export async function listDeliveries(auth, { status, mine, assignedTo, search, page, pageSize }) {
  // Everyone sees the deliveries of their branches; `mine` narrows to those assigned to them.
  if (mine) {
    assignedTo = auth.user.id;
  } else if (assignedTo) {
    if (!canViewTeamDeliveries(auth)) throw forbidden();
    const staff = await deliveryRepository.findFilterStaff(staffScope(auth), assignedTo);
    if (!staff) throw badRequest('Choose a staff member you can view.');
  }
  const filters = { scopeBranchIds: auth.branchIds, assignedTo, search };
  const [{ items, total }, counts] = await Promise.all([
    deliveryRepository.list({ ...filters, status, limit: pageSize, offset: (page - 1) * pageSize }),
    deliveryRepository.countByStatus(filters),
  ]);
  return { items, counts, page, pageSize, total };
}

function canViewDelivery(auth, branchId) {
  return hasBranches(auth, [branchId]);
}

async function loadVisible(auth, id, conn = db) {
  const delivery = await deliveryRepository.findById(id, conn);
  if (!delivery || !canViewDelivery(auth, delivery.branch.id, delivery.assignedTo?.id)) throw notFound('Delivery not found.');
  return delivery;
}

export const getDelivery = (auth, id) => loadVisible(auth, id);

/** Users of the delivery's branch who can be assigned. */
export async function listAssignees(auth, id) {
  const delivery = await loadVisible(auth, id);
  return deliveryRepository.listAssignableUsers(delivery.branch.id);
}

/**
 * Assigns (or, with null, unassigns) the delivery person, then tells them on WhatsApp.
 * @returns {{ delivery, whatsapp: { status: 'sent'|'failed'|'skipped', reason?: string } | null }}
 */
export async function assign(auth, id, { userId }) {
  const { delivery, assignee } = await db.transaction(async (trx) => {
    const locked = await deliveryRepository.lock(trx, id);
    if (!locked || !canViewDelivery(auth, locked.branch_id, locked.assigned_to)) throw notFound('Delivery not found.');
    if (FINAL.has(locked.status)) throw conflict(`This delivery is ${STATUS_LABEL[locked.status].toLowerCase()}.`);
    if (String(locked.assigned_to ?? '') === String(userId ?? '')) {
      return { delivery: await deliveryRepository.findById(id, trx), assignee: null };
    }

    let assignee = null;
    if (userId) {
      assignee = (await deliveryRepository.listAssignableUsers(locked.branch_id, trx)).find((u) => u.id === userId);
      if (!assignee) {
        throw badRequest('Choose an active user of this branch.', [{ path: 'userId', message: 'Not a user of this branch.' }]);
      }
    }
    await deliveryRepository.assign(trx, id, userId);
    await auditRepository.record(
      {
        actorUserId: auth.user.id,
        action: 'delivery.assigned',
        entityType: 'customer',
        entityId: locked.customer_id,
        branchId: locked.branch_id,
        details: { assignedTo: assignee?.fullName ?? 'Nobody' },
      },
      trx,
    );
    return { delivery: await deliveryRepository.findById(id, trx), assignee };
  });
  // Sent after saving: the assignment stands even if WhatsApp fails.
  const whatsapp = assignee ? await notifyAssignee(auth, delivery, assignee) : null;
  return { delivery, whatsapp };
}

const orderText = (delivery) =>
  delivery.items.length
    ? delivery.items.map((i) => `${i.medicine}${i.dosage ? ` (${i.dosage})` : ''} x ${i.quantity}`).join(', ')
    : (delivery.medicine ?? '-');

/** Template body parameters, in the order set by WHATSAPP_DELIVERY_TEMPLATE_PARAMS. */
export function deliveryTemplateParams(delivery, assignee, order = env.WHATSAPP_DELIVERY_TEMPLATE_PARAMS) {
  const values = {
    staff: assignee.fullName,
    customer: delivery.customer.fullName,
    mobile: delivery.customer.mobile,
    address: delivery.method === 'pickup' ? 'Store pickup' : delivery.method === 'courier' ? `Courier: ${delivery.address}` : delivery.address,
    medicines: orderText(delivery),
    branch: delivery.branch.name,
  };
  return order.map((name) => values[name]);
}

/** Sends the delivery-assigned template to the delivery person's mobile. Never throws. */
async function notifyAssignee(auth, delivery, assignee) {
  if (!assignee.mobile) {
    return { status: 'skipped', reason: `${assignee.fullName} has no mobile number. Add it under Users.` };
  }
  const branch = (await accessRepository.listActiveBranches()).find((b) => b.id === delivery.branch.id);
  const config = branch && whatsappConfigFor(branch.code);
  if (!config) return { status: 'skipped', reason: `WhatsApp is not set up for ${delivery.branch.name}.` };

  let result;
  try {
    await sendDeliveryTemplate(config, { mobile: assignee.mobile, params: deliveryTemplateParams(delivery, assignee) });
    result = { status: 'sent' };
  } catch (error) {
    result = { status: 'failed', reason: error.message };
  }
  await auditRepository
    .record({
      actorUserId: auth.user.id,
      action: result.status === 'sent' ? 'delivery.whatsapp_sent' : 'delivery.whatsapp_failed',
      entityType: 'customer',
      entityId: delivery.customer.id,
      branchId: delivery.branch.id,
      details: { to: assignee.fullName, mobile: assignee.mobile, ...(result.reason && { reason: result.reason }) },
    })
    .catch((error) => console.error('Recording the delivery WhatsApp failed:', error.message));
  return result;
}

/** Moves the delivery to its next status; failing needs a reason. */
export async function changeStatus(auth, id, { status, note }) {
  await db.transaction(async (trx) => {
    const locked = await deliveryRepository.lock(trx, id);
    if (!locked || !canViewDelivery(auth, locked.branch_id, locked.assigned_to)) throw notFound('Delivery not found.');
    if (locked.status === status) throw conflict(`Already ${STATUS_LABEL[status].toLowerCase()}.`);
    if (!canTransition(locked.method, locked.status, status)) {
      throw conflict(`Cannot change from ${STATUS_LABEL[locked.status]} to ${STATUS_LABEL[status]}.`);
    }
    await deliveryRepository.changeStatus(trx, id, { from: locked.status, to: status, note, userId: auth.user.id });
    await auditRepository.record(
      {
        actorUserId: auth.user.id,
        action: 'delivery.status_changed',
        entityType: 'customer',
        entityId: locked.customer_id,
        branchId: locked.branch_id,
        details: { status: { from: STATUS_LABEL[locked.status], to: STATUS_LABEL[status] }, ...(note && { note }) },
      },
      trx,
    );
  });
  return loadVisible(auth, id);
}
