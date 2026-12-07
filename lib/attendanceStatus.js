const IST_OFFSET = '+05:30';

function hasValue(value) {
  return value !== undefined && value !== null && value !== '' && value !== '-';
}

function parseDateTime(value) {
  if (!hasValue(value)) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;

  const text = String(value).trim();
  const localDate = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const localDateTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(text);
  const normalized = localDate
    ? `${text}T00:00:00${IST_OFFSET}`
    : localDateTime
      ? `${text.replace(' ', 'T')}${IST_OFFSET}`
      : text;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseCombinedDateTime(date, time) {
  if (!hasValue(date) || !hasValue(time)) return null;

  let dateText = String(date).trim();
  const legacyDate = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(dateText);
  if (legacyDate) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months.findIndex((value) => value.toLowerCase() === legacyDate[2].toLowerCase());
    if (month < 0) return null;
    dateText = `${legacyDate[3]}-${String(month + 1).padStart(2, '0')}-${legacyDate[1].padStart(2, '0')}`;
  }

  return parseDateTime(`${dateText}T${String(time).trim()}`);
}

function getDateTime(record, kind) {
  const isMarkIn = kind === 'in';
  const directFields = isMarkIn
    ? ['markInAt', 'mark_in_datetime', 'inDateTime', 'loginTime']
    : ['markOutAt', 'mark_out_datetime', 'outDateTime', 'logoutTime'];
  for (const field of directFields) {
    const parsed = parseDateTime(record[field]);
    if (parsed) return parsed;
  }

  const timeFields = isMarkIn
    ? ['inTime', 'mark_in_time']
    : ['outTime', 'mark_out_time'];
  const time = timeFields.map((field) => record[field]).find(hasValue);
  const dates = isMarkIn
    ? [record.inDate, record.attendanceDate, record.date]
    : [record.outDate, record.inDate, record.attendanceDate, record.date];
  for (const date of dates) {
    const parsed = parseCombinedDateTime(date, time);
    if (parsed) return parsed;
  }
  return null;
}

function hasAnyValue(record, fields) {
  return fields.some((field) => hasValue(record[field]));
}

function getMarkOutType(record) {
  return String(record.markOutType || record.outType || '')
    .trim()
    .toUpperCase()
    .replace(/[_\s]+/g, '-');
}

export function getStatusAndWorkingHour(record = {}) {
  const source = record._raw || record.rawRecord?._raw || record.rawRecord || record;
  const markIn = getDateTime(source, 'in');
  const markOut = getDateTime(source, 'out');
  const markOutType = getMarkOutType(source);
  const isAutoOut = ['AUTO-OUT', 'AUTO', 'AUTO-MARK-OUT'].includes(markOutType);
  const isSelfOut = markOutType === 'SELF';
  const hasMarkIn = Boolean(markIn) || hasAnyValue(source, [
    'markInAt', 'mark_in_datetime', 'inDateTime', 'loginTime', 'inTime', 'mark_in_time',
  ]);
  const hasMarkOut = Boolean(markOut) || hasAnyValue(source, [
    'markOutAt', 'mark_out_datetime', 'outDateTime', 'logoutTime', 'outTime', 'mark_out_time',
  ]) || isAutoOut || isSelfOut;

  if (!hasMarkIn && !hasMarkOut) {
    return { status: 'Absent', workingHour: '00:00' };
  }
  if (hasMarkIn && !hasMarkOut) {
    return { status: 'Active', workingHour: '--:--' };
  }
  if (isAutoOut) {
    return { status: 'Present', workingHour: '08:00' };
  }
  if (!markIn || !markOut) {
    return { status: 'Present', workingHour: '00:00' };
  }

  const elapsedMinutes = Math.max(0, Math.floor((markOut.getTime() - markIn.getTime()) / 60000));
  const hours = Math.floor(elapsedMinutes / 60);
  const minutes = elapsedMinutes % 60;
  return {
    status: 'Present',
    workingHour: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`,
  };
}
