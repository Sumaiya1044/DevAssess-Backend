
import axios from "axios";
import AppError from "../../utils/AppError.js";

const JUDGE0_URL = process.env.JUDGE0_API_URL;

const LANGUAGE_IDS: Record<string, number> = {
  python: 100,
  javascript: 102,
  cpp: 105,
};

interface ExecuteCodePayload {
  code: string;
  language: string;
  input: string;
}

const delay = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

const executeCode = async (payload: ExecuteCodePayload) => {
  if (!JUDGE0_URL) {
    throw new AppError(500, "Judge0 API URL is not configured");
  }

  const languageId = LANGUAGE_IDS[payload.language];

  if (!languageId) {
    throw new AppError(400, "Unsupported programming language");
  }

  try {
    const response = await axios.post(
      `${JUDGE0_URL}/submissions`,
      {
        language_id: languageId,
        source_code: payload.code,
        stdin: payload.input,
        cpu_time_limit: 2,
        wall_time_limit: 5,
        memory_limit: 128000,
      },
      {
        params: {
          base64_encoded: false,
          wait: false,
        },
        timeout: 15000,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      },
    );

    const token = response.data.token;

    if (!token) {
      throw new AppError(502, "Judge0 did not return a submission token");
    }

    let result;

    for (let attempt = 0; attempt < 15; attempt++) {
      await delay(1000);

      const resultResponse = await axios.get(
        `${JUDGE0_URL}/submissions/${encodeURIComponent(token)}`,
        {
          params: {
            base64_encoded: false,
          },
          timeout: 10000,
          headers: {
            Accept: "application/json",
          },
        },
      );

      result = resultResponse.data;

      // Status ID 1 = In Queue
      // Status ID 2 = Processing
      if (result.status?.id > 2) {
        return {
          stdout: result.stdout ?? null,
          stderr: result.stderr ?? null,
          compileOutput: result.compile_output ?? null,
          status: result.status?.description ?? "Unknown",
          time: result.time ?? null,
          memory: result.memory ?? null,
        };
      }
    }

    throw new AppError(
      504,
      "Code execution timed out. Please try again.",
    );
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    if (axios.isAxiosError(error)) {
      throw new AppError(
        502,
        "Code execution service is temporarily unavailable",
      );
    }

    throw error;
  }
};

export const Judge0Services = {
  executeCode,
};
