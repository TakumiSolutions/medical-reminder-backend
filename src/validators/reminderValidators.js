import { z } from 'zod';
import { REMINDER_VIEWS } from '../repositories/reminderRepository.js';
import { MAX_INTERVAL_DAYS } from '../services/reminderRules.js';
import { customerFields, isoDateField, medicineNameField } from './customerValidators.js';

const customerId = z.string().regex(/^\d+$/, 'Invalid customer id.');

export const scheduleOptionsQuerySchema = z.object({ customerId });

export const scheduleRemindersSchema = z.object({
  customerId,
  items: z
    .array(
      z.object({
        branchId: z.number().int().positive(),
        medicine: medicineNameField,
        intervalDays: z
          .number({ error: 'Enter the number of days.' })
          .int('Use whole days.')
          .min(1, 'At least 1 day.')
          .max(MAX_INTERVAL_DAYS, `At most ${MAX_INTERVAL_DAYS} days.`),
        // Only used when the medicine has no stored last bill date.
        startDate: isoDateField.optional(),
      }),
    )
    .min(1, 'Choose at least one medicine.')
    .max(50)
    .refine((items) => new Set(items.map((i) => `${i.branchId}|${i.medicine}`)).size === items.length, {
      message: 'Each medicine can only be listed once.',
    }),
});

export const listRemindersQuerySchema = z.object({
  view: z.enum(REMINDER_VIEWS).default('active'),
  search: z.string().trim().max(100).optional(),
  branchId: z.coerce.number().int().positive().optional(),
  scheduledFrom: isoDateField.optional(),
  scheduledTo: isoDateField.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).refine(({ scheduledFrom, scheduledTo }) => !scheduledTo || (scheduledFrom && scheduledFrom <= scheduledTo), {
  path: ['scheduledTo'],
  message: 'End date must be on or after the start date.',
});

export const cycleIdParamsSchema = z.object({ id: z.string().regex(/^\d+$/, 'Invalid reminder id.') });

export const cancelReminderSchema = z.object({
  reason: z.string().trim().max(255).optional().transform((v) => v || undefined),
});

// What the customer ordered: one line per medicine.
const orderItemsField = z
  .array(
    z.object({
      medicine: z.string({ error: 'Enter the medicine name.' }).trim().min(1, 'Enter the medicine name.').max(200),
      dosage: z.string().trim().max(100, 'Dosage must be at most 100 characters.').nullish().transform((v) => v || null),
      quantity: z
        .number({ error: 'Enter the quantity.' })
        .positive('Must be more than 0.')
        .max(99999, 'Too large.')
        .refine((q) => Math.abs(q * 100 - Math.round(q * 100)) < 1e-6, 'Use at most 2 decimals.'),
    }),
  )
  .min(1, 'Add at least one medicine.')
  .max(50);

// Optional free-text note about the order; empty is stored as nothing.
const remarksField = z.string().trim().max(500, 'Remarks must be at most 500 characters.').nullish().transform((v) => v || null);

const deliveryDetailsSchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('delivery'),
    items: orderItemsField,
    remarks: remarksField,
    address: z.string({ error: 'Enter the delivery address.' }).trim().min(1, 'Enter the delivery address.').max(500),
    // Also store this address on the customer.
    saveAddress: z.boolean().default(false),
  }),
  z.object({ method: z.literal('pickup'), items: orderItemsField, remarks: remarksField }),
]);

// A medicine that was out of stock, ordered for a reminder patient or a walk-in.
export const createPendingOrderSchema = z.object({
  branchId: z.number({ error: 'Select the branch.' }).int().positive(),
  fullName: customerFields.fullName,
  mobile: customerFields.mobile,
  // No longer asked on the form; kept for older clients.
  patientType: z.enum(['reminder', 'walk_in']).optional(),
  delivery: z.discriminatedUnion('method', [
    z.object({
      method: z.enum(['delivery', 'courier']),
      items: orderItemsField,
      remarks: remarksField,
      address: z.string({ error: 'Enter the delivery address.' }).trim().min(1, 'Enter the delivery address.').max(500),
    }),
    z.object({ method: z.literal('pickup'), items: orderItemsField, remarks: remarksField }),
  ]),
});

// Edited order: the same details as when it was placed.
export const editOrderSchema = deliveryDetailsSchema;

export const recordOutcomeSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('ordered'), delivery: deliveryDetailsSchema }),
  z.object({
    outcome: z.literal('refused'),
    reason: z.string({ error: 'Enter the reason.' }).trim().min(1, 'Enter the reason.').max(500, 'Must be at most 500 characters.'),
  }),
]);
