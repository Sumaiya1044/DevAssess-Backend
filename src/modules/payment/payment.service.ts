
import axios from "axios";
import { queryBkashPayment, refreshBkashToken } from "./bkash.js";
import { randomUUID } from "node:crypto";
import { db } from "../../prisma/db.js";

const BKASH_BASE_URL =
  process.env.BKASH_BASE_URL ||
  "https://tokenized.sandbox.bka.sh/v1.2.0-beta";

const getConfig = () => {
  const {
    BKASH_APP_KEY,
    BKASH_APP_SECRET,
    BKASH_USERNAME,
    BKASH_PASSWORD,
  } = process.env;

  if (
    !BKASH_APP_KEY?.trim() ||
    !BKASH_APP_SECRET?.trim() ||
    !BKASH_USERNAME?.trim() ||
    !BKASH_PASSWORD?.trim()
  ) {
    throw new Error("bKash sandbox credentials are not configured");
  }

  return {
    appKey: BKASH_APP_KEY,
    appSecret: BKASH_APP_SECRET,
    username: BKASH_USERNAME,
    password: BKASH_PASSWORD,
  };
};

let tokenCache: {
  idToken: string;
  refreshToken: string;
  expiresAt: number;
} | null = null;

export const getBkashToken = async () => {
  const config = getConfig();

  if (tokenCache && Date.now() < tokenCache.expiresAt) {
    return tokenCache.idToken;
  }

  if (tokenCache?.refreshToken) {
    try {
      const response = await refreshBkashToken(tokenCache.refreshToken);
      if (!response.id_token || !response.refresh_token || !Number.isFinite(Number(response.expires_in)) || Number(response.expires_in) <= 0) {
        throw new Error("Invalid bKash refresh token response");
      }
      tokenCache = {
        idToken: response.id_token,
        refreshToken: response.refresh_token,
        expiresAt: Date.now() + Math.max(1, Number(response.expires_in) - 60) * 1000,
      };
      return tokenCache.idToken;
    } catch {
      tokenCache = null;
    }
  }

  const response = await axios.post(
    `${BKASH_BASE_URL}/tokenized/checkout/token/grant`,
    { app_key: config.appKey, app_secret: config.appSecret },
    { headers: { username: config.username, password: config.password, "Content-Type": "application/json" }, timeout: 15000 },
  );

  if (!response.data.id_token || !response.data.refresh_token || !Number.isFinite(Number(response.data.expires_in)) || Number(response.data.expires_in) <= 0) {
    throw new Error("Invalid bKash token response");
  }

  tokenCache = {
    idToken: response.data.id_token,
    refreshToken: response.data.refresh_token,
    expiresAt: Date.now() + Math.max(1, Number(response.data.expires_in) - 60) * 1000,
  };

  return tokenCache.idToken;
};

// Mark payment as PAID and create or reactivate assessment access.
const finalizeSuccessfulPayment = async (
  paymentId: number,
  userId: number,
  gatewayResponse?: unknown,
  responseSource?: "EXECUTE" | "QUERY",
) => {
  return db.transaction(async (tx) => {
    const payment = await tx.orm.public.Payment
      .where({
        id: paymentId,
        userId,
        provider: "BKASH",
      })
      .first();

    if (!payment) {
      throw new Error("Payment not found");
    }

    if (!payment.assessmentId) {
      throw new Error("Payment has no associated assessment");
    }

    if (payment.status !== "PAID") {
      if (payment.status !== "PENDING") {
        throw new Error("Payment is not pending");
      }

      const metadata = {
        ...(typeof payment.metadata === "object" &&
        payment.metadata !== null
          ? payment.metadata
          : {}),
        ...(gatewayResponse !== undefined
          ? {
              gatewayVerification: JSON.parse(
                JSON.stringify(gatewayResponse),
              ),
              verificationSource: responseSource,
            }
          : {}),
      };

      const updated = await tx.orm.public.Payment
        .where({
          id: payment.id,
          userId,
          status: "PENDING",
        })
        .update({
          status: "PAID",
          paidAt: new Date().toISOString(),
          metadata,
        });

      if (!updated) {
        throw new Error("Could not update payment status");
      }
    }

    const existingGrant = await tx.orm.public.AssessmentAccessGrant
      .where({
        userId,
        assessmentId: payment.assessmentId,
      })
      .first();

    const now = new Date().toISOString();

    if (existingGrant?.status === "ACTIVE") {
      return tx.orm.public.Payment
        .where({ id: payment.id, userId })
        .first();
    }

    if (existingGrant?.status === "REVOKED") {
      const grantUpdated = await tx.orm.public.AssessmentAccessGrant
        .where({ id: existingGrant.id })
        .update({
          paymentId: payment.id,
          status: "ACTIVE",
          grantedAt: now,
          revokedAt: null,
          updatedAt: now,
        });

      if (!grantUpdated) {
        throw new Error("Could not reactivate assessment access");
      }
    } else {
      await tx.orm.public.AssessmentAccessGrant.create({
        userId,
        assessmentId: payment.assessmentId,
        paymentId: payment.id,
        status: "ACTIVE",
        grantedAt: now,
        revokedAt: null,
        updatedAt: now,
      });
    }

    return tx.orm.public.Payment
      .where({ id: payment.id, userId })
      .first();
  });
};

export const createBkashPayment = async (params: {
  userId: number;
  assessmentId: number;
  payerReference: string;
}) => {
  const assessment = await db.orm.public.Assessment
    .where({ id: params.assessmentId })
    .first();

  if (!assessment || assessment.deletedAt) {
    throw new Error("Assessment not found");
  }

  if (assessment.status !== "PUBLISHED") {
    throw new Error("Only published assessments can be paid for");
  }

  const existingGrant = await db.orm.public.AssessmentAccessGrant
    .where({
      userId: params.userId,
      assessmentId: params.assessmentId,
      status: "ACTIVE",
    })
    .first();

  if (existingGrant) {
    throw new Error("You already have active access to this assessment");
  }

  const amount = Number(assessment.price);

  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("This assessment does not have a payable price");
  }

  const callbackURL = process.env.BKASH_CALLBACK_URL?.trim();

  if (!callbackURL) {
    throw new Error("BKASH_CALLBACK_URL is not configured");
  }

  const existingPendingPayment = await db.orm.public.Payment
    .where({
      userId: params.userId,
      assessmentId: assessment.id,
      provider: "BKASH",
      status: "PENDING",
    })
    .first();

  if (existingPendingPayment) {
    throw new Error("A payment is already pending for this assessment");
  }

  const transactionId = randomUUID();

  const localPayment = await db.orm.public.Payment.create({
    userId: params.userId,
    assessmentId: assessment.id,
    provider: "BKASH",
    status: "PENDING",
    amount,
    currency: "BDT",
    transactionId,
    metadata: {
      payerReference: params.payerReference,
    },
  });

  try {
    const token = await getBkashToken();
    const config = getConfig();

    const response = await axios.post(
      `${BKASH_BASE_URL}/tokenized/checkout/create`,
      {
        mode: "0011",
        payerReference: params.payerReference,
        callbackURL,
        amount: amount.toFixed(2),
        currency: "BDT",
        intent: "sale",
        merchantInvoiceNumber: transactionId,
      },
      {
        headers: {
          "X-App-Key": config.appKey,
          Authorization: token,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      },
    );

    const gatewayPaymentId = response.data.paymentID;
    const checkoutUrl = response.data.bkashURL;

    if (!gatewayPaymentId || !checkoutUrl) {
      throw new Error(
        "bKash response is missing paymentId or bkashURL",
      );
    }

    const updatedPayment = await db.orm.public.Payment
      .where({
        id: localPayment.id,
        userId: params.userId,
      })
      .update({
        providerPaymentId: gatewayPaymentId,
        providerSessionId: gatewayPaymentId,
        metadata: {
          payerReference: params.payerReference,
          gatewayCreateResponse: response.data,
        },
      });

    if (!updatedPayment) {
      throw new Error("Could not save the bKash payment reference");
    }

    const savedPayment = await db.orm.public.Payment
      .where({
        id: localPayment.id,
        userId: params.userId,
      })
      .first();

    return {
      transactionId,
      checkoutUrl,
      payment: savedPayment ? {
        id: savedPayment.id,
        transactionId: savedPayment.transactionId,
        status: savedPayment.status,
        amount: savedPayment.amount,
        currency: savedPayment.currency,
        assessmentId: savedPayment.assessmentId,
      } : null,
    };
  } catch (error) {
    await db.orm.public.Payment
      .where({
        id: localPayment.id,
        userId: params.userId,
        status: "PENDING",
        providerPaymentId: null,
      })
      .update({ status: "FAILED" });

    throw error;
  }
};

export const executeBkashPayment = async (
  gatewayPaymentId: string,
  userId: number,
) => {
  const localPayment = await db.orm.public.Payment
    .where({
      providerPaymentId: gatewayPaymentId,
      userId,
      provider: "BKASH",
    })
    .first();

  if (!localPayment) {
    throw new Error("Payment not found for this user");
  }

  if (localPayment.status === "PAID") {
    return finalizeSuccessfulPayment(
      localPayment.id,
      userId,
    );
  }

  if (localPayment.status !== "PENDING") {
    throw new Error("Only pending payments can be executed");
  }

  const token = await getBkashToken();
  const config = getConfig();

  let result: any;

  try {
    const response = await axios.post(
      `${BKASH_BASE_URL}/tokenized/checkout/execute`,
      { paymentID: gatewayPaymentId },
      {
        headers: {
          "X-App-Key": config.appKey,
          Authorization: token,
          "Content-Type": "application/json",
        },
        timeout: 15000,
      },
    );
    result = response.data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response) {
      throw new Error(
        String(error.response.data?.statusMessage ?? "bKash Execute API failed"),
      );
    }

    const queryResult = await queryBkashPayment(token, gatewayPaymentId);
    const queryAmount = Number(queryResult.amount);
    const queryStatus = String(queryResult.transactionStatus ?? "").toLowerCase();

    const verified =
      String(queryResult.statusCode) === "0000" &&
      String(queryResult.paymentID ?? "") === gatewayPaymentId &&
      String(queryResult.currency ?? "").toUpperCase() === "BDT" &&
      String(queryResult.merchantInvoice ?? queryResult.merchantInvoiceNumber ?? "") === localPayment.transactionId &&
      Number.isFinite(queryAmount) &&
      Math.abs(queryAmount - Number(localPayment.amount)) <= 0.001;

    if (!verified) {
      throw new Error("bKash Query could not verify the payment");
    }

    if (queryStatus === "completed") {
      return finalizeSuccessfulPayment(
        localPayment.id,
        userId,
        queryResult,
        "QUERY",
      );
    }

    if (queryStatus === "initiated") {
      await db.orm.public.Payment
        .where({
          id: localPayment.id,
          userId,
          status: "PENDING",
        })
        .update({ status: "FAILED" });

      throw new Error("Payment is still initiated. Please try payment again.");
    }

    throw new Error("bKash payment was not completed");
  }


  console.log(
    "BKASH EXECUTE RESPONSE:",
    JSON.stringify(result, null, 2),
  );

  const gatewayAmount = Number(result.amount);
  const gatewayStatus = String(
    result.transactionStatus ?? "",
  ).toLowerCase();

  if (
    String(result.statusCode) !== "0000" ||
    gatewayStatus !== "completed" ||
    String(result.paymentID ?? "") !== gatewayPaymentId ||
    String(result.currency ?? "").toUpperCase() !== "BDT" ||
    String(result.merchantInvoiceNumber ?? "") !== localPayment.transactionId ||
    !Number.isFinite(gatewayAmount) ||
    Math.abs(gatewayAmount - Number(localPayment.amount)) > 0.001
  ) {
    throw new Error(
      "bKash payment is not confirmed or its amount does not match",
    );
  }

  return finalizeSuccessfulPayment(
    localPayment.id,
    userId,
    result,
    "EXECUTE",
  );
};

export const getPaymentStatus = async (
  paymentId: number,
  userId: number,
) => {
  const payment = await db.orm.public.Payment
    .where({
      id: paymentId,
      userId,
      provider: "BKASH",
    })
    .first();

  if (!payment) {
    throw new Error("Payment not found");
  }

  if (payment.status === "PAID") {
    return finalizeSuccessfulPayment(payment.id, userId);
  }

  return payment;
};

export const handleBkashCallback = async (
  paymentID: string,
  callbackStatus: "success" | "failure" | "cancel",
) => {
  if (!paymentID?.trim()) {
    throw new Error("Invalid bKash payment ID");
  }

  const payment = await db.orm.public.Payment
    .where({
      providerPaymentId: paymentID,
      provider: "BKASH",
    })
    .first();

  if (!payment) {
    throw new Error("Payment not found for this callback");
  }

  if (payment.status === "PAID") {
    return finalizeSuccessfulPayment(payment.id, payment.userId);
  }

  if (payment.status !== "PENDING") {
    return payment;
  }

  if (callbackStatus === "success") {
    return executeBkashPayment(paymentID, payment.userId);
  }

  const updated = await db.orm.public.Payment
    .where({
      id: payment.id,
      userId: payment.userId,
      status: "PENDING",
    })
    .update({
      status: callbackStatus === "cancel" ? "CANCELLED" : "FAILED",
    });

  if (!updated) {
    return payment;
  }

  return db.orm.public.Payment
    .where({ id: payment.id, userId: payment.userId })
    .first();
};
