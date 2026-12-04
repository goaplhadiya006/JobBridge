// Usage: npm run seed-skills [-- path/to/skills.json]
// Loads the ML service's skill database (ml/datasets/skills.json) into the portal's skill catalogue so both start from the same list.
// Safe to run repeatedly: skills that already exist (matched by name, any capitalisation) are left exactly as the admin edited them.
import fs from "node:fs";
import path from "node:path";
import { connectDB, disconnectDB } from "../config/db";
import { Skill, skillKey } from "../models/Skill";

interface FileSkill { name: string; category?: string; aliases?: string[] }

/** Upserts the skills of an ML skill file into the catalogue (existing ones are untouched). Requires an open database connection. */
export async function importSkills(file = path.join(__dirname, "../../../ml/datasets/skills.json")) {
  file = path.resolve(file);
  if (!fs.existsSync(file)) throw new Error(`Skill file not found: ${file}`);
  const data = JSON.parse(fs.readFileSync(file, "utf8")) as { skills?: FileSkill[] };
  const skills = (data.skills ?? []).filter((s) => typeof s.name === "string" && s.name.trim());
  if (!skills.length) throw new Error("No skills found in the file.");
  const result = await Skill.bulkWrite(
    skills.map((s) => ({
      updateOne: {
        filter: { nameKey: skillKey(s.name) },
        update: { $setOnInsert: { name: s.name.trim(), nameKey: skillKey(s.name), category: s.category?.trim() || "Other", aliases: s.aliases ?? [], isActive: true } },
        upsert: true,
      },
    }))
  );
  return { added: result.upsertedCount, present: skills.length - result.upsertedCount, total: await Skill.countDocuments({}) };
}

if (require.main === module) {
  (async () => {
    await connectDB();
    const r = await importSkills(process.argv[2]);
    console.log(`Skill catalogue: ${r.added} added, ${r.present} already present (${r.total} total).`);
    await disconnectDB();
  })().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
}
