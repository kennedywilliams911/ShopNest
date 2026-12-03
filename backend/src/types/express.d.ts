declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        email: string;
        role: "customer" | "super_admin" | "store_admin";
        passwordHash?: string;
      };
    }
  }
}

export {};
