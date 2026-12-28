"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { User } from "@pharmabag/utils";

interface SellerAuth { user: User | null; isAuth: boolean; setUser: (u: User | null) => void; logout: () => void; }
export const useSellerAuth = create<SellerAuth>()(persist((set) => ({
  user: null, isAuth: false,
  setUser: (user) => set({ user, isAuth: !!user }),
  logout: () => {
    // A real sign-out must drop the stored tokens too, otherwise the refresh
    // token would quietly keep the session alive.
    if (typeof window !== "undefined") {
      localStorage.removeItem("pb_access_token");
      localStorage.removeItem("pb_refresh_token");
    }
    set({ user: null, isAuth: false });
  },
}), { name: "pb-seller-auth" }));
