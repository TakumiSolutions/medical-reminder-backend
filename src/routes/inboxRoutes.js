import express, { Router } from 'express';
import { z } from 'zod';
import { PERMISSIONS } from '../config/permissions.js';
import { authenticate, requirePermission } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { MAX_BYTES, parseRange, readMediaBytes } from '../services/inboxMedia.js';
import * as inboxService from '../services/inboxService.js';

const byId = validate({ params: z.object({ id: z.string().regex(/^\d+$/, 'Invalid conversation id.') }) });

const listQuerySchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(100).optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

const messagesQuerySchema = z.object({
  beforeId: z.string().regex(/^\d+$/).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

const replySchema = z.object({
  text: z.string({ error: 'Type a message.' }).trim().min(1, 'Type a message.').max(4096, 'At most 4096 characters.'),
});

// A file to send: the bytes are the body (application/octet-stream); what it is goes in the query.
const attachmentQuerySchema = z.object({
  filename: z.string().trim().min(1).max(255).default('file'),
  type: z.string().trim().max(100).default('application/octet-stream'),
  caption: z.string().trim().max(1024, 'A caption can be at most 1024 characters.').optional(),
  voice: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

// Shown in the page (others are downloaded, so a sent HTML or SVG file can never run here).
const INLINE_TYPES = /^(image\/(jpeg|png|webp|gif)|audio\/[\w.+-]+|video\/[\w.+-]+|application\/pdf)$/;

const contentDisposition = (type, filename) => {
  const name = filename || 'file';
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_');
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

export const inboxRoutes = Router();

inboxRoutes.use(authenticate, requirePermission(PERMISSIONS.WHATSAPP_INBOX_READ));

inboxRoutes.get('/conversations', validate({ query: listQuerySchema }), async (req, res) => {
  res.json(await inboxService.listConversations(req.auth, req.validatedQuery));
});

inboxRoutes.get('/conversations/:id/messages', byId, validate({ query: messagesQuerySchema }), async (req, res) => {
  res.json(await inboxService.getMessages(req.auth, req.params.id, req.validatedQuery));
});

inboxRoutes.post('/conversations/:id/read', byId, async (req, res) => {
  await inboxService.markRead(req.auth, req.params.id);
  res.status(204).end();
});

inboxRoutes.post(
  '/conversations/:id/messages',
  byId,
  requirePermission(PERMISSIONS.WHATSAPP_INBOX_REPLY),
  validate({ body: replySchema }),
  async (req, res) => {
    await inboxService.reply(req.auth, req.params.id, req.body);
    res.status(201).json({ ok: true });
  },
);

inboxRoutes.post(
  '/conversations/:id/attachments',
  byId,
  requirePermission(PERMISSIONS.WHATSAPP_INBOX_REPLY),
  validate({ query: attachmentQuerySchema }),
  express.raw({ type: 'application/octet-stream', limit: MAX_BYTES }),
  async (req, res) => {
    const { filename, type, caption, voice } = req.validatedQuery;
    const buffer = Buffer.isBuffer(req.body) ? req.body : null;
    await inboxService.sendAttachment(req.auth, req.params.id, { buffer, mimeType: type, filename, caption, voice });
    res.status(201).json({ ok: true });
  },
);

inboxRoutes.post('/conversations/:id/start-chat', byId, requirePermission(PERMISSIONS.WHATSAPP_INBOX_REPLY), async (req, res) => {
  await inboxService.startChat(req.auth, req.params.id);
  res.status(201).json({ ok: true });
});

inboxRoutes.get(
  '/media/:id',
  validate({ params: z.object({ id: z.string().regex(/^\d+$/, 'Invalid file id.') }) }),
  async (req, res) => {
    const media = await inboxService.getMedia(req.auth, req.params.id);
    if (media.state === 'downloading' || media.state === 'pending') {
      res.set('Retry-After', '5');
      return res.status(503).json({ error: { code: 'FILE_NOT_READY', message: 'The file is still being fetched from WhatsApp. Try again shortly.' } });
    }
    if (media.state !== 'ready') {
      const message = media.state === 'too_large' ? 'The file is larger than 16 MB, so it was not kept.' : 'The file could not be fetched from WhatsApp.';
      return res.status(410).json({ error: { code: 'FILE_NOT_AVAILABLE', message } });
    }

    const inline = INLINE_TYPES.test(media.mimeType);
    res.set({
      'Content-Type': media.mimeType,
      'Content-Disposition': contentDisposition(inline ? 'inline' : 'attachment', media.filename),
      'Accept-Ranges': 'bytes',
      // A stored file never changes.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'same-site',
    });
    // No scripts in anything opened from here (Chrome's PDF viewer does not work in a sandbox).
    if (media.mimeType !== 'application/pdf') res.set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'");

    const range = parseRange(req.get('range'), media.size);
    if (range === 'invalid') {
      res.set('Content-Range', `bytes */${media.size}`);
      return res.status(416).end();
    }
    const { start, end } = range ?? { start: 0, end: media.size - 1 };
    if (range) res.status(206).set('Content-Range', `bytes ${start}-${end}/${media.size}`);
    if (media.size === 0) return res.end();
    const bytes = await readMediaBytes(media.id, start, end);
    res.set('Content-Length', String(bytes.length));
    res.end(bytes);
  },
);
