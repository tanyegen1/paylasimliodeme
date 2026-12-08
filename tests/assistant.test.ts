import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { pool } from "@/server/db";
import { env } from "@/server/env";
import { assistantChat, assistantStatus, assistantVisible, setAssistantHidden } from "@/server/assistant";
import { createGroup } from "@/server/groups";
import { groupWith, user } from "./helpers";

// Sahte Claude API: istekleri kaydeder, her istekte sıradaki senaryo yanıtını döner. Gerçek API'ye istek gitmez.
type Body = { model: string; system: { type: string; text: string; cache_control?: unknown }[]; tools: { name: string; strict?: boolean }[]; messages: { role: string; content: unknown }[]; output_config?: { effort?: string }; fallbacks?: unknown };
let server: Server;
const seen: { url: string; headers: Record<string, string | string[] | undefined>; body: Body }[] = [];
let script: ((b: Body) => object)[] = [];
const msg = (content: object[], stop_reason: string) => ({ id: "msg_test", type: "message", role: "assistant", model: "claude-opus-5-5", content, stop_reason, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 } });
const say = (text: string) => () => msg([{ type: "text", text }], "end_turn");
const call = (name: string, input: object, id = "toolu_" + Math.random().toString(36).slice(2)) => () => msg([{ type: "tool_use", id, name, input }], "tool_use");
const lastToolResult = (b: Body) => {
  const c = b.messages.at(-1)!.content as { type: string; content: string; is_error?: boolean }[];
  return c.find((x) => x.type === "tool_result")!;
};

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      seen.push({ url: req.url ?? "", headers: req.headers, body });
      const next = script.shift();
      res.setHeader("content-type", "application/json");
      if (!next) { res.statusCode = 500; res.end(JSON.stringify({ type: "error", error: { type: "api_error", message: "senaryo bitti" } })); return; }
      res.end(JSON.stringify(next(body)));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(env, { assistantProvider: "anthropic", anthropicKey: "sk-ant-test" });
});
afterAll(async () => {
  Object.assign(env, { assistantProvider: "none", anthropicKey: "" });
  delete process.env.ANTHROPIC_BASE_URL;
  await new Promise((r) => server.close(r));
  await pool.end();
});

const ask = (u: { id: string; display_name: string }, text: string, pageGroup: string | null = null) =>
  assistantChat(u.id, u.display_name, [{ role: "user", text }], "tr", pageGroup);
const expenseCount = async (groupId: string) => Number((await pool.query(`select count(*) n from expenses where group_id=$1`, [groupId])).rows[0].n);

describe("Destek asistanı", () => {
  it("anahtar ya da ayar yoksa kapalıdır; kullanıcı gizleyebilir", async () => {
    const u = await user("Tan");
    Object.assign(env, { assistantProvider: "none" });
    expect(assistantStatus()).toBe("none");
    expect(await assistantVisible(u.id)).toBe(false);
    await expect(ask(u, "merhaba")).rejects.toMatchObject({ code: "assistant_unavailable" });
    Object.assign(env, { assistantProvider: "anthropic" });
    expect(await assistantVisible(u.id)).toBe(true);
    await setAssistantHidden(u.id, true);
    expect(await assistantVisible(u.id)).toBe(false);
    await setAssistantHidden(u.id, false);
    expect(await assistantVisible(u.id)).toBe(true);
  });

  it("harcama taslağı hazırlar ama KAYDETMEZ; paylar sunucuda hesaplanır; istek biçimi doğru", async () => {
    const { group, users } = await groupWith(["Tan", "Zeynep", "Can"]);
    const [tan] = users;
    seen.length = 0;
    script = [
      call("list_groups", {}),
      (b) => {
        const r = JSON.parse(lastToolResult(b).content);
        const g = r.groups.find((x: { id: string }) => x.id === group.id);
        expect(g.members).toEqual(["Tan", "Zeynep", "Can"]);
        return call("draft_expense", { group_id: group.id, title: "Market", amount: 450, currency: null, payer_name: "ben", participant_names: ["ben", "Zeynep"], category: "groceries", date: null })();
      },
      (b) => {
        const r = JSON.parse(lastToolResult(b).content);
        expect(r.status).toBe("draft_ready");
        expect(r.saved).toBe(false);
        return say("Taslak hazır. Kaydetmek için karttaki “Harcamayı ekle” düğmesine bas.")();
      },
    ];
    const res = await ask(tan, "Bugün markete 450 TL verdim, Zeynep'le bölüşelim", group.id);
    expect(res.reply).toContain("Taslak hazır");
    expect(res.draft?.groupId).toBe(group.id);
    expect(res.draft?.input.amount).toBe(45000);
    expect(res.draft?.input.category).toBe("groceries");
    expect(res.draft?.shares.map((s) => s.amount)).toEqual([22500, 22500]);
    expect(await expenseCount(group.id)).toBe(0);

    // İstek: varsayılan model, sabit sistem metni önbellekli, araçlar strict, düşük effort, sunucu tarafı yedek model.
    const first = seen[0];
    expect(first.url).toContain("/v1/messages");
    expect(first.body.model).toBe("claude-opus-5-5");
    expect(first.body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(first.body.system[1].text).toContain("Test grubu");
    expect(first.body.tools.map((x) => x.name)).toEqual(["list_groups", "get_balances", "draft_expense"]);
    expect(first.body.tools.every((x) => x.strict)).toBe(true);
    expect(first.body.output_config?.effort).toBe("low");
    expect(first.body.fallbacks).toBe("default");
    expect(String(first.headers["anthropic-beta"])).toContain("server-side-fallback-2026-07-01");
    // Araç döngüsünde geçmiş yalnızca sona eklenir: önceki mesajlar aynen korunur.
    expect(seen[1].body.messages.slice(0, 1)).toEqual(first.body.messages);
    expect(seen[2].body.messages.slice(0, 3)).toEqual(seen[1].body.messages);
  });

  it("üyesi olmadığı grubun verisine erişemez, taslak hazırlayamaz", async () => {
    const tan = await user("Tan");
    const other = await user("Mert");
    const foreign = await createGroup(other.id, { name: "Başkasının grubu", type: "home", currency: "TRY" });
    script = [
      call("get_balances", { group_id: foreign.id }),
      (b) => {
        expect(lastToolResult(b).is_error).toBe(true);
        return call("draft_expense", { group_id: foreign.id, title: "X", amount: 100, currency: null, payer_name: null, participant_names: null, category: "other", date: null })();
      },
      (b) => {
        expect(lastToolResult(b).is_error).toBe(true);
        expect(lastToolResult(b).content).not.toContain("Başkasının");
        return say("Bu gruba erişimin yok.")();
      },
    ];
    const res = await ask(tan, "Mert'in grubunda ne kadar borç var?");
    expect(res.draft).toBeNull();
    expect(await expenseCount(foreign.id)).toBe(0);
  });

  it("belirsiz kişi adı ya da geçersiz tutar taslak yerine soru döner", async () => {
    const { group, users } = await groupWith(["Tan", "Defne"]);
    script = [
      call("draft_expense", { group_id: group.id, title: "Taksi", amount: 300, currency: null, payer_name: "Kemal", participant_names: null, category: "transport", date: null }),
      (b) => {
        const r = JSON.parse(lastToolResult(b).content);
        expect(r.status).toBe("needs_info");
        expect(r.questions.join(" ")).toContain("Kemal");
        return call("draft_expense", { group_id: group.id, title: "Taksi", amount: -5, currency: null, payer_name: null, participant_names: null, category: "transport", date: null })();
      },
      (b) => {
        expect(JSON.parse(lastToolResult(b).content).status).toBe("needs_info");
        return say("Kemal bu grupta yok. Kim ödedi?")();
      },
    ];
    const res = await ask(users[0], "Kemal taksiye 300 verdi", group.id);
    expect(res.draft).toBeNull();
    expect(res.reply).toContain("Kemal");
  });

  it("bakiye aracı yalnızca kişinin kendi bakiyesini ve onu içeren ödeşmeleri döner", async () => {
    const { group, users, m } = await groupWith(["Tan", "Zeynep", "Can"]);
    const { addEqual } = await import("./helpers");
    await addEqual(group.id, users[1].id, 9000, m.Zeynep, [m.Tan, m.Zeynep, m.Can]);
    script = [
      call("get_balances", { group_id: group.id }),
      (b) => {
        const r = JSON.parse(lastToolResult(b).content);
        expect(r.my_net_minor_by_currency.TRY).toBe(-3000);
        expect(r.suggested_transfers_involving_me).toEqual([{ from: "Tan", to: "Zeynep", amount_minor: 3000, currency: "TRY" }]);
        return say("Zeynep'e 30 TL borcun görünüyor.")();
      },
    ];
    expect((await ask(users[0], "Ne kadar borcum var?", group.id)).reply).toContain("30 TL");
  });

  it("reddetme, araç döngüsü sınırı, geçmiş ve kota denetimi", async () => {
    const u = await user("Can");
    script = [() => msg([], "refusal")];
    expect(await ask(u, "…")).toMatchObject({ refused: true, reply: null });

    // Model durmadan araç çağırırsa döngü sınırlı kalır.
    seen.length = 0;
    script = Array.from({ length: 10 }, () => call("list_groups", {}));
    const r = await ask(u, "gruplarım");
    expect(seen.length).toBe(6);
    expect(r.reply).toBeNull();
    script = [];

    await expect(assistantChat(u.id, u.display_name, [{ role: "assistant", text: "x" }], "tr", null)).rejects.toMatchObject({ code: "assistant_invalid" });
    await expect(ask(u, "a".repeat(1501))).rejects.toMatchObject({ code: "message_too_long" });
    await expect(assistantChat(u.id, u.display_name, "merhaba", "tr", null)).rejects.toMatchObject({ code: "assistant_invalid" });

    const period = new Date().toISOString().slice(0, 7);
    await pool.query(`insert into usage_counters (user_id, feature, period, count) values ($1,'assistant',$2,40) on conflict (user_id, feature, period) do update set count=40`, [u.id, period]);
    await expect(ask(u, "merhaba")).rejects.toMatchObject({ code: "assistant_quota" });
  });

  it("API hatası kullanıcıya genel bir mesaj olarak döner", async () => {
    const u = await user("Defne");
    script = [];
    await expect(ask(u, "merhaba")).rejects.toMatchObject({ code: "assistant_unavailable" });
  });
});
