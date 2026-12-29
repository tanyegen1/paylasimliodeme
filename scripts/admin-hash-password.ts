/**
 * Yönetici paneli parolasının özetini üretir. Parola hiçbir yere yazılmaz; yalnızca özet ekrana basılır.
 *   npm run admin:hash-password
 * Çıkan "scrypt$…" değerini Render panelinde ADMIN_PASSWORD_HASH olarak girin (ADMIN_EMAILS ile birlikte).
 */
import { randomBytes, scrypt as _scrypt } from "node:crypto";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
const scrypt = promisify(_scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

async function ask(prompt: string): Promise<string> {
  // Parola yazılırken ekranda görünmesin.
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
  const out = rl as unknown as { _writeToOutput?: (s: string) => void; output: NodeJS.WriteStream };
  if (process.stdin.isTTY) out._writeToOutput = (s: string) => { if (s.includes(prompt)) out.output.write(prompt); };
  const answer = await new Promise<string>((r) => rl.question(prompt, r));
  rl.close();
  process.stdout.write("\n");
  return answer;
}

void (async () => {
  const pw = await ask("Yönetici parolası (en az 16 karakter): ");
  if (pw.length < 16 || pw.length > 200) {
    console.error("Parola 16–200 karakter olmalı.");
    process.exit(2);
  }
  if (process.stdin.isTTY && (await ask("Tekrar: ")) !== pw) {
    console.error("Parolalar aynı değil.");
    process.exit(2);
  }
  const salt = randomBytes(16);
  console.log(`scrypt$${salt.toString("hex")}$${(await scrypt(pw, salt, 64)).toString("hex")}`);
})();
