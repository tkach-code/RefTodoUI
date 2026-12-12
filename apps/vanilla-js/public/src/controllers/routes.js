// @ts-check

export const VIEWS = Object.freeze(['all', 'today', 'upcoming', 'completed']);

export const SHOWS = Object.freeze(['all', 'todo', 'finished']);

const NOT_FOUND = Object.freeze({ name: 'notFound' });

export function matchRoute(pathname, search = '') {
  const path = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (path === '/') return { name: 'welcome' };

  const segments = path.split('/').slice(1);
  if (segments[0] !== 'notebook') return NOT_FOUND;
  const query = new URLSearchParams(search);

  if (segments.length === 1) return notebookRoute('all', query, null);
  if (segments.length === 2 && segments[1] !== 'all' && isView(segments[1])) {
    return notebookRoute(segments[1], query, null);
  }
  if (segments.length === 3 && segments[1] === 'items' && segments[2] !== '') {
    const itemId = decodeSegment(segments[2]);
    if (itemId === null) return NOT_FOUND;
    const view = query.get('view') ?? 'all';
    return notebookRoute(isView(view) ? view : 'all', query, itemId);
  }
  return NOT_FOUND;
}

export function notebookHref({ view, show, page, itemId }) {
  const query = new URLSearchParams();
  let path;
  if (itemId === null) {
    path = view === 'all' ? '/notebook' : `/notebook/${view}`;
  } else {
    path = `/notebook/items/${encodeURIComponent(itemId)}`;
    if (view !== 'all') query.set('view', view);
  }
  if (view === 'all' && show !== 'all') query.set('show', show);
  if (page > 1) query.set('page', String(page));
  const search = query.toString();
  return search === '' ? path : `${path}?${search}`;
}

function notebookRoute(view, query, itemId) {
  const show = query.get('show') ?? 'all';
  return {
    name: 'notebook',
    view,
    show: view === 'all' && isShow(show) ? show : 'all',
    page: parsePage(query.get('page')),
    itemId,
  };
}

function parsePage(value) {
  if (value === null || !/^[1-9]\d{0,8}$/.test(value)) return 1;
  return Number(value);
}

function isView(value) {
  return (VIEWS).includes(value);
}

function isShow(value) {
  return (SHOWS).includes(value);
}

function decodeSegment(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}
