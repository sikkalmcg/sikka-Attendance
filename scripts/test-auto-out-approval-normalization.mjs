import assert from 'node:assert/strict';
import { normalizeAttendance } from '../lib/normalize.js';
import { isPendingAutoOutApprovalRecord } from '../lib/autoOutApproval.js';

const markInAt = new Date('2026-08-27T07:00:00+05:30');
const autoOutAt = new Date(markInAt.getTime() + 8 * 60 * 60 * 1000);

const pending = normalizeAttendance({
  _id: 'pending-auto-out',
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

assert.equal(pending.status, 'UNAPPROVED');
assert.equal(pending.approvalStatus, 'PENDING');
assert.equal(pending.workingMinutes, 0);
assert.equal(pending.markOutPlantName, 'Auto-Out');
assert.equal(pending.markOutType, 'AUTO_OUT');
assert.equal(isPendingAutoOutApprovalRecord(pending), true);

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
assert.equal(isPendingAutoOutApprovalRecord(approved), false);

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
assert.equal(isPendingAutoOutApprovalRecord(manual), false);

console.log('Auto-Out approval normalization checks passed.');
