import type { Role } from "./store.js";

export const toPublicRole = (role: string): Role => {
  switch (role) {
    case "SUPER_ADMIN":
      return "super_admin";
    case "STORE_ADMIN":
      return "store_admin";
    default:
      return "customer";
  }
};

export const isPlatformAdmin = (role: string | undefined) =>
  role === "super_admin";
