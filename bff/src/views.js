export const VIEWS = ['all', 'today', 'upcoming', 'completed'];
export const SHOWS = ['all', 'todo', 'finished'];

const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };

export function parseViewQuery(query) {
  const errors = {};
  const fail = (key, message) => { errors[key] = [message]; };

  const view = oneOf(query.view, VIEWS, 'all');
  if (view === undefined) fail('view', `must be one of: ${VIEWS.join(', ')}`);

  const show = oneOf(query.show, SHOWS, 'all');
  if (show === undefined) fail('show', `must be one of: ${SHOWS.join(', ')}`);

  let today;
  if (query.today === undefined) fail('today', 'is required');
  else if (!isValidDate(query.today)) fail('today', 'must be a valid date in YYYY-MM-DD format');
  else today = query.today;

  const page = positiveInt(query.page, 1);
  if (page === undefined || page < 1) fail('page', 'must be an integer greater than or equal to 1');

  const pageSize = positiveInt(query.pageSize, DEFAULT_PAGE_SIZE);
  if (pageSize === undefined || pageSize < 1 || pageSize > MAX_PAGE_SIZE) {
    fail('pageSize', `must be an integer between 1 and ${MAX_PAGE_SIZE}`);
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors: sortKeys(errors) };
  return { ok: true, value: { view, show, today, page, pageSize } };
}

export function filterView(items, view, today) {
  switch (view) {
    case 'all': return items;
    case 'today': return items.filter((i) => !i.isCompleted && i.dueDate === today);
    case 'upcoming': return items.filter((i) => !i.isCompleted && i.dueDate !== null && i.dueDate > today);
    case 'completed': return items.filter((i) => i.isCompleted);
    default: throw new Error(`Unknown view: ${view}`);
  }
}

export function applyShow(items, show) {
  switch (show) {
    case 'all': return items;
    case 'todo': return items.filter((i) => !i.isCompleted);
    case 'finished': return items.filter((i) => i.isCompleted);
    default: throw new Error(`Unknown show: ${show}`);
  }
}

export function countView(items) {
  return { total: items.length, completed: items.filter((i) => i.isCompleted).length };
}

export function sortItems(items) {
  return [...items].sort((a, b) => {
    if (a.isCompleted !== b.isCompleted) return a.isCompleted ? 1 : -1;
    const byDate = compareDueDates(a.dueDate, b.dueDate);
    if (byDate !== 0) return byDate;
    if (!a.isCompleted) {
      const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (byPriority !== 0) return byPriority;
    }
    return compareStrings(a.id, b.id);
  });
}

export function slicePage(items, page, pageSize) {
  const start = (page - 1) * pageSize;
  return {
    items: items.slice(start, start + pageSize),
    page,
    pageSize,
    totalItems: items.length,
    totalPages: Math.ceil(items.length / pageSize),
  };
}

export function buildViewPage(allItems, { view, show, today, page, pageSize }) {
  const inView = filterView(allItems, view, today);
  const counts = countView(inView);
  const shown = sortItems(applyShow(inView, show));
  return { ...slicePage(shown, page, pageSize), counts };
}

function oneOf(raw, allowed, fallback) {
  if (raw === undefined) return fallback;
  return typeof raw === 'string' && allowed.includes(raw) ? raw : undefined;
}

function positiveInt(raw, fallback) {
  if (raw === undefined) return fallback;
  if (typeof raw !== 'string' || !/^[0-9]+$/.test(raw)) return undefined;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : undefined;
}

function isValidDate(raw) {
  if (typeof raw !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

function compareDueDates(a, b) {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return compareStrings(a, b);
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortKeys(obj) {
  return Object.fromEntries(Object.entries(obj).sort(([a], [b]) => compareStrings(a, b)));
}
