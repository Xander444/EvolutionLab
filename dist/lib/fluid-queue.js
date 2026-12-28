// Each attempt owns one worker. Only that worker may complete its job.
export class FluidQueue {
  constructor(create, notify, limit = 2) {
    this.create = create;
    this.notify = notify;
    this.limit = limit;
    this.jobs = new Set();
    this.pending = new Set();
    this.running = new Map();
    this.serial = 0;
  }
  add(request) {
    const job = { ...structuredClone(request), id: ++this.serial, status: 'queued' };
    this.jobs.add(job);
    this.pending.add(job);
    this.notify(job);
    this.pump();
    return job;
  }
  pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (this.running.size < this.limit && this.pending.size) {
        const job = this.pending.values().next().value;
        this.pending.delete(job);
        try {
          const w = this.create(job);
          this.running.set(job, w);
          job.status = 'running';
          job.start = performance.now();
          job.prior = job.checkpoint?.state.evaluations || 0;
          w.onerror = (e) => {
            if (this.running.get(job) === w)
              this.finish(job, 'failed', { error: e.message || 'Worker failed' });
          };
          w.onmessageerror = () => w.onerror({ message: 'Cannot read worker output' });
          w.onmessage = ({ data }) => {
            if (this.running.get(job) !== w) return;
            if (data.error) this.finish(job, 'failed', { error: data.error });
            else if (data.checkpoint) this.finish(job, 'paused', { checkpoint: data.checkpoint });
            else if (data.progress) {
              job.progress = data.progress;
              this.notify(job);
            } else this.finish(job, 'done', { result: data.result });
          };
          w.postMessage(
            job.classic && job.action === 'search'
              ? job.setup
              : {
                  action: job.action,
                  setup: job.setup,
                  level: job.level,
                  count: job.count,
                  selected: job.selected,
                  resume: job.checkpoint,
                  slots: this.limit,
                },
          );
          this.notify(job);
        } catch (e) {
          this.finish(job, 'failed', { error: e.message });
        }
      }
    } finally {
      this.pumping = false;
    }
  }
  finish(job, status, extra = {}) {
    this.pending.delete(job);
    const w = this.running.get(job);
    this.running.delete(job);
    w?.terminate();
    Object.assign(job, { status, checkpoint: null }, extra);
    this.notify(job);
    this.pump();
  }
  stop(job) {
    if (this.pending.has(job) || this.running.has(job)) this.finish(job, 'stopped');
  }
  pause(job) {
    if (job.status !== 'running' || job.action !== 'search' || job.classic) return;
    job.status = 'pausing';
    this.running.get(job).postMessage({ action: 'pause' });
    this.notify(job);
  }
  resume(job) {
    if (job.status !== 'paused' || !this.jobs.has(job)) return;
    job.status = 'queued';
    this.pending.add(job);
    this.notify(job);
    this.pump();
  }
  remove(job) {
    if (this.pending.has(job) || this.running.has(job)) return;
    this.jobs.delete(job);
    job.status = 'removed';
    this.notify(job);
  }
}
