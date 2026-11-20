import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { probeVideoDimensions } from './video-dimensions.js';

test('returns dimensions reported for the selected video', async () => {
    const result = await probeVideoDimensions('https://fastdl.muscdn.app/v3?id=test', async () => ({ stdout: '{"streams":[{"width":1440,"height":1800}]}' }));
    assert.deepEqual(result, { width: 1440, height: 1800 });
});

test('omits dimensions when the video cannot be probed', async () => {
    const result = await probeVideoDimensions('https://fastdl.muscdn.app/v3?id=test', async () => { throw new Error('unavailable'); });
    assert.equal(result, undefined);
});

test('rejects an untrusted video URL before probing', async () => {
    let called = false;
    const result = await probeVideoDimensions('https://evil.example/video', async () => { called = true; });
    assert.equal(result, undefined);
    assert.equal(called, false);
});
