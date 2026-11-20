import TikTok from '@tobyg74/tiktok-api-dl';
import { probeVideoDimensions } from './video-dimensions.js';

export async function getTikTokHD(id, downloader = TikTok.Downloader) {
    try {
        if (!/^\d{1,24}$/.test(id)) return;
        const result = await Promise.race([
            downloader(`https://www.tiktok.com/@i/video/${id}`, { version: 'v3' }),
            new Promise(resolve => setTimeout(resolve, 8000)),
        ]);
        if (result?.status !== 'success' || result.result?.type !== 'video') return;
        const url = new URL(result.result.videoHD);
        if (url.protocol !== 'https:' || url.hostname !== 'fastdl.muscdn.app' || url.port || url.username || url.password) return;
        const dimensions = downloader === TikTok.Downloader ? await probeVideoDimensions(url.href) : undefined;
        return { urls: url.href, filename: `tiktok_${id}.mp4`, isTikTokHD: true, skipDimensionEnrichment: true, ...dimensions };
    } catch {
        return;
    }
}
