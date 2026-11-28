import { createStream } from '../../stream/manage.js';

const origin = 'https://snap-insta.to';
const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';
const timeoutMs = 8000;
const maxBodyLength = 1024 * 1024;
const photoExtensions = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic']);

const parseUrl = (value) => {
    try {
        const url = new URL(value.replaceAll('&amp;', '&'));
        if (url.protocol === 'https:' && !url.port && !url.username && !url.password) return url;
    } catch {}
};

const isInstagramCdn = (url) => url.hostname.endsWith('.cdninstagram.com') || url.hostname.endsWith('.fbcdn.net');

// snapcdn links carry the original instagram cdn url and file name in a jwt payload
const readToken = (url) => {
    try {
        return JSON.parse(Buffer.from(url.searchParams.get('token').split('.')[1], 'base64url').toString());
    } catch {}
};

const resolveLink = (href, host, path) => {
    const url = parseUrl(href ?? '');
    if (!url || url.hostname !== host || url.pathname !== path) return;

    const payload = readToken(url);
    const direct = parseUrl(payload?.url ?? '');
    return {
        url: direct && isInstagramCdn(direct) ? direct.href : url.href,
        extension: payload?.filename?.split('.').pop()?.toLowerCase(),
    };
};

const attr = (tag, name) => tag?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

// returns [{ type, url, thumb }], or undefined if any card can't be read reliably
const parseItems = (html) => {
    const items = [];
    for (const card of html.split('<div class="download-items">').slice(1)) {
        const anchors = card.match(/<a\s[^>]*>/g) ?? [];
        const anchor = (title) => anchors.find(a => attr(a, 'title') === title);

        const thumb = resolveLink(attr(card.match(/<img\s[^>]*>/)?.[0], 'src'), 'i.snapcdn.app', '/photo');
        const image = resolveLink(attr(anchor('Download Image'), 'href'), 'dl.snapcdn.app', '/get');
        const videoTag = anchor('Download Video');

        if (videoTag) {
            const video = resolveLink(attr(videoTag, 'href'), 'dl.snapcdn.app', '/get');
            if (video?.extension !== 'mp4') return;
            items.push({ type: 'video', url: video.url, thumb: thumb?.url ?? image?.url });
        } else if (photoExtensions.has(image?.extension)) {
            items.push({ type: 'photo', url: image.url, thumb: thumb?.url ?? image.url });
        } else {
            return;
        }
    }
    return items;
};

const toResult = (items, id, alwaysProxy) => {
    if (items.length === 1) {
        const [{ type, url, thumb }] = items;
        if (type === 'video') {
            return { urls: url, filename: `instagram_${id}.mp4`, audioFilename: `instagram_${id}_audio`, thumbnail: thumb };
        }
        return { urls: url, isPhoto: true, filename: `instagram_${id}.jpg` };
    }

    return {
        picker: items.map(({ type, url, thumb }, i) => {
            const proxy = (target, ext) => createStream({
                service: 'instagram',
                type: 'proxy',
                url: target,
                filename: `instagram_${id}_${i + 1}.${ext}`,
            });
            return {
                type,
                url: alwaysProxy ? proxy(url, type === 'video' ? 'mp4' : 'jpg') : url,
                thumb: thumb && proxy(thumb, 'jpg'),
            };
        }),
    };
};

export async function getInstagramSnapinsta(id, { alwaysProxy, dispatcher, fetcher = fetch } = {}) {
    if (!/^[\w-]{5,48}$/.test(id)) return;

    try {
        const signal = AbortSignal.timeout(timeoutMs);
        const request = async (path, init = {}) => {
            const res = await fetcher(origin + path, {
                ...init,
                headers: { 'user-agent': userAgent, referer: `${origin}/en`, ...init.headers },
                redirect: 'error',
                signal,
                dispatcher,
            });
            if (!res.ok || Number(res.headers.get('content-length')) > maxBodyLength) return;

            const body = await res.text();
            if (body.length <= maxBodyLength) return body;
        };

        // the public page hands out the form token the site itself sends with every search
        const page = await request('/en');
        const exp = page?.match(/\bk_exp="(\d+)"/)?.[1];
        const token = page?.match(/\bk_token="([a-f0-9]{64})"/)?.[1];
        if (!exp || !token) return;

        const search = await request('/api/ajaxSearch', {
            method: 'POST',
            headers: {
                origin,
                accept: 'application/json',
                'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
                'x-requested-with': 'XMLHttpRequest',
            },
            body: new URLSearchParams({
                k_exp: exp,
                k_token: token,
                q: `https://www.instagram.com/p/${id}/`,
                t: 'media',
                lang: 'en',
                v: 'v2',
            }).toString(),
        });

        const data = JSON.parse(search ?? 'null');
        if (data?.status !== 'ok' || typeof data.data !== 'string') return;

        const items = parseItems(data.data);
        if (items?.length) return toResult(items, id, alwaysProxy);
    } catch {}
}
