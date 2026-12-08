import nodemailer from "nodemailer";
import { env } from "./env";
import { logger } from "./logger";

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  requestId?: string;
}

export interface EmailTransport {
  send(input: SendEmailInput): Promise<void>;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

class SmtpEmailService implements EmailTransport {
  async send(input: SendEmailInput): Promise<void> {
    const timeoutMs = env.emailTimeoutMs;

    if (!env.smtpHost) {
      if (env.isProduction) {
        logger.error("email.smtp_not_configured", {
          requestId: input.requestId,
          to: input.to,
          subject: input.subject,
        });
        throw new Error("SMTP_HOST is not configured in production");
      }

      logger.info("email.dev_fallback", {
        requestId: input.requestId,
        to: input.to,
        subject: input.subject,
        preview: input.text,
      });
      return;
    }

    const transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth:
        env.smtpUser && env.smtpPass
          ? { user: env.smtpUser, pass: env.smtpPass }
          : undefined,
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs,
    });

    try {
      await withTimeout(
        transporter.sendMail({
          from: env.emailFrom,
          to: input.to,
          subject: input.subject,
          text: input.text,
          html: input.html,
        }),
        timeoutMs,
        "SMTP sendMail"
      );

      logger.info("email.sent", {
        requestId: input.requestId,
        to: input.to,
        subject: input.subject,
      });
    } catch (err) {
      logger.error("email.send_failed", {
        requestId: input.requestId,
        to: input.to,
        subject: input.subject,
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    } finally {
      transporter.close();
    }
  }
}

export const emailService: EmailTransport = new SmtpEmailService();

export function buildVerificationEmail(params: {
  name: string;
  verifyUrl: string;
}): { subject: string; text: string; html: string } {
  const subject = "Verify your Da Ace Cribs Logs account";
  const text = [
    `Hello ${params.name},`,
    "",
    "Welcome to Da Ace Cribs Logs.",
    "Please verify your email address using the link below (expires in 24 hours):",
    params.verifyUrl,
    "",
    "After verification, your account will be reviewed by the Super Admin before your first login.",
    "",
    "— Da Ace Cribs",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <div style="background: linear-gradient(135deg, #064e3b, #047857); color: #ffffff; padding: 20px 24px; border-radius: 16px 16px 0 0;">
        <h1 style="margin: 0; font-size: 20px; letter-spacing: 0.02em;">Da Ace Cribs Logs</h1>
      </div>
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-top: 0; border-radius: 0 0 16px 16px; padding: 24px;">
        <p style="margin-top: 0;">Hello ${escapeHtml(params.name)},</p>
        <p>Please verify your email address to activate your realtor registration. This link expires in 24 hours.</p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(params.verifyUrl)}" style="display: inline-block; background: linear-gradient(135deg, #059669, #d97706); color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 24px; border-radius: 9999px;">
            Verify Email Address
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">If the button does not work, copy and paste this link:</p>
        <p style="font-size: 12px; word-break: break-all; color: #047857;">${escapeHtml(params.verifyUrl)}</p>
        <p style="font-size: 13px; color: #475569;">Once verified, a Super Admin must approve your account before you can sign in.</p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export function buildPasswordResetEmail(params: {
  name: string;
  resetUrl: string;
}): { subject: string; text: string; html: string } {
  const subject = "Reset your Da Ace Cribs Logs password";
  const text = [
    `Hello ${params.name},`,
    "",
    "A password reset was requested for your Da Ace Cribs Logs account.",
    "Use the link below within 1 hour to choose a new password:",
    params.resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
    "",
    "— Da Ace Cribs",
  ].join("\n");

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #0f172a;">
      <div style="background: linear-gradient(135deg, #064e3b, #047857); color: #ffffff; padding: 20px 24px; border-radius: 16px 16px 0 0;">
        <h1 style="margin: 0; font-size: 20px; letter-spacing: 0.02em;">Da Ace Cribs Logs</h1>
      </div>
      <div style="background: #ffffff; border: 1px solid #e2e8f0; border-top: 0; border-radius: 0 0 16px 16px; padding: 24px;">
        <p style="margin-top: 0;">Hello ${escapeHtml(params.name)},</p>
        <p>Use the button below to reset your password. This link expires in 1 hour.</p>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(params.resetUrl)}" style="display: inline-block; background: linear-gradient(135deg, #059669, #d97706); color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 24px; border-radius: 9999px;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #475569;">If you did not request a password reset, you can safely ignore this message.</p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
