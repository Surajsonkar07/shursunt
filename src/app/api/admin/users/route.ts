import { NextResponse } from "next/server";
import { adminClient, getSessionUser, isAdminUser } from "@/lib/adminAuth";

export const dynamic = "force-dynamic";

async function guard() {
    const me = await getSessionUser();
    if (!me) return { error: NextResponse.json({ error: "Sign in required" }, { status: 401 }) };
    if (!isAdminUser(me)) return { error: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
    const admin = adminClient();
    if (!admin) return { error: NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured" }, { status: 503 }) };
    return { me, admin };
}

export async function GET() {
    const g = await guard();
    if ("error" in g) return g.error;
    const { data, error } = await g.admin.auth.admin.listUsers({ perPage: 200 });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(
        data.users.map((u) => ({
            id: u.id,
            email: u.email,
            created_at: u.created_at,
            last_sign_in_at: u.last_sign_in_at,
            email_confirmed_at: u.email_confirmed_at,
            role: isAdminUser(u) ? "admin" : "user",
        })),
    );
}

export async function DELETE(req: Request) {
    const g = await guard();
    if ("error" in g) return g.error;
    const { id } = await req.json().catch(() => ({}));
    if (!id) return NextResponse.json({ error: "Missing user id" }, { status: 400 });
    if (id === g.me.id) return NextResponse.json({ error: "You cannot delete your own account here" }, { status: 400 });
    const { error } = await g.admin.auth.admin.deleteUser(id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
}

export async function PATCH(req: Request) {
    const g = await guard();
    if ("error" in g) return g.error;
    const { id, role } = await req.json().catch(() => ({}));
    if (!id || (role !== "admin" && role !== "user")) return NextResponse.json({ error: "id and role (admin|user) required" }, { status: 400 });
    if (id === g.me.id && role !== "admin") return NextResponse.json({ error: "You cannot remove your own admin role" }, { status: 400 });
    const { error } = await g.admin.auth.admin.updateUserById(id, { app_metadata: { role } });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
}
