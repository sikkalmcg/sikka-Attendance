import { formatInTimeZone } from 'date-fns-tz';
import { calculateWorkingMinutes, parseKolkataDateTime } from './timezone.js';

const TIMEZONE = process.env.APP_TIMEZONE || 'Asia/Kolkata';
const MAX_WORKING_MILLISECONDS = 18 * 60 * 60 * 1000;
const MAX_WORKING_MINUTES = MAX_WORKING_MILLISECONDS / 60000;

export function isPendingAutoOutApprovalRecord(record) {
  return Boolean(
    record?.markOutType === 'AUTO_OUT' &&
    record.status === 'UNAPPROVED' &&
    record.approvalStatus === 'PENDING' &&
    record.autoMarkOut === true &&
    record.markInAt &&
    record.markOutAt &&
    record.approved !== true
  );
}

export function getNextCalendarDate(dateString) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return '';
  const [year, month, day] = dateString.split('-').map(Number);
  const nextDate = new Date(Date.UTC(year, month - 1, day + 1));
  return [
    String(nextDate.getUTCFullYear()).padStart(4, '0'),
    String(nextDate.getUTCMonth() + 1).padStart(2, '0'),
    String(nextDate.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

export function validateAutoOutMarkOut(markInValue, markOutDate, markOutTime) {
  const markInAt = markInValue instanceof Date
    ? markInValue
    : parseKolkataDateTime(markInValue);
  if (!markInAt || Number.isNaN(markInAt.getTime())) {
    return { error: 'Attendance record is missing a valid Mark IN Date & Time.', markOutAt: null, workingMinutes: 0 };
  }

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(markOutDate) ||
    !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(markOutTime)
  ) {
    return { error: 'Select a valid Mark OUT Date & Time.', markOutAt: null, workingMinutes: 0 };
  }

  const parsedDate = parseKolkataDateTime(`${markOutDate}T00:00`);
  if (!parsedDate || formatInTimeZone(parsedDate, TIMEZONE, 'yyyy-MM-dd') !== markOutDate) {
    return { error: 'Select a valid Mark OUT Date & Time.', markOutAt: null, workingMinutes: 0 };
  }

  const markOutAt = parseKolkataDateTime(`${markOutDate}T${markOutTime}`);
  if (!markOutAt) {
    return { error: 'Select a valid Mark OUT Date & Time.', markOutAt: null, workingMinutes: 0 };
  }

  const workingMinutes = calculateWorkingMinutes(markInAt, markOutAt);
  const markInDate = formatInTimeZone(markInAt, TIMEZONE, 'yyyy-MM-dd');
  const nextMarkInDate = getNextCalendarDate(markInDate);
  if (markOutDate > nextMarkInDate) {
    return {
      error: 'Mark OUT date cannot be later than the next calendar date of Mark IN.',
      markOutAt,
      workingMinutes,
    };
  }
  if (markOutAt.getTime() <= markInAt.getTime()) {
    return {
      error: 'Mark OUT Date & Time must be later than Mark IN Date & Time.',
      markOutAt,
      workingMinutes,
    };
  }
  if (markOutAt.getTime() - markInAt.getTime() > MAX_WORKING_MILLISECONDS || workingMinutes > MAX_WORKING_MINUTES) {
    return {
      error: 'Maximum permitted working hours are 18:00. Please select a valid Mark OUT Date & Time.',
      markOutAt,
      workingMinutes,
    };
  }

  return { error: null, markOutAt, workingMinutes };
}
