// Work done on another thread, by away-worker.js, so that the page never freezes.

let worker, count = 0;
const waiting = new Map();

function start() {
  const w = new Worker(new URL("./away-worker.js", import.meta.url), { type: "module" });
  w.onmessage = ({ data: { id, made, error } }) => {
    const job = waiting.get(id);
    waiting.delete(id);
    if (error === undefined) job.done(made); else job.failed(new Error(error));
  };
  w.onerror = () => {  // it never started
    for (const job of waiting.values()) job.failed(new Error("No worker"));
    waiting.clear();
  };
  return w;
}

let last = Promise.resolve();

/**
 * Have the worker do a job: { encode: sound, options } or { make: name of a sound }.
 * If the browser won't allow a worker, or it fails, `here` does the job instead.
 * Jobs go one at a time. One that's no longer wanted by its turn is dropped, and gives undefined.
 */
export function away(job, here, wanted = () => true) {
  const mine = last.then(() => (wanted() ? send(job, here) : undefined));
  last = mine.catch(() => {});
  return mine;
}

async function send(job, here) {
  try {
    worker ??= start();
    return await new Promise((done, failed) => {
      waiting.set(++count, { done, failed });
      worker.postMessage({ id: count, ...job });
    });
  } catch {
    return here();
  }
}
