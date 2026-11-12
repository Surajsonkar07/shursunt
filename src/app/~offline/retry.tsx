"use client";

export function OfflineRetry() {
    return (
        <div className="mt-5 flex gap-2">
            <button
                type="button"
                onClick={() => window.location.reload()}
                className="h-9 rounded-sm bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
                Retry
            </button>
            <button type="button" onClick={() => history.back()} className="h-9 rounded-sm border px-4 text-sm font-medium hover:bg-surface-2">
                Go back
            </button>
        </div>
    );
}
