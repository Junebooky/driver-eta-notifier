'use client';

import { useReportingRefresh } from '@/hooks/useReportingRefresh';
import React, { useState, useMemo, useSyncExternalStore } from 'react';
import {
  HqDrivingLog,
  HqDrivingLogStatus,
} from '@/types/drivingLogHq';
import {
  subscribeHqDrivingLogs,
  getHqDrivingLogsSnapshot,
  getHqDrivingLogsServerSnapshot,
  updateHqDrivingLogStatusDb,
  updateHqDrivingLogDb,
  syncHqDrivingLogVipExcelDb,
  deleteHqDrivingLogDb,
  fetchHqDrivingLogsFromDb,
  exportDrivingLogsToCsv,
} from '@/utils/drivingLogHqStorage';
import { HqDrivingLogsFilterBar } from './HqDrivingLogsFilterBar';
import { ALL_HQ_DATES, matchesHqDateRange, type HqDateRange } from '@/utils/hqDateRange';
import { HqDrivingLogsTable } from './HqDrivingLogsTable';
import { HqDrivingLogDetailPanel } from './HqDrivingLogDetailPanel';
import { HqLogExpenseDetailModal } from './HqLogExpenseDetailModal';
import { CheckCircle2, AlertCircle, RotateCw } from 'lucide-react';
import { HqBooking } from '@/types/hq';
import HqHipassImportModal from '../expenses/HqHipassImportModal';

export interface HqDrivingLogsViewProps {
  initialSearchQuery?: string;
  bookings?: HqBooking[];
}

export const HqDrivingLogsView: React.FC<HqDrivingLogsViewProps> = ({
  initialSearchQuery = '',
  bookings = [],
}) => {
  const [isHipassModalOpen, setIsHipassModalOpen] = useState(false);
  // Master logs list via useSyncExternalStore (SSR and Hydration safe)
  const logs = useSyncExternalStore(
    subscribeHqDrivingLogs,
    getHqDrivingLogsSnapshot,
    getHqDrivingLogsServerSnapshot
  );
  const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
  const [selectedExpenseLog, setSelectedExpenseLog] = useState<HqDrivingLog | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const {error:dbError,refreshing:isRefreshing,refresh:handleRefreshLogs}=useReportingRefresh(fetchHqDrivingLogsFromDb);

  // Filters
  const [dateRange, setDateRange] = useState<HqDateRange>(ALL_HQ_DATES);
  const [selectedDriver, setSelectedDriver] = useState<string>('전체');
  const [selectedVehicle, setSelectedVehicle] = useState<string>('전체');
  const [selectedCustomer, setSelectedCustomer] = useState<string>('전체');
  const [selectedStatus, setSelectedStatus] = useState<HqDrivingLogStatus | '전체'>('전체');
  const [searchQuery, setSearchQuery] = useState<string>(initialSearchQuery);

  // Pagination
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Toast feedback
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Derived filter options
  const driverOptions = useMemo(() => {
    return Array.from(new Set(logs.map((l) => l.driverName))).filter(Boolean);
  }, [logs]);

  const vehicleOptions = useMemo(() => {
    return Array.from(
      new Set(logs.map((l) => (l.vehiclePlate ? `${l.vehiclePlate} · ${l.vehicleModel}` : l.vehicleModel)))
    ).filter(Boolean);
  }, [logs]);

  const customerOptions = useMemo(() => {
    return Array.from(new Set(logs.map((l) => l.customerName))).filter(Boolean);
  }, [logs]);

  // Dynamic KPI counts
  const kpiCounts = useMemo(() => {
    const inProgressDrafts = logs.filter((l) => l.status === 'draft').length;
    const pending = logs.filter((l) => l.status === '검토 대기').length;
    const approved = logs.filter((l) => l.status === '승인 완료').length;
    const revision = logs.filter((l) => l.status === '보완 필요').length;
    const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    const totalToday = logs.filter(log=>log.rawDate===today && log.status!=='draft').length;

    return {
      totalToday,
      inProgressDrafts,
      pending,
      approved,
      revision,
    };
  }, [logs]);

  // Filter logs based on user selections
  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      // The selected local KST driving date is inclusive; exports use this exact filtered list.
      if (!matchesHqDateRange(log.rawDate, dateRange)) return false;
      // 1. Status Filter
      if (selectedStatus !== '전체' && log.status !== selectedStatus) {
        return false;
      }

      // 2. Driver Filter
      if (selectedDriver !== '전체' && log.driverName !== selectedDriver) {
        return false;
      }

      // 3. Vehicle Filter
      if (selectedVehicle !== '전체') {
        const matchesV =
          log.vehicleModel === selectedVehicle ||
          log.vehiclePlate === selectedVehicle ||
          `${log.vehiclePlate} · ${log.vehicleModel}` === selectedVehicle ||
          selectedVehicle.includes(log.vehiclePlate);
        if (!matchesV) return false;
      }

      // 4. Customer Filter
      if (selectedCustomer !== '전체' && log.customerName !== selectedCustomer) {
        return false;
      }

      // 5. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matches =
          log.driverName.toLowerCase().includes(q) ||
          log.customerName.toLowerCase().includes(q) ||
          log.vehicleModel.toLowerCase().includes(q) ||
          log.vehiclePlate.toLowerCase().includes(q) ||
          log.stops.some((s) => s.place.toLowerCase().includes(q) || (s.note && s.note.toLowerCase().includes(q)));
        if (!matches) return false;
      }

      return true;
    });
  }, [logs, dateRange, selectedStatus, selectedDriver, selectedVehicle, selectedCustomer, searchQuery]);

  // Paginated logs
  const paginatedLogs = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, currentPage, pageSize]);

  // Selected Log Object
  const selectedLog = useMemo(() => {
    return logs.find((l) => l.id === selectedLogId) || null;
  }, [logs, selectedLogId]);

  // Status Action Handlers (strictly syncs to DB)
  // Server-authoritative review actions: never change local status or announce
  // success when the DB write fails. Drivers and HQ must see the same result.
  const handleApprove = async (logId: string) => {
    const ok = await updateHqDrivingLogStatusDb(logId, '승인 완료');
    if (!ok) {
      showToast('승인 저장에 실패했습니다. 서버 연결을 확인하고 다시 시도해 주세요.');
      return;
    }
    const target = logs.find((l) => l.id === logId);
    showToast(`${target?.driverName || '해당'} 기사의 운행일지가 승인 완료되었습니다.`);
  };

  const handleRequestRevision = async (logId: string, reason: string) => {
    const ok = await updateHqDrivingLogStatusDb(logId, '보완 필요', reason);
    if (!ok) {
      showToast('보완 요청 저장에 실패했습니다. 기사에게 전달되었다고 표시하지 않습니다.');
      return;
    }
    const target = logs.find((l) => l.id === logId);
    showToast(`${target?.driverName || '해당'} 기사의 보완 요청이 서버에 저장되었습니다.`);
  };

  const handleReject = async (logId: string, reason: string) => {
    const ok = await updateHqDrivingLogStatusDb(logId, '반려', reason);
    if (!ok) {
      showToast('반려 저장에 실패했습니다. 서버 연결을 확인하고 다시 시도해 주세요.');
      return;
    }
    const target = logs.find((l) => l.id === logId);
    showToast(`${target?.driverName || '해당'} 기사의 운행일지가 반려 처리되었습니다.`);
  };

  const handleUpdateLog = async (logId: string, patch: Partial<HqDrivingLog>): Promise<boolean> => {
    const res = await updateHqDrivingLogDb(logId, patch);
    if (!res.ok) {
      showToast(res.error || '운행일지 수정에 실패했습니다.');
      return false;
    }
    showToast('운행일지 내용이 수정되었습니다.');
    return true;
  };

  const handleSyncVipExcel = async (logId: string, serviceType?: string): Promise<boolean> => {
    const res = await syncHqDrivingLogVipExcelDb(logId, serviceType);
    if (!res.ok) {
      showToast(res.error || 'VIP Excel 보고서 연동에 실패했습니다.');
      return false;
    }
    const status = res.vipExcelSync?.status;
    if (status === 'synced') {
      showToast('VIP Excel 보고서에 정상 접수되었습니다.');
    } else if (status === 'duplicate') {
      showToast('이미 동일한 내용이 VIP Excel 보고서에 접수되어 있습니다.');
    } else {
      showToast(res.vipExcelSync?.message || 'Excel 보고서 연동 결과를 확인해 주세요.');
    }
    return true;
  };

  const handleDeleteLog = async (logId: string): Promise<boolean> => {
    const res = await deleteHqDrivingLogDb(logId);
    if (!res.ok) {
      showToast(res.error || '운행일지 삭제에 실패했습니다.');
      return false;
    }
    setSelectedLogId(null);
    setIsDetailModalOpen(false);
    showToast('운행일지가 삭제되었습니다.');
    return true;
  };

  const handleExportExcel = () => {
    exportDrivingLogsToCsv(filteredLogs);
    showToast(`총 ${filteredLogs.length}건의 운행일지 데이터가 엑셀로 다운로드되었습니다.`);
  };

  return (
    <div className="space-y-5">
      {/* DB Connection / Query Failure Banner */}
      {dbError && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-rose-800 shadow-xs">
          <div className="flex items-center gap-2.5 text-xs font-semibold">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>운행일지 실시간 DB 조회 실패: {dbError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void handleRefreshLogs();
            }}
            className="text-xs font-bold text-rose-700 bg-white border border-rose-200 px-3 py-1.5 rounded-xl hover:bg-rose-100 transition shrink-0 cursor-pointer"
          >
            다시 시도
          </button>
        </div>
      )}

      {/* Real-time Status & Manual Refresh Bar */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">
            실시간 연동 운행일지 ({logs.length}건)
          </span>
          {kpiCounts.inProgressDrafts > 0 && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-300">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              진행 중 초안 {kpiCounts.inProgressDrafts}건
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleRefreshLogs}
          disabled={isRefreshing}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 shadow-2xs transition active:scale-95 cursor-pointer disabled:opacity-50"
          title="Supabase 실시간 운행일지 새로고침"
        >
          <RotateCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#1E60F3]' : 'text-slate-500'}`} />
          <span>새로고침</span>
        </button>
      </div>

      {/* 1. Filter Bar */}
      <HqDrivingLogsFilterBar
        dateRange={dateRange}
        onChangeDateRange={(next) => { setDateRange(next); setCurrentPage(1); }}
        driverOptions={driverOptions}
        selectedDriver={selectedDriver}
        onSelectDriver={(d) => {
          setSelectedDriver(d);
          setCurrentPage(1);
        }}
        vehicleOptions={vehicleOptions}
        selectedVehicle={selectedVehicle}
        onSelectVehicle={(v) => {
          setSelectedVehicle(v);
          setCurrentPage(1);
        }}
        customerOptions={customerOptions}
        selectedCustomer={selectedCustomer}
        onSelectCustomer={(c) => {
          setSelectedCustomer(c);
          setCurrentPage(1);
        }}
        selectedStatus={selectedStatus}
        onSelectStatus={(s) => {
          setSelectedStatus(s);
          setCurrentPage(1);
        }}
        searchQuery={searchQuery}
        onSearchChange={(q) => {
          setSearchQuery(q);
          setCurrentPage(1);
        }}
        onExportExcel={handleExportExcel}
      />

      {/* 2. Main Working Area: Full-width Driving Logs Table */}
      <div className="w-full">
        <HqDrivingLogsTable
          logs={paginatedLogs}
          totalCount={filteredLogs.length}
          selectedLogId={selectedLog?.id || null}
          onSelectLog={(log) => {
            setSelectedLogId(log.id);
            setIsDetailModalOpen(true);
          }}
          onOpenExpenseDetail={(log) => {
            setSelectedExpenseLog(log);
          }}
          pageSize={pageSize}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setCurrentPage(1);
          }}
          currentPage={currentPage}
          onPageChange={setCurrentPage}
          kpiCounts={kpiCounts}
          selectedStatus={selectedStatus}
          onSelectStatus={(status) => {
            setSelectedStatus(status);
            setCurrentPage(1);
          }}
        />
      </div>

      {/* 3. Detailed Info Modal (Opens on row click or '보기' action) */}
      {isDetailModalOpen && selectedLog && (
        <HqDrivingLogDetailPanel
          log={selectedLog}
          onApprove={handleApprove}
          onRequestRevision={handleRequestRevision}
          onReject={handleReject}
          onUpdateLog={handleUpdateLog}
          onSyncVipExcel={handleSyncVipExcel}
          onDeleteLog={handleDeleteLog}
          onClose={() => setIsDetailModalOpen(false)}
          isModal
        />
      )}

      {/* 4. Dedicated Expense Details Modal (Opens on clicking 경비지출 cell) */}
      {selectedExpenseLog && (
        <HqLogExpenseDetailModal
          log={selectedExpenseLog}
          onClose={() => setSelectedExpenseLog(null)}
        />
      )}

      <HqHipassImportModal
        isOpen={isHipassModalOpen}
        bookings={bookings}
        onClose={() => setIsHipassModalOpen(false)}
        onImported={(summary) => {
          showToast(
            `하이패스 통행료 ${summary.addedCount}건(₩${summary.totalAmount.toLocaleString()})이 운행일지·경비에 연결되었습니다.`
          );
        }}
      />

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 rounded-[15px] bg-white px-4 py-3 text-[12px] font-medium text-[#4D607C] shadow-[0_10px_28px_rgba(35,49,78,0.13)] backdrop-blur-md flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};
