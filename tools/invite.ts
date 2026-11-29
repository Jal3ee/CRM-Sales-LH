import { randomUUID } from "node:crypto";
import { pool, tx } from "../src/server/db";
import { env } from "../src/server/env";
import { randomToken, hashToken } from "../src/server/security";
import { isRole } from "../src/shared/permissions";
import { audit } from "../src/server/audit";
async function main() {
  const [username, name, role] = process.argv.slice(2);
  if (
    !username ||
    !name ||
    !isRole(role) ||
    !/^[a-zA-Z0-9._-]{3,80}$/.test(username)
  )
    throw new Error('Usage: npm run user:invite -- USERNAME "FULL NAME" ROLE');
  const id = randomUUID(),
    token = randomToken();
  await tx(async (db) => {
    await db.query(
      "INSERT INTO crm_lh.users(id,username,name,role,active) VALUES($1,$2,$3,$4,false)",
      [id, username, name, role],
    );
    await db.query(
      "INSERT INTO crm_lh.invitations(id,user_id,token_hash,purpose,expires_at) VALUES($1,$2,$3,'activate',now()+interval '24 hours')",
      [randomUUID(), id, hashToken(token)],
    );
    await audit(
      {
        requestId: randomUUID(),
        action: "user.invite",
        module: "users",
        target: id,
        source: "operator",
        detail: { role },
      },
      db,
    );
  });
  console.log(
    "Private one-use activation link (do not upload to Drive or logs):",
  );
  console.log(`${env.origin}/activate?token=${token}`);
}
main()
  .catch((e) => {
    console.error(e.code || e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
