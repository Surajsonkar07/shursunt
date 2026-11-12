import { OfflineRetry } from "./retry";

export default function OfflinePage() {
    return (
        <main className="grid-bg grid min-h-dvh place-items-center p-6">
            <div className="panel w-full max-w-md p-6">
                <div className="label">No connection</div>
                <h1 className="mt-1 text-2xl font-bold">You are offline</h1>
                <p className="mt-2 text-[14px] text-muted-foreground">
                    ShursunT needs a network connection for live prices. Pages and market lists you opened recently are still
                    available from the cache — go back to view them, or retry when you are online again.
                </p>
                <OfflineRetry />
            </div>
        </main>
    );
}
