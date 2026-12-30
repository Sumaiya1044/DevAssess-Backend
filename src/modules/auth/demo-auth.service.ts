import { db } from "../../prisma/db.js";
import createAccessToken from "../../utils/jwt.js";
import createRefreshToken from "../../utils/refreshToken.js";
import hashToken from "../../utils/hashToken.js";
import AppError from "../../utils/AppError.js";

type DemoRole = "ADMIN" | "COMPANY" | "CANDIDATE";

const demoLogin = async (role: DemoRole, password: string) => {
  const prefix = `DEMO_${role}_`;
  const email = process.env[`${prefix}EMAIL`];
  const expectedPassword = process.env[`${prefix}PASSWORD`];

  if (!email || !expectedPassword) {
    throw new AppError(503, `${role} demo account is not configured`);
  }

  if (password !== expectedPassword) {
    throw new AppError(401, "Invalid demo credentials");
  }

  const user = await db.orm.public.User.where({ email }).first();

  if (!user || user.role !== role || user.deletedAt || user.status !== "ACTIVE") {
    throw new AppError(401, "Demo account is unavailable");
  }

  const accessToken = createAccessToken({
    id: user.id,
    name: user.name,
    role: user.role,
    isDemo: true,
  });

  const refreshToken = createRefreshToken({ id: user.id });
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  await db.orm.public.RefreshToken.create({
    userId: user.id,
    tokenHash: hashToken(refreshToken),
    expiresAt,
  });

  const { passwordHash: _password, ...safeUser } = user;

  return { accessToken, refreshToken, user: safeUser };
};

export const DemoAuthServices = { demoLogin };
