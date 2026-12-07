import assert from 'node:assert/strict';
import test from 'node:test';
import { getStatusAndWorkingHour } from '../lib/attendanceStatus.js';

test('self mark-out calculates same-day working time', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({
      markInAt: '2026-12-07T09:30:00+05:30',
      markOutAt: '2026-12-07T18:10:00+05:30',
      markOutType: 'Self',
    }),
    { status: 'Present', workingHour: '08:40' }
  );
});

test('date and time fields without offsets are interpreted as IST', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({
      inDate: '2026-12-07',
      inTime: '09:30',
      outDate: '2026-12-07',
      outTime: '18:10',
      markOutType: 'Self',
    }),
    { status: 'Present', workingHour: '08:40' }
  );
});

test('self mark-out calculates overnight working time using full dates', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({
      markInAt: '2026-12-07T22:00:00+05:30',
      markOutAt: '2026-12-08T06:15:00+05:30',
      markOutType: 'Self',
    }),
    { status: 'Present', workingHour: '08:15' }
  );
});

test('auto mark-out always counts as eight hours', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({
      markInAt: '2026-12-07T09:30:00+05:30',
      markOutAt: '2026-12-07T17:30:00+05:30',
      markOutType: 'Auto-Out',
    }),
    { status: 'Present', workingHour: '08:00' }
  );
});

test('mark-in without a mark-out is active and has no completed hours', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({ markInAt: '2026-12-07T09:30:00+05:30' }),
    { status: 'Active', workingHour: '--:--' }
  );
});

test('no mark-in and no mark-out is absent', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({}),
    { status: 'Absent', workingHour: '00:00' }
  );
});

test('legacy auto-out records are recognized from the stored mark-out type', () => {
  assert.deepEqual(
    getStatusAndWorkingHour({
      inDate: '07-Dec-2026',
      inTime: '09:30',
      markOutAt: '2026-12-07T17:30:00+05:30',
      markOutType: 'AUTO_OUT',
    }),
    { status: 'Present', workingHour: '08:00' }
  );
});
