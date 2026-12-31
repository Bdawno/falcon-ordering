"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth, logout } from "@/app/lib/use-auth";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface OrderItem {
  id: string;
  menuItem: { name: string; price: number };
  quantity: number;
  specialRequests?: string;
}

interface EmployeeOrderStatus {
  id: string;
  name: string;
  email: string;
  outOfOffice: boolean;
  latestOrderDetails: {
    id: string;
    restaurant: string;
    items: OrderItem[];
    createdAt: string;
  } | null;
}

interface SelectedRestaurant {
  name: string;
  address?: string | null;
  phone?: string | null;
  orderUrl?: string | null;
}

export default function OrdersPage() {
  const { session, isLoading } = useAuth();
  const router = useRouter();
  const [employees, setEmployees] = useState<EmployeeOrderStatus[]>([]);
  const [updatingOfficeStatus, setUpdatingOfficeStatus] = useState<string | null>(null);
  const [removingOwnOrder, setRemovingOwnOrder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selectedRestaurant, setSelectedRestaurant] = useState<SelectedRestaurant | null>(null);
  const [restaurantLoading, setRestaurantLoading] = useState(true);
  const [restaurantLoadFailed, setRestaurantLoadFailed] = useState(false);
  const sortedEmployees = [...employees].sort(
    (first, second) =>
      Number(first.outOfOffice) - Number(second.outOfOffice) ||
      first.name.localeCompare(second.name, undefined, { sensitivity: "base" })
  );
  const currentUserEmployee = employees.find((employee) => employee.id === session?.user?.id);

  const fetchEmployees = useCallback(async () => {
    try {
      const res = await fetch("/api/users/with-order-status");
      if (res.ok) {
        const data = await res.json();
        setEmployees(data);
      }
    } catch (error) {
      console.error("Error fetching employees:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchSelectedRestaurant = useCallback(async () => {
    try {
      const res = await fetch("/api/restaurant-of-week");
      if (!res.ok) {
        throw new Error(`Failed to fetch selected restaurant: ${res.status}`);
      }
      const restaurant: SelectedRestaurant | null = await res.json();
      setSelectedRestaurant(restaurant);
    } catch (error) {
      console.error("Error fetching selected restaurant:", error);
      setRestaurantLoadFailed(true);
    } finally {
      setRestaurantLoading(false);
    }
  }, []);

  const handleToggleOfficeStatus = async (userId: string, currentStatus: boolean) => {
    setUpdatingOfficeStatus(userId);
    try {
      const response = await fetch(`/api/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outOfOffice: !currentStatus }),
      });
      if (!response.ok) {
        const error = await response.json();
        alert("Failed to update office status: " + error.error);
        return;
      }

      const updatedUser = await response.json();
      setEmployees((currentEmployees) => currentEmployees.map((employee) =>
        employee.id === userId
          ? { ...employee, outOfOffice: updatedUser.outOfOffice }
          : employee
      ));
    } catch (error) {
      console.error("Error updating office status:", error);
      alert("An error occurred while updating office status");
    } finally {
      setUpdatingOfficeStatus(null);
    }
  };

  const handleRemoveOwnOrder = async () => {
    const orderId = currentUserEmployee?.latestOrderDetails?.id;
    if (!orderId || !confirm("Are you sure you want to remove your order?")) return;

    setRemovingOwnOrder(true);
    try {
      const response = await fetch(`/api/orders/${orderId}`, { method: "DELETE" });
      if (!response.ok) {
        const error = await response.json();
        alert("Failed to remove your order: " + error.error);
        return;
      }
      await fetchEmployees();
    } catch (error) {
      console.error("Error removing your order:", error);
      alert("An error occurred while removing your order");
    } finally {
      setRemovingOwnOrder(false);
    }
  };

  const renderEmployeeRow = (employee: EmployeeOrderStatus, highlightCurrentUser = false) => (
    <tr
      key={employee.id}
      className={`${employee.outOfOffice
        ? "out-of-office-row orders-print-exclude line-through decoration-2 decoration-black bg-gray-300 opacity-70"
        : highlightCurrentUser && employee.id === session?.user?.id
          ? "bg-indigo-50"
          : "hover:bg-gray-50"} ${employee.latestOrderDetails ? "" : "orders-print-exclude"}`}
    >
      <td className="px-6 py-4 whitespace-nowrap">
        <div className={`text-sm font-medium ${employee.outOfOffice ? "text-gray-500" : "text-gray-900"}`}>
          {employee.name}
          {highlightCurrentUser && employee.id === session?.user?.id && (
            <span className="ml-2 text-xs font-semibold text-indigo-600">You</span>
          )}
        </div>
      </td>
      <td className="px-6 py-4">
        {employee.latestOrderDetails ? (
          <div>
            <p className="text-sm font-medium text-gray-900 mb-1">
              {employee.latestOrderDetails.restaurant}
            </p>
            <ul className="space-y-1">
              {employee.latestOrderDetails.items.map((item) => (
                <li key={item.id} className="text-sm text-gray-600">
                  {item.quantity}x {item.menuItem.name}
                  {item.specialRequests && (
                    <span className="text-gray-500 italic"> - {item.specialRequests}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <span className="text-sm text-gray-500">No order</span>
        )}
      </td>
      <td className="orders-office-status-column px-6 py-4 whitespace-nowrap">
        {session?.user?.role === "admin" || employee.id === session?.user?.id ? (
          <button
            type="button"
            onClick={() => handleToggleOfficeStatus(employee.id, employee.outOfOffice)}
            disabled={updatingOfficeStatus === employee.id}
            className={`orders-office-status px-3 py-1 inline-flex text-xs leading-5 font-medium rounded disabled:opacity-50 ${
              employee.outOfOffice
                ? "bg-red-100 text-red-800 hover:bg-red-200"
                : "bg-green-100 text-green-800 hover:bg-green-200"
            }`}
          >
            {employee.outOfOffice ? "Out of Office" : "In Office"}
          </button>
        ) : (
          <span className={`orders-office-status px-3 py-1 inline-flex text-xs leading-5 font-medium rounded ${
            employee.outOfOffice
              ? "bg-red-100 text-red-800"
              : "bg-green-100 text-green-800"
          }`}>
            {employee.outOfOffice ? "Out of Office" : "In Office"}
          </span>
        )}
      </td>
    </tr>
  );

  useEffect(() => {
    if (!isLoading && !session?.user) {
      router.push("/login");
    }
  }, [isLoading, session, router]);

  useEffect(() => {
    if (session?.user) {
      const timeout = window.setTimeout(() => {
        void fetchEmployees();
        void fetchSelectedRestaurant();
      }, 0);
      return () => window.clearTimeout(timeout);
    }
  }, [session, fetchEmployees, fetchSelectedRestaurant]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-lg text-gray-600">Loading...</div>
      </div>
    );
  }

  return (
    <div className="orders-dashboard min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white shadow">
        <div className="mx-auto max-w-6xl px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-4">
            <Link href="/orders" aria-label="Go to orders">
              <img src="/falcon-logo.png" alt="Falcon Northwest" className="h-12 w-auto" />
            </Link>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Falcon Northwest</h1>
              <p className="text-sm text-gray-600">Food Order Management</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-gray-600">{session?.user?.name}</span>
            <button
              onClick={logout}
              className="px-4 py-2 text-sm font-medium text-white bg-red-600 rounded-md hover:bg-red-700"
            >
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-8">
        {/* Navigation */}
        <div className="orders-screen-only mb-8 flex gap-4">
          <Link
            href="/orders/new"
            className="inline-block px-6 py-2 bg-indigo-600 text-white rounded-md hover:bg-indigo-700 font-medium"
          >
            + New Order
          </Link>
          {session?.user?.role === "admin" && (
            <Link
              href="/admin"
              className="inline-block px-6 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700 font-medium"
            >
              Admin Dashboard
            </Link>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            disabled={loading || restaurantLoading}
            className="rounded-md border border-gray-300 bg-white px-6 py-2 font-medium text-gray-700 hover:bg-gray-100 disabled:opacity-50"
          >
            Print Orders
          </button>
        </div>

        <div className="orders-print-only mb-4">
          <h1 className="text-xl font-bold text-gray-900">Falcon Northwest Orders</h1>
          <p className="text-sm text-gray-600">{new Date().toLocaleDateString()}</p>
        </div>

        <section className="orders-print-selected mb-6 rounded-lg bg-white p-6 shadow">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">
            Selected Restaurant
          </h2>
          <p className="mt-1 text-2xl font-bold text-gray-900">
            {restaurantLoading
              ? "Loading..."
              : restaurantLoadFailed
                ? "Unable to load selected restaurant"
                : selectedRestaurant?.name ?? "No restaurant selected"}
          </p>
          {selectedRestaurant?.address && (
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedRestaurant.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 block text-sm text-gray-600 hover:text-indigo-600"
            >
              {selectedRestaurant.address}
            </a>
          )}
          {selectedRestaurant?.phone && (
            <a href={`tel:${selectedRestaurant.phone}`} className="mt-1 block text-sm text-gray-600 hover:text-indigo-600">
              {selectedRestaurant.phone}
            </a>
          )}
          {session?.user?.role === "admin" && selectedRestaurant?.orderUrl && (
            <a
              href={selectedRestaurant.orderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="orders-screen-only mt-3 inline-block rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Order Online
            </a>
          )}
        </section>

        {loading ? (
          <div className="text-center py-8 text-gray-600">
            {session?.user?.role === "admin" ? "Loading employees..." : "Loading your order..."}
          </div>
        ) : employees.length === 0 ? (
          <div className="text-center py-8 text-gray-600">
            {session?.user?.role === "admin" ? "No employees found" : "No user information found"}
          </div>
        ) : (
          <div className="space-y-6">
            {currentUserEmployee && (
              <section className="orders-print-your-order orders-print-table overflow-hidden rounded-lg bg-white shadow">
                <div className="flex items-center justify-between px-6 pt-5">
                  <h2 className="text-lg font-semibold text-gray-900">Your Order</h2>
                  {currentUserEmployee.latestOrderDetails && (
                    <button
                      type="button"
                      onClick={handleRemoveOwnOrder}
                      disabled={removingOwnOrder}
                      className="orders-screen-only rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {removingOwnOrder ? "Removing..." : "Remove Order"}
                    </button>
                  )}
                </div>
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Order</th>
                      <th className="orders-office-status-column px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Office Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {renderEmployeeRow(currentUserEmployee, true)}
                  </tbody>
                </table>
              </section>
            )}

            {employees.length > 0 && (
              <section className="orders-print-all-orders orders-print-table overflow-hidden rounded-lg bg-white shadow">
                <h2 className="px-6 pt-5 text-lg font-semibold text-gray-900">All Orders</h2>
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Name</th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Order</th>
                      <th className="orders-office-status-column px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Office Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {sortedEmployees.map((employee) => renderEmployeeRow(employee))}
                  </tbody>
                </table>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
