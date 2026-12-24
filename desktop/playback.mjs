import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import ffmpeg from 'ffmpeg-static';

// Derived playback files can be regenerated from the original in a restored book.
export class Playback {
  constructor(root) {
    this.root = path.join(root, 'playback');
    this.jobs = new Map();
    this.child = null;
    this.closed = false;
  }
  file(photo) {
    return path.join(this.root, photo.id + '-' + photo.sha + '.mp4');
  }
  async status(photo) {
    const job = this.jobs.get(photo.id);
    if (job?.status === 'running') return { ...job };
    if (await fs.stat(this.file(photo)).then(s => s.size > 0).catch(() => false)) return { status: 'complete' };
    return job && job.status !== 'complete' ? { ...job } : { status: 'idle' };
  }
  async start(photo, source) {
    if (this.closed) throw new Error('程式正在關閉，請重新開啟後再試。');
    const current = await this.status(photo);
    if (['running', 'complete'].includes(current.status)) return current;
    if ([...this.jobs.values()].some(job => job.status === 'running')) throw new Error('另一支影片正在製作中，請稍候或先取消。');
    const job = { status: 'running', seconds: 0 };
    this.jobs.set(photo.id, job);
    // Retain the task so tests and shutdown can wait for cleanup after cancellation.
    this.task = this.convert(photo, source, job);
    return { ...job };
  }
  async convert(photo, source, job) {
    const target = this.file(photo);
    const partial = target + '.' + randomUUID() + '.partial';
    let timer;
    try {
      await fs.mkdir(this.root, { recursive: true });
      if (job.cancelled || this.closed) throw new Error('已取消製作。');
      await new Promise((resolve, reject) => {
        const child = spawn(ffmpeg.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep), [
          '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-progress', 'pipe:1',
          '-i', source, '-map', '0:v:0', '-map', '0:a:0?',
          '-vf', "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          '-c:v', 'libx264', '-preset', 'fast', '-crf', '22', '-pix_fmt', 'yuv420p', '-threads', '2',
          '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-f', 'mp4', partial
        ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        this.child = child;
        let progress = '', details = '';
        child.stdout.on('data', chunk => {
          progress += chunk.toString();
          const lines = progress.split('\n'); progress = lines.pop();
          for (const line of lines) if (line.startsWith('out_time_us=')) {
            const seconds = Number(line.slice(12)) / 1000000;
            if (Number.isFinite(seconds)) job.seconds = Math.max(job.seconds, Math.floor(seconds));
          }
        });
        child.stderr.on('data', chunk => { details = (details + chunk.toString()).slice(-4000); });
        child.once('error', reject);
        child.once('close', code => code === 0 ? resolve() : reject(new Error(details || '轉換工具未完成。')));
        timer = setTimeout(() => { job.cancelled = true; child.kill(); }, 2 * 60 * 60 * 1000);
      });
      if (job.cancelled || this.closed) throw new Error('已取消製作。');
      if ((await fs.stat(partial)).size < 100) throw new Error('產生的播放副本不完整。');
      await fs.rename(partial, target);
      job.status = 'complete';
    } catch {
      job.status = job.cancelled || this.closed ? 'cancelled' : 'failed';
      job.error = job.status === 'cancelled' ? '已取消，可重新製作。' : '製作失敗，請確認影片可讀取、磁碟空間足夠，再重試。';
    } finally {
      clearTimeout(timer);
      this.child = null;
      await fs.rm(partial, { force: true }).catch(() => {});
    }
  }
  cancel(photoId) {
    const job = this.jobs.get(photoId);
    if (job?.status === 'running') { job.cancelled = true; this.child?.kill(); }
    return { ok: true };
  }
  close() {
    this.closed = true;
    this.child?.kill();
  }
}
