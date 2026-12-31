import { users, orders, getWeeklyRestaurant } from "@/app/lib/db";
import { NextResponse, NextRequest } from "next/server";
import { getSessionUser } from "@/app/lib/session";

export async function GET(request: NextRequest) {
  try {
    const session = getSessionUser(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const allUsers = users.findAll() as Array<{
      id: string;
      name: string;
      email: string;
      outOfOffice: number | boolean;
    }>;
    const weeklyRestaurant = getWeeklyRestaurant() as { id: string; name: string } | null;

    const enrichedUsers = allUsers.map((user) => {
      const userOrders = orders.findByUser(user.id) as Array<{
        id: string;
        restaurantId: string;
        createdAt: string | null;
      }>;
      const currentRestaurantOrder = weeklyRestaurant
        ? userOrders.find((order) => order.restaurantId === weeklyRestaurant.id)
        : null;

      let latestOrderDetails = null;
      if (currentRestaurantOrder && weeklyRestaurant) {
        const orderWithItems = orders.withItems(currentRestaurantOrder.id) as
          | {
              id: string;
              createdAt: string;
              items: unknown[];
            }
          | null;
        if (orderWithItems) {
          latestOrderDetails = {
            id: orderWithItems.id,
            restaurant: weeklyRestaurant.name,
            items: orderWithItems.items || [],
            createdAt: orderWithItems.createdAt,
          };
        }
      }

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        outOfOffice: user.outOfOffice === 1 || user.outOfOffice === true,
        latestOrderDetails,
      };
    });

    return NextResponse.json(enrichedUsers);
  } catch (error) {
    console.error("Error fetching users with order status:", error);
    return NextResponse.json(
      { error: "Failed to fetch users" },
      { status: 500 }
    );
  }
}
