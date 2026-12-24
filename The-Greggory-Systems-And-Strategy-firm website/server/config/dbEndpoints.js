/**
 * Configured MySQL endpoints. Application pools must use cloudEndpoints();
 * endpoints() also includes the local node for explicit sync/maintenance tools.
 *
 *   1. LOCAL endpoint  -> DB_HOST_2 / DB_PORT_2 / DB_USER_2 / DB_PASSWORD_2
 *        (XAMPP/MariaDB on 127.0.0.1:3306, root with an EMPTY password).
 *        Used by explicit local sync/maintenance tools only. NOTE: use 127.0.0.1,
 *        NOT "localhost" — MariaDB's
 *        root@localhost is socket-auth only, which mysql2 cannot complete.
 *   2. CLOUD endpoint  -> DB_HOST / DB_PORT / DB_USER / DB_PASSWORD
 *        (Aiven, requires DB_SSL=true). This is the application primary.
 *   3. SECONDARY CLOUD -> DB_SECONDARY_HOST / DB_SECONDARY_PORT / DB_SECONDARY_USER / DB_SECONDARY_PASSWORD
 *        (Aiven secondary, for high availability / failover)
 *   4. PUBLIC XAMPP FALLBACK -> DB_FALLBACK_HOST / DB_FALLBACK_PORT / DB_FALLBACK_USER
 *        / DB_FALLBACK_PASSWORD / DB_FALLBACK_NAME
 *        (MySQL on the hosting PC, reachable through a public IP, DDNS host, or tunnel)
 *
 * Application endpoints are tried in ORDER (primary cloud -> secondary cloud -> public XAMPP).
 * Local credentials never participate in application database pools.
 *
 * IMPORTANT: the *_2 values are used EXACTLY as given when the variables are
 * defined — an intentionally EMPTY DB_PASSWORD_2 must NOT fall through to the
 * cloud DB_PASSWORD (the `||` chain used to do exactly that and produced
 * "root + cloud password" -> ER_ACCESS_DENIED on localhost).
 *
 * `cloudEndpoints()` is the only endpoint list used by application pools.
 */
"use strict";

const IS_LOCAL_HOST = (h) =>
  ["localhost", "127.0.0.1", "::1"].includes((h || "").toLowerCase());

function parseDatabaseUrl(connectionString) {
  if (!connectionString) return null;

  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid mysql:// connection URI.");
  }
  if (url.protocol !== "mysql:" && url.protocol !== "mysql2:") {
    throw new Error("DATABASE_URL must use the mysql:// or mysql2:// scheme.");
  }

  const host = url.hostname;
  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  const user = decodeURIComponent(url.username || "");
  const password = decodeURIComponent(url.password || "");
  if (!host || !user || !database) {
    throw new Error("DATABASE_URL must include a hostname, username, and database name.");
  }

  const sslMode = (url.searchParams.get("ssl-mode") || url.searchParams.get("sslmode") || "")
    .trim()
    .toLowerCase();
  const sslDisabled = ["disable", "disabled", "false", "0", "off"].includes(sslMode);
  const ssl = sslMode
    ? !sslDisabled
    : process.env.DB_SSL !== undefined
      ? process.env.DB_SSL === "true"
      : !IS_LOCAL_HOST(host);

  return {
    host,
    port: Number(url.port || 3306),
    user,
    password,
    database,
    ssl,
  };
}

const DATABASE_URL_ENDPOINT = parseDatabaseUrl(
  process.env.DATABASE_URL || process.env.AIVEN_DATABASE_URL
);

// DB_NAME has no local XAMPP fallback on purpose. A managed host such as Aiven
// owns `defaultdb`, not the old local database name. A URI can supply the DB
// name via its path; otherwise require DB_NAME explicitly.
const DB_NAME = process.env.DB_NAME || DATABASE_URL_ENDPOINT?.database;
if (!DB_NAME) {
  throw new Error(
    "DB_NAME is not set. Set it explicitly or include the database name in DATABASE_URL. " +
    "Use `defaultdb` for Aiven or the local XAMPP database name for local dev."
  );
}

// TLS policy: DB_SSL wins when explicitly set; otherwise we INFER it — any
// non-local (managed/remote) MySQL such as Aiven REQUIRES TLS, local XAMPP
// does not. Inference exists because a Render service created manually
// (not from render.yaml) can end up without the DB_SSL variable, which
// silently broke the cloud connection ("Pool does Not have online node").
//
// SECURITY: cloud connections verify the server certificate against the PINNED
// Aiven Project CA (server/config/dbCa.js) — never rejectUnauthorized:false.
// Live-verified 14 Oct 2026: pinned-CA verification connects; verifying
// against anything else fails the TLS handshake, which is exactly the MITM
// protection we want. Rotation envs (DB_CA_FILE / DB_CA_PEM) take precedence
// over the bundled anchor for zero-deploy recovery.
const { loadCa } = require("./dbCa");
let _cloudCa = null; // lazy: resolving reads a file and must not run at require() time
function cloudCa() {
  if (!_cloudCa) {
    const { ca, source } = loadCa();
    console.log(`[DB TLS] cloud certificate chain verified against: ${source}`);
    _cloudCa = ca;
  }
  return _cloudCa;
}
function cloudSslEnabled() {
  if (process.env.DB_SSL !== undefined) return process.env.DB_SSL === "true";
  return !IS_LOCAL_HOST(
    process.env.DB_HOST || process.env.DB_CLOUD_HOST || DATABASE_URL_ENDPOINT?.host || ""
  );
}
const DEFAULT_SSL = cloudSslEnabled();

function buildEndpoint({ host, port, user, password, database, ssl, label }) {
  const cfg = {
    host: host || "localhost",
    port: Number(port || 3306),
    user: user || "root",
    password: password || "",
    database: database || DB_NAME,
    label: label || `${host || "localhost"}:${port || 3306}`,
    connectTimeout: 15000,
    // Cloud MySQL (Aiven, claude...) requires TLS; local XAMPP does not.
    // MITM-hardened: verify the chain against the PINNED Aiven Project CA.
    ...(ssl ? { ssl: { minVersion: "TLSv1.2", ca: cloudCa() } } : {}),
  };
  return cfg;
}

function endpoints() {
  const list = [];

  // Local endpoint for explicit synchronization/maintenance scripts only.
  const hasExplicitSecond =
    process.env.DB_HOST_2 || process.env.DB_PORT_2 || process.env.DB_USER_2;
  if (hasExplicitSecond) {
    list.push(
      buildEndpoint({
        host: process.env.DB_HOST_2 || "127.0.0.1",
        port: process.env.DB_PORT_2 || 3306,
        user: process.env.DB_USER_2 || "root",
        // Presence check, NOT truthiness: "" means "no password on purpose".
        password:
          process.env.DB_PASSWORD_2 !== undefined
            ? process.env.DB_PASSWORD_2
            : "",
        database: process.env.DB_NAME_2,
        ssl: process.env.DB_SSL_2 === "true",
        label: "local",
      })
    );
  }

  // Cloud primary (Aiven). Legacy DB_CLOUD_* vars still work when DB_* is unset.
  const primaryHost = process.env.DB_HOST || process.env.DB_CLOUD_HOST;
  if (primaryHost) {
    list.push(
      buildEndpoint({
        host: primaryHost,
        port: process.env.DB_PORT || process.env.DB_CLOUD_PORT,
        user: process.env.DB_USER || process.env.DB_CLOUD_USER || "avnadmin",
        password:
          process.env.DB_PASSWORD !== undefined
            ? process.env.DB_PASSWORD
            : process.env.DB_CLOUD_PASSWORD,
        database: process.env.DB_NAME,
        ssl: cloudSslEnabled(),
        label: IS_LOCAL_HOST(primaryHost) ? "local" : "claude",
      })
    );
  } else if (DATABASE_URL_ENDPOINT) {
    list.push(
      buildEndpoint({
        ...DATABASE_URL_ENDPOINT,
        database: process.env.DB_NAME || DATABASE_URL_ENDPOINT.database,
        label: "aiven-uri",
      })
    );
  }

  // 3) SECONDARY CLOUD endpoint — used after the primary in pool order.
  const secondaryHost = process.env.DB_SECONDARY_HOST;
  if (secondaryHost && process.env.DB_SECONDARY_USER) {
    list.push(
      buildEndpoint({
        host: secondaryHost,
        port: process.env.DB_SECONDARY_PORT,
        user: process.env.DB_SECONDARY_USER,
        password:
          process.env.DB_SECONDARY_PASSWORD !== undefined
            ? process.env.DB_SECONDARY_PASSWORD
            : "",
        database: process.env.DB_SECONDARY_NAME,
        ssl:
          process.env.DB_SECONDARY_SSL !== undefined
            ? process.env.DB_SECONDARY_SSL === "true"
            : !IS_LOCAL_HOST(secondaryHost),
        label: "secondary",
      })
    );
  }

  // Public XAMPP is application-capable only when explicitly configured.
  // It remains after Aiven endpoints in priority order, so it is used as the
  // hosting-PC fallback when the cloud database is unreachable.
  const fallbackHost = process.env.DB_FALLBACK_HOST;
  if (fallbackHost && process.env.DB_FALLBACK_USER) {
    list.push(
      buildEndpoint({
        host: fallbackHost,
        port: process.env.DB_FALLBACK_PORT,
        user: process.env.DB_FALLBACK_USER,
        password:
          process.env.DB_FALLBACK_PASSWORD !== undefined
            ? process.env.DB_FALLBACK_PASSWORD
            : "",
        database:
          process.env.DB_FALLBACK_NAME ||
          process.env.DB_NAME_2 ||
          process.env.DB_NAME,
        ssl: process.env.DB_FALLBACK_SSL === "true",
        label: "xampp-fallback",
      })
    );
  }

  return list;
}

function cloudEndpoints() {
  return endpoints().filter((cfg) =>
    cfg.label === "xampp-fallback" || !IS_LOCAL_HOST(cfg.host)
  );
}

function noMySqlEndpointError() {
  const message = process.env.NODE_ENV === "production"
    ? "No MySQL endpoint configured. Set DATABASE_URL (Aiven MySQL URI) or DB_HOST/DB_PORT/DB_USER/DB_PASSWORD in Render; set DB_NAME separately if it is not included in the URI."
    : "No cloud MySQL endpoint configured. Set DATABASE_URL or DB_HOST/DB_PORT/DB_USER/DB_PASSWORD for Aiven.";
  return Object.assign(new Error(message), { code: "DB_ENDPOINTS_NOT_CONFIGURED" });
}


/**
 * TCP reachability probe used to keep DEAD endpoints out of the pool cluster.
 *
 * WHY THIS EXISTS
 * ---------------
 * `cloudEndpoints()` returns configured cloud endpoints only. Local XAMPP
 * settings are retained for explicit maintenance/synchronization scripts but
 * are never eligible for application database traffic.
 *
 * The visible damage was mid-flight connection loss:
 *
 *   [DB CLUSTER] db-local offline — failing over to the other port
 *   [DB CLUSTER] warn: ECONNREFUSED
 *   [AUTH VALIDATOR] Error validating request: Error: read ECONNRESET
 *   -> 400 {"errorCode":"VALIDATION_ERROR"}
 *
 * Failover still "worked", but a write and the read that followed it could land
 * on different nodes — or the write could fail outright — so `POST /register`
 * returned 400 and the immediately following `POST /login` answered
 * "Admin user not found" for an account that had actually just been created.
 *
 * Probing once at boot and registering only the endpoints that answer removes
 * the flapping entirely instead of papering over it per-query.
 *
 * A raw TCP check is deliberate: it costs one connect, needs no credentials, and
 * correctly distinguishes "nothing is listening" (the case this fixes) from an
 * auth problem, which must still fail loudly rather than be silently skipped.
 */

const net = require("net");

/**
 * @param {string} host
 * @param {number|string} port
 * @param {number} timeoutMs
 * @returns {Promise<boolean>} true if something accepts a TCP connection.
 */
function tcpReachable(host, port, timeoutMs = 0) {
  // A single flat timeout is wrong here: the LOCAL endpoint is on loopback and
  // refuses instantly when XAMPP is stopped, while a managed cloud endpoint
  // (Aiven) has to complete a TLS handshake from the other side of the internet
  // — 1.5s is routinely not enough. A probe that times out on a healthy remote
  // host reports it as dead, which is worse than useless: the safety net then
  // restores EVERY node (dead local included) and the split-brain this whole
  // module exists to prevent comes straight back.
  //
  // So: generous deadline for remote hosts, near-instant for loopback (where a
  // refusal is immediate, so waiting adds nothing but boot latency).
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(String(host).toLowerCase());
  const budget = timeoutMs || (isLocal ? 1000 : 8000);
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* already closed */ }
      resolve(ok);
    };
    socket.setTimeout(budget);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
    try {
      socket.connect(Number(port) || 3306, host);
    } catch {
      finish(false);
    }
  });
}

let livePromise = null;

/**
 * Reachable subset of `cloudEndpoints()`.
 *
 * Memoised so the ~one probe round happens once per process and every later
 * caller (both config modules) shares the answer. A failed probe run is NOT
 * cached, so a cloud endpoint that was merely slow to answer is retried on the
 * next call rather than being pinned as dead for the process lifetime.
 */
function liveEndpoints() {
  if (!livePromise) {
    livePromise = (async () => {
      const all = cloudEndpoints();
      // One endpoint means there is nothing to choose between — probing would
      // only add boot latency (Render/production), so hand it straight back.
      if (all.length < 2) return all;

      const reachable = await Promise.all(
        all.map((cfg) => tcpReachable(cfg.host, cfg.port))
      );

      const live = all.filter((cfg, i) => reachable[i]);
      all.forEach((cfg, i) => {
        if (!reachable[i]) {
          console.warn(
            `[DB CLUSTER] skipping ${cfg.label} (${cfg.host}:${cfg.port}) — ` +
            `nothing listening; it would otherwise fail every query once and ` +
            `be re-tried every 5s.`
          );
        }
      });

      // Keep an explicitly configured public XAMPP fallback eligible even when
      // it is offline at boot. It may come online later; permanently pruning it
      // here would force a process restart before the app could fail over.
      const fallback = all.find((cfg) => cfg.label === "xampp-fallback");
      if (fallback && !live.some((cfg) => cfg.label === "xampp-fallback")) {
        live.push(fallback);
      }

      // Never return an empty list: an empty node list makes mysql2 throw
      // POOL_NOEXIST with no indication of which endpoint was at fault. If
      // nothing answered, fall back to the full set so the real connection
      // error (timeout / TLS / auth) surfaces with its own message.
      return live.length ? live : all;
    })().catch((err) => {
      livePromise = null;
      throw err;
    });
  }
  return livePromise;
}

/** Test seam: forget the memoised probe result. */
function resetLiveEndpointsCache() {
  livePromise = null;
}

/**
 * Detach endpoints that are not answering from a live mysql2 PoolCluster.
 *
 * Clusters must still be built synchronously (the config modules export a ready
 * `db` object that routes call at require time), so the node list cannot simply
 * be filtered up front. Instead the cluster is built with everything configured
 * and the dead nodes are pruned as soon as the probe finishes. Callers that need
 * a guaranteed-healthy node `await` the returned promise first — see
 * `clusterReady` in backend/config/database.js and backend/config/db.js.
 *
 * This is a permanent `cluster.remove()`, not the automatic
 * remove/restore cycle, so a pruned node does not come back into rotation every
 * `restoreNodeTimeout`.
 *
 * @returns {Promise<Array>} the endpoints that were kept.
 */
async function pruneUnreachableNodes(cluster) {
  const live = await liveEndpoints();
  const liveLabels = new Set(live.map((cfg) => cfg.label));
  for (const cfg of cloudEndpoints()) {
    if (liveLabels.has(cfg.label)) continue;
    try {
      cluster.remove(`db-${cfg.label}`);
    } catch {
      // Already detached — nothing to undo.
    }
  }
  return live;
}


function clean(cfg) {
  const { label, ...opts } = cfg;
  return opts;
}

module.exports = {
  endpoints,
  cloudEndpoints,
  parseDatabaseUrl,
  noMySqlEndpointError,
  clean,
  DB_NAME,
  cloudSslEnabled,
  liveEndpoints,
  resetLiveEndpointsCache,
  pruneUnreachableNodes,
};
