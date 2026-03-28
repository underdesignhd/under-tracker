import bcrypt from "bcryptjs";
import pg from "pg";

const { Pool } = pg;

const USERNAME = "under";
const PASSWORD = "1385Hdr1385*";

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });

  try {
    const { rows } = await pool.query(
      "SELECT id FROM users WHERE username = $1",
      [USERNAME]
    );

    if (rows.length > 0) {
      console.log(`[OK] Usuario '${USERNAME}' ya existe, sin cambios.`);
      return;
    }

    const hash = await bcrypt.hash(PASSWORD, 12);
    await pool.query(
      "INSERT INTO users (username, password_hash) VALUES ($1, $2)",
      [USERNAME, hash]
    );
    console.log(`[OK] Usuario '${USERNAME}' creado correctamente.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("[ERROR] No se pudo crear el usuario:", err.message);
  process.exit(1);
});
