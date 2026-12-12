import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { describe, it } from 'node:test';
import ffmpegPath from 'ffmpeg-static';
import { convertVoiceNote, outgoingKind, parseRange, safeFilename } from '../src/services/inboxMedia.js';
import { sendMedia } from '../src/services/whatsappClient.js';

describe('inbox files', () => {
  it('sends each file as the WhatsApp type that accepts it', () => {
    assert.equal(outgoingKind('image/jpeg', 1000), 'image');
    assert.equal(outgoingKind('image/png', 6 * 1024 * 1024), 'document'); // over WhatsApp's 5 MB for photos
    assert.equal(outgoingKind('image/heic', 1000), 'document');
    assert.equal(outgoingKind('video/mp4', 1000), 'video');
    assert.equal(outgoingKind('video/quicktime', 1000), 'document');
    assert.equal(outgoingKind('audio/mpeg', 1000), 'audio');
    assert.equal(outgoingKind('audio/ogg', 1000), 'audio');
    assert.equal(outgoingKind('application/pdf', 1000), 'document');
  });

  it('reads one byte range', () => {
    assert.equal(parseRange(undefined, 100), null);
    assert.deepEqual(parseRange('bytes=0-9', 100), { start: 0, end: 9 });
    assert.deepEqual(parseRange('bytes=90-', 100), { start: 90, end: 99 });
    assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 });
    assert.deepEqual(parseRange('bytes=50-500', 100), { start: 50, end: 99 });
    assert.equal(parseRange('bytes=100-', 100), 'invalid');
    assert.equal(parseRange('bytes=0-1,5-9', 100), 'invalid');
    assert.equal(parseRange('items=0-1', 100), 'invalid');
  });

  it('cleans file names', () => {
    assert.equal(safeFilename('../../etc/passwd'), '.._.._etc_passwd');
    assert.equal(safeFilename('bill "1".pdf'), 'bill _1_.pdf');
    assert.equal(safeFilename('  '), 'file');
    assert.equal(safeFilename('દવા.pdf'), 'દવા.pdf');
  });

  it('builds the media message WhatsApp expects', async (t) => {
    const sent = [];
    t.mock.method(globalThis, 'fetch', async (url, init) => {
      sent.push(JSON.parse(init.body));
      return Response.json({ messages: [{ id: 'wamid.1' }] });
    });
    const config = { phoneNumberId: '1', accessToken: 't' };
    await sendMedia(config, { mobile: '+919999999999', kind: 'document', mediaId: 'm1', caption: 'Your bill', filename: 'Bill.pdf' });
    await sendMedia(config, { mobile: '+919999999999', kind: 'audio', mediaId: 'm2', caption: 'ignored' });
    assert.deepEqual(sent[0], {
      messaging_product: 'whatsapp',
      to: '919999999999',
      type: 'document',
      document: { id: 'm1', caption: 'Your bill', filename: 'Bill.pdf' },
    });
    assert.deepEqual(sent[1].audio, { id: 'm2' });
  });

  it('converts a recording to Ogg/Opus', async () => {
    const wav = execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-f', 'wav', 'pipe:1']);
    const ogg = await convertVoiceNote(wav);
    assert.equal(ogg.subarray(0, 4).toString('latin1'), 'OggS');
    assert.ok(ogg.includes(Buffer.from('OpusHead')));
  });
});
