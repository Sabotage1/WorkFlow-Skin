import { DurableObject } from "cloudflare:workers";
import { JsonBodyError, readJsonBody } from "../src/json";

const REPORT_PATH = "/api/active-installs";
const MONTH_FORMAT = /^\d{4}-(0[1-9]|1[0-2])$/;
const TOKEN_FORMAT = /^[a-f0-9]{64}$/;
const ingestHeaders = {
  "access-control-allow-origin": "*",
  "cache-control": "no-store"
};

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

export class ActiveInstalls extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS monthly_tokens (token TEXT PRIMARY KEY) WITHOUT ROWID");
    sql.exec("CREATE TABLE IF NOT EXISTS monthly_total (id INTEGER PRIMARY KEY, total INTEGER NOT NULL)");
    sql.exec("INSERT OR IGNORE INTO monthly_total (id, total) VALUES (1, 0)");
  }

  async record(month: string, token: string): Promise<boolean> {
    if (month !== currentMonth()) return false;
    const storage = this.ctx.storage;
    if (await storage.getAlarm() === null) {
      const [year, monthNumber] = month.split("-").map(Number);
      await storage.setAlarm(Date.UTC(year, monthNumber, 1));
    }
    if (month !== currentMonth()) return false;

    storage.transactionSync(() => {
      const inserted = storage.sql.exec("INSERT OR IGNORE INTO monthly_tokens (token) VALUES (?)", token);
      if (inserted.rowsWritten === 1) storage.sql.exec("UPDATE monthly_total SET total = total + 1 WHERE id = 1");
    });
    return true;
  }

  count(): number {
    return this.ctx.storage.sql.exec<{ total: number }>("SELECT total FROM monthly_total WHERE id = 1").one().total;
  }

  async alarm(): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM monthly_tokens");
  }
}

function isUsageReport(value: unknown): value is { month: string; token: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { month, token } = value as Record<string, unknown>;
  return Object.keys(value).length === 2 && typeof month === "string" && MONTH_FORMAT.test(month) &&
    typeof token === "string" && TOKEN_FORMAT.test(token);
}

function canReadReport(request: Request, secret: string): boolean {
  const provided = request.headers.get("authorization");
  if (!provided || !/^Bearer [a-f0-9]{64}$/.test(provided) || !TOKEN_FORMAT.test(secret)) return false;
  const encoder = new TextEncoder();
  return crypto.subtle.timingSafeEqual(encoder.encode(provided.slice(7)), encoder.encode(secret));
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== REPORT_PATH) return new Response(null, { status: 404 });

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...ingestHeaders,
          "access-control-allow-methods": "POST",
          "access-control-allow-headers": "content-type"
        }
      });
    }

    if (request.method === "POST") {
      if (!TOKEN_FORMAT.test(env.USAGE_REPORT_TOKEN)) return new Response(null, { status: 503, headers: ingestHeaders });
      let report: unknown;
      try {
        report = await readJsonBody<unknown>(request, 128);
      } catch (error) {
        if (!(error instanceof JsonBodyError)) throw error;
        return new Response(null, { status: error.status, headers: ingestHeaders });
      }
      if (!isUsageReport(report) || report.month !== currentMonth()) {
        return new Response(null, { status: 400, headers: ingestHeaders });
      }
      const recorded = await env.ACTIVE_INSTALLS.getByName(report.month).record(report.month, report.token);
      return new Response(null, { status: recorded ? 204 : 400, headers: ingestHeaders });
    }

    if (request.method === "GET") {
      const headers = { "cache-control": "no-store" };
      if (!canReadReport(request, env.USAGE_REPORT_TOKEN)) return new Response(null, { status: 401, headers });
      const month = url.searchParams.get("month") ?? currentMonth();
      if (!MONTH_FORMAT.test(month) || month > currentMonth()) return new Response(null, { status: 400, headers });
      const activeInstalls = await env.ACTIVE_INSTALLS.getByName(month).count();
      return Response.json({ month, activeInstalls }, { headers });
    }

    return new Response(null, { status: 405, headers: { allow: "GET, POST, OPTIONS" } });
  }
} satisfies ExportedHandler<Env>;
