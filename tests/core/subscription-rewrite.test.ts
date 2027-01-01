// @ts-expect-error Tests run with Bun, while this project intentionally omits Bun's global type package.
import { describe, expect, test } from "bun:test";
import {
  clashProxyNames,
  collectUpstreamInfo,
  decodeBase64Subscription,
  nodeNameFromUri,
  parseInfoNode,
  rewriteBase64Subscription,
  rewriteClashYaml,
  suggestDisplayNames,
} from "../../server/subscription/rewrite";
import { decryptUpstreamUrl, encryptUpstreamUrl, generateSubscriptionToken, sha256Hex } from "../../server/subscription/crypto";

const UPSTREAM_NAMES = [
  "剩余流量：19.19 GB",
  "距离下次重置剩余：18 天",
  "套餐到期：2027-01-18",
  "🇭🇰 香港真家宽 · 大带宽 · Reality",
  "🇭🇰 香港真家宽 · 大带宽 · HY2",
  "🇹🇼 台湾原生真家宽 · Reality",
];

describe("subscription info nodes", () => {
  test("parses remaining traffic, reset days and expiry", () => {
    const info = collectUpstreamInfo(UPSTREAM_NAMES);
    expect(info.remainingBytes).toBe(Math.round(19.19 * 1024 ** 3));
    expect(info.resetInDays).toBe(18);
    expect(info.expiresAt?.toISOString().slice(0, 10)).toBe("2027-01-18");
    expect(parseInfoNode("🇭🇰 香港真家宽 · 大带宽 · Reality")).toBeNull();
  });

  test("suggests branded display names numbered per region", () => {
    const names = suggestDisplayNames(UPSTREAM_NAMES);
    expect(names.get("🇭🇰 香港真家宽 · 大带宽 · Reality")).toBe("🇭🇰 香港 01 · Reality");
    expect(names.get("🇭🇰 香港真家宽 · 大带宽 · HY2")).toBe("🇭🇰 香港 02 · HY2");
    expect(names.get("🇹🇼 台湾原生真家宽 · Reality")).toBe("🇹🇼 台湾 01 · Reality");
    expect(names.size).toBe(3);
  });
});

describe("base64 subscription rewrite", () => {
  test("drops info nodes and renames the rest", () => {
    const lines = UPSTREAM_NAMES.map(
      (name, i) => `vless://uuid-${i}@example.com:443?security=reality#${encodeURIComponent(name)}`,
    );
    const renameMap = suggestDisplayNames(UPSTREAM_NAMES);
    const encoded = rewriteBase64Subscription(lines, (name) => renameMap.get(name) ?? null);
    const decoded = decodeBase64Subscription(encoded);
    expect(decoded).toHaveLength(3);
    expect(decoded?.map(nodeNameFromUri)).toEqual(["🇭🇰 香港 01 · Reality", "🇭🇰 香港 02 · HY2", "🇹🇼 台湾 01 · Reality"]);
    expect(decoded?.join("\n")).not.toContain("剩余流量");
  });
});

describe("clash yaml rewrite", () => {
  const yaml = [
    "mixed-port: 7890",
    "proxies:",
    "  - name: 剩余流量：19.19 GB",
    "    type: ss",
    "    server: 127.0.0.1",
    "    port: 1080",
    "  - name: 🇭🇰 香港真家宽 · 大带宽 · Reality",
    "    type: vless",
    "    server: hk.example.com",
    "    port: 443",
    "  - name: 🇹🇼 台湾原生真家宽 · Reality",
    "    type: vless",
    "    server: tw.example.com",
    "    port: 443",
    "proxy-groups:",
    "  - name: 🚀 节点选择",
    "    type: select",
    "    proxies:",
    "      - 剩余流量：19.19 GB",
    "      - 🇭🇰 香港真家宽 · 大带宽 · Reality",
    "      - 🇹🇼 台湾原生真家宽 · Reality",
    "      - DIRECT",
    "rules:",
    "  - MATCH,🚀 节点选择",
    "",
  ].join("\n");

  test("renames proxies and group references, drops info nodes", () => {
    expect(clashProxyNames(yaml)).toHaveLength(3);
    const renameMap = suggestDisplayNames(clashProxyNames(yaml));
    const rewritten = rewriteClashYaml(yaml, (name) => renameMap.get(name) ?? null);
    expect(rewritten).not.toContain("剩余流量");
    expect(rewritten).not.toContain("真家宽");
    expect(rewritten).toContain('"🇭🇰 香港 01 · Reality"');
    expect(rewritten).toContain('"🇹🇼 台湾 01 · Reality"');
    expect(rewritten).toContain("- DIRECT");
    expect(rewritten).toContain("server: hk.example.com");
    expect(rewritten).toContain("MATCH,🚀 节点选择");
  });
});

describe("subscription crypto", () => {
  test("encrypts and decrypts upstream urls", async () => {
    const url = "https://upstream.example.com/s/secret-token";
    const cipher = await encryptUpstreamUrl(url, "test-secret");
    expect(cipher).not.toContain("upstream.example.com");
    expect(await decryptUpstreamUrl(cipher, "test-secret")).toBe(url);
  });

  test("tokens are unguessable and hash deterministically", async () => {
    const token = generateSubscriptionToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    expect(await sha256Hex(token)).toBe(await sha256Hex(token));
    expect(await sha256Hex(token)).not.toBe(token);
  });
});
