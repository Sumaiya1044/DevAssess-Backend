import "dotenv/config";
import bcrypt from "bcrypt";
import { db } from "../src/prisma/db.js";

const seedAdmin = async () => {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;

  if (!email || !password) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD are required");
  }

  const existingAdmin = await db.orm.public.User
    .where({ email })
    .first();

  if (existingAdmin) {
    console.log(`Admin already exists: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await db.orm.public.User.create({
    name: "DevAssess Admin",
    email,
    passwordHash,
    role: "ADMIN",
    status: "ACTIVE",
  });

  console.log(`Admin created successfully: ${email}`);
};

seedAdmin().catch((error) => {
  console.error("Failed to create admin:", error);
  process.exit(1);
});
