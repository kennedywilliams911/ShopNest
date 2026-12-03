import nodemailer from "nodemailer";
import { env } from "../config/env.js";

export const isSmtpConfigured = () =>
  Boolean(env.smtpHost && env.smtpFrom) &&
  Boolean(Number.isInteger(env.smtpPort) && env.smtpPort > 0 && env.smtpPort <= 65535) &&
  Boolean(env.smtpUser) === Boolean(env.smtpPassword);

export const sendPasswordResetEmail = async (email: string, resetUrl: string) => {
  if (!isSmtpConfigured()) {
    throw new Error("SMTP_HOST and SMTP_FROM must be configured, with SMTP_USER and SMTP_PASSWORD set together.");
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    ...(env.smtpUser ? { auth: { user: env.smtpUser, pass: env.smtpPassword } } : {}),
  });

  await transporter.sendMail({
    from: env.smtpFrom,
    to: email,
    subject: "Reset your ShopNest password",
    text: `Use this link to reset your ShopNest password. It expires in one hour:\n\n${resetUrl}\n\nIf you did not request a password reset, you can ignore this email.`,
  });
};

export const sendCartReminderEmail = async (
  email: string,
  cartUrl: string,
  potentialRevenue: number,
) => {
  if (!isSmtpConfigured()) {
    throw new Error("SMTP is not configured for cart reminder delivery.");
  }

  const transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpSecure,
    ...(env.smtpUser ? { auth: { user: env.smtpUser, pass: env.smtpPassword } } : {}),
  });

  await transporter.sendMail({
    from: env.smtpFrom,
    to: email,
    subject: "Your ShopNest cart is waiting",
    text: `You left items in your ShopNest cart. Its current value is ₦${potentialRevenue.toLocaleString("en-NG")}. Return to your cart here:\n\n${cartUrl}\n\nYou can turn off cart reminder emails in your ShopNest profile.`,
  });
};
