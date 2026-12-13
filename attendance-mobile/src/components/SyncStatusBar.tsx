interface SyncStatusBarProps {
  online: boolean;
  lastLoadedAt?: string;
  loading: boolean;
  onRefresh: () => void;
}

export default function SyncStatusBar({
  online,
  lastLoadedAt,
  loading,
  onRefresh,
}: SyncStatusBarProps) {
  return (
    <div
      className={`rounded-xl px-4 py-3 flex items-center justify-between gap-3 shadow-sm ${
        online
          ? "bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200"
          : "bg-gradient-to-r from-red-50 to-amber-50 border border-red-200"
      }`}
    >
      <div className="min-w-0 flex items-center gap-3">
        <div
          className={`shrink-0 w-3 h-3 rounded-full ${
            online ? "bg-green-500 animate-pulse" : "bg-red-500"
          }`}
        />
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-800">
            {online ? "Online — Live Server" : "Offline — Internet Required"}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {online
              ? lastLoadedAt
                ? `Loaded live at ${new Date(lastLoadedAt).toLocaleTimeString()}`
                : "Connected directly to server"
              : "Connect to the internet to load students and mark attendance"}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRefresh}
        disabled={!online || loading}
        className={`shrink-0 rounded-lg px-4 py-2 text-xs font-bold transition-all ${
          online && !loading
            ? "bg-gradient-to-r from-blue-600 to-green-600 text-white shadow-sm hover:shadow-md active:scale-95"
            : "bg-slate-200 text-slate-400 cursor-not-allowed"
        }`}
      >
        {loading ? "Loading…" : "↻ Refresh"}
      </button>
    </div>
  );
}
