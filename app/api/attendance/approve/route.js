import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import connectToDatabase from '@/lib/mongodb';
import Attendance from '@/models/Attendance';
import Employee from '@/models/Employee';
import { getAuthoritativeUser } from '@/lib/auth';
import {
  authorizeSystemUser,
  getScopedPlantContext,
  hasAttendancePlantAccess,
  hasEmployeePlantAccess,
} from '@/lib/rbac';
import { normalizeAttendance, normalizeEmployee } from '@/lib/normalize';
import {
  getAttendanceDateString,
  getTodayDateString,
  isFutureKolkataDate,
  isFutureKolkataDateTime,
  calculateWorkingMinutes,
  getRecordMarkInDateTime,
  getRecordMarkOutDateTime,
} from '@/lib/timezone';

const IST_TIME_ZONE = 'Asia/Kolkata';

export async function POST(request) {
  const auth = await authorizeSystemUser(request, 'approval');
  if (!auth.authorized) return auth.response;

  const { session } = auth;

  try {
    const body = await request.json();
    const ids = Array.isArray(body.ids) ? body.ids : body.id ? [body.id] : [];
    const hasMarkInEdit = Object.prototype.hasOwnProperty.call(body, 'markInAt');
    const hasMarkOutEdit = Object.prototype.hasOwnProperty.call(body, 'markOutAt');
    const hasTimeEdit = hasMarkInEdit || hasMarkOutEdit;

    if (ids.length === 0) {
      return NextResponse.json({ error: 'No attendance records selected for approval.' }, { status: 400 });
    }
    if (hasTimeEdit && (ids.length !== 1 || String(ids[0]).startsWith('absent_'))) {
      return NextResponse.json(
        { error: 'Time edits can only be submitted for one existing attendance record.' },
        { status: 400 }
      );
    }

    const parseEditedTime = (value) => {
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
        return null;
      }
      const parsed = fromZonedTime(value, IST_TIME_ZONE);
      if (Number.isNaN(parsed.getTime())) return null;
      return formatInTimeZone(parsed, IST_TIME_ZONE, "yyyy-MM-dd'T'HH:mm") === value ? parsed : null;
    };
    const requestedMarkIn = hasMarkInEdit ? parseEditedTime(body.markInAt) : null;
    const requestedMarkOut = hasMarkOutEdit ? parseEditedTime(body.markOutAt) : null;
    if ((hasMarkInEdit && !requestedMarkIn) || (hasMarkOutEdit && !requestedMarkOut)) {
      return NextResponse.json({ error: 'Invalid Mark In or Mark Out date/time format.' }, { status: 400 });
    }

    await connectToDatabase();

    const cleanIds = ids.map((id) => String(id).trim());
    const currentDate = getTodayDateString();
    const now = new Date();
    const approverName = session.fullName || session.username || 'Admin';

    // Separate synthetic absent IDs (e.g. "absent_EMP001_2026-09-17") from database IDs
    const syntheticAbsentIds = cleanIds.filter((id) => id.startsWith('absent_'));
    const dbIds = cleanIds.filter((id) => !id.startsWith('absent_'));

    // ── 1. Validate Synthetic Absent Records ─────────────────────────────────
    const syntheticApprovals = [];
    for (const synId of syntheticAbsentIds) {
      // Format: absent_${empId}_${date}
      const parts = synId.replace(/^absent_/, '').split('_');
      const date = parts.pop();
      const empId = parts.join('_');

      if (isFutureKolkataDate(date)) {
        return NextResponse.json(
          { error: 'Future date or time is not allowed. Please select the current or past date and time.' },
          { status: 400 }
        );
      }

      if (date === currentDate) {
        return NextResponse.json(
          {
            error: `Current-day attendance cannot be approved on the same day (${date}) for employee "${empId}".`,
            rule: 1,
            failedRecordId: synId,
          },
          { status: 400 }
        );
      }

      syntheticApprovals.push({ synId, empId, date });
    }

    // ── 2. Validate Existing DB Records ──────────────────────────────────────
    const objectIds = dbIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const records = dbIds.length > 0 ? await Attendance.find({
      $or: [
        { _id: { $in: [...dbIds, ...objectIds] } },
        { id: { $in: dbIds } },
      ],
    }) : [];

    if (dbIds.length > 0 && (!records || records.length === 0) && syntheticAbsentIds.length === 0) {
      return NextResponse.json({ error: 'Selected attendance record(s) not found.' }, { status: 404 });
    }

    const autoOutRecord = records.find((record) =>
      Boolean(record.autoMarkOut || record.autoCheckout) ||
      String(record.markOutType || record.outType || '').toLowerCase().includes('auto') ||
      String(record.status || '').toUpperCase() === 'AUTO_COMPLETED'
    );
    if (autoOutRecord) {
      return NextResponse.json(
        { error: 'Auto-Out records are no longer eligible for approval.' },
        { status: 400 }
      );
    }

    // Plant-Level Data Security: Verify caller has plant permissions for all target records and synthetic absent items
    const plantScope = await getScopedPlantContext(session);
    if (!plantScope.isAllPlants) {
      // 1. Verify synthetic absent items
      for (const syn of syntheticApprovals) {
        const rawEmp = await Employee.findOne({
          $or: [
            { employeeId: syn.empId },
            { id: syn.empId },
            { _id: syn.empId },
          ],
        }).lean();

        if (!hasEmployeePlantAccess(plantScope, rawEmp)) {
          return NextResponse.json(
            { error: `Access denied: You do not have permission to approve absent records for employee "${syn.empId}".` },
            { status: 403 }
          );
        }
      }

      // 2. Verify existing database attendance records
      for (const rec of records) {
        const rawEmp = await Employee.findOne({
          $or: [
            { employeeId: rec.employeeId },
            { id: rec.employeeId },
            { _id: rec.employeeId },
          ],
        }).lean();

        if (!hasAttendancePlantAccess(plantScope, rec, rawEmp)) {
          return NextResponse.json(
            { error: `Access denied: You do not have permission to approve records for employee "${rec.employeeName || rec.employeeId}".` },
            { status: 403 }
          );
        }
      }
    }

    if (hasTimeEdit) {
      const record = records[0];
      if (!record) {
        return NextResponse.json({ error: 'Selected attendance record(s) not found.' }, { status: 404 });
      }

      const previousMarkIn = getRecordMarkInDateTime(record);
      const previousMarkOut = getRecordMarkOutDateTime(record);
      if (String(record.status || '').toUpperCase() === 'ACTIVE' || !previousMarkOut) {
        return NextResponse.json(
          { error: 'The employee must first complete Mark OUT.' },
          { status: 400 }
        );
      }
      const markIn = requestedMarkIn || previousMarkIn;
      const markOut = requestedMarkOut || previousMarkOut;
      if (!markIn || !markOut) {
        return NextResponse.json(
          { error: 'Mark In and Mark Out are both required.' },
          { status: 400 }
        );
      }
      if (markOut <= markIn) {
        return NextResponse.json({ error: 'Mark Out must be strictly later than Mark In.' }, { status: 400 });
      }
      if (markIn.getTime() > Date.now() || markOut.getTime() > Date.now()) {
        return NextResponse.json(
          { error: 'Future date or time is not allowed. Please select the current or past date and time.' },
          { status: 400 }
        );
      }

      const markInChanged = !previousMarkIn || markIn.getTime() !== previousMarkIn.getTime();
      const markOutChanged = !previousMarkOut || markOut.getTime() !== previousMarkOut.getTime();
      if (markInChanged || markOutChanged) {
        const { userFullName, authUserId } = await getAuthoritativeUser(session);
        const editedAt = new Date();
        const auditEntry = {
          editedBy: userFullName,
          editedByUserId: authUserId ? String(authUserId) : '',
          editedAt,
          previousMarkIn,
          previousMarkOut,
          newMarkIn: markIn,
          newMarkOut: markOut,
          remarks: 'Attendance times adjusted during approval.',
        };

        record.markInAt = markIn;
        record.markOutAt = markOut;
        record.attendanceDate = formatInTimeZone(markIn, IST_TIME_ZONE, 'yyyy-MM-dd');
        record.workingMinutes = calculateWorkingMinutes(markIn, markOut);
        record.status = 'COMPLETED';
        record.editedBy = userFullName;
        record.editedAt = editedAt;
        record.auditHistory = [...(Array.isArray(record.auditHistory) ? record.auditHistory : []), auditEntry];

        if (markInChanged) record.markInManualBy = userFullName;
        if (markOutChanged) {
          record.markOutManualBy = userFullName;
          record.markOutType = 'MANUAL';
          record.markOutByUserId = authUserId ? String(authUserId) : null;
          record.markOutByUserName = userFullName;
        }
        if (!record.manualAttendanceBy) record.manualAttendanceBy = userFullName;
      }
    }

    for (const rec of records) {
      const recDate = getAttendanceDateString(rec);
      const isAbsentStatus =
        String(rec.status || '').toUpperCase() === 'ABSENT' ||
        String(rec.attendanceType || '').toUpperCase() === 'ABSENT';
      const hasMarkIn = !isAbsentStatus && Boolean(rec.markInAt || rec.inDateTime || (rec.inDate && rec.inTime));
      const hasMarkOut = !isAbsentStatus && Boolean(rec.markOutAt || rec.outDateTime || (rec.outDate && rec.outTime));

      // Rule 8: Future date or time check
      if (
        isFutureKolkataDate(recDate) ||
        (rec.markInAt && isFutureKolkataDateTime(rec.markInAt)) ||
        (rec.markOutAt && isFutureKolkataDateTime(rec.markOutAt))
      ) {
        return NextResponse.json(
          { error: 'Future date or time is not allowed. Please select the current or past date and time.' },
          { status: 400 }
        );
      }

      // Rule 1: Current Date Attendance
      if (recDate === currentDate) {
        return NextResponse.json(
          {
            error: `Current-day attendance cannot be approved on the same day (${recDate}) for employee "${rec.employeeName || rec.employeeId}".`,
            rule: 1,
            failedRecordId: rec._id,
          },
          { status: 400 }
        );
      }

      // Rule 2: Past Date – Mark IN Complete but Mark OUT Incomplete
      if (hasMarkIn && !hasMarkOut) {
        return NextResponse.json(
          {
            error: `Cannot approve past date (${recDate}) attendance for "${rec.employeeName || rec.employeeId}": Mark IN is completed but Mark OUT is incomplete. The employee must first complete Mark OUT.`,
            rule: 2,
            failedRecordId: rec._id,
          },
          { status: 400 }
        );
      }
    }

    const updatedRecords = [];

    // ── 3. Commit Synthetic Absent Approvals ─────────────────────────────────
    for (const item of syntheticApprovals) {
      const rawEmp = await Employee.findOne({
        $or: [
          { employeeId: item.empId },
          { _id: item.empId },
          { id: item.empId },
        ],
      });

      const emp = rawEmp ? normalizeEmployee(rawEmp) : {
        employeeId: item.empId,
        fullName: item.empId,
        designation: 'Staff',
      };

      // Check if record was created in the meantime
      const existing = await Attendance.findOne({
        employeeId: emp.employeeId,
        $or: [{ attendanceDate: item.date }, { inDate: item.date }],
      });

      if (existing) {
        existing.status = 'ABSENT';
        existing.attendanceType = 'Absent';
        existing.approvalStatus = 'APPROVED';
        existing.approved = true;
        existing.approvedBy = approverName;
        existing.approvedAt = now;
        await existing.save();
        updatedRecords.push(normalizeAttendance(existing));
      } else {
        const created = await Attendance.create({
          employeeId: emp.employeeId,
          employeeName: emp.fullName,
          designation: emp.designation,
          aadhaarNumber: emp.aadhaarNumber,
          mobileNumber: emp.mobileNumber,
          plantId: emp.plantId || null,
          plantName: emp.plantName || '',
          attendanceDate: item.date,
          markInAt: null,
          markOutAt: null,
          workingMinutes: 0,
          status: 'ABSENT',
          attendanceType: 'Absent',
          approvalStatus: 'APPROVED',
          approved: true,
          approvedBy: approverName,
          approvedAt: now,
          remarks: 'Approved Absent',
          markInLocation: '-',
          markOutLocation: '-',
        });
        updatedRecords.push(normalizeAttendance(created));
      }
    }

    // ── 4. Commit DB Records Approvals ───────────────────────────────────────
    for (const rec of records) {
      const isAbsentStatus =
        String(rec.status || '').toUpperCase() === 'ABSENT' ||
        String(rec.attendanceType || '').toUpperCase() === 'ABSENT';
      const hasMarkIn = !isAbsentStatus && Boolean(rec.markInAt || rec.inDateTime || (rec.inDate && rec.inTime));
      const hasMarkOut = !isAbsentStatus && Boolean(rec.markOutAt || rec.outDateTime || (rec.outDate && rec.outTime));

      const isAbsentApproval = !hasMarkIn && !hasMarkOut;

      rec.approvalStatus = 'APPROVED';
      rec.approved = true;
      rec.approvedBy = approverName;
      rec.approvedAt = now;

      if (isAbsentApproval) {
        rec.status = 'ABSENT';
        rec.attendanceType = 'Absent';
      }

      if (!rec.designation || rec.designation === 'Staff') {
        const emp = await Employee.findOne({
          $or: [
            { employeeId: rec.employeeId },
            { id: rec.employeeId },
            { _id: rec.employeeId },
            ...(rec.aadhaarNumber ? [{ aadhaarNumber: rec.aadhaarNumber }] : []),
          ],
        }).select('designation').lean();
        if (emp?.designation && emp.designation !== 'Staff') {
          rec.designation = emp.designation;
        }
      }

      await rec.save();
      const norm = normalizeAttendance(rec);
      if (rec.designation && rec.designation !== 'Staff') {
        norm.designation = rec.designation;
      }
      updatedRecords.push(norm);
    }

    return NextResponse.json({
      success: true,
      message: `${updatedRecords.length} attendance record(s) approved successfully.`,
      count: updatedRecords.length,
      records: updatedRecords,
    });
  } catch (error) {
    console.error('Approve error:', error);
    return NextResponse.json({ error: error.message || 'Failed to approve attendance' }, { status: 500 });
  }
}
