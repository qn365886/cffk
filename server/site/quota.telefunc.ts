import { telefuncAction } from "@/server/telefunc-action";
import { requireAdmin } from "@/server/telefunc-context";
import { getSiteSettings } from "./public-settings";

/**
 * Cloudflare free-plan daily quota usage for the whole account.
 * Free limits reset at UTC midnight (08:00 Beijing time) and are shared
 * across every Worker in the account, so this reports the account total
 * plus a per-script breakdown.
 */
const LIMITS = {
  workersRequests: 100_000,
  d1RowsRead: 5_000_000,
  d1RowsWritten: 100_000,
} as const;

const SCRIPT_LABELS: Record<string, string> = {
  cffk: "cffk（365shop）",
};

function percent(used: number, limit: number) {
  return limit > 0 ? Math.round((used / limit) * 1000) / 10 : 0;
}

async function cfGraphql<T>(token: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = (await response.json().catch(() => null)) as
    | { data?: T; errors?: Array<{ message?: string }> }
    | null;
  if (!response.ok || !payload?.data) {
    const message = payload?.errors?.[0]?.message?.slice(0, 200) || `HTTP ${response.status}`;
    throw new Error(message);
  }
  return payload.data;
}

type WorkersData = {
  viewer: {
    accounts: Array<{
      workersInvocationsAdaptive: Array<{
        sum: { requests: number };
        dimensions: { scriptName: string };
      }>;
    }>;
  };
};

type D1Data = {
  viewer: {
    accounts: Array<{
      d1AnalyticsAdaptiveGroups: Array<{
        sum: { readQueries: number; writeQueries: number; rowsRead: number; rowsWritten: number };
      }>;
    }>;
  };
};

async function internalOnGetCfQuota() {
  const { database } = requireAdmin();
  const settings = await getSiteSettings(database);
  const accountId = settings.cfAccountId?.trim();
  const token = settings.cfApiToken?.trim();
  if (!accountId || !token) {
    return { configured: false as const };
  }

  const now = new Date();
  const startUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const endUtc = new Date(startUtc.getTime() + 86_400_000);
  const dateUtc = startUtc.toISOString().slice(0, 10);
  const nextDateUtc = endUtc.toISOString().slice(0, 10);

  let workers: {
    total: number;
    limit: number;
    percent: number;
    scripts: Array<{ name: string; label: string; requests: number; percentOfLimit: number }>;
  } | null = null;
  let workersError: string | null = null;
  try {
    const data = await cfGraphql<WorkersData>(
      token,
      `query ($accountTag: String!, $start: Time!, $end: Time!) {
        viewer { accounts(filter: { accountTag: $accountTag }) {
          workersInvocationsAdaptive(limit: 1000, filter: { datetime_geq: $start, datetime_lt: $end }) {
            sum { requests }
            dimensions { scriptName }
          }
        } }
      }`,
      { accountTag: accountId, start: startUtc.toISOString(), end: endUtc.toISOString() },
    );
    const rows = data.viewer.accounts[0]?.workersInvocationsAdaptive ?? [];
    const byScript = new Map<string, number>();
    for (const row of rows) {
      const name = row.dimensions?.scriptName || "(未知脚本)";
      byScript.set(name, (byScript.get(name) ?? 0) + (row.sum?.requests ?? 0));
    }
    const scripts = [...byScript.entries()]
      .map(([name, requests]) => ({
        name,
        label: SCRIPT_LABELS[name] ?? name,
        requests,
        percentOfLimit: percent(requests, LIMITS.workersRequests),
      }))
      .sort((a, b) => b.requests - a.requests);
    const total = scripts.reduce((sum, item) => sum + item.requests, 0);
    workers = { total, limit: LIMITS.workersRequests, percent: percent(total, LIMITS.workersRequests), scripts };
  } catch (error) {
    workersError = error instanceof Error ? error.message : "查询失败";
  }

  let d1: {
    rowsRead: number;
    rowsReadLimit: number;
    rowsReadPercent: number;
    rowsWritten: number;
    rowsWrittenLimit: number;
    rowsWrittenPercent: number;
    readQueries: number;
    writeQueries: number;
  } | null = null;
  let d1Error: string | null = null;
  try {
    const data = await cfGraphql<D1Data>(
      token,
      `query ($accountTag: String!, $start: Date!, $end: Date!) {
        viewer { accounts(filter: { accountTag: $accountTag }) {
          d1AnalyticsAdaptiveGroups(limit: 1000, filter: { date_geq: $start, date_lt: $end }) {
            sum { readQueries writeQueries rowsRead rowsWritten }
          }
        } }
      }`,
      { accountTag: accountId, start: dateUtc, end: nextDateUtc },
    );
    const rows = data.viewer.accounts[0]?.d1AnalyticsAdaptiveGroups ?? [];
    const sum = rows.reduce(
      (acc, row) => ({
        readQueries: acc.readQueries + (row.sum?.readQueries ?? 0),
        writeQueries: acc.writeQueries + (row.sum?.writeQueries ?? 0),
        rowsRead: acc.rowsRead + (row.sum?.rowsRead ?? 0),
        rowsWritten: acc.rowsWritten + (row.sum?.rowsWritten ?? 0),
      }),
      { readQueries: 0, writeQueries: 0, rowsRead: 0, rowsWritten: 0 },
    );
    d1 = {
      rowsRead: sum.rowsRead,
      rowsReadLimit: LIMITS.d1RowsRead,
      rowsReadPercent: percent(sum.rowsRead, LIMITS.d1RowsRead),
      rowsWritten: sum.rowsWritten,
      rowsWrittenLimit: LIMITS.d1RowsWritten,
      rowsWrittenPercent: percent(sum.rowsWritten, LIMITS.d1RowsWritten),
      readQueries: sum.readQueries,
      writeQueries: sum.writeQueries,
    };
  } catch (error) {
    d1Error = error instanceof Error ? error.message : "查询失败";
  }

  return {
    configured: true as const,
    dateUtc,
    resetNote: "免费额度按整个 Cloudflare 账户计算（所有站点共用），每天 UTC 0 点重置，即北京时间早上 8 点。",
    workers,
    workersError,
    d1,
    d1Error,
  };
}

export const onGetCfQuota = telefuncAction(internalOnGetCfQuota);
