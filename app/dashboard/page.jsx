'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import Toast from '@/components/common/Toast';
import {
  Users,
  UserCheck,
  UserX,
  Factory,
  Clock,
  RefreshCw,
  TrendingUp,
  Activity,
  CheckCircle2,
  AlertCircle,
  Calendar,
  X,
  MapPin,
  Compass,
  ArrowUp,
  ArrowDown,
  LoaderCircle,
  Search,
} from 'lucide-react';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { formatKolkataDateTime, formatWorkingHours } from '@/lib/timezone';
import { getStatusAndWorkingHour } from '@/lib/attendanceStatus';

function formatPendingDateTime(value) {
  if (!value) return '--';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '--';
  return formatInTimeZone(date, 'Asia/Kolkata', 'dd-MM-yyyy hh:mm a');
}

function formatIstDateTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return formatInTimeZone(date, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm");
}

function getApprovalTimeError(markInValue, markOutValue) {
  if (!markInValue || !markOutValue) return 'Mark In and Mark Out are both required.';
  const markIn = fromZonedTime(markInValue, 'Asia/Kolkata');
  const markOut = fromZonedTime(markOutValue, 'Asia/Kolkata');
  if (Number.isNaN(markIn.getTime()) || Number.isNaN(markOut.getTime())) {
    return 'Enter valid Mark In and Mark Out date and times.';
  }
  if (
    formatInTimeZone(markIn, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm") !== markInValue ||
    formatInTimeZone(markOut, 'Asia/Kolkata', "yyyy-MM-dd'T'HH:mm") !== markOutValue
  ) {
    return 'Enter valid Mark In and Mark Out date and times.';
  }
  if (markOut <= markIn) return 'Mark Out must be later than Mark In.';
  if (markIn.getTime() > Date.now() || markOut.getTime() > Date.now()) {
    return 'Future date or time is not allowed.';
  }
  return '';
}

// ─── Detail Popup Modal ───────────────────────────────────────────────────────
function DetailModal({ open, onClose, title, color, loading, data, approvingId, onConfirmApprove }) {
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [approvalRecord, setApprovalRecord] = useState(null);
  const [approvalMarkIn, setApprovalMarkIn] = useState('');
  const [approvalMarkOut, setApprovalMarkOut] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText.trim().toLowerCase()), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  useEffect(() => {
    if (data?.type !== 'pendingApprovals') {
      setSearchText('');
      setDebouncedSearch('');
    }
  }, [data?.type]);

  const filteredPendingList = useMemo(() => {
    if (data?.type !== 'pendingApprovals' || !Array.isArray(data.list)) return [];
    if (!debouncedSearch) return data.list;

    return data.list.filter((record) => {
      const attendance = getStatusAndWorkingHour({
        markInAt: record.markInAt,
        markOutAt: record.markOutAt,
        markOutType: record.markOutType,
        status: record.status,
      });
      const isActive = record.status === 'ACTIVE' || attendance.status === 'Active';
      const searchableValues = [
        record.employeeId,
        record.name,
        record.plantName,
        record.attendanceDate,
        record.status,
        record.markInAt,
        record.markOutAt,
        formatPendingDateTime(record.markInAt),
        isActive ? '--' : formatPendingDateTime(record.markOutAt),
        isActive ? '--:--' : attendance.workingHour,
      ];
      return searchableValues.join(' ').toLowerCase().includes(debouncedSearch);
    });
  }, [data, debouncedSearch]);

  const approvalTimeError = approvalRecord
    ? getApprovalTimeError(approvalMarkIn, approvalMarkOut)
    : '';
  const approvalWorkingHour = approvalRecord
    ? getStatusAndWorkingHour({
        markInAt: approvalMarkIn,
        markOutAt: approvalMarkOut,
        markOutType: approvalRecord.markOutType,
      }).workingHour
    : '';
  const isApprovalSaving = Boolean(approvalRecord && approvingId === String(approvalRecord.id));

  useEffect(() => {
    if (!approvalRecord || isApprovalSaving) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setApprovalRecord(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [approvalRecord, isApprovalSaving]);

  const openApprovalConfirm = (record) => {
    if (data?.canApprove !== true || record.status !== 'COMPLETED') return;
    setApprovalRecord(record);
    setApprovalMarkIn(formatIstDateTimeInput(record.markInAt));
    setApprovalMarkOut(formatIstDateTimeInput(record.markOutAt));
  };

  const confirmApproval = async () => {
    if (!approvalRecord || approvalTimeError || isApprovalSaving) return;
    const edits = {};
    if (approvalMarkIn !== formatIstDateTimeInput(approvalRecord.markInAt)) {
      edits.markInAt = approvalMarkIn;
    }
    if (approvalMarkOut !== formatIstDateTimeInput(approvalRecord.markOutAt)) {
      edits.markOutAt = approvalMarkOut;
    }
    const approved = await onConfirmApprove(approvalRecord, edits);
    if (approved) setApprovalRecord(null);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Panel */}
      <div className="relative w-full max-w-2xl max-h-[88vh] bg-white rounded-2xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150 mx-2 sm:mx-0 my-auto">
        {/* Header */}
        <div className={`flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 bg-${color}-50 shrink-0`}>
          <div>
            <h2 className={`text-sm sm:text-base font-bold text-${color}-700`}>{title}</h2>
            {!loading && data && (
              <p className="text-xs text-slate-500 mt-0.5">
                  {data.type === 'pendingApprovals' && debouncedSearch
                    ? `${filteredPendingList.length} of ${data.count} records`
                    : `${data.count} ${data.count === 1 ? 'record' : 'records'}`}
              </p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className={`flex-1 min-h-0 ${data?.type === 'pendingApprovals' && !loading ? 'overflow-hidden flex flex-col' : 'overflow-y-auto'}`}>
          {loading ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <RefreshCw className="w-6 h-6 animate-spin mb-3 text-blue-500" />
              <span className="text-sm">Loading...</span>
            </div>
          ) : !data || (data.type !== 'pendingApprovals' && data.list?.length === 0) ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-400">
              <span className="text-sm">No records found.</span>
            </div>
          ) : data.type === 'totalEmployees' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[480px]">
                <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-5 py-3">Emp ID</th>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Designation</th>
                    <th className="px-5 py-3">Authorized</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.list.map((e, i) => (
                    <tr key={e.employeeId || i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-3 font-mono font-bold text-xs text-blue-600">{e.employeeId}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{e.name}</td>
                      <td className="px-5 py-3 text-slate-600">{e.designation}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${e.authorized ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>
                          {e.authorized ? 'Yes' : 'No'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : data.type === 'present' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[500px]">
                <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-5 py-3">Emp ID</th>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Designation</th>
                    <th className="px-5 py-3">Plant</th>
                    <th className="px-5 py-3">Mark In</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.list.map((e, i) => (
                    <tr key={e.employeeId || i} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-3 font-mono font-bold text-xs text-blue-600">{e.employeeId}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{e.name}</td>
                      <td className="px-5 py-3 text-slate-600">{e.designation}</td>
                      <td className="px-5 py-3 text-slate-600">{e.plantName}</td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-600">{e.markInAt ? formatKolkataDateTime(e.markInAt) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : data.type === 'absent' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[480px]">
                <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-5 py-3">Emp ID</th>
                    <th className="px-5 py-3">Name</th>
                    <th className="px-5 py-3">Designation</th>
                    <th className="px-5 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.list.map((e, i) => (
                    <tr key={`absent-${i}`} className="hover:bg-rose-50/40 transition-colors">
                      <td className="px-5 py-3 font-mono font-bold text-xs text-rose-600">{e.employeeId}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{e.name}</td>
                      <td className="px-5 py-3 text-slate-600">{e.designation}</td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700">
                          Absent
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : data.type === 'plants' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left min-w-[480px]">
                <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-5 py-3">Plant ID</th>
                    <th className="px-5 py-3">Plant Name</th>
                    <th className="px-5 py-3">Location</th>
                    <th className="px-5 py-3">Radius</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.list.map((p, i) => (
                    <tr key={`plant-${i}`} className="hover:bg-slate-50 transition-colors">
                      <td className="px-5 py-3 font-mono font-bold text-xs text-indigo-600">{p.plantId}</td>
                      <td className="px-5 py-3 font-semibold text-slate-800">{p.plantName}</td>
                      <td className="px-5 py-3 text-slate-600 flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {p.location}
                      </td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-indigo-50 text-indigo-700">
                          <Compass className="w-3 h-3" />
                          {p.radiusMeters}m
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : data.type === 'pendingApprovals' ? (
            <>
              <div className="shrink-0 border-b border-slate-100 bg-white p-3 sm:p-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                    placeholder="Search by name, employee ID, plant, date, status..."
                    aria-label="Search pending approvals"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-10 text-sm text-slate-700 outline-none transition focus:border-amber-400 focus:bg-white focus:ring-2 focus:ring-amber-100"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => setSearchText('')}
                      aria-label="Clear pending approval search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
              {filteredPendingList.length === 0 ? (
                <div className="flex flex-1 items-center justify-center py-16 text-sm text-slate-400">
                  No records found.
                </div>
              ) : (
                <div className="min-h-0 flex-1 overflow-auto">
                  <table className="w-full text-sm text-left min-w-[1200px]">
                    <thead className="bg-slate-50 text-xs font-bold uppercase text-slate-500">
                      <tr>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Emp ID</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Name</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Plant</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Date</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Status</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Mark In</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Mark Out</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Working Hour</th>
                        <th className="sticky top-0 z-10 bg-slate-50 px-5 py-3 whitespace-nowrap">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredPendingList.map((r, i) => {
                        const attendance = getStatusAndWorkingHour({
                          markInAt: r.markInAt,
                          markOutAt: r.markOutAt,
                          markOutType: r.markOutType,
                          status: r.status,
                        });
                        const isActive = r.status === 'ACTIVE' || attendance.status === 'Active';
                        const canApprove = data.canApprove === true;
                        const isApproving = approvingId === String(r.id);
                        const isEligible = r.status === 'COMPLETED';

                        return (
                          <tr key={r.id || `pending-${i}`} className="hover:bg-amber-50/40 transition-colors">
                            <td className="px-5 py-3 font-mono font-bold text-xs text-amber-600 whitespace-nowrap">{r.employeeId}</td>
                            <td className="px-5 py-3 font-semibold text-slate-800 whitespace-nowrap">{r.name}</td>
                            <td className="px-5 py-3 text-slate-600 whitespace-nowrap">{r.plantName}</td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">{r.attendanceDate}</td>
                            <td className="px-5 py-3 whitespace-nowrap">
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold ${
                                r.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' :
                                r.status === 'ACTIVE' ? 'bg-blue-50 text-blue-700' :
                                'bg-slate-100 text-slate-600'
                              }`}>
                                {r.status === 'UNAPPROVED' ? 'Unapproved' : r.status}
                              </span>
                            </td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {formatPendingDateTime(r.markInAt)}
                            </td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {isActive ? '--' : formatPendingDateTime(r.markOutAt)}
                            </td>
                            <td className="px-5 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                              {isActive ? '--:--' : attendance.workingHour}
                            </td>
                            <td className="px-5 py-3 whitespace-nowrap">
                              {canApprove && (
                                <button
                                  type="button"
                                  onClick={() => openApprovalConfirm(r)}
                                  disabled={!isEligible || isActive || isApproving || Boolean(approvingId)}
                                  title={isActive ? 'Mark Out pending' : isEligible ? 'Approve attendance' : 'This record cannot be approved'}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
                                >
                                  {isApproving && <LoaderCircle className="h-3.5 w-3.5 animate-spin" />}
                                  {isApproving ? 'Approving...' : 'Approve'}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {approvalRecord && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5">
          <div className="absolute inset-0 bg-slate-900/55 backdrop-blur-sm" />
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-confirm-title"
            className="relative z-10 flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl sm:rounded-3xl border border-slate-100 bg-white shadow-2xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-amber-100 bg-amber-50 px-4 py-3 sm:px-6 sm:py-4">
              <div>
                <h3 id="approval-confirm-title" className="text-base font-bold text-amber-800">Confirm Attendance Approval</h3>
                <p className="mt-0.5 text-xs text-slate-500">Review details and confirm the approval.</p>
              </div>
              <button
                type="button"
                onClick={() => setApprovalRecord(null)}
                disabled={isApprovalSaving}
                aria-label="Close approval confirmation"
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 sm:p-6">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {[
                  ['Employee Name', approvalRecord.name],
                  ['Employee ID', approvalRecord.employeeId],
                  ['Designation', approvalRecord.designation],
                  ['Mark In Plant', approvalRecord.markInPlant],
                  ['Mark Out Plant', approvalRecord.markOutPlant],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
                    <div className="mt-1 text-sm font-semibold text-slate-800">{value || '--'}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block text-xs font-semibold text-slate-600">
                  Mark In Date &amp; Time
                  <input
                    type="datetime-local"
                    value={approvalMarkIn}
                    onChange={(event) => setApprovalMarkIn(event.target.value)}
                    disabled={isApprovalSaving}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-100"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-600">
                  Mark Out Date &amp; Time
                  <input
                    type="datetime-local"
                    value={approvalMarkOut}
                    onChange={(event) => setApprovalMarkOut(event.target.value)}
                    disabled={isApprovalSaving}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-normal text-slate-800 outline-none focus:border-amber-400 focus:ring-2 focus:ring-amber-100 disabled:bg-slate-100"
                  />
                </label>
                <div className="sm:col-span-2">
                  <div className="text-xs font-semibold text-slate-600">Working Hour</div>
                  <div className="mt-1.5 rounded-xl border border-slate-200 bg-slate-100 px-3 py-2.5 font-mono text-sm font-semibold text-slate-700">
                    {approvalWorkingHour}
                  </div>
                </div>
              </div>

              {approvalTimeError && (
                <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {approvalTimeError}
                </p>
              )}
            </div>
            <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-slate-100 bg-white p-4 sm:flex-row sm:justify-end sm:px-6">
              <button
                type="button"
                onClick={() => setApprovalRecord(null)}
                disabled={isApprovalSaving}
                className="rounded-xl bg-rose-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={confirmApproval}
                disabled={Boolean(approvalTimeError) || isApprovalSaving}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                {isApprovalSaving && <LoaderCircle className="h-4 w-4 animate-spin" />}
                {isApprovalSaving ? 'Saving...' : 'CONFIRM'}
              </button>
            </footer>
          </section>
        </div>
      )}
    </div>
  );
}

// ─── Header Sort Control Component ──────────────────────────────────────────
function SortHeader({ label, field, currentField, currentDirection, onSort }) {
  const isAscActive = currentField === field && currentDirection === 'asc';
  const isDescActive = currentField === field && currentDirection === 'desc';

  return (
    <th className="px-6 py-3.5 select-none whitespace-nowrap">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold uppercase tracking-wider text-slate-500 text-xs">
          {label}
        </span>
        <div className="inline-flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onSort(field, 'asc')}
            title={`Sort ${label} Ascending`}
            aria-label={`Sort ${label} Ascending`}
            className={`p-1 rounded-md transition-all cursor-pointer ${
              isAscActive
                ? 'bg-blue-100 text-blue-700 shadow-2xs font-bold'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSort(field, 'desc')}
            title={`Sort ${label} Descending`}
            aria-label={`Sort ${label} Descending`}
            className={`p-1 rounded-md transition-all cursor-pointer ${
              isDescActive
                ? 'bg-blue-100 text-blue-700 shadow-2xs font-bold'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-200/70'
            }`}
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </th>
  );
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────
export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statsError, setStatsError] = useState('');
  const statsRequestInFlight = useRef(false);

  // Sorting state for Today's Attendance Stream
  const [sortField, setSortField] = useState(null);
  const [sortDirection, setSortDirection] = useState('asc'); // 'asc' | 'desc'

  const handleSort = (field, direction) => {
    setSortField(field);
    setSortDirection(direction);
  };

  const sortedRecentActivity = React.useMemo(() => {
    const list = stats?.recentActivity ? [...stats.recentActivity] : [];
    if (!sortField) return list;

    return list.sort((a, b) => {
      let comparison = 0;
      if (sortField === 'employee') {
        const valA = (a.employeeName || a.employeeId || '').toLowerCase();
        const valB = (b.employeeName || b.employeeId || '').toLowerCase();
        comparison = valA.localeCompare(valB);
      } else if (sortField === 'plant') {
        const valA = (a.plantName || '').toLowerCase();
        const valB = (b.plantName || '').toLowerCase();
        comparison = valA.localeCompare(valB);
      } else if (sortField === 'markInAt') {
        const timeA = a.markInAt ? new Date(a.markInAt).getTime() : 0;
        const timeB = b.markInAt ? new Date(b.markInAt).getTime() : 0;
        comparison = timeA - timeB;
      } else if (sortField === 'markOutAt') {
        const timeA = a.markOutAt ? new Date(a.markOutAt).getTime() : 0;
        const timeB = b.markOutAt ? new Date(b.markOutAt).getTime() : 0;
        comparison = timeA - timeB;
      } else if (sortField === 'status') {
        const valA = (a.status || '').toLowerCase();
        const valB = (b.status || '').toLowerCase();
        comparison = valA.localeCompare(valB);
      } else if (sortField === 'approval') {
        const valA = (a.approvalStatus || '').toLowerCase();
        const valB = (b.approvalStatus || '').toLowerCase();
        comparison = valA.localeCompare(valB);
      }

      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [stats?.recentActivity, sortField, sortDirection]);

  // Detail popup state
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTitle, setDetailTitle] = useState('');
  const [detailColor, setDetailColor] = useState('blue');
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [approvingId, setApprovingId] = useState('');
  const approvingIdRef = useRef('');
  const [toast, setToast] = useState(null);

  const safeParseJson = async (res) => {
    if (!res) return null;
    try {
      const text = await res.text();
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        return null;
      }
    } catch {
      return null;
    }
  };

  const fetchStats = async () => {
    if (statsRequestInFlight.current) return;

    statsRequestInFlight.current = true;
    setStatsError('');
    setRefreshing(true);
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      if (!res.ok) {
        if (res.status === 401) {
          setStatsError('Your session has expired. Please sign in again.');
        } else if (res.status === 403) {
          setStatsError('You do not have permission to view dashboard statistics.');
        } else {
          console.warn(`Dashboard statistics request failed with HTTP ${res.status}.`);
          setStatsError('Dashboard statistics are temporarily unavailable. Please try again.');
        }
        return;
      }

      const data = await safeParseJson(res);
      if (!data?.success || !data.data || typeof data.data !== 'object' || Array.isArray(data.data)) {
        setStatsError('The server returned invalid dashboard statistics. Please try again.');
        return;
      }

      setStats(data.data);
    } catch (error) {
      console.warn('Dashboard statistics request could not reach the server.', error);
      setStatsError('Unable to load dashboard statistics. Check your connection and try again.');
    } finally {
      statsRequestInFlight.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchStats();
    const timer = setInterval(fetchStats, 30000);
    return () => clearInterval(timer);
  }, []);

  const openDetail = useCallback(async (type, title, color) => {
    setDetailTitle(title);
    setDetailColor(color);
    setDetailData(null);
    setDetailOpen(true);
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/dashboard/detail?type=${type}`);
      if (res.ok) {
        const data = await safeParseJson(res);
        if (data) setDetailData(data);
      }
    } catch (err) {
      console.error('Failed to fetch detail:', err);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const approvePendingRecord = async (record, edits = {}) => {
    const recordId = String(record.id || '');
    if (!recordId || approvingIdRef.current || record.status !== 'COMPLETED' || detailData?.canApprove !== true) return false;

    approvingIdRef.current = recordId;
    setApprovingId(recordId);
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('attendance_token') : null;
      const response = await fetch('/api/attendance/approve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ ids: [recordId], ...edits }),
      });
      const result = await safeParseJson(response);
      if (!response.ok || !result?.success) {
        setToast({ type: 'error', message: result?.error || 'Failed to approve attendance.' });
        return false;
      }

      setDetailData((current) => {
        if (!current || current.type !== 'pendingApprovals') return current;
        const list = current.list.filter((item) => String(item.id) !== recordId);
        return { ...current, list, count: list.length };
      });
      setStats((current) => current
        ? { ...current, pendingApprovals: Math.max(0, (current.pendingApprovals || 0) - 1) }
        : current);
      setToast({ type: 'success', message: result.message || 'Attendance approved successfully.' });
      fetchStats();
      return true;
    } catch (error) {
      console.error('Dashboard approval failed:', error);
      setToast({ type: 'error', message: 'Failed to approve attendance. Please try again.' });
      return false;
    } finally {
      approvingIdRef.current = '';
      setApprovingId('');
    }
  };

  return (
    <AppLayout requiredPermission="dashboard">
      <div className="relative z-[70]">
        <Toast toast={toast} onClose={() => setToast(null)} />
      </div>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Attendance Dashboard</h1>
              {stats?.plantScope && !stats.plantScope.isAllPlants && stats.plantScope.plantNames?.length > 0 && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs">
                  <Factory className="w-3.5 h-3.5" />
                  <span>{stats.plantScope.plantNames.join(', ')}</span>
                </span>
              )}
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Live workforce attendance metrics and operational overview
            </p>
          </div>
          <button
            onClick={fetchStats}
            disabled={refreshing}
            className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-sm font-semibold shadow-xs transition-all active:scale-95 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 text-blue-600 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing...' : 'Refresh Data'}</span>
          </button>
        </div>

        {statsError && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {statsError}
          </p>
        )}

        {/* Primary 3 KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5">
          {/* Card 1: Total Employees */}
          <button
            onClick={() => openDetail('totalEmployees', 'Total Active Employees', 'blue')}
            className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs hover:shadow-md hover:border-blue-200 hover:-translate-y-0.5 transition-all text-left relative overflow-hidden group cursor-pointer w-full"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Total Active Employees</p>
                <p className="text-3xl font-extrabold text-slate-900 mt-2">
                  {loading ? '...' : stats?.totalActiveEmployees ?? (statsError ? '—' : 0)}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-100 group-hover:bg-blue-100 transition-colors">
                <Users className="w-6 h-6" />
              </div>
            </div>
            <div className="mt-4 flex items-center text-xs text-slate-500 font-medium">
              <span className="text-blue-600 font-semibold mr-1.5">Registered</span> on workforce roster
            </div>
            <span className="absolute bottom-2 right-3 text-[10px] text-blue-400 opacity-0 group-hover:opacity-100 transition-opacity font-semibold">Click to view list →</span>
          </button>

          {/* Card 2: Present Employees */}
          <button
            onClick={() => openDetail('present', 'Present Today', 'emerald')}
            className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs hover:shadow-md hover:border-emerald-200 hover:-translate-y-0.5 transition-all text-left relative overflow-hidden group cursor-pointer w-full"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-emerald-600 uppercase tracking-wider">Present Today</p>
                <p className="text-3xl font-extrabold text-slate-900 mt-2">
                  {loading ? '...' : stats?.presentEmployees ?? (statsError ? '—' : 0)}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100 group-hover:bg-emerald-100 transition-colors">
                <UserCheck className="w-6 h-6" />
              </div>
            </div>
            <div className="mt-4 flex items-center text-xs text-emerald-600 font-medium">
              <CheckCircle2 className="w-4 h-4 mr-1" />
              <span>Marked in successfully today</span>
            </div>
            <span className="absolute bottom-2 right-3 text-[10px] text-emerald-500 opacity-0 group-hover:opacity-100 transition-opacity font-semibold">Click to view list →</span>
          </button>

          {/* Card 3: Absent Employees */}
          <button
            onClick={() => openDetail('absent', 'Absent Today', 'rose')}
            className="bg-white rounded-2xl p-6 border border-slate-200/80 shadow-xs hover:shadow-md hover:border-rose-200 hover:-translate-y-0.5 transition-all text-left relative overflow-hidden group cursor-pointer w-full"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-rose-600 uppercase tracking-wider">Absent Today</p>
                <p className="text-3xl font-extrabold text-slate-900 mt-2">
                  {loading ? '...' : stats?.absentEmployees ?? (statsError ? '—' : 0)}
                </p>
              </div>
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 group-hover:bg-rose-100 transition-colors">
                <UserX className="w-6 h-6" />
              </div>
            </div>
            <div className="mt-4 flex items-center text-xs text-slate-500 font-medium">
              <span className="font-mono text-slate-600 mr-1.5 font-bold">Total Active - Present</span>
            </div>
            <span className="absolute bottom-2 right-3 text-[10px] text-rose-400 opacity-0 group-hover:opacity-100 transition-opacity font-semibold">Click to view list →</span>
          </button>
        </div>

        {/* Secondary Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-5">
          {/* Currently on Shift — NOT clickable */}
          <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-md flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-slate-400">Currently on Active Shift</p>
              <p className="text-2xl font-bold mt-1 text-blue-400">{stats?.currentlyOnShift ?? (statsError ? '—' : 0)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center border border-blue-500/30">
              <Clock className="w-5 h-5 animate-spin-slow" />
            </div>
          </div>

          {/* Active Plants — Clickable */}
          <button
            onClick={() => openDetail('plants', 'Active Geofenced Plants', 'indigo')}
            className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md hover:border-indigo-200 hover:-translate-y-0.5 transition-all flex items-center justify-between group cursor-pointer w-full relative overflow-hidden"
          >
            <div className="text-left">
              <p className="text-xs font-medium text-slate-500">Active Geofenced Plants</p>
              <p className="text-2xl font-bold mt-1 text-slate-800">{stats?.totalActivePlants ?? (statsError ? '—' : 0)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center border border-indigo-100 group-hover:bg-indigo-100 transition-colors">
              <Factory className="w-5 h-5" />
            </div>
            <span className="absolute bottom-1.5 right-3 text-[10px] text-indigo-400 opacity-0 group-hover:opacity-100 transition-opacity font-semibold">Click to view →</span>
          </button>

          {/* Pending Approvals — Clickable */}
          <button
            onClick={() => openDetail('pendingApprovals', 'Pending Approvals', 'amber')}
            className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs hover:shadow-md hover:border-amber-200 hover:-translate-y-0.5 transition-all flex items-center justify-between group cursor-pointer w-full relative overflow-hidden"
          >
            <div className="text-left">
              <p className="text-xs font-medium text-slate-500">Pending Approvals</p>
              <p className="text-2xl font-bold mt-1 text-amber-600">{stats?.pendingApprovals ?? (statsError ? '—' : 0)}</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-100 group-hover:bg-amber-100 transition-colors">
              <AlertCircle className="w-5 h-5" />
            </div>
            <span className="absolute bottom-1.5 right-3 text-[10px] text-amber-400 opacity-0 group-hover:opacity-100 transition-opacity font-semibold">Click to view →</span>
          </button>
        </div>

        {/* Recent Activity Table */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Activity className="w-5 h-5 text-blue-600" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900">Today's Attendance Stream</h2>
            </div>
            <span className="text-xs font-medium text-slate-500">Live feed</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-slate-600 min-w-[720px]">
              <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200/70">
                <tr>
                  <SortHeader
                    label="Employee"
                    field="employee"
                    currentField={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeader
                    label="Plant"
                    field="plant"
                    currentField={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeader
                    label="Mark In Time"
                    field="markInAt"
                    currentField={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeader
                    label="Mark Out Time"
                    field="markOutAt"
                    currentField={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeader
                    label="Status"
                    field="status"
                    currentField={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                  <SortHeader
                    label="Approval"
                    field="approval"
                    currentField={sortField}
                    currentDirection={sortDirection}
                    onSort={handleSort}
                  />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                      Loading attendance data...
                    </td>
                  </tr>
                ) : statsError && !stats ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                      Attendance data is currently unavailable.
                    </td>
                  </tr>
                ) : !sortedRecentActivity || sortedRecentActivity.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-8 text-center text-slate-400">
                      No attendance records marked yet today.
                    </td>
                  </tr>
                ) : (
                  sortedRecentActivity.map((record, idx) => (
                    <tr key={record._id || `act-${idx}`} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-6 py-4 font-semibold text-slate-800">
                        {record.employeeName}
                        <span className="block text-xs font-mono font-normal text-slate-400">
                          {record.employeeId}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-700">{record.plantName}</td>
                      <td className="px-6 py-4 font-mono text-xs text-slate-700">
                        {formatKolkataDateTime(record.markInAt)}
                      </td>
                      <td className="px-6 py-4 font-mono text-xs text-slate-700">
                        {record.markOutAt ? formatKolkataDateTime(record.markOutAt) : '— Active Shift —'}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                            record.status === 'COMPLETED'
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'
                              : record.status === 'ACTIVE'
                              ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                              : 'bg-amber-50 text-amber-700 border border-amber-200/60'
                          }`}
                        >
                          {record.status === 'UNAPPROVED' ? 'Unapproved' : record.status}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${
                            record.approvalStatus === 'APPROVED'
                              ? 'bg-emerald-50 text-emerald-700'
                              : record.approvalStatus === 'CANCELLED'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {record.approvalStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Detail Popup Modal */}
      <DetailModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailTitle}
        color={detailColor}
        loading={detailLoading}
        data={detailData}
        approvingId={approvingId}
        onConfirmApprove={approvePendingRecord}
      />
    </AppLayout>
  );
}
