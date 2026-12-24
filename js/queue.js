// Slow answers that fill in one at a time, so that a chart can start without them.

export class Queue {
  /** onEach is called as each answer arrives. */
  constructor(onEach) {
    this.onEach = onEach;
    this.answers = new Map();
    this.waiting = new Map();
  }

  get(key) { return this.answers.get(key); }

  /** Ask for an answer, unless it's here or on its way. `find` gives a promise. */
  want(key, find) {
    if (this.answers.has(key) || this.waiting.has(key)) return;
    this.waiting.set(key, find);
    if (!this.busy) this.run();
  }

  async run() {
    this.busy = true;
    for (let next; (next = this.waiting.entries().next().value);) {
      const [key, find] = next;
      try { this.answers.set(key, await find()); this.onEach(); } catch (e) { console.error(e); }
      this.waiting.delete(key);
    }
    this.busy = false;
  }
}
