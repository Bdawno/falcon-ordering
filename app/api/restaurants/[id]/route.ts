import { restaurants } from "@/app/lib/db";
import { NextResponse, NextRequest } from "next/server";
import { getSessionUser } from "@/app/lib/session";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = getSessionUser(request);
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid restaurant details" }, { status: 400 });
    }

    const { menuUrl, orderUrl, address, phone } = body as {
      menuUrl?: unknown;
      orderUrl?: unknown;
      address?: unknown;
      phone?: unknown;
    };
    if (
      (menuUrl !== undefined && menuUrl !== null && typeof menuUrl !== "string") ||
      (orderUrl !== undefined && orderUrl !== null && typeof orderUrl !== "string") ||
      (address !== undefined && address !== null && typeof address !== "string") ||
      (phone !== undefined && phone !== null && typeof phone !== "string")
    ) {
      return NextResponse.json({ error: "Invalid restaurant details" }, { status: 400 });
    }

    const normalizeUrl = (value: string | null | undefined) => {
      const url = typeof value === "string" ? value.trim() : "";
      if (!url) return null;
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        throw new Error("URLs must use HTTP or HTTPS");
      }
      return url;
    };

    let normalizedMenuUrl: string | null;
    let normalizedOrderUrl: string | null;
    try {
      normalizedMenuUrl = normalizeUrl(menuUrl as string | null | undefined);
      normalizedOrderUrl = normalizeUrl(orderUrl as string | null | undefined);
    } catch {
      return NextResponse.json({ error: "URLs must use HTTP or HTTPS" }, { status: 400 });
    }

    const normalizedAddress = typeof address === "string" && address.trim() ? address.trim() : null;
    const normalizedPhone = typeof phone === "string" && phone.trim() ? phone.trim() : null;
    const { id } = await params;
    const result = restaurants.updateDetails(id, {
      menuUrl: normalizedMenuUrl,
      orderUrl: normalizedOrderUrl,
      ...(address !== undefined ? { address: normalizedAddress } : {}),
      ...(phone !== undefined ? { phone: normalizedPhone } : {}),
    });
    if (!result) {
      return NextResponse.json({ error: "No restaurant details supplied" }, { status: 400 });
    }
    if (result.changes === 0) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    return NextResponse.json({
      id,
      menuUrl: normalizedMenuUrl,
      orderUrl: normalizedOrderUrl,
      ...(address !== undefined ? { address: normalizedAddress } : {}),
      ...(phone !== undefined ? { phone: normalizedPhone } : {}),
    });
  } catch (error) {
    console.error("Error updating restaurant URLs:", error);
    return NextResponse.json({ error: "Failed to update restaurant URLs" }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = getSessionUser(request);
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: restaurantId } = await params;

    const result = restaurants.delete(restaurantId);
    if (result.changes === 0) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Restaurant deleted successfully" });
  } catch (error) {
    console.error("Error deleting restaurant:", error);
    return NextResponse.json(
      { error: "Failed to delete restaurant" },
      { status: 500 }
    );
  }
}
