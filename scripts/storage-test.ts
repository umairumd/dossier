/**
 * Proves the file storage connection, using the same code the app uses
 * (lib/storage/r2.ts) and the bucket .env.local points at. It uploads one
 * small text file the way a browser would, checks it arrived, opens it,
 * deletes it, and checks the bucket lets the app's pages upload (CORS).
 * Nothing is left behind and the database is not touched.
 *
 *   npm run storage:test
 */
import { initEnv } from "./lib/load-env";

initEnv(["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"]);

const ORIGINS = ["https://my.inomadigital.com", "http://localhost:3001"];

async function main() {
  // Imported after the environment is loaded.
  const { deleteObject, downloadLink, headObject, isStorageConfigured, uploadLink } = await import("../lib/storage/r2");
  let failed = false;
  const step = (name: string, ok: boolean, detail = "") => {
    console.log(`${ok ? "ok  " : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
    if (!ok) failed = true;
  };

  step("The four R2 settings are present", isStorageConfigured());
  if (failed) process.exit(1);

  const key = `selftest/${Date.now()}/hello.txt`;
  const body = "Dossier storage test";
  const type = "text/plain";

  const putUrl = uploadLink(key, type) as string;
  const put = await fetch(putUrl, { method: "PUT", headers: { "content-type": type }, body });
  step("Upload with a signed link", put.ok, `status ${put.status}`);
  if (!put.ok) console.log(await put.text());

  const wrongType = await fetch(putUrl, { method: "PUT", headers: { "content-type": "video/mp4" }, body });
  step("A link for one type refuses another", !wrongType.ok, `status ${wrongType.status}`);

  const head = await headObject(key);
  step("The file arrived with the right size", head?.sizeBytes === body.length, `${head?.sizeBytes ?? "none"} bytes`);

  const getUrl = downloadLink(key, { name: "hello.txt", contentType: type }) as string;
  const got = await fetch(getUrl);
  const text = got.ok ? await got.text() : "";
  step("Open with a signed link", got.ok && text === body, `status ${got.status}`);
  step(
    "Opens as a download, not in the page",
    (got.headers.get("content-disposition") ?? "").startsWith("attachment"),
    got.headers.get("content-disposition") ?? "no header",
  );

  const unsigned = await fetch(getUrl.split("?")[0]);
  step("Without a link the file is private", !unsigned.ok, `status ${unsigned.status}`);

  for (const origin of ORIGINS) {
    const preflight = await fetch(putUrl, {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "PUT", "access-control-request-headers": "content-type" },
    });
    const allowed = preflight.headers.get("access-control-allow-origin");
    step(`Browser uploads allowed from ${origin}`, preflight.ok && (allowed === origin || allowed === "*"), `status ${preflight.status}`);
  }

  step("Delete", await deleteObject(key));
  step("Gone after delete", (await headObject(key)) === null);

  console.log(failed ? "\nStorage test: something failed, see above." : "\nStorage test: everything works.");
  process.exit(failed ? 1 : 0);
}

void main();
