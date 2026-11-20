import { spawn } from 'node:child_process';

const MAX_BYTES = 32 * 1024 * 1024;

async function runProbe(url) {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok || !response.body) throw new Error('Video unavailable');
    const declaredSize = Number(response.headers.get('content-length'));
    if (declaredSize > MAX_BYTES) {
        await response.body.cancel();
        throw new Error('Video too large to probe');
    }

    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
        size += chunk.length;
        if (size > MAX_BYTES) throw new Error('Video too large to probe');
        chunks.push(chunk);
    }

    return new Promise((resolve, reject) => {
        const child = spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', '-i', 'pipe:0'], { stdio: ['pipe', 'pipe', 'ignore'] });
        let stdout = '';
        const timeout = setTimeout(() => child.kill(), 10000);
        child.stdout.on('data', chunk => { stdout += chunk; });
        child.stdin.on('error', () => {});
        child.on('error', reject);
        child.on('close', code => {
            clearTimeout(timeout);
            if (code === 0) resolve({ stdout });
            else reject(new Error('ffprobe failed'));
        });
        child.stdin.end(Buffer.concat(chunks));
    });
}

export async function probeVideoDimensions(url, probe = runProbe) {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== 'https:' || parsed.hostname !== 'fastdl.muscdn.app' || parsed.port || parsed.username || parsed.password) return;
        const { stdout } = await probe(parsed.href);
        const { width, height } = JSON.parse(stdout).streams[0];
        if (Number.isSafeInteger(width) && width > 0 && Number.isSafeInteger(height) && height > 0) return { width, height };
    } catch {
        return;
    }
}
