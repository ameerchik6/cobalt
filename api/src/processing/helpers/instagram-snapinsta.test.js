import { test } from 'node:test';
import { strict as assert } from 'node:assert';

// stream links are built from the configured API URL
process.env.API_URL = 'http://localhost:9000/';
const { getInstagramSnapinsta } = await import('./instagram-snapinsta.js');

const token = (url, filename) => 'h.' + Buffer.from(JSON.stringify({ url, filename })).toString('base64url') + '.s';
const cdn = (name) => `https://scontent.cdninstagram.com/v/${name}?oh=1&oe=2`;
const get = (url, filename, host = 'dl.snapcdn.app') => `https://${host}/get?token=${token(url, filename)}`;
const thumbSrc = `https://i.snapcdn.app/photo?token=${token(cdn('thumb.jpg'), 'thumb.jpg')}`;

const videoCard = (href = get(cdn('video.mp4'), 'clip.mp4')) => '<div class="download-items">'
    + `<div class="download-items__thumb"><img src="${thumbSrc}" alt="Snapins"></div>`
    + `<div class="download-items__btn dl-thumb"><a class="abutton" rel="nofollow" title="Download Image" href="${get(cdn('cover.jpg'), 'cover.jpg')}"><span>Download</span></a></div>`
    + `<div class="download-items__btn"><a class="abutton" rel="nofollow" title="Download Video" href="${href}"><span>Download</span></a>`
    + '<a class="btn-secondary" title="Download other video" href="https://ads.example/x">Other</a></div></div>';

const photoCard = (href = get(cdn('photo.jpg'), 'photo.jpg')) => '<div class="download-items">'
    + `<div class="download-items__thumb"><img src="${thumbSrc}" alt="Snapins"></div>`
    + `<div class="photo-option"></div><div class="download-items__btn"><a class="abutton" rel="nofollow" title="Download Image" href="${href}"><span>Download</span></a></div></div>`;

const page = `<script>var k_exp="1795669666",k_token="${'a'.repeat(64)}",k_page="home"</script>`;

const site = (data, { status = 'ok', pageHtml = page, ok = true } = {}) => {
    const calls = [];
    const fetcher = async (url, init) => {
        calls.push({ url, init });
        const body = url.endsWith('/en') ? pageHtml : JSON.stringify({ status, data });
        return { ok, headers: new Headers(), text: async () => body };
    };
    return { fetcher, calls };
};

test('returns a single video with the direct instagram cdn url', async () => {
    const { fetcher, calls } = site(videoCard());
    const result = await getInstagramSnapinsta('DgMtPI4RDd4', { fetcher });

    assert.equal(result?.urls, cdn('video.mp4'));
    assert.equal(result.filename, 'instagram_DgMtPI4RDd4.mp4');
    assert.equal(result.audioFilename, 'instagram_DgMtPI4RDd4_audio');
    assert.equal(result.thumbnail, cdn('thumb.jpg'));

    const body = new URLSearchParams(calls[1].init.body);
    assert.equal(calls[1].url, 'https://snap-insta.to/api/ajaxSearch');
    assert.equal(body.get('k_token'), 'a'.repeat(64));
    assert.equal(body.get('k_exp'), '1795669666');
    assert.equal(body.get('q'), 'https://www.instagram.com/p/DgMtPI4RDd4/');
});

test('returns a single photo', async () => {
    const result = await getInstagramSnapinsta('BsOGulcndj-', site(photoCard()));

    assert.equal(result?.urls, cdn('photo.jpg'));
    assert.equal(result.isPhoto, true);
    assert.equal(result.filename, 'instagram_BsOGulcndj-.jpg');
});

test('returns a picker for several items', async () => {
    const result = await getInstagramSnapinsta('abcde12345', site(photoCard() + videoCard()));

    assert.deepEqual(result?.picker.map(p => p.type), ['photo', 'video']);
    assert.deepEqual(result.picker.map(p => p.url), [cdn('photo.jpg'), cdn('video.mp4')]);
    assert.ok(result.picker.every(p => p.thumb.startsWith('http://localhost:9000/tunnel')));
});

test('uses the snapcdn link when the embedded url is not an instagram cdn', async () => {
    const href = get('https://evil.test/video.mp4', 'clip.mp4');
    const result = await getInstagramSnapinsta('abcde12345', site(videoCard(href)));

    assert.equal(result?.urls, href);
});

test('rejects untrusted download hosts', async () => {
    const href = get(cdn('video.mp4'), 'clip.mp4', 'dl.snapcdn.app.evil.test');
    assert.equal(await getInstagramSnapinsta('abcde12345', site(videoCard(href))), undefined);
});

test('does not treat a video card with a bad video link as a photo', async () => {
    const href = get(cdn('video.mp4'), 'clip.mp4', 'evil.test');
    assert.equal(await getInstagramSnapinsta('abcde12345', site(videoCard(href))), undefined);
});

test('rejects a video link whose file is not an mp4', async () => {
    const href = get(cdn('video.jpg'), 'clip.jpg');
    assert.equal(await getInstagramSnapinsta('abcde12345', site(videoCard(href))), undefined);
});

test('falls back when the provider reports an error', async () => {
    assert.equal(await getInstagramSnapinsta('abcde12345', site(videoCard(), { status: 'error' })), undefined);
});

test('falls back on a non-ok http response', async () => {
    assert.equal(await getInstagramSnapinsta('abcde12345', site(videoCard(), { ok: false })), undefined);
});

test('falls back when the request throws', async () => {
    const fetcher = async () => { throw new Error('unavailable'); };
    assert.equal(await getInstagramSnapinsta('abcde12345', { fetcher }), undefined);
});

test('does not search when the page has no form token', async () => {
    const { fetcher, calls } = site(videoCard(), { pageHtml: '<html></html>' });

    assert.equal(await getInstagramSnapinsta('abcde12345', { fetcher }), undefined);
    assert.equal(calls.length, 1);
});

test('rejects malformed ids without any request', async () => {
    const fetcher = async () => { throw new Error('must not be called'); };
    assert.equal(await getInstagramSnapinsta('../x', { fetcher }), undefined);
});
