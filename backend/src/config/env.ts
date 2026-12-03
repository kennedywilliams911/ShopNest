import "dotenv/config";

const parseFrontendOrigins = () => {
  const configured = process.env.FRONTEND_ORIGIN ?? "http://localhost:3000";
  const origins = configured
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  return [...new Set([...origins, "http://localhost:3000", "http://127.0.0.1:3000"])];
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 4000),
  appBaseUrl: process.env.APP_BASE_URL ?? "http://localhost:3000",
  apiBaseUrl: process.env.API_BASE_URL ?? "http://localhost:4000",
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:3000",
  frontendOrigins: parseFrontendOrigins(),
  sessionSecret: process.env.SESSION_SECRET ?? "development-secret",
  jwtSecret: process.env.JWT_SECRET ?? "development-jwt-secret",
  paystackSecretKey: process.env.PAYSTACK_SECRET_KEY ?? "",
  smtpHost: process.env.SMTP_HOST ?? "",
  smtpPort: Number(process.env.SMTP_PORT ?? 587),
  smtpSecure: process.env.SMTP_SECURE === "true",
  smtpUser: process.env.SMTP_USER ?? "",
  smtpPassword: process.env.SMTP_PASSWORD ?? "",
  smtpFrom: process.env.SMTP_FROM ?? "",
};

const weakSecrets = ["development-jwt-secret", "change-this-secret", ""];
if (env.nodeEnv === "production" && weakSecrets.includes(env.jwtSecret)) {
  throw new Error("JWT_SECRET must be set to a long random value in production.");
}
