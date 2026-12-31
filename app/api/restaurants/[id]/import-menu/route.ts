import { db, menuItems, restaurants } from "@/app/lib/db";
import { fetchMenuItemsFromUrl } from "@/app/lib/menu-import";
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getSessionUser } from "@/app/lib/session";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = getSessionUser(request);
    if (!session || session.role !== "admin") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id: restaurantId } = await params;
    const restaurant = restaurants.findWithMenuItems(restaurantId) as
      | { id: string; menuUrl: string | null }
      | null;
    if (!restaurant) {
      return NextResponse.json({ error: "Restaurant not found" }, { status: 404 });
    }
    if (!restaurant.menuUrl) {
      return NextResponse.json({ error: "Add an official menu URL before importing" }, { status: 400 });
    }

    const scrapedItems = await fetchMenuItemsFromUrl(restaurant.menuUrl);
    if (scrapedItems.length === 0) {
      return NextResponse.json(
        { error: "No structured menu items were found. Add menu items manually in Manage Menu." },
        { status: 422 }
      );
    }

    const addedItems = db.transaction(() => {
      const existingNames = new Set(
        (menuItems.findByRestaurant(restaurantId) as Array<{ name: string }>)
          .map((item) => item.name.toLocaleLowerCase())
      );
      const created: Array<{
        id: string;
        restaurantId: string;
        name: string;
        description: string | null;
        price: number;
      }> = [];

      for (const item of scrapedItems) {
        const key = item.name.toLocaleLowerCase();
        if (existingNames.has(key)) continue;

        const createdItem = { id: randomUUID(), restaurantId, ...item };
        menuItems.create({ ...createdItem, description: createdItem.description ?? undefined });
        created.push(createdItem);
        existingNames.add(key);
      }

      return created;
    })();

    return NextResponse.json({ items: addedItems, importedCount: addedItems.length });
  } catch (error) {
    console.error("Error importing restaurant menu:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to import menu" },
      { status: 422 }
    );
  }
}