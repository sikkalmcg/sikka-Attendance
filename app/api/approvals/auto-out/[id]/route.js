import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import connectToDatabase from '@/lib/mongodb';
import Attendance from '@/models/Attendance';
import Employee from '@/models/Employee';
import Plant from '@/models/Plant';
import { authorizeSystemUser, getScopedPlantContext, hasAttendancePlantAccess, hasPlantAccess } from '@/lib/rbac';
import { getRecordMarkInDateTime, getRecordMarkOutDateTime, isFutureKolkataDateTime } from '@/lib/timezone';
import { validateAutoOutMarkOut } from '@/lib/autoOutApproval';
import { normalizeAttendance, normalizePlant } from '@/lib/normalize';

const APPROVED_STATUSES = ['APPROVED', 'approved', 'Approved'];
const AUTO_OUT_TYPES = ['Auto-Out', 'Auto Mark-Out', 'AUTO_OUT', 'AUTO'];

export async function POST(request, { params }) {
  const auth = await authorizeSystemUser(request, 'approval');
  if (!auth.authorized) return auth.response;

  try {
    const { id } = await params;
    const body = await request.json();
    const markOutDate = String(body.markOutDate || '').trim();
    const markOutTime = String(body.markOutTime || '').trim();
    const plantIdentifier = String(body.plantId || '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(markOutDate) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(markOutTime) || !plantIdentifier) {
      return NextResponse.json({ error: 'A valid Mark OUT date, time, and active Out Plant are required.' }, { status: 400 });
    }

    await connectToDatabase();

    const idAlternatives = [id];
    if (mongoose.Types.ObjectId.isValid(id)) {
      idAlternatives.push(new mongoose.Types.ObjectId(id));
    }
    const record = await Attendance.findOne({ _id: { $in: idAlternatives } });
    if (!record) {
      return NextResponse.json({ error: 'Attendance record not found.' }, { status: 404 });
    }

    const raw = record.toObject();
    const rawType = String(raw.markOutType || raw.outType || '').trim();
    const isAutoOut = AUTO_OUT_TYPES.includes(rawType) || raw.autoMarkOut === true || raw.autoCheckout === true;
    const approvalStatus = String(raw.approvalStatus || 'PENDING').toUpperCase();
    if (
      !isAutoOut ||
      approvalStatus !== 'PENDING' ||
      rawType.toUpperCase() === 'AUTO-APPROVED' ||
      (Array.isArray(raw.autoOutApprovalHistory) && raw.autoOutApprovalHistory.length > 0) ||
      APPROVED_STATUSES.includes(raw.approvalStatus) ||
      raw.approved === true ||
      String(raw.approved).toLowerCase() === 'true'
    ) {
      return NextResponse.json({ error: 'This Auto-Out attendance has already been approved or is no longer pending.' }, { status: 409 });
    }

    const markInAt = getRecordMarkInDateTime(raw);
    const originalMarkOutAt = getRecordMarkOutDateTime(raw);
    if (!markInAt || !originalMarkOutAt) {
      return NextResponse.json({ error: 'The attendance record is missing its original Mark IN or Auto-Out time.' }, { status: 400 });
    }

    const employee = await Employee.findOne({
      $or: [
        { employeeId: raw.employeeId },
        ...(raw.aadhaarNumber ? [{ aadhaarNumber: raw.aadhaarNumber }, { aadhaar: raw.aadhaarNumber }] : []),
      ],
    }).select('employeeId aadhaarNumber aadhaar userId plantId plantName unitIds').lean();
    const sessionIds = [auth.session.employeeId, auth.session.aadhaarNumber, auth.session.username, auth.session.userId, auth.session.sub]
      .filter(Boolean)
      .map((value) => String(value).trim().toLowerCase());
    const attendanceIds = [raw.employeeId, raw.aadhaarNumber, employee?.employeeId, employee?.aadhaarNumber, employee?.aadhaar, employee?.userId]
      .filter(Boolean)
      .map((value) => String(value).trim().toLowerCase());
    if (sessionIds.some((sessionId) => attendanceIds.includes(sessionId))) {
      return NextResponse.json({ error: 'You cannot approve your own attendance record.' }, { status: 403 });
    }

    const plantScope = await getScopedPlantContext(auth.session);
    if (!hasAttendancePlantAccess(plantScope, raw, employee)) {
      return NextResponse.json({ error: 'Access denied for this attendance record.' }, { status: 403 });
    }

    const validation = validateAutoOutMarkOut(markInAt, markOutDate, markOutTime);
    if (validation.error) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }
    const approvedMarkOutAt = validation.markOutAt;
    const outDate = markOutDate;
    if (isFutureKolkataDateTime(approvedMarkOutAt)) {
      return NextResponse.json({ error: 'Mark OUT cannot be in the future.' }, { status: 400 });
    }

    const selectedPlant = await Plant.findOne({
      $and: [
        { $or: [{ plantId: plantIdentifier }, { id: plantIdentifier }, ...(mongoose.Types.ObjectId.isValid(plantIdentifier) ? [{ _id: new mongoose.Types.ObjectId(plantIdentifier) }] : [])] },
        { $or: [{ status: 'Active' }, { active: true }] },
      ],
    }).lean();
    if (!selectedPlant) {
      return NextResponse.json({ error: 'Select an active plant from Plant Master.' }, { status: 400 });
    }

    const plant = normalizePlant(selectedPlant);
    if (!hasPlantAccess(plantScope, { plantId: plant.plantId, plantName: plant.plantName })) {
      return NextResponse.json({ error: 'Access denied for the selected Out Plant.' }, { status: 403 });
    }

    const workingMinutes = validation.workingMinutes;
    const approvedAt = new Date();
    const approverId = String(auth.session.userId || auth.session.sub || auth.session.username || '');
    const approverName = auth.session.fullName || auth.session.username || 'Admin';
    const previousMarkOutPlantId = raw.markOutPlantId || null;
    const previousMarkOutPlantName = raw.markOutPlantName || '';

    const updated = await Attendance.findOneAndUpdate(
      {
        _id: record._id,
        approvalStatus: { $nin: APPROVED_STATUSES },
        approved: { $nin: [true, 'true'] },
        $or: [
          { markOutType: { $in: AUTO_OUT_TYPES } },
          { autoMarkOut: true },
          { autoCheckout: true },
        ],
      },
      {
        $set: {
          markOutAt: approvedMarkOutAt,
          outDate,
          outTime: markOutTime,
          markOutPlantId: plant.plantId,
          markOutPlantName: plant.plantName,
          markOutLocation: plant.plantName,
          outPlant: plant.plantName,
          markOutType: 'Auto-Approved',
          workingMinutes,
          hours: workingMinutes / 60,
          status: 'Present',
          approvalStatus: 'APPROVED',
          approved: true,
          approvedBy: approverName,
          approvedByUserId: approverId,
          approvedAt,
          remarks: raw.remarks || 'Auto-Out approved',
        },
        $push: {
          autoOutApprovalHistory: {
            approvedByUserId: approverId,
            approvedBy: approverName,
            approvedAt,
            previousMarkOutAt: originalMarkOutAt,
            approvedMarkOutAt,
            previousMarkOutPlantId,
            previousMarkOutPlantName,
            markOutPlantId: plant.plantId,
            markOutPlantName: plant.plantName,
            workingMinutes,
          },
        },
      },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return NextResponse.json({ error: 'This attendance record has already been approved.' }, { status: 409 });
    }

    return NextResponse.json({ success: true, attendance: normalizeAttendance(updated) });
  } catch (error) {
    console.error('Auto-Out approval failed:', error);
    return NextResponse.json({ error: error.message || 'Failed to approve Auto-Out attendance.' }, { status: 500 });
  }
}
