import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { getTikTokHD } from './tiktok-hd.js';

test('returns an approved HD video from the external provider', async () => {
    const result = await getTikTokHD('123', async () => ({ status: 'success', result: { type: 'video', videoHD: 'https://fastdl.muscdn.app/v3?id=test' } }));
    assert.equal(result?.urls, 'https://fastdl.muscdn.app/v3?id=test');
});

test('rejects untrusted media URLs', async () => {
    const result = await getTikTokHD('123', async () => ({ status: 'success', result: { type: 'video', videoHD: 'https://fastdl.muscdn.app.evil.test/v3' } }));
    assert.equal(result, undefined);
});

test('falls back when the external provider fails', async () => {
    const result = await getTikTokHD('123', async () => { throw new Error('unavailable'); });
    assert.equal(result, undefined);
});
