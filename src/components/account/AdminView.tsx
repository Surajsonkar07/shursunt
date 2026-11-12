"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { PageHeader, Panel } from "@/components/terminal/Panel";
import { DataState, RetryButton } from "@/components/terminal/DataState";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DialogRoot, DialogContent } from "@/components/ui/sheet";
import { useAuth } from "@/context/AuthContext";
import { fmtAgo, fmtDateIST } from "@/lib/format";

interface AdminUser {
    id: string;
    email: string;
    created_at: string;
    last_sign_in_at: string | null;
    email_confirmed_at: string | null;
    role: "admin" | "user";
}

export function AdminView() {
    const { user } = useAuth();
    const qc = useQueryClient();
    const [confirm, setConfirm] = useState<AdminUser | null>(null);
    const q = useQuery({
        queryKey: ["admin-users"],
        queryFn: async () => {
            const res = await fetch("/api/admin/users");
            const json = await res.json();
            if (!res.ok) throw Object.assign(new Error(json.error || `HTTP ${res.status}`), { status: res.status });
            return json as AdminUser[];
        },
        retry: false,
    });
    const call = useMutation({
        mutationFn: async (args: { method: "PATCH" | "DELETE"; body: Record<string, string> }) => {
            const res = await fetch("/api/admin/users", { method: args.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(args.body) });
            const json = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        },
        onSuccess: (_d, v) => {
            toast.success(v.method === "DELETE" ? "User deleted" : "Role updated");
            void qc.invalidateQueries({ queryKey: ["admin-users"] });
        },
        onError: (e) => toast.error((e as Error).message),
    });

    const status = (q.error as { status?: number } | null)?.status;

    return (
        <div className="space-y-4">
            <PageHeader kicker="Account" title="Admin" description="Users of this deployment. Roles are stored in Supabase app_metadata, which only the server can change." />
            <Panel title={q.data ? `${q.data.length} users` : "Users"}>
                {q.isLoading ? (
                    <div className="space-y-2 p-3">
                        {Array.from({ length: 5 }).map((_, i) => (
                            <Skeleton key={i} className="h-10 w-full" />
                        ))}
                    </div>
                ) : q.isError ? (
                    <DataState kind={status === 403 || status === 401 ? "config" : "error"} title={status === 403 ? "Admins only" : "Could not load users"} action={status && status >= 500 ? <RetryButton onClick={() => q.refetch()} /> : undefined}>
                        {(q.error as Error).message}
                        {status === 403 && ". Ask an admin to grant your account the admin role, or add your email to ADMIN_EMAILS."}
                    </DataState>
                ) : (
                    <ul className="divide-y">
                        {q.data!.map((u) => (
                            <li key={u.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 sm:px-4">
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className="truncate text-[13px] font-medium">{u.email}</span>
                                        {u.role === "admin" && <Badge tone="primary">admin</Badge>}
                                        {!u.email_confirmed_at && <Badge tone="warn">unverified</Badge>}
                                    </div>
                                    <div className="num text-[11px] text-muted-foreground">
                                        joined {fmtDateIST(u.created_at)} · last seen {u.last_sign_in_at ? fmtAgo(u.last_sign_in_at) : "never"}
                                    </div>
                                </div>
                                <Button
                                    size="xs"
                                    disabled={call.isPending || u.id === user?.id}
                                    onClick={() => call.mutate({ method: "PATCH", body: { id: u.id, role: u.role === "admin" ? "user" : "admin" } })}
                                >
                                    {u.role === "admin" ? "Remove admin" : "Make admin"}
                                </Button>
                                <Button size="xs" variant="ghost" disabled={call.isPending || u.id === user?.id} onClick={() => setConfirm(u)} aria-label={`Delete ${u.email}`}>
                                    <Trash2 aria-hidden />
                                </Button>
                            </li>
                        ))}
                    </ul>
                )}
            </Panel>
            <DialogRoot open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
                {confirm && (
                    <DialogContent title="Delete this user?" description={confirm.email}>
                        <div className="space-y-4 p-5">
                            <p className="text-[13px] text-muted-foreground">This permanently removes the account and cannot be undone. Their saved signals and watchlist rows may remain in the database.</p>
                            <div className="flex justify-end gap-2">
                                <Button size="sm" onClick={() => setConfirm(null)}>
                                    Cancel
                                </Button>
                                <Button
                                    size="sm"
                                    variant="down"
                                    onClick={() => {
                                        call.mutate({ method: "DELETE", body: { id: confirm.id } });
                                        setConfirm(null);
                                    }}
                                >
                                    Delete user
                                </Button>
                            </div>
                        </div>
                    </DialogContent>
                )}
            </DialogRoot>
        </div>
    );
}
