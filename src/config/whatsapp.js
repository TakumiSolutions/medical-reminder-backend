import { env } from './env.js';

/**
 * WhatsApp Cloud API settings for a branch, from WHATSAPP_<CODE>_PHONE_NUMBER_ID and
 * WHATSAPP_<CODE>_ACCESS_TOKEN (optionally _TEMPLATE_NAME, _TEMPLATE_LANGUAGE and
 * _BUSINESS_ACCOUNT_ID), or null
 * when the branch has no WhatsApp number configured.
 */
export function whatsappConfigFor(branchCode, source = process.env) {
  const prefix = `WHATSAPP_${String(branchCode).toUpperCase().replace(/[^A-Z0-9]/g, '_')}_`;
  const read = (name) => source[prefix + name]?.trim() || null;
  const phoneNumberId = read('PHONE_NUMBER_ID');
  const accessToken = read('ACCESS_TOKEN');
  if (!phoneNumberId || !accessToken) return null;
  return {
    phoneNumberId,
    accessToken,
    templateName: read('TEMPLATE_NAME') ?? env.WHATSAPP_TEMPLATE_NAME,
    reminderBillTemplateName: read('REMINDER_BILL_TEMPLATE_NAME') ?? env.WHATSAPP_REMINDER_BILL_TEMPLATE_NAME ?? null,
    billTemplateName: read('BILL_TEMPLATE_NAME') ?? env.WHATSAPP_BILL_TEMPLATE_NAME,
    deliveryTemplateName: read('DELIVERY_TEMPLATE_NAME') ?? env.WHATSAPP_DELIVERY_TEMPLATE_NAME,
    // Opens a chat with a customer outside the 24 hours; the inbox's Start chat button is off without it.
    startChatTemplateName: read('START_CHAT_TEMPLATE_NAME') ?? env.WHATSAPP_START_CHAT_TEMPLATE_NAME ?? null,
    language: read('TEMPLATE_LANGUAGE') ?? env.WHATSAPP_TEMPLATE_LANGUAGE,
    // Only used to show the full text of sent templates in the inbox.
    businessAccountId: read('BUSINESS_ACCOUNT_ID') ?? env.WHATSAPP_BUSINESS_ACCOUNT_ID ?? null,
  };
}

/** Lines printed under the store name on a branch's bill PDFs (BILL_<CODE>_HEADER, "|"-separated). */
export function billHeaderLinesFor(branchCode, source = process.env) {
  const raw = source[`BILL_${String(branchCode).toUpperCase().replace(/[^A-Z0-9]/g, '_')}_HEADER`] ?? '';
  return raw.split('|').map((line) => line.trim()).filter(Boolean);
}
