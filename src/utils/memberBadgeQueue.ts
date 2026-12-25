interface BadgeJob {
  username: string;
  uid?: number;
  subscribers: number;
}

/** Share only pending requests. A later visit always refreshes even a cached rank. */
export function createMemberBadgeQueue(
  fetchBadge: (username: string, uid?: number) => Promise<unknown>,
) {
  const pending = new Map<string, BadgeJob>();
  const waiting = new Map<string, BadgeJob>();
  let running = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resumeAt = 0;

  function schedule() {
    if (timer || !waiting.size || running >= 2) return;
    timer = setTimeout(
      () => {
        timer = undefined;
        if (Date.now() < resumeAt) return schedule();
        const next = waiting.entries().next();
        if (next.done) return;
        const [key, job] = next.value;
        waiting.delete(key);
        running += 1;
        void fetchBadge(job.username, job.uid)
          .catch((error) => {
            // Keep the previous badge on failure. Pause all lookups on rate limits/challenges.
            if (error?.code === 'RATE_LIMITED' || error?.code === 'CHALLENGE_REQUIRED') {
              resumeAt = Date.now() + 60_000;
            }
          })
          .finally(() => {
            running -= 1;
            pending.delete(key);
            schedule();
          });
        schedule();
      },
      Math.max(200, resumeAt - Date.now()),
    );
  }

  return (username: string, uid?: number) => {
    const key = username.trim().toLowerCase();
    if (!key) return () => {};
    let job = pending.get(key);
    if (!job) {
      job = { username: username.trim(), uid, subscribers: 0 };
      pending.set(key, job);
      waiting.set(key, job);
    } else if (uid && !job.uid) {
      job.uid = uid;
    }
    job.subscribers += 1;
    schedule();
    return () => {
      job.subscribers -= 1;
      if (job.subscribers === 0 && waiting.get(key) === job) {
        waiting.delete(key);
        pending.delete(key);
        if (!waiting.size) {
          clearTimeout(timer);
          timer = undefined;
        }
      }
    };
  };
}
