import { db } from "../../prisma/db.js";
import { createAuditLog } from "../auditLog.service.js";
import AppError from "../../utils/AppError.js";

const getMyProfile = async (userId: number) => {
  const user = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!user || user.deletedAt) {
    throw new AppError(404, "User not found");
  }

  const { passwordHash: _password, ...safeUser } = user;

  return safeUser;
};

const updateMyProfile = async (
  userId: number,
  payload: { name?: string; phone?: string },
) => {
  const user = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!user || user.deletedAt) {
    throw new AppError(404, "User not found");
  }

  await db.orm.public.User
    .where({ id: userId })
    .update(payload);

  const updatedUser = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!updatedUser) {
    throw new AppError(404, "User not found");
  }

  const { passwordHash: _password, ...safeUser } = updatedUser;

  return safeUser;
};

const getAllUsersForAdmin = async (isDemo = false) => {
  const users = await db.orm.public.User
    .where({ deletedAt: null })
    .all();

  const visibleUsers = isDemo ? users.filter((user) => [process.env.DEMO_ADMIN_EMAIL, process.env.DEMO_COMPANY_EMAIL, process.env.DEMO_CANDIDATE_EMAIL].includes(user.email)) : users;

  return visibleUsers.map(({ passwordHash: _password, ...safeUser }) => safeUser);
};


const updateUserRoleForAdmin = async (
  userId: number,
  role: "ADMIN" | "COMPANY" | "CANDIDATE",
  isDemo = false,
) => {
  if (isDemo) throw new AppError(403, "Demo admin cannot change user roles");

  const user = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!user || user.deletedAt) {
    throw new AppError(404, "User not found");
  }

  await db.orm.public.User
    .where({ id: userId })
    .update({ role });

  const updatedUser = await db.orm.public.User
    .where({ id: userId })
    .first();

  if (!updatedUser) {
    throw new AppError(404, "User not found");
  }

  const { passwordHash: _password, ...safeUser } = updatedUser;

  return safeUser;
};


export const UserServices = {
  getMyProfile,
  updateMyProfile,
  getAllUsersForAdmin,
  updateUserRoleForAdmin,
};
