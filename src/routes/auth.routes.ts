import { Router } from "express";
import rateLimit from "express-rate-limit";
import validateRequest from "../middleware/validateRequest.js";
import { AuthControllers } from "../modules/auth/auth.controller.js";
import { DemoAuthControllers } from "../modules/auth/demo-auth.controller.js";
import { GoogleAuthControllers } from "../modules/auth/google.controller.js";
import {
  googleLoginSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
} from "../modules/auth/auth.validation.js";

const router = Router();

const signupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many signup attempts. Please try again later.", errors: [] },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many login attempts. Please try again later.", errors: [] },
});

router.post(
  "/signup",
  signupLimiter,
  validateRequest(registerSchema),
  AuthControllers.signup,
);

router.post(
  "/login",
  loginLimiter,
  validateRequest(loginSchema),
  AuthControllers.login,
);

router.post(
  "/google",
  loginLimiter,
  validateRequest(googleLoginSchema),
  AuthControllers.googleLogin,
);

router.get(
  "/google",
  loginLimiter,
  GoogleAuthControllers.startGoogleLogin,
);

router.get(
  "/google/callback",
  GoogleAuthControllers.googleCallback,
);

router.post(
  "/refresh-token",
  validateRequest(refreshTokenSchema),
  AuthControllers.refreshToken,
);

router.post(
  "/logout",
  validateRequest(refreshTokenSchema),
  AuthControllers.logout,
);

router.post("/demo-login", loginLimiter, DemoAuthControllers.login);

export default router;
