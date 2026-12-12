// @ts-check

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function localToday(now = new Date()) {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDate(value) {
  return parseDate(value) !== null;
}

export function formatDueDate(dueDate, today, locale) {
  const parts = parseDate(dueDate);
  if (parts === null) return dueDate;
  const sameYear = dueDate.slice(0, 4) === today.slice(0, 4);

  const date = new Date(parts.year, parts.month - 1, parts.day);
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date);
}

function parseDate(value) {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return null;
  const daysInMonth = new Date(year, month, 0).getDate();
  return day <= daysInMonth ? { year, month, day } : null;
}
