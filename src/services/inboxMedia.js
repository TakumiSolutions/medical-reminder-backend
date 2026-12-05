// Files in the WhatsApp inbox (photos, videos, audio, documents), kept in the database in
// chunks. Customers' files are fetched from Meta after the webhook; staff's files are stored
// when sent. Voice notes recorded in the browser are converted to Ogg/Opus for WhatsApp.
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import { whatsappConfigFor } from '../config/whatsapp.js';
import { db } from '../db/knex.js';
import * as accessRepository from '../repositories/accessRepository.js';
import { downloadMedia } from './whatsappClient.js';

export const CHUNK_BYTES = 1024 * 1024;
// WhatsApp's limit for video and audio; documents are capped here too, to keep the database small.
export const MAX_BYTES = 16 * 1024 * 1024;
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
// A download that has not finished in this time (server restarted) may be started again.
const STALE_DOWNLOAD_MS = 2 * 60 * 1000;

const run = promisify(execFile);

// What WhatsApp accepts per message type; anything else is sent as a document.
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/3gpp']);
const AUDIO_TYPES = new Set(['audio/aac', 'audio/amr', 'audio/mpeg', 'audio/mp4', 'audio/ogg']);

/** The WhatsApp message type for a file staff send: image, video, audio or document. */
export function outgoingKind(mimeType, size) {
  if (IMAGE_TYPES.has(mimeType) && size <= IMAGE_MAX_BYTES) return 'image';
  if (VIDEO_TYPES.has(mimeType)) return 'video';
  if (AUDIO_TYPES.has(mimeType)) return 'audio';
  return 'document';
}

/** A file name safe to store and to send in headers. */
export function safeFilename(name, fallback = 'file') {
  const cleaned = String(name ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
    .trim()
    .slice(0, 200);
  return cleaned || fallback;
}

/**
 * Converts a voice note recorded in the browser (WebM, MP4 or Ogg) to mono Ogg/Opus, which
 * WhatsApp plays as audio. Uses a temporary file: MP4 recordings cannot be read from a pipe.
 */
export async function convertVoiceNote(buffer) {
  const dir = await mkdtemp(join(tmpdir(), 'voice-'));
  try {
    const input = join(dir, 'in');
    const output = join(dir, 'out.ogg');
    await writeFile(input, buffer);
    await run(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', input, '-vn', '-ac', '1', '-c:a', 'libopus', '-b:a', '32k', output], {
      timeout: 60_000,
    });
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function insertChunks(conn, mediaId, buffer) {
  for (let seq = 0, offset = 0; offset < buffer.length; seq += 1, offset += CHUNK_BYTES) {
    await conn('whatsapp_media_chunks').insert({ media_id: mediaId, seq, data: buffer.subarray(offset, offset + CHUNK_BYTES) });
  }
}

/** Stores a file that is already at hand (one staff sent). Returns its id. */
export async function storeMedia(conn, { branchId, mimeType, filename, buffer, waMediaId = null }) {
  const [id] = await conn('whatsapp_media').insert({
    branch_id: branchId,
    wa_media_id: waMediaId,
    mime_type: mimeType,
    filename,
    size_bytes: buffer.length,
    state: 'ready',
  });
  await insertChunks(conn, id, buffer);
  return String(id);
}

/** Records a customer's file to fetch from Meta later. Returns its id. */
export async function createPendingMedia(conn, { branchId, waMediaId, mimeType, filename = null }) {
  const [id] = await conn('whatsapp_media').insert({
    branch_id: branchId,
    wa_media_id: waMediaId,
    mime_type: String(mimeType ?? 'application/octet-stream').split(';')[0].trim().slice(0, 100),
    filename,
    state: 'pending',
  });
  return String(id);
}

export async function findMedia(id) {
  const row = await db('whatsapp_media').where({ id }).first();
  if (!row) return null;
  return {
    id: String(row.id),
    branchId: row.branch_id,
    waMediaId: row.wa_media_id,
    mimeType: row.mime_type,
    filename: row.filename,
    size: row.size_bytes == null ? null : Number(row.size_bytes),
    state: row.state,
    error: row.error,
    updatedAt: row.updated_at,
  };
}

/** Bytes `start`..`end` (inclusive) of a stored file. */
export async function readMediaBytes(id, start, end) {
  const rows = await db('whatsapp_media_chunks')
    .where({ media_id: id })
    .whereBetween('seq', [Math.floor(start / CHUNK_BYTES), Math.floor(end / CHUNK_BYTES)])
    .orderBy('seq')
    .select('seq', 'data');
  const first = rows[0]?.seq ?? 0;
  const joined = Buffer.concat(rows.map((r) => r.data));
  const offset = start - first * CHUNK_BYTES;
  return joined.subarray(offset, offset + (end - start + 1));
}

/**
 * One byte range from a Range header ("bytes=0-1023", "bytes=500-", "bytes=-500"), as
 * { start, end } inclusive; null when absent, 'invalid' when it cannot be served.
 */
export function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid';
  let start;
  let end;
  if (match[1] === '') {
    start = Math.max(0, size - Number(match[2]));
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  }
  return start > end || start >= size ? 'invalid' : { start, end };
}

/**
 * Fetches a customer's file from Meta and stores it, unless another request is already doing
 * so. Returns the media afterwards (state ready, too_large or failed; or still downloading).
 */
export async function fetchIncomingMedia(id) {
  const staleBefore = new Date(Date.now() - STALE_DOWNLOAD_MS);
  const claimed = await db('whatsapp_media')
    .where({ id })
    .where((q) => q.where('state', 'pending').orWhere((s) => s.where('state', 'downloading').where('updated_at', '<', staleBefore)))
    .update({ state: 'downloading', updated_at: new Date() });
  if (!claimed) return findMedia(id);

  const media = await findMedia(id);
  const branch = (await accessRepository.listActiveBranches()).find((b) => b.id === media.branchId);
  const config = branch && whatsappConfigFor(branch.code);
  try {
    if (!config) throw new Error('WhatsApp is not set up for this branch.');
    const file = await downloadMedia(config, media.waMediaId, { maxBytes: MAX_BYTES });
    if (file.tooLarge) {
      await db('whatsapp_media').where({ id }).update({ state: 'too_large', size_bytes: file.size || null, updated_at: new Date() });
    } else {
      await db.transaction(async (trx) => {
        await trx('whatsapp_media_chunks').where({ media_id: id }).delete();
        await insertChunks(trx, id, file.buffer);
        await trx('whatsapp_media')
          .where({ id })
          .update({ state: 'ready', mime_type: media.mimeType || file.mimeType, size_bytes: file.size, error: null, updated_at: new Date() });
      });
    }
  } catch (error) {
    // Temporary problems leave it pending, to be tried again when someone opens it.
    const state = error.retryable ? 'pending' : 'failed';
    await db('whatsapp_media').where({ id }).update({ state, error: String(error.message).slice(0, 255), updated_at: new Date() });
    console.warn(`WhatsApp file ${id} could not be fetched: ${error.message}`);
  }
  return findMedia(id);
}
