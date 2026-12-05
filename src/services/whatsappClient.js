// Sends template messages through the Meta WhatsApp Cloud API.
import { env } from '../config/env.js';

const TIMEOUT_MS = 15_000;
const PARAM_MAX = 200;

// Meta error codes that are worth retrying later (rate limits, temporary outages).
const RETRYABLE_CODES = new Set([1, 2, 4, 17, 80007, 130429, 131000, 131016, 131056]);

export class WhatsAppError extends Error {
  constructor(message, { retryable }) {
    super(message);
    this.retryable = retryable;
  }
}

/** Template parameters cannot contain new lines, tabs or more than 4 spaces in a row. */
export function cleanParam(value) {
  const text = String(value ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {2,}/g, ' ').trim() || '-';
  return text.length > PARAM_MAX ? `${text.slice(0, PARAM_MAX - 1)}…` : text;
}

/**
 * Request body for a template message to `mobile` (+91XXXXXXXXXX) with body parameters in
 * order and, optionally, a document header ({ id, filename } of uploaded media).
 */
export function templateMessage({ mobile, templateName, language, params, document }) {
  const components = [];
  if (document) components.push({ type: 'header', parameters: [{ type: 'document', document }] });
  if (params.length) components.push({ type: 'body', parameters: params.map((p) => ({ type: 'text', text: cleanParam(p) })) });
  return {
    messaging_product: 'whatsapp',
    to: mobile.replace(/^\+/, ''),
    type: 'template',
    template: {
      name: templateName,
      language: { code: language },
      ...(components.length && { components }),
    },
  };
}

/** Turns a failed response into a WhatsAppError, retryable for rate limits and server errors. */
export function toWhatsAppError(status, body) {
  const error = body?.error ?? {};
  const detail = error.error_data?.details;
  const message = [error.message ?? `HTTP ${status}`, detail].filter(Boolean).join(' — ');
  const retryable = status === 429 || status >= 500 || RETRYABLE_CODES.has(error.code);
  return new WhatsAppError(`WhatsApp ${status}${error.code ? ` (code ${error.code})` : ''}: ${message}`, { retryable });
}

/** POSTs to the branch number's `edge` (messages, media); returns the JSON answer. */
async function request(config, edge, body) {
  const url = `https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${encodeURIComponent(config.phoneNumberId)}/${edge}`;
  const json = !(body instanceof FormData);
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.accessToken}`, ...(json && { 'Content-Type': 'application/json' }) },
      body: json ? JSON.stringify(body) : body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new WhatsAppError(`Could not reach WhatsApp: ${error.message}`, { retryable: true });
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw toWhatsAppError(response.status, payload);
  return payload;
}

async function post(config, body) {
  const payload = await request(config, 'messages', body);
  const id = payload?.messages?.[0]?.id;
  if (!id) throw new WhatsAppError('WhatsApp accepted the request but returned no message id.', { retryable: false });
  return id;
}

/** Sends a free-text message (only allowed within 24 hours of the customer's last message). */
export function sendText(config, { mobile, text }) {
  return post(config, { messaging_product: 'whatsapp', to: mobile.replace(/^\+/, ''), type: 'text', text: { body: text } });
}

/**
 * Sends one template message with the branch's number.
 * @returns {Promise<string>} the WhatsApp message id
 */
export function sendTemplate(config, { mobile, params }) {
  return post(config, templateMessage({ mobile, templateName: config.templateName, language: config.language, params }));
}

/**
 * Sends the branch's reminder template that has the bill PDF (uploaded media) as its document header.
 * @returns {Promise<string>} the WhatsApp message id
 */
export function sendReminderBillTemplate(config, { mobile, mediaId, filename, params }) {
  return post(
    config,
    templateMessage({ mobile, templateName: config.reminderBillTemplateName, language: config.language, params, document: { id: mediaId, filename } }),
  );
}

/** Sends the branch's delivery-assigned template to the delivery person. */
export function sendDeliveryTemplate(config, { mobile, params }) {
  return post(config, templateMessage({ mobile, templateName: config.deliveryTemplateName, language: config.language, params }));
}

/**
 * Uploads a file to WhatsApp (kept by Meta for 30 days).
 * @returns {Promise<string>} the media id
 */
export async function uploadMedia(config, { buffer, filename, mimeType }) {
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([buffer], { type: mimeType }), filename);
  const payload = await request(config, 'media', form);
  if (!payload?.id) throw new WhatsAppError('WhatsApp accepted the upload but returned no media id.', { retryable: false });
  return payload.id;
}

/** Uploads a PDF to WhatsApp. @returns {Promise<string>} the media id */
export function uploadPdf(config, { buffer, filename }) {
  return uploadMedia(config, { buffer, filename, mimeType: 'application/pdf' });
}

/**
 * Sends uploaded media as a free-form message (only within 24 hours of the customer's last
 * message). `kind` is image, video, audio or document; audio takes no caption.
 * @returns {Promise<string>} the WhatsApp message id
 */
export function sendMedia(config, { mobile, kind, mediaId, caption, filename }) {
  const media = { id: mediaId };
  if (caption && kind !== 'audio') media.caption = caption;
  if (kind === 'document' && filename) media.filename = filename;
  return post(config, { messaging_product: 'whatsapp', to: mobile.replace(/^\+/, ''), type: kind, [kind]: media });
}

/** Sends the branch's start-chat template (to open a conversation outside the 24 hours). */
export function sendStartChatTemplate(config, { mobile, params }) {
  return post(config, templateMessage({ mobile, templateName: config.startChatTemplateName, language: config.language, params }));
}

/**
 * Downloads a file a customer sent: asks Meta for its address, then fetches it with the
 * branch's token. Files larger than `maxBytes` are not downloaded.
 * @returns {Promise<{ buffer?: Buffer, mimeType: string, size: number, tooLarge: boolean }>}
 */
export async function downloadMedia(config, waMediaId, { maxBytes }) {
  const auth = { Authorization: `Bearer ${config.accessToken}` };
  let info;
  try {
    const response = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION}/${encodeURIComponent(waMediaId)}`, {
      headers: auth,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    info = await response.json().catch(() => null);
    if (!response.ok) throw toWhatsAppError(response.status, info);
  } catch (error) {
    if (error instanceof WhatsAppError) throw error;
    throw new WhatsAppError(`Could not reach WhatsApp: ${error.message}`, { retryable: true });
  }
  const mimeType = String(info?.mime_type ?? 'application/octet-stream').split(';')[0].trim();
  const size = Number(info?.file_size ?? 0);
  if (size > maxBytes) return { mimeType, size, tooLarge: true };
  if (!info?.url) throw new WhatsAppError('WhatsApp gave no address for the file.', { retryable: false });

  let response;
  try {
    response = await fetch(info.url, { headers: auth, signal: AbortSignal.timeout(60_000) });
  } catch (error) {
    throw new WhatsAppError(`Could not download the file from WhatsApp: ${error.message}`, { retryable: true });
  }
  if (!response.ok) throw new WhatsAppError(`Downloading the file from WhatsApp failed (HTTP ${response.status}).`, { retryable: response.status >= 500 });
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > maxBytes) return { mimeType, size: buffer.length, tooLarge: true };
  return { buffer, mimeType, size: buffer.length, tooLarge: false };
}

/**
 * Sends the branch's bill template with the PDF (uploaded media) as its document header.
 * @returns {Promise<string>} the WhatsApp message id
 */
export function sendBillTemplate(config, { mobile, mediaId, filename, params }) {
  return post(
    config,
    templateMessage({ mobile, templateName: config.billTemplateName, language: config.language, params, document: { id: mediaId, filename } }),
  );
}
