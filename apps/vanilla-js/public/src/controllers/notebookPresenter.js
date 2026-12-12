// @ts-check

import { dueLabel } from '../domain/todoItem.js';
import { formatDueDate } from '../domain/dates.js';
import { errorMessage, requestIdText } from './messages.js';
import { notebookHref, VIEWS } from './routes.js';

const VIEW_LABELS = { all: 'All', today: 'Today', upcoming: 'Upcoming', completed: 'Completed' };

const SHOW_LABELS = [['all', 'All'], ['todo', 'To do'], ['finished', 'Finished']];
const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High' };
const DUE_LABELS = { overdue: 'Overdue', today: 'Today', none: '' };

export function presentNotebook({ route, status, page, error, backend, pending = new Map(), completionFailure = null, today, locale }) {
  const title = route.view === 'all' ? 'My notebook' : VIEW_LABELS[route.view];

  const href = (change) => notebookHref({ ...route, ...change });
  const newHref = href({ itemId: 'new' });

  return {
    documentTitle: `${title} — todo.`,
    nav: VIEWS.map((view) => ({
      label: VIEW_LABELS[view],
      href: notebookHref({ view, show: 'all', page: 1, itemId: null }),
      current: view === route.view,
    })),
    newHref,
    servedBy: backend === null ? null : `served by: ${backend}`,
    list: {
      month: monthHeading(today, locale),
      title,
      count: page === null ? '' : `${page.counts.completed} of ${page.counts.total} complete`,
      subfilter: route.view !== 'all' ? null : SHOW_LABELS.map(([show, label]) => ({
        label,
        href: href({ show, page: 1, itemId: null }),
        current: show === route.show,
      })),
      ...listContent({ route, status, page, error, href }),
      notice: completionFailure === null ? null : {
        message: `"${completionFailure.title}" was not ${completionFailure.isCompleted ? 'completed' : 'reopened'}. ${errorMessage(completionFailure.error)}`,
        requestId: requestIdText(completionFailure.error),
      },
      rows: page === null || status === 'error' ? [] : page.items.map((item) => presentRow(item, pending.get(item.id), route, today, locale)),
      addHref: newHref,
      pagination: page === null || page.totalItems === 0 || status === 'error' ? null : {
        text: `Page ${page.page} of ${page.totalPages}`,
        previousHref: page.page > 1 ? href({ page: page.page - 1 }) : null,
        nextHref: page.page < page.totalPages ? href({ page: page.page + 1 }) : null,
      },
    },
  };
}

function listContent({ route, status, page, error, href }) {
  if (status === 'error' && error !== null) {
    return { state: 'error', error: { message: errorMessage(error), requestId: requestIdText(error) }, empty: null };
  }
  if (page === null) return { state: 'loading', error: null, empty: null };
  if (page.items.length > 0) return { state: 'items', error: null, empty: null };

  if (page.totalItems > 0) return { state: 'loading', error: null, empty: null };

  const { total, completed } = page.counts;
  if (route.view === 'all' && route.show === 'all') {
    return { state: 'empty', error: null, empty: { message: 'A fresh page.', actionText: 'Add your first todo item', actionHref: href({ itemId: 'new' }) } };
  }
  if (route.show === 'todo' && total > 0 && completed === total) {
    return { state: 'empty', error: null, empty: { message: 'All done. Enjoy a little quiet.', actionText: null, actionHref: null } };
  }
  return {
    state: 'empty',
    error: null,
    empty: { message: 'Nothing here yet.', actionText: 'Back to All', actionHref: notebookHref({ view: 'all', show: 'all', page: 1, itemId: null }) },
  };
}

function presentRow(saved, pendingCompleted, route, today, locale) {
  const item = pendingCompleted === undefined ? saved : { ...saved, isCompleted: pendingCompleted };
  const label = dueLabel(item, today);
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    priority: item.priority,
    priorityText: PRIORITY_LABELS[item.priority],
    dueText: item.dueDate === null ? 'No date' : formatDueDate(item.dueDate, today, locale),
    dueLabel: label,
    dueLabelText: DUE_LABELS[label],
    isCompleted: item.isCompleted,
    pending: pendingCompleted !== undefined,
    href: notebookHref({ ...route, itemId: item.id }),
    selected: item.id === route.itemId,
    checkLabel: `Mark "${item.title}" as ${item.isCompleted ? 'not completed' : 'completed'}`,
  };
}

function monthHeading(today, locale) {
  const [year, month] = today.split('-').map(Number);
  const name = new Intl.DateTimeFormat(locale, { month: 'long' }).format(new Date(year, month - 1, 1));
  return `${name.charAt(0).toLocaleUpperCase(locale) + name.slice(1)} / ${year}`;
}
