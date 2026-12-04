import "dotenv/config";
import mongoose from "mongoose";
import { Job } from "../models/Job";
import { Company } from "../models/Company";

async function migrateJobs() {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error("MONGODB_URI is missing in backend .env");
  }

  await mongoose.connect(mongoUri);

  try {
    const collection = mongoose.connection.collection("jobs");

    const legacyJobs = await collection
      .find({
        $or: [
          { company: { $exists: false } },
          { postedBy: { $exists: false } },
        ],
      })
      .toArray();

    let migrated = 0;
    let skipped = 0;

    for (const doc of legacyJobs) {
      const companyId = doc.company ?? doc.companyId;
      const recruiterId = doc.postedBy ?? doc.recruiterId;

      if (
        !companyId ||
        !recruiterId ||
        !mongoose.isValidObjectId(companyId) ||
        !mongoose.isValidObjectId(recruiterId)
      ) {
        console.warn(`Skipped job ${doc._id}: missing valid references`);
        skipped++;
        continue;
      }

      const companyExists = await Company.exists({
        _id: companyId,
      });

      if (!companyExists) {
        console.warn(`Skipped job ${doc._id}: company not found`);
        skipped++;
        continue;
      }

      const userExists = await mongoose.connection
        .collection("users")
        .findOne({ _id: new mongoose.Types.ObjectId(String(recruiterId)) });

      if (!userExists) {
        console.warn(`Skipped job ${doc._id}: recruiter not found`);
        skipped++;
        continue;
      }

      const result = await collection.updateOne(
        { _id: doc._id },
        {
          $set: {
            company: new mongoose.Types.ObjectId(String(companyId)),
            postedBy: new mongoose.Types.ObjectId(String(recruiterId)),
            isBlocked: doc.isBlocked ?? false,
            isRemote: doc.isRemote ?? false,
            skills: doc.skills ?? [],
            openings: doc.openings ?? 1,
            experienceLevel: doc.experienceLevel ?? "fresher",
            educationLevel: doc.educationLevel ?? "any",
            category: [
              "Web Developer",
              "Python Developer",
              "Data Analyst",
              "Data Scientist",
              "ML Engineer",
              "Software Developer",
              "UI/UX Designer",
              "Digital Marketing",
              "Accountant",
              "HR",
              "Other",
            ].includes(doc.category)
              ? doc.category
              : "Other",
          },
        },
      );

      if (result.modifiedCount > 0) migrated++;
    }

    console.log(`Migration complete. Updated: ${migrated}, skipped: ${skipped}`);
  } finally {
    await mongoose.disconnect();
  }
}

migrateJobs().catch((error) => {
  console.error("Job migration failed:", error);
  process.exitCode = 1;
});
