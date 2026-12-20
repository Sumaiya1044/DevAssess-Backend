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
          wait: true,
        },
        timeout: 15000,
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
      },
    );

    return {
      stdout: response.data.stdout ?? null,
      stderr: response.data.stderr ?? null,
      compileOutput: response.data.compile_output ?? null,
      status: response.data.status?.description ?? "Unknown",
      time: response.data.time ?? null,
      memory: response.data.memory ?? null,
    };
  } catch (error) {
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
