import { users } from "@/app/lib/db";
import { getSessionUser } from "@/app/lib/session";
import bcrypt from "bcryptjs";
import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const session = getSessionUser(request, true);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!session.mustChangePassword) {
      return NextResponse.json({ error: "Password change is not required" }, { status: 400 });
    }

    const body: unknown = await request.json();
    const password = body && typeof body === "object" && "password" in body
      ? (body as { password?: unknown }).password
      : undefined;
    if (typeof password !== "string" || password.length < 4 || password.length > 20) {
      return NextResponse.json({ error: "Password must be 4 to 20 characters" }, { status: 400 });
    }

    users.updatePassword(session.id, await bcrypt.hash(password, 10), false);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Password change error:", error);
    return NextResponse.json({ error: "Failed to change password" }, { status: 500 });
  }
}