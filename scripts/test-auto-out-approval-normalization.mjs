import assert from 'node:assert/strict';
import { normalizeAttendance } from '../lib/normalize.js';
import { formatWorkingHours } from '../lib/timezone.js';

const markInAt = new Date('2026-08-27T07:00:00+05:30');
const autoOutAt = new Date(markInAt.getTime() + 8 * 60 * 60 * 1000);

const oldAutoOut = normalizeAttendance({
  _id: 'old-auto-out',
  employeeId: 'EMP-AUTO-001',
  markInAt,
  markOutAt: autoOutAt,
  markOutType: 'Auto-Out',
  markOutPlantName: 'Auto-Out',
  autoMarkOut: true,
  status: 'AUTO_COMPLETED',
  approvalStatus: 'PENDING',
  workingMinutes: 480,
});

assert.equal(oldAutoOut.status, 'UNAPPROVED');
assert.equal(oldAutoOut.approvalStatus, 'PENDING');
assert.equal(oldAutoOut.workingMinutes, 0);
assert.equal(oldAutoOut.markOutPlantName, 'Auto-Out');
assert.equal(oldAutoOut.markOutType, 'AUTO_OUT');

const currentAutoOut = normalizeAttendance({
  _id: 'current-auto-out',
  employeeId: 'EMP-AUTO-001',
  markInAt,
  markOutAt: autoOutAt,
  markOutType: 'Auto-Out',
  markOutPlantName: 'Auto-Out',
  autoMarkOut: true,
  status: 'Present',
  approvalStatus: 'PENDING',
  workingMinutes: 480,
});

assert.equal(currentAutoOut.status, 'COMPLETED');
assert.equal(currentAutoOut.approvalStatus, 'PENDING');
assert.equal(currentAutoOut.workingMinutes, 480);
assert.equal(formatWorkingHours(currentAutoOut.workingMinutes), '08:00 Hours');
assert.equal(currentAutoOut.markOutPlantName, 'Auto-Out');
assert.equal(currentAutoOut.markOutType, 'Auto-Out');

const approved = normalizeAttendance({
  _id: 'approved-auto-out',
  employeeId: 'EMP-AUTO-001',
  markInAt,
  markOutAt: new Date(markInAt.getTime() + 7 * 60 * 60 * 1000 + 30 * 60 * 1000),
  markOutType: 'Auto-Approved',
  markOutPlantName: 'Main Plant',
  autoMarkOut: true,
  status: 'Present',
  approvalStatus: 'APPROVED',
  approved: true,
  approvedBy: 'Approver',
  approvedByUserId: 'SYS-001',
  approvedAt: new Date('2026-08-28T00:00:00Z'),
  workingMinutes: 450,
});

assert.equal(approved.approvalStatus, 'APPROVED');
assert.equal(approved.markOutType, 'Auto-Approved');
assert.equal(approved.markOutPlantName, 'Main Plant');
assert.equal(approved.workingMinutes, 450);
assert.equal(approved.approvedByUserId, 'SYS-001');

const manual = normalizeAttendance({
  _id: 'manual-attendance',
  employeeId: 'EMP-AUTO-001',
  markInAt,
  markOutAt: autoOutAt,
  markOutType: 'Manual',
  status: 'Present',
  approvalStatus: 'PENDING',
  workingMinutes: 480,
});

assert.equal(manual.status, 'COMPLETED');
assert.equal(manual.workingMinutes, 480);
assert.equal(formatWorkingHours(manual.workingMinutes), '08:00 Hours');

console.log('Auto-Out Present normalization checks passed.');
