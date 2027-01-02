// Pure rewrite logic for upstream subscription payloads.
//
// The upstream serves Clash YAML or a base64 node list depending on the
// client User-Agent, and embeds traffic/expiry as fake "info nodes" at the
// top of the list. We parse those out, drop them, and rename every real node
// to the shop brand. Renaming is resolved by the caller through a persisted
// mapping so display names stay stable across refreshes even when upstream
// node parameters change.

export interface UpstreamInfo {
  remainingBytes: number | null;
  resetInDays: number | null;
  expiresAt: Date | null;
}

export type RenameResolver = (upstreamName: string) => string | null;

const INFO_PATTERNS: Array<{ key: keyof UpstreamInfo; pattern: RegExp }> = [
  { key: "remainingBytes", pattern: /剩余流量[:：]?\s*([\d.]+)\s*(TB|GB|MB|KB|B)/i },
  { key: "resetInDays", pattern: /(?:距离下次重置剩余|重置剩余|距重置)[:：]?\s*(\d+)\s*天/ },
  { key: "expiresAt", pattern: /(?:套餐到期|到期时间|过期时间)[:：]?\s*(\d{4})[-/](\d{1,2})[-/](\d{1,2})/ },
];

const UNIT_BYTES: Record<string, number> = {
  B: 1,
  KB: 1024,
  MB: 1024 ** 2,
  GB: 1024 ** 3,
  TB: 1024 ** 4,
};

export function parseInfoNode(name: string): Partial<UpstreamInfo> | null {
  for (const { key, pattern } of INFO_PATTERNS) {
    const match = name.match(pattern);
    if (!match) continue;
    if (key === "remainingBytes") {
      const value = Number(match[1]);
      const unit = UNIT_BYTES[match[2].toUpperCase()] ?? 1;
      return { remainingBytes: Math.round(value * unit) };
    }
    if (key === "resetInDays") return { resetInDays: Number(match[1]) };
    if (key === "expiresAt") {
      return { expiresAt: new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59)) };
    }
  }
  // CDN relay nodes are unreachable on many buyer networks; hide them.
  if (/\bCDN\b/i.test(name)) return {};
  // Generic announcement nodes upstream providers inject.
  if (/^(剩余|到期|过期|重置|公告|官网|客服|流量)/.test(name.trim())) return {};
  return null;
}

export function collectUpstreamInfo(names: string[]): UpstreamInfo {
  const info: UpstreamInfo = { remainingBytes: null, resetInDays: null, expiresAt: null };
  for (const name of names) {
    const parsed = parseInfoNode(name);
    if (!parsed) continue;
    if (parsed.remainingBytes != null) info.remainingBytes = parsed.remainingBytes;
    if (parsed.resetInDays != null) info.resetInDays = parsed.resetInDays;
    if (parsed.expiresAt != null) info.expiresAt = parsed.expiresAt;
  }
  return info;
}

const REGIONS: Array<{ flag: string; label: string; keywords: string[] }> = [
  { flag: "🇭🇰", label: "香港", keywords: ["香港", "Hong Kong", "HK"] },
  { flag: "🇹🇼", label: "台湾", keywords: ["台湾", "台灣", "Taiwan", "TW"] },
  { flag: "🇯🇵", label: "日本", keywords: ["日本", "Japan", "JP", "东京", "大阪"] },
  { flag: "🇸🇬", label: "新加坡", keywords: ["新加坡", "Singapore", "SG", "狮城"] },
  { flag: "🇺🇸", label: "美国", keywords: ["美国", "United States", "USA", "US", "洛杉矶", "纽约", "圣何塞"] },
  { flag: "🇰🇷", label: "韩国", keywords: ["韩国", "Korea", "KR", "首尔"] },
  { flag: "🇬🇧", label: "英国", keywords: ["英国", "United Kingdom", "UK", "伦敦"] },
  { flag: "🇩🇪", label: "德国", keywords: ["德国", "Germany", "DE", "法兰克福"] },
  { flag: "🇫🇷", label: "法国", keywords: ["法国", "France", "FR", "巴黎"] },
  { flag: "🇳🇱", label: "荷兰", keywords: ["荷兰", "Netherlands", "NL", "阿姆斯特丹"] },
  { flag: "🇨🇦", label: "加拿大", keywords: ["加拿大", "Canada", "CA"] },
  { flag: "🇦🇺", label: "澳大利亚", keywords: ["澳大利亚", "澳洲", "Australia", "AU", "悉尼"] },
  { flag: "🇮🇳", label: "印度", keywords: ["印度", "India", "IN"] },
  { flag: "🇹🇭", label: "泰国", keywords: ["泰国", "Thailand", "TH", "曼谷"] },
  { flag: "🇻🇳", label: "越南", keywords: ["越南", "Vietnam", "VN"] },
  { flag: "🇵🇭", label: "菲律宾", keywords: ["菲律宾", "Philippines", "PH"] },
  { flag: "🇲🇾", label: "马来西亚", keywords: ["马来西亚", "Malaysia", "MY"] },
  { flag: "🇮🇩", label: "印度尼西亚", keywords: ["印度尼西亚", "印尼", "Indonesia", "ID"] },
  { flag: "🇷🇺", label: "俄罗斯", keywords: ["俄罗斯", "Russia", "RU"] },
  { flag: "🇹🇷", label: "土耳其", keywords: ["土耳其", "Turkey", "TR"] },
];

const PROTOCOLS = ["Reality", "HY2", "Hysteria2", "Hysteria", "CDN", "WS", "gRPC", "IPv6", "Trojan", "SS", "VMess", "VLESS"];

export interface NodeIdentity {
  /** Exact normalized upstream name; primary mapping key. */
  matchKey: string;
  /** Region|protocol|ordinal fallback, survives upstream marketing-word changes. */
  fallbackKey: string;
  regionLabel: string;
  flag: string;
  protocol: string | null;
}

export function identifyNode(upstreamName: string, ordinalInGroup: number): NodeIdentity {
  const region = REGIONS.find((r) => r.keywords.some((k) => upstreamName.includes(k)));
  const protocol = PROTOCOLS.find((p) => new RegExp(`\\b${p}\\b`, "i").test(upstreamName)) ?? null;
  const regionLabel = region?.label ?? "节点";
  return {
    matchKey: upstreamName.trim().replace(/\s+/g, " "),
    fallbackKey: `${regionLabel}|${protocol ?? ""}|${ordinalInGroup}`,
    regionLabel,
    flag: region?.flag ?? "🌐",
    protocol,
  };
}

/** Build display names for a fresh node list, numbering per region. */
export function suggestDisplayNames(upstreamNames: string[]): Map<string, string> {
  const counters = new Map<string, number>();
  const result = new Map<string, string>();
  for (const name of upstreamNames) {
    if (parseInfoNode(name)) continue;
    const identity = identifyNode(name, 0);
    const next = (counters.get(identity.regionLabel) ?? 0) + 1;
    counters.set(identity.regionLabel, next);
    const suffix = identity.protocol ? ` · ${identity.protocol}` : "";
    result.set(name, `${identity.flag} ${identity.regionLabel} ${String(next).padStart(2, "0")}${suffix}`);
  }
  return result;
}

// --- base64 generic subscription -------------------------------------------

export function decodeBase64Subscription(text: string): string[] | null {
  const compact = text.trim().replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/=_-]+$/.test(compact) || compact.length < 16) return null;
  try {
    const normalized = compact.replace(/-/g, "+").replace(/_/g, "/");
    const decoded = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
    const utf8 = new TextDecoder().decode(Uint8Array.from(decoded, (c) => c.charCodeAt(0)));
    const lines = utf8.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.includes("://"));
    return lines.length ? lines : null;
  } catch {
    return null;
  }
}

export function nodeNameFromUri(uri: string): string {
  const hash = uri.lastIndexOf("#");
  if (hash < 0) return "";
  try {
    return decodeURIComponent(uri.slice(hash + 1));
  } catch {
    return uri.slice(hash + 1);
  }
}

export function rewriteBase64Subscription(lines: string[], rename: RenameResolver): string {
  const out: string[] = [];
  for (const line of lines) {
    const name = nodeNameFromUri(line);
    if (parseInfoNode(name)) continue;
    const display = rename(name);
    if (!display) continue;
    const hash = line.lastIndexOf("#");
    const base = hash < 0 ? line : line.slice(0, hash);
    out.push(`${base}#${encodeURIComponent(display)}`);
  }
  const bytes = new TextEncoder().encode(out.join("\n"));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

// --- Clash YAML (line-level, preserves everything except names) ------------

const PROXY_NAME_RE = /^(\s*(?:-\s*)?name:\s*)(?:"([^"]*)"|'([^']*)'|(.+?))\s*$/;
const LIST_ITEM_RE = /^(\s*-\s+)(?:"([^"]*)"|'([^']*)'|(.+?))\s*$/;

function unquote(match: RegExpMatchArray): string {
  return (match[2] ?? match[3] ?? match[4] ?? "").trim();
}

export function clashProxyNames(yaml: string): string[] {
  const names: string[] = [];
  let inProxies = false;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^proxies:\s*$/.test(line)) { inProxies = true; continue; }
    if (inProxies && /^\S/.test(line)) inProxies = false;
    if (!inProxies) continue;
    const match = line.match(PROXY_NAME_RE);
    if (match) names.push(unquote(match));
  }
  return names;
}


/** Rename upstream-branded proxy groups to shop style, keeping function words. */
export function suggestGroupName(name: string): string {
  if (/自动|url-test|fallback|故障/i.test(name)) return "365shop · 自动选择";
  if (/直连|direct/i.test(name)) return "365shop · 直连";
  if (/拦截|reject|广告/i.test(name)) return "365shop · 拦截";
  if (/智能|优选|选择|select/i.test(name)) return "365shop · 智能优选";
  return "365shop · 节点组";
}

export function rewriteClashYaml(yaml: string, rename: RenameResolver): string {
  const lines = yaml.split(/\r?\n/);
  const groupRename = new Map<string, string>();
  {
    let inGroups = false;
    const used = new Set<string>();
    for (const line of lines) {
      if (/^proxy-groups:\s*$/.test(line)) { inGroups = true; continue; }
      if (inGroups && /^\S/.test(line)) inGroups = false;
      if (!inGroups) continue;
      const m = line.match(/^\s*(?:-\s*)?name:\s*(?:"([^"]*)"|'([^']*)'|(.+?))\s*$/);
      if (!m) continue;
      const name = (m[1] ?? m[2] ?? m[3] ?? "").trim();
      if (!name || groupRename.has(name)) continue;
      let display = suggestGroupName(name);
      if (used.has(display)) { let i = 2; while (used.has(`${display} ${i}`)) i++; display = `${display} ${i}`; }
      used.add(display);
      groupRename.set(name, display);
    }
  }
  const out: string[] = [];
  let section: "proxies" | "groups" | "other" = "other";
  let block: string[] | null = null;
  let blockName: string | null = null;
  let blockNameLine = -1;
  let skippingDnsFilterIndent: number | null = null;

  const flushBlock = () => {
    if (!block) return;
    if (blockName !== null && !parseInfoNode(blockName)) {
      const display = rename(blockName);
      if (display) {
        if (blockNameLine >= 0) {
          const indent = block[blockNameLine].match(/^\s*(?:-\s*)?/)?.[0] ?? "    ";
          block[blockNameLine] = `${indent}name: ${JSON.stringify(display)}`;
        }
        out.push(...block);
      }
    }
    block = null;
    blockName = null;
    blockNameLine = -1;
  };

  for (const line of lines) {
    const isTop = /^\S/.test(line);
    if (isTop) {
      flushBlock();
      skippingDnsFilterIndent = null;
      if (/^proxies:\s*$/.test(line)) section = "proxies";
      else if (/^proxy-groups:\s*$/.test(line)) section = "groups";
      else section = "other";
      out.push(line);
      continue;
    }

    // Drop upstream fake-ip-filter entries (they leak provider domains).
    if (/^\s*fake-ip-filter:\s*$/.test(line)) {
      skippingDnsFilterIndent = line.match(/^\s*/)?.[0].length ?? 0;
      continue;
    }
    if (skippingDnsFilterIndent !== null) {
      const indent = line.match(/^\s*/)?.[0].length ?? 0;
      if (line.trim() && indent > skippingDnsFilterIndent) continue;
      skippingDnsFilterIndent = null;
    }

    if (section === "proxies") {
      const itemStart = /^\s*-\s*$/.test(line) || /^\s*-\s+name:/.test(line);
      if (itemStart) {
        flushBlock();
        block = [line];
        const match = line.match(PROXY_NAME_RE);
        if (match) { blockName = unquote(match); blockNameLine = 0; }
        continue;
      }
      if (block) {
        const match = blockName === null ? line.match(PROXY_NAME_RE) : null;
        if (match) { blockName = unquote(match); blockNameLine = block.length; }
        block.push(line);
        continue;
      }
      out.push(line);
      continue;
    }

    if (section === "groups") {
      const nameMatch = line.match(/^(\s*(?:-\s*)?name:\s*)(?:"([^"]*)"|'([^']*)'|(.+?))\s*$/);
      if (nameMatch) {
        const gname = (nameMatch[2] ?? nameMatch[3] ?? nameMatch[4] ?? "").trim();
        const gdisplay = groupRename.get(gname);
        if (gdisplay) { out.push(`${nameMatch[1]}${JSON.stringify(gdisplay)}`); continue; }
      }
      const match = line.match(LIST_ITEM_RE);
      if (match && !/:\s/.test(line)) {
        const name = unquote(match);
        if (parseInfoNode(name)) continue;
        const display = groupRename.get(name) ?? rename(name);
        if (display && display !== name) {
          out.push(`${match[1]}${JSON.stringify(display)}`);
          continue;
        }
      }
    }

    if (section === "other" && /^\s*-\s/.test(line)) {
      let replaced = line;
      for (const [from] of groupRename) {
        if (replaced.includes(from)) replaced = replaced.split(from).join("365shop · 智能优选");
      }
      out.push(replaced);
      continue;
    }
    out.push(line);
  }
  flushBlock();
  const joined = out.join("\n");
  return rebuildGroups(joined, clashProxyNames(joined));
}


const AI_REGIONS = ["美国", "日本", "新加坡", "韩国", "英国", "德国", "法国", "加拿大", "澳大利亚", "台湾"];
const AI_DOMAINS = ["gemini.google.com", "aistudio.google.com", "generativelanguage.googleapis.com", "claude.ai", "anthropic.com", "chatgpt.com", "openai.com", "antigravity.google"];

/** Rebuild proxy groups cleanly: manual select + AI url-test + auto url-test. */
export function rebuildGroups(yaml: string, displayNames: string[]): string {
  if (!displayNames.length || !/^proxy-groups:\s*$/m.test(yaml)) return yaml;
  const aiNodes = displayNames
    .filter((n) => AI_REGIONS.some((r) => n.includes(r)))
    .sort((a, b) => AI_REGIONS.findIndex((r) => a.includes(r)) - AI_REGIONS.findIndex((r) => b.includes(r)));
  const list = (names: string[]) => names.map((n) => `      - ${JSON.stringify(n)}`).join("\n");
  const groups = [
    "proxy-groups:",
    "  -",
    '    name: "365shop · 智能优选"',
    "    type: select",
    "    proxies:",
    '      - "365shop · AI 优选"',
    '      - "365shop · 自动选择"',
    list(displayNames),
    ...(aiNodes.length ? [
      "  -",
      '    name: "365shop · AI 优选"',
      "    type: url-test",
      "    url: https://www.gstatic.com/generate_204",
      "    interval: 300",
      "    tolerance: 50",
      "    proxies:",
      list(aiNodes),
    ] : []),
    "  -",
    '    name: "365shop · 自动选择"',
    "    type: url-test",
    "    url: https://www.gstatic.com/generate_204",
    "    interval: 300",
    "    tolerance: 50",
    "    proxies:",
    list(displayNames),
  ].join("\n");
  // Replace whole proxy-groups section (until next top-level key)
  let out = yaml.replace(/^proxy-groups:\s*$[\s\S]*?(?=^\S)/m, groups + "\n");
  if (/^rules:\s*$/m.test(out) && aiNodes.length) {
    const rules = AI_DOMAINS.map((d) => `  - DOMAIN-SUFFIX,${d},365shop · AI 优选`).join("\n");
    out = out.replace(/^rules:\s*$/m, `rules:\n${rules}`);
  }
  return out;
}

export function isClashYaml(text: string): boolean {
  return /^proxies:\s*$/m.test(text) || /^(mixed-port|port|proxy-groups):/m.test(text);
}
