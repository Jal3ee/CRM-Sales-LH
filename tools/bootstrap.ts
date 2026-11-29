import { pool, tx } from "../src/server/db";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../src/server/security";
import { audit } from "../src/server/audit";
async function main() {
  const username = process.env.BOOTSTRAP_USERNAME,
    name = process.env.BOOTSTRAP_NAME || username,
    password = process.env.BOOTSTRAP_PASSWORD;
  if (!username || !password || password.length < 12)
    throw new Error(
      "Set bootstrap credentials in process environment; password minimum 12 characters.",
    );
  const passwordHash = await hashPassword(password);
  delete process.env.BOOTSTRAP_PASSWORD;
  await tx(async (db) => {
    await db.query("LOCK TABLE crm_lh.users IN SHARE ROW EXCLUSIVE MODE");
    if (
      Number(
        (await db.query("SELECT count(*) AS n FROM crm_lh.users")).rows[0].n,
      ) > 0
    )
      throw new Error(
        "Bootstrap is closed: an account already exists. Use invitations.",
      );
    const id = randomUUID();
    await db.query(
      "INSERT INTO crm_lh.users(id,username,name,role,password_hash) VALUES($1,$2,$3,'Manager',$4)",
      [id, username, name, passwordHash],
    );
    await audit(
      {
        requestId: randomUUID(),
        actor: { id, role: "Manager" },
        action: "auth.bootstrap",
        module: "auth",
        source: "operator",
      },
      db,
    );
  });
  console.log(
    "Initial Manager created. Password hidden; MFA enrollment required for console.",
  );
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
