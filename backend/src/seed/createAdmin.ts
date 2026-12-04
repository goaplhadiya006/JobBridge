// Usage: npm run create-admin -- "Admin Name" admin@example.com 'StrongPass1'
import bcrypt from "bcrypt";
import { connectDB, disconnectDB } from "../config/db";
import { User } from "../models/User";
import { registerSchema } from "../validators/auth.validators";

async function main() {
  const [name, email, password] = process.argv.slice(2);
  const parsed = registerSchema.safeParse({ name, email, password });
  if (!parsed.success) {
    console.error("Usage: npm run create-admin -- \"Name\" email password\n" + parsed.error.issues.map((i) => ` - ${i.path}: ${i.message}`).join("\n"));
    process.exit(1);
  }
  await connectDB();
  const d = parsed.data;
  const existing = await User.findOne({ email: d.email });
  if (existing) { console.error("A user with that email already exists."); process.exit(1); }
  await User.create({ name: d.name, email: d.email, role: "admin", passwordHash: await bcrypt.hash(d.password, 12) });
  console.log(`Admin created: ${d.email}`);
  await disconnectDB();
}
main().catch((e) => { console.error(e); process.exit(1); });
