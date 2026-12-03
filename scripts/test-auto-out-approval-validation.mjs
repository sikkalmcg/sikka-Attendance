import assert from 'node:assert/strict';
import { getNextCalendarDate, validateAutoOutMarkOut } from '../lib/autoOutApproval.js';
import { parseKolkataDateTime } from '../lib/timezone.js';

const markInAt = parseKolkataDateTime('2026-12-01T08:00');
const validate = (date, time) => validateAutoOutMarkOut(markInAt, date, time);

assert.equal(getNextCalendarDate('2026-12-01'), '2026-12-02');
assert.equal(getNextCalendarDate('2026-12-31'), '2027-01-01');

assert.equal(validate('2026-12-01', '23:59').error, null);
assert.equal(validate('2026-12-02', '02:00').error, null);
assert.equal(validate('2026-12-02', '08:00').error,
  'Maximum permitted working hours are 18:00. Please select a valid Mark OUT Date & Time.');
assert.equal(validate('2026-12-02', '08:01').error,
  'Maximum permitted working hours are 18:00. Please select a valid Mark OUT Date & Time.');
assert.equal(validate('2026-12-02', '02:01').error,
  'Maximum permitted working hours are 18:00. Please select a valid Mark OUT Date & Time.');
assert.equal(validate('2026-12-03', '00:00').error,
  'Mark OUT date cannot be later than the next calendar date of Mark IN.');
assert.equal(validate('2026-12-01', '08:00').error,
  'Mark OUT Date & Time must be later than Mark IN Date & Time.');
assert.equal(validate('2026-12-01', '07:59').error,
  'Mark OUT Date & Time must be later than Mark IN Date & Time.');
assert.equal(validate('2026-02-30', '12:00').error, 'Select a valid Mark OUT Date & Time.');

console.log('Auto-Out approval date/time validation checks passed.');
