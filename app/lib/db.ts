import Database from "better-sqlite3";
import path from "path";

const dbPath = path.join(process.cwd(), "dev.db");
export const db = new Database(dbPath);

// Enable foreign keys
db.pragma("foreign_keys = ON");

// Initialize database schema
export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS User (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'employee',
      outOfOffice INTEGER NOT NULL DEFAULT 0,
      mustChangePassword INTEGER NOT NULL DEFAULT 1,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS Restaurant (
      id TEXT PRIMARY KEY,
      name TEXT UNIQUE NOT NULL,
      menuUrl TEXT,
      orderUrl TEXT,
      phone TEXT,
      address TEXT,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS MenuItem (
      id TEXT PRIMARY KEY,
      restaurantId TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT,
      price REAL NOT NULL,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (restaurantId) REFERENCES Restaurant(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS "Order" (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      restaurantId TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      totalPrice REAL NOT NULL DEFAULT 0,
      notes TEXT,
      createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (userId) REFERENCES User(id),
      FOREIGN KEY (restaurantId) REFERENCES Restaurant(id)
    );

    CREATE TABLE IF NOT EXISTS OrderItem (
      id TEXT PRIMARY KEY,
      orderId TEXT NOT NULL,
      menuItemId TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      specialRequests TEXT,
      FOREIGN KEY (orderId) REFERENCES "Order"(id) ON DELETE CASCADE,
      FOREIGN KEY (menuItemId) REFERENCES MenuItem(id)
    );

    CREATE TABLE IF NOT EXISTS Setting (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_order_userId ON "Order"(userId);
    CREATE INDEX IF NOT EXISTS idx_order_status ON "Order"(status);
    CREATE INDEX IF NOT EXISTS idx_menuitem_restaurant ON MenuItem(restaurantId);
    CREATE INDEX IF NOT EXISTS idx_orderitem_order ON OrderItem(orderId);
  `);

  const userColumns = db.pragma("table_info(User)") as Array<{ name: string }>;
  if (!userColumns.some((column) => column.name === "mustChangePassword")) {
    db.exec("ALTER TABLE User ADD COLUMN mustChangePassword INTEGER NOT NULL DEFAULT 1");
  }

  const restaurantColumns = db.pragma("table_info(Restaurant)") as Array<{ name: string }>;
  if (!restaurantColumns.some((column) => column.name === "phone")) {
    db.exec("ALTER TABLE Restaurant ADD COLUMN phone TEXT");
  }
  if (!restaurantColumns.some((column) => column.name === "address")) {
    db.exec("ALTER TABLE Restaurant ADD COLUMN address TEXT");
  }
  if (!restaurantColumns.some((column) => column.name === "orderUrl")) {
    db.exec("ALTER TABLE Restaurant ADD COLUMN orderUrl TEXT");
  }
}

// Helper functions for CRUD operations
export const users = {
  create: (data: { id: string; email: string; name: string; password: string; role: string }) => {
    const stmt = db.prepare(
      "INSERT INTO User (id, email, name, password, role) VALUES (?, ?, ?, ?, ?)"
    );
    return stmt.run(data.id, data.email, data.name, data.password, data.role);
  },
  findByEmail: (email: string) => {
    const stmt = db.prepare("SELECT * FROM User WHERE email = ?");
    return stmt.get(email);
  },
  findById: (id: string) => {
    const stmt = db.prepare("SELECT * FROM User WHERE id = ?");
    return stmt.get(id);
  },
  findAll: () => {
    const stmt = db.prepare("SELECT * FROM User ORDER BY createdAt DESC");
    return stmt.all();
  },
  updateOutOfOffice: (id: string, outOfOffice: boolean) => {
    const stmt = db.prepare("UPDATE User SET outOfOffice = ? WHERE id = ?");
    return stmt.run(outOfOffice ? 1 : 0, id);
  },
  updatePassword: (id: string, password: string, mustChangePassword = true) => {
    const stmt = db.prepare("UPDATE User SET password = ?, mustChangePassword = ? WHERE id = ?");
    return stmt.run(password, mustChangePassword ? 1 : 0, id);
  },
  delete: (userId: string) => {
    return db.transaction(() => {
      const deleteUser = db.prepare("DELETE FROM User WHERE id = ?");
      if (!db.prepare("SELECT id FROM User WHERE id = ?").get(userId)) {
        return deleteUser.run(userId);
      }

      db.prepare(`
        DELETE FROM OrderItem
        WHERE orderId IN (SELECT id FROM "Order" WHERE userId = ?)
      `).run(userId);
      db.prepare('DELETE FROM "Order" WHERE userId = ?').run(userId);
      return deleteUser.run(userId);
    })();
  },
  update: (id: string, data: { name?: string; email?: string; role?: string }) => {
    const updates: string[] = [];
    const values: unknown[] = [];

    if (data.name !== undefined) {
      updates.push("name = ?");
      values.push(data.name);
    }
    if (data.email !== undefined) {
      updates.push("email = ?");
      values.push(data.email);
    }
    if (data.role !== undefined) {
      updates.push("role = ?");
      values.push(data.role);
    }

    if (updates.length === 0) return null;

    values.push(id);
    const stmt = db.prepare(`UPDATE User SET ${updates.join(", ")} WHERE id = ?`);
    return stmt.run(...values);
  },
};

export const restaurants = {
  create: (data: {
    id: string;
    name: string;
    menuUrl?: string | null;
    orderUrl?: string | null;
    phone?: string | null;
    address?: string | null;
  }) => {
    const stmt = db.prepare(
      "INSERT INTO Restaurant (id, name, menuUrl, orderUrl, phone, address) VALUES (?, ?, ?, ?, ?, ?)"
    );
    return stmt.run(
      data.id,
      data.name,
      data.menuUrl || null,
      data.orderUrl || null,
      data.phone || null,
      data.address || null
    );
  },
  findAll: () => {
    const stmt = db.prepare("SELECT * FROM Restaurant ORDER BY name");
    return stmt.all();
  },
  findWithMenuItems: (restaurantId: string) => {
    const restaurant = db.prepare("SELECT * FROM Restaurant WHERE id = ?").get(restaurantId);
    if (!restaurant) return null;
    const menuItems = db.prepare("SELECT * FROM MenuItem WHERE restaurantId = ? ORDER BY name").all(restaurantId);
    return { ...restaurant, menuItems };
  },
  updateDetails: (
    restaurantId: string,
    details: {
      menuUrl?: string | null;
      orderUrl?: string | null;
      address?: string | null;
      phone?: string | null;
    }
  ) => {
    const updates: string[] = [];
    const values: Array<string | null> = [];
    for (const field of ["menuUrl", "orderUrl", "address", "phone"] as const) {
      if (details[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(details[field] ?? null);
      }
    }
    if (updates.length === 0) return null;
    values.push(restaurantId);
    return db.prepare(`UPDATE Restaurant SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  },
  delete: (restaurantId: string) => {
    return db.transaction(() => {
      const deleteRestaurant = db.prepare("DELETE FROM Restaurant WHERE id = ?");
      if (!db.prepare("SELECT id FROM Restaurant WHERE id = ?").get(restaurantId)) {
        return deleteRestaurant.run(restaurantId);
      }

      db.prepare(`
        DELETE FROM OrderItem
        WHERE orderId IN (SELECT id FROM "Order" WHERE restaurantId = ?)
      `).run(restaurantId);
      db.prepare('DELETE FROM "Order" WHERE restaurantId = ?').run(restaurantId);
      db.prepare("DELETE FROM MenuItem WHERE restaurantId = ?").run(restaurantId);

      const weeklyRestaurant = db.prepare(
        "SELECT value FROM Setting WHERE key = ?"
      ).get("weekly_restaurant_id") as { value: string } | undefined;
      if (weeklyRestaurant?.value === restaurantId) {
        db.prepare("DELETE FROM Setting WHERE key IN (?, ?)").run(
          "weekly_restaurant_id",
          "weekly_restaurant_reset_at"
        );
      }

      return deleteRestaurant.run(restaurantId);
    })();
  },
};

export const menuItems = {
  create: (data: { id: string; restaurantId: string; name: string; description?: string; price: number }) => {
    const stmt = db.prepare(
      "INSERT INTO MenuItem (id, restaurantId, name, description, price) VALUES (?, ?, ?, ?, ?)"
    );
    return stmt.run(data.id, data.restaurantId, data.name, data.description || null, data.price);
  },
  findByRestaurant: (restaurantId: string) => {
    const stmt = db.prepare("SELECT * FROM MenuItem WHERE restaurantId = ? ORDER BY name");
    return stmt.all(restaurantId);
  },
  findById: (id: string) => {
    return db.prepare("SELECT * FROM MenuItem WHERE id = ?").get(id) as
      | { id: string; restaurantId: string; name: string; description: string | null; price: number }
      | undefined;
  },
  update: (id: string, data: { name: string; description: string | null; price: number }) => {
    const stmt = db.prepare("UPDATE MenuItem SET name = ?, description = ?, price = ? WHERE id = ?");
    return stmt.run(data.name, data.description, data.price, id);
  },
  delete: (id: string) => {
    return db.prepare("DELETE FROM MenuItem WHERE id = ?").run(id);
  },
  isOrdered: (id: string) => {
    return !!db.prepare("SELECT 1 FROM OrderItem WHERE menuItemId = ? LIMIT 1").get(id);
  },
};

export const orders = {
  create: (data: {
    id: string;
    userId: string;
    restaurantId: string;
    notes?: string;
    totalPrice?: number;
  }) => {
    const stmt = db.prepare(
      "INSERT INTO \"Order\" (id, userId, restaurantId, totalPrice, notes) VALUES (?, ?, ?, ?, ?)"
    );
    return stmt.run(data.id, data.userId, data.restaurantId, data.totalPrice ?? 0, data.notes || null);
  },
  findById: (id: string) => {
    const stmt = db.prepare("SELECT * FROM \"Order\" WHERE id = ?");
    return stmt.get(id);
  },
  findByUser: (userId: string) => {
    const stmt = db.prepare("SELECT * FROM \"Order\" WHERE userId = ? ORDER BY createdAt DESC");
    return stmt.all(userId);
  },
  findAll: (filters?: { status?: string }) => {
    let query = 'SELECT * FROM "Order"';
    const params: unknown[] = [];
    if (filters?.status) {
      query += " WHERE status = ?";
      params.push(filters.status);
    }
    query += " ORDER BY createdAt DESC";
    const stmt = db.prepare(query);
    return params.length > 0 ? stmt.all(...params) : stmt.all();
  },
  updateStatus: (id: string, status: string) => {
    const stmt = db.prepare('UPDATE "Order" SET status = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?');
    return stmt.run(status, id);
  },
  delete: (id: string) => {
    return db.prepare('DELETE FROM "Order" WHERE id = ?').run(id);
  },
  withItems: (orderId: string) => {
    const order = orders.findById(orderId);
    if (!order) return null;
    const rawItems = db
      .prepare(
        `SELECT oi.id, oi.orderId, oi.menuItemId, oi.quantity, oi.specialRequests, mi.name, mi.description, mi.price 
         FROM OrderItem oi 
         JOIN MenuItem mi ON oi.menuItemId = mi.id 
         WHERE oi.orderId = ?`
      )
      .all(orderId) as Array<{
        id: string;
        orderId: string;
        menuItemId: string;
        quantity: number;
        specialRequests: string | null;
        name: string;
        description: string | null;
        price: number;
      }>;
    
    const items = rawItems.map((item) => ({
      id: item.id,
      orderId: item.orderId,
      menuItemId: item.menuItemId,
      quantity: item.quantity,
      specialRequests: item.specialRequests,
      menuItem: {
        id: item.menuItemId,
        name: item.name,
        description: item.description,
        price: item.price,
      },
    }));
    
    return { ...order, items };
  },
};

export const orderItems = {
  create: (data: { id: string; orderId: string; menuItemId: string; quantity: number; specialRequests?: string }) => {
    const stmt = db.prepare(
      "INSERT INTO OrderItem (id, orderId, menuItemId, quantity, specialRequests) VALUES (?, ?, ?, ?, ?)"
    );
    return stmt.run(data.id, data.orderId, data.menuItemId, data.quantity, data.specialRequests || null);
  },
  findByOrder: (orderId: string) => {
    const stmt = db.prepare(
      `SELECT oi.*, mi.name, mi.description, mi.price 
       FROM OrderItem oi 
       JOIN MenuItem mi ON oi.menuItemId = mi.id 
       WHERE oi.orderId = ?`
    );
    return stmt.all(orderId);
  },
};

export const settings = {
  get: (key: string) => {
    const stmt = db.prepare("SELECT value FROM Setting WHERE key = ?");
    const result = stmt.get(key) as { value: string } | undefined;
    return result?.value || null;
  },
  getUpdatedAt: (key: string) => {
    const stmt = db.prepare("SELECT updatedAt FROM Setting WHERE key = ?");
    const result = stmt.get(key) as { updatedAt: string } | undefined;
    return result?.updatedAt || null;
  },
  set: (key: string, value: string) => {
    const stmt = db.prepare(
      "INSERT OR REPLACE INTO Setting (key, value, updatedAt) VALUES (?, ?, CURRENT_TIMESTAMP)"
    );
    return stmt.run(key, value);
  },
  delete: (key: string) => {
    const stmt = db.prepare("DELETE FROM Setting WHERE key = ?");
    return stmt.run(key);
  },
};

const pacificDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  hourCycle: "h23",
});

const getPacificDateParts = (date: Date) => {
  const parts = pacificDateFormatter.formatToParts(date);
  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: getPart("year"),
    month: getPart("month"),
    day: getPart("day"),
    hour: getPart("hour"),
    minute: getPart("minute"),
  };
};

const getPacificResetDate = (year: number, month: number, day: number) => {
  const wallClockAsUtc = Date.UTC(year, month - 1, day, 17);
  const pacificParts = getPacificDateParts(new Date(wallClockAsUtc));
  const pacificTimeAsUtc = Date.UTC(
    pacificParts.year,
    pacificParts.month - 1,
    pacificParts.day,
    pacificParts.hour,
    pacificParts.minute
  );
  return new Date(wallClockAsUtc - (pacificTimeAsUtc - wallClockAsUtc));
};

const getNextWeeklyRestaurantReset = (now: Date) => {
  const { year, month, day } = getPacificDateParts(now);
  const currentPacificDate = new Date(Date.UTC(year, month - 1, day));
  const daysUntilWednesday = (3 - currentPacificDate.getUTCDay() + 7) % 7;
  let resetDate = getPacificResetDate(year, month, day + daysUntilWednesday);

  if (resetDate <= now) {
    resetDate = getPacificResetDate(year, month, day + daysUntilWednesday + 7);
  }

  return resetDate;
};

export const getWeeklyRestaurant = () => {
  const restaurantId = settings.get("weekly_restaurant_id");
  if (!restaurantId) return null;

  const now = new Date();
  const resetAtValue = settings.get("weekly_restaurant_reset_at");
  if (!resetAtValue) {
    const selectedAtValue = settings.getUpdatedAt("weekly_restaurant_id");
    const selectedAt = selectedAtValue
      ? new Date(`${selectedAtValue.replace(" ", "T")}Z`)
      : now;
    if (Number.isNaN(selectedAt.getTime())) {
      throw new Error("Invalid weekly restaurant selection time");
    }
    const resetAt = getNextWeeklyRestaurantReset(selectedAt);
    if (now >= resetAt) {
      db.transaction(() => {
        settings.delete("weekly_restaurant_id");
        settings.delete("weekly_restaurant_reset_at");
      })();
      return null;
    }
    settings.set("weekly_restaurant_reset_at", resetAt.toISOString());
  } else {
    const resetAt = new Date(resetAtValue);
    if (Number.isNaN(resetAt.getTime())) {
      throw new Error("Invalid weekly restaurant reset time");
    }
    if (now >= resetAt) {
      db.transaction(() => {
        settings.delete("weekly_restaurant_id");
        settings.delete("weekly_restaurant_reset_at");
      })();
      return null;
    }
  }

  const restaurant = restaurants.findWithMenuItems(restaurantId);
  return restaurant;
};

export const setWeeklyRestaurant = (restaurantId: string) => {
  const resetAt = getNextWeeklyRestaurantReset(new Date()).toISOString();
  return db.transaction(() => {
    settings.set("weekly_restaurant_id", restaurantId);
    settings.set("weekly_restaurant_reset_at", resetAt);
  })();
};

export const clearWeeklyRestaurant = () => {
  return db.transaction(() => {
    settings.delete("weekly_restaurant_id");
    settings.delete("weekly_restaurant_reset_at");
  })();
};
