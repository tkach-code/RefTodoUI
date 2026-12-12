// @ts-check

export const PAGE_SIZE = 20;

export class TodoStore extends EventTarget {

  #client;

  #query = null;

  #status = 'idle';

  #page = null;

  #error = null;

  #backend = null;

  #sequence = 0;

  #inFlight = null;

  #pending = new Map();

  constructor(client) {
    super();
    this.#client = client;
    client.addEventListener('response', (event) => {
      const { backend } = (event).detail;
      if (backend === null || backend === this.#backend) return;
      this.#backend = backend;
      this.#changed();
    });
  }

  get query() { return this.#query; }
  get status() { return this.#status; }

  get page() { return this.#page; }
  get error() { return this.#error; }

  get backend() { return this.#backend; }

  get pending() { return this.#pending; }

  async load(query) {
    const sequence = ++this.#sequence;
    this.#inFlight?.abort();
    const controller = new AbortController();
    this.#inFlight = controller;

    if (!sameQuery(this.#query, query)) this.#page = null;
    this.#query = query;
    this.#status = 'loading';
    this.#error = null;
    this.#changed();

    try {
      const result = await this.#client.getView(query, { signal: controller.signal });
      if (sequence !== this.#sequence) return;
      this.#page = result.data;
      this.#status = 'ready';
    } catch (error) {
      if (sequence !== this.#sequence) return;
      this.#error = (error);
      this.#status = 'error';
    } finally {
      if (this.#inFlight === controller) this.#inFlight = null;
    }
    this.#changed();
  }

  refresh() {
    return this.#query === null ? Promise.resolve() : this.load(this.#query);
  }

  async toggleCompleted(id, isCompleted) {
    if (this.#pending.has(id)) return { outcome: 'ignored' };
    this.#pending.set(id, isCompleted);
    this.#changed();

    let result;
    try {
      const { data } = await this.#client.patchItem(id, { isCompleted });
      result = { outcome: 'saved', item: data };
      if (this.#page !== null) {
        this.#page = { ...this.#page, items: this.#page.items.map((item) => (item.id === id ? data : item)) };
      }
    } catch (error) {
      result = { outcome: 'failed', error: (error) };
    }
    this.#pending.delete(id);
    this.#changed();
    if (result.outcome === 'saved' || result.error.kind === 'notFound') await this.refresh();
    return result;
  }

  #changed() {
    this.dispatchEvent(new Event('change'));
  }
}

function sameQuery(a, b) {
  return a !== null && a.view === b.view && a.show === b.show && a.page === b.page
    && a.pageSize === b.pageSize && a.today === b.today;
}
