import { restaurants } from "@/app/lib/db";
import { NextResponse, NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { getSessionUser } from "@/app/lib/session";

export async function GET(request: NextRequest) {
  try {
    const session = getSessionUser(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const all = restaurants.findAll() as Array<{ id: string }>;
    const restaurantsWithMenus = all.map((restaurant) => ({
      ...restaurant,
      menuItems: (restaurants.findWithMenuItems(restaurant.id) as { menuItems?: unknown[] } | null)?.menuItems || [],
    }));

    return NextResponse.json(restaurantsWithMenus);
  } catch (error) {
    console.error("Error fetching restaurants:", error);
    return NextResponse.json(
      { error: "Failed to fetch restaurants" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = getSessionUser(request);
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body: unknown = await request.json();
    const { name, menuUrl, orderUrl, address, phone } = body as {
      name?: unknown;
      menuUrl?: unknown;
      orderUrl?: unknown;
      address?: unknown;
      phone?: unknown;
    };
    const normalizedOrderUrl = typeof orderUrl === "string" && orderUrl.trim()
      ? orderUrl.trim()
      : null;
    if (
      typeof name !== "string" ||
      !name.trim() ||
      (menuUrl !== undefined && menuUrl !== null && typeof menuUrl !== "string") ||
      (orderUrl !== undefined && orderUrl !== null && typeof orderUrl !== "string") ||
      (address !== undefined && address !== null && typeof address !== "string") ||
      (phone !== undefined && phone !== null && typeof phone !== "string")
    ) {
      return NextResponse.json({ error: "Invalid restaurant data" }, { status: 400 });
    }

    if (normalizedOrderUrl) {
      try {
        const parsedOrderUrl = new URL(normalizedOrderUrl);
        if (parsedOrderUrl.protocol !== "http:" && parsedOrderUrl.protocol !== "https:") {
          throw new Error("Invalid protocol");
        }
      } catch {
        return NextResponse.json({ error: "Order Online URL must use HTTP or HTTPS" }, { status: 400 });
      }
    }

    const id = randomUUID();
    restaurants.create({
      id,
      name: name.trim(),
      menuUrl: typeof menuUrl === "string" && menuUrl.trim() ? menuUrl.trim() : null,
      orderUrl: normalizedOrderUrl,
      address: typeof address === "string" && address.trim() ? address.trim() : null,
      phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
    });

    return NextResponse.json({
      id,
      name: name.trim(),
      menuUrl: typeof menuUrl === "string" && menuUrl.trim() ? menuUrl.trim() : null,
      orderUrl: normalizedOrderUrl,
      address: typeof address === "string" && address.trim() ? address.trim() : null,
      phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
    });
  } catch (error) {
    console.error("Error creating restaurant:", error);
    return NextResponse.json(
      { error: "Failed to create restaurant" },
      { status: 500 }
    );
  }
}
