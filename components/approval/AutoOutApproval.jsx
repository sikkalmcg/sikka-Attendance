'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle, Clock, RefreshCw } from 'lucide-react';
import Modal from '@/components/common/Modal';
import {
  formatHoursHHMM,
  formatKolkataDateTime,
  formatKolkataTime,
  toKolkataDateTimeLocal,
} from '@/lib/timezone';
import { getNextCalendarDate, isPendingAutoOutApprovalRecord, validateAutoOutMarkOut } from '@/lib/autoOutApproval';

export default function AutoOutApproval({ attendances, loading, onRefresh, searchTerm, selectedDate, onNotify }) {
  const [activePlants, setActivePlants] = useState([]);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [markOutDate, setMarkOutDate] = useState('');
  const [markOutTime, setMarkOutTime] = useState('');
  const [plantId, setPlantId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('attendance_token');
    fetch('/api/plants', {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to load active plants.');
        return data.plants || [];
      })
      .then((plants) => {
        if (active) setActivePlants(plants.filter((plant) => plant.status === 'Active' || plant.active === true));
      })
      .catch((error) => {
        if (active) onNotify({ type: 'error', message: error.message });
      });
    return () => {
      active = false;
    };
  }, [onNotify]);

  useEffect(() => {
    if (!selectedRecord) return;
    const markInPlant = activePlants.find((plant) =>
      (selectedRecord.markInPlantId && [plant.plantId, plant.id, plant._id].some((id) => String(id) === String(selectedRecord.markInPlantId))) ||
      (selectedRecord.markInPlantName && plant.plantName === selectedRecord.markInPlantName)
    );
    setPlantId(markInPlant?.plantId || '');
  }, [activePlants, selectedRecord]);

  const visibleRecords = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return attendances.filter((record) => {
      if (!isPendingAutoOutApprovalRecord(record)) return false;
      if (selectedDate && (record.attendanceDate || '') !== selectedDate) return false;
      if (!query) return true;
      return [
        record.employeeId,
        record.employeeName,
        record.designation,
        record.markInPlantName,
        record.markOutAt ? formatKolkataDateTime(record.markOutAt) : '',
      ].some((value) => String(value || '').toLowerCase().includes(query));
    });
  }, [attendances, searchTerm, selectedDate]);

  const markInLocalDate = selectedRecord
    ? toKolkataDateTimeLocal(selectedRecord.markInAt).slice(0, 10)
    : '';
  const maxMarkOutDate = markInLocalDate ? getNextCalendarDate(markInLocalDate) : '';
  const approvalValidation = selectedRecord
    ? validateAutoOutMarkOut(selectedRecord.markInAt, markOutDate, markOutTime)
    : null;
  const workingMinutes = approvalValidation?.workingMinutes || 0;

  const openApproval = (record) => {
    setSelectedRecord(record);
    setMarkOutDate(toKolkataDateTimeLocal(record.markOutAt).slice(0, 10));
    setMarkOutTime(formatKolkataTime(record.markOutAt));
  };

  const closeApproval = (force = false) => {
    if (saving && !force) return;
    setSelectedRecord(null);
    setMarkOutDate('');
    setMarkOutTime('');
    setPlantId('');
  };

  const confirmApproval = async (event) => {
    event.preventDefault();
    if (!selectedRecord || !markOutDate || !markOutTime || !plantId) {
      onNotify({ type: 'error', message: 'Mark OUT date, time, and Out Plant are required.' });
      return;
    }

    if (approvalValidation?.error) {
      onNotify({ type: 'error', message: approvalValidation.error });
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('attendance_token');
      const response = await fetch(`/api/approvals/auto-out/${encodeURIComponent(selectedRecord.id || selectedRecord._id)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ markOutDate, markOutTime, plantId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to approve Auto-Out attendance.');

      closeApproval(true);
      onNotify({ type: 'success', message: 'Auto-Out attendance approved successfully.' });
      await onRefresh();
    } catch (error) {
      onNotify({ type: 'error', message: error.message || 'Failed to approve Auto-Out attendance.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] uppercase font-bold text-slate-500 border-b border-slate-100">
              <tr>
                <th className="py-3 px-4">Employee Name / ID</th>
                <th className="py-3 px-4">Designation</th>
                <th className="py-3 px-4">Mark IN Date &amp; Time</th>
                <th className="py-3 px-4">Mark IN Plant</th>
                <th className="py-3 px-4">Mark Out Type</th>
                <th className="py-3 px-4">Auto Out Date &amp; Time</th>
                <th className="py-3 px-4">Working Hour</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    Loading Auto-Out records...
                  </td>
                </tr>
              ) : visibleRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    <p className="font-semibold text-slate-700">No pending Auto-Out records found.</p>
                  </td>
                </tr>
              ) : visibleRecords.map((record) => (
                <tr key={record.id || record._id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-semibold text-slate-900">{record.employeeName || '-'}</span>
                    <span className="block mt-0.5 font-mono text-blue-600">{record.employeeId || '-'}</span>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">{record.designation || 'Staff'}</td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap">{formatKolkataDateTime(record.markInAt)}</td>
                  <td className="py-3 px-4 whitespace-nowrap">{record.markInPlantName || '-'}</td>
                  <td className="py-3 px-4 whitespace-nowrap">Auto-Out</td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap">{formatKolkataDateTime(record.markOutAt)}</td>
                  <td className="py-3 px-4 font-mono whitespace-nowrap">{formatHoursHHMM(record.workingMinutes)}</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openApproval(record)}
                      className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors"
                    >
                      Approval
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={Boolean(selectedRecord)} onClose={closeApproval} title="Approve Auto-Out Attendance" maxWidth="max-w-2xl">
        {selectedRecord && (
          <form onSubmit={confirmApproval} className="space-y-5">
            <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <h4 className="mb-3 text-xs font-bold uppercase tracking-wide text-slate-500">Employee Information</h4>
              <dl className="grid gap-3 text-xs sm:grid-cols-2">
                <div><dt className="text-slate-500">Employee Name / ID</dt><dd className="mt-1 font-semibold text-slate-900">{selectedRecord.employeeName || '-'} / {selectedRecord.employeeId || '-'}</dd></div>
                <div><dt className="text-slate-500">Designation</dt><dd className="mt-1 font-semibold text-slate-900">{selectedRecord.designation || 'Staff'}</dd></div>
                <div><dt className="text-slate-500">Mark IN Date &amp; Time</dt><dd className="mt-1 font-mono font-semibold text-slate-900">{formatKolkataDateTime(selectedRecord.markInAt)}</dd></div>
                <div><dt className="text-slate-500">IN Plant</dt><dd className="mt-1 font-semibold text-slate-900">{selectedRecord.markInPlantName || '-'}</dd></div>
              </dl>
            </section>

            <section className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">Mark OUT Date &amp; Time</label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={markOutDate}
                    min={markInLocalDate}
                    max={maxMarkOutDate}
                    onChange={(event) => setMarkOutDate(event.target.value)}
                    required
                    aria-label="Mark OUT date"
                    className="w-full rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-xs font-mono text-slate-500"
                  />
                  <input
                    type="time"
                    value={markOutTime}
                    onChange={(event) => setMarkOutTime(event.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">Mark OUT must be later than Mark IN and within 18 hours.</p>
              </div>

              <div>
                <label htmlFor="auto-out-plant" className="mb-1.5 block text-xs font-semibold text-slate-700">Out Plant</label>
                <select
                  id="auto-out-plant"
                  value={plantId}
                  onChange={(event) => setPlantId(event.target.value)}
                  required
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">Select an active plant</option>
                  {activePlants.map((plant) => (
                    <option key={plant.plantId || plant.id} value={plant.plantId}>{plant.plantName}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-blue-100 bg-blue-50/70 p-3.5">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-blue-900">
                  <Clock className="h-4 w-4 text-blue-600" /> Working Hours (HH:MM)
                </span>
                <span className="font-mono text-sm font-bold text-blue-700">
                  {formatHoursHHMM(workingMinutes)}
                </span>
              </div>
              {approvalValidation?.error && (
                <p className="flex items-center gap-1.5 text-xs font-medium text-rose-600">
                  <AlertCircle className="h-4 w-4" /> {approvalValidation.error}
                </p>
              )}
            </section>

            <footer className="flex gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={closeApproval}
                disabled={saving}
                className="flex-1 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || !plantId || !markOutDate || !markOutTime || Boolean(approvalValidation?.error)}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CheckCircle className="h-4 w-4" />
                {saving ? 'Confirming...' : 'Confirm'}
              </button>
            </footer>
          </form>
        )}
      </Modal>
    </>
  );
}
