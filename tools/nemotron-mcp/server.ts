import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";

const WORKSPACE_ROOT = resolve(
  process.env.WORKSPACE_ROOT || resolve(import.meta.dir, "../..")
);
const NVIDIA_API_KEY = process.env.NVIDIA_API_KEY || "";
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || "";

type Provider = "nim" | "openrouter";

interface WorkerTask {
  task_id: string;
  target_file: string;
  context_files?: string[];
  instructions: string;
  provider?: Provider | "auto";
}

function safeResolve(relPath: string): string {
  const full = resolve(WORKSPACE_ROOT, relPath);
  const rel = relative(WORKSPACE_ROOT, full);
  if (rel.startsWith("..") || /^[a-zA-Z]:/.test(rel)) {
    throw new Error(`Path escapes workspace: ${relPath}`);
  }
  return full;
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/^```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)\r?\n```$/);
  return match ? match[1] : trimmed;
}

async function callProvider(
  provider: Provider,
  systemPrompt: string,
  userPrompt: string
): Promise<string> {
  const isNim = provider === "nim";
  const url = isNim
    ? "https://integrate.api.nvidia.com/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const apiKey = isNim ? NVIDIA_API_KEY : OPENROUTER_API_KEY;
  const model = isNim
    ? "nvidia/nemotron-3.5-super-vl-120b-a12b"
    : "nvidia/nemotron-3.5-super-vl:free";

  if (!apiKey || apiKey.startsWith("PASTE_YOUR_")) {
    throw new Error(`Missing valid API key for provider: ${provider}`);
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature: 0.15,
      max_tokens: 16384,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`${provider.toUpperCase()} HTTP ${res.status}: ${errText.slice(0, 250)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(`${provider.toUpperCase()} returned empty content`);
  }
  return stripCodeFences(content);
}

async function runSingleWorker(task: WorkerTask, index: number) {
  const hasNim = Boolean(NVIDIA_API_KEY) && !NVIDIA_API_KEY.startsWith("PASTE_YOUR_");
  const primary: Provider =
    task.provider && task.provider !== "auto"
      ? task.provider
      : index < 2 && hasNim
        ? "nim"
        : "openrouter";
  const fallback: Provider = primary === "nim" ? "openrouter" : "nim";

  const targetAbs = safeResolve(task.target_file);
  const existingCode = existsSync(targetAbs) ? readFileSync(targetAbs, "utf8") : "";

  const contextBlocks = (task.context_files || [])
    .map((rel) => {
      const abs = safeResolve(rel);
      if (!existsSync(abs)) return `--- ${rel} (NOT FOUND) ---`;
      return `--- ${rel} ---\n${readFileSync(abs, "utf8")}`;
    })
    .join("\n\n");

  const systemPrompt = [
    "You are an expert TypeScript / Next.js / Fastify implementation worker.",
    "Return ONLY the complete, valid file contents for the target file.",
    "Do NOT include markdown explanations, commentary, or extra prose.",
    "Preserve existing imports, types, and conventions unless instructed to change them.",
  ].join(" ");

  const userPrompt = [
    `TARGET FILE: ${task.target_file}`,
    contextBlocks ? `\nREFERENCE CONTEXT FILES:\n${contextBlocks}` : "",
    existingCode
      ? `\nCURRENT CONTENT OF ${task.target_file}:\n${existingCode}`
      : `\n(This is a new file to create.)`,
    `\nIMPLEMENTATION INSTRUCTIONS:\n${task.instructions}`,
  ].join("\n");

  let usedProvider = primary;
  let generatedCode: string;

  try {
    generatedCode = await callProvider(primary, systemPrompt, userPrompt);
  } catch {
    generatedCode = await callProvider(fallback, systemPrompt, userPrompt);
    usedProvider = fallback;
  }

  mkdirSync(dirname(targetAbs), { recursive: true });
  writeFileSync(targetAbs, generatedCode, "utf8");

  const diffProc = Bun.spawnSync(["git", "diff", "--unified=2", "--", task.target_file], {
    cwd: WORKSPACE_ROOT,
  });
  const diffOutput = diffProc.stdout.toString().trim();

  return {
    task_id: task.task_id,
    target_file: task.target_file,
    provider: usedProvider,
    lines_written: generatedCode.split("\n").length,
    diff: diffOutput ? diffOutput.slice(0, 3500) : "(New untracked file written)",
  };
}

function runTypechecks(explicitTsconfig?: string): string {
  const candidates = explicitTsconfig
    ? [explicitTsconfig]
    : [
        "tsconfig.json",
        "frontend/tsconfig.json",
        "backend/tsconfig.json",
        "apps/web/tsconfig.json",
        "apps/server/tsconfig.json",
      ].filter((p) => existsSync(resolve(WORKSPACE_ROOT, p)));

  if (candidates.length === 0) {
    return "SKIPPED (no tsconfig.json found)";
  }

  const results: string[] = [];
  for (const cfg of candidates) {
    const proc = Bun.spawnSync(["bunx", "tsc", "--noEmit", "-p", cfg], {
      cwd: WORKSPACE_ROOT,
    });
    const out = (proc.stdout.toString() + proc.stderr.toString()).trim();
    if (proc.exitCode === 0) {
      results.push(`${cfg}: PASS (0 errors)`);
    } else {
      results.push(`${cfg}: FAIL (exit ${proc.exitCode})\n${out.slice(0, 2000)}`);
    }
  }
  return results.join("\n");
}

const server = new Server(
  { name: "omniplay-nemotron-workers", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "dispatch_nemotron_workers",
      description:
        "Dispatches 1 to 3 independent coding tasks in parallel to Nemotron 3.5 Super workers (2 on NVIDIA NIM, 1 on OpenRouter with auto-fallback), writes files, and runs TypeScript verification.",
      inputSchema: {
        type: "object",
        properties: {
          tasks: {
            type: "array",
            minItems: 1,
            maxItems: 3,
            description: "Up to 3 independent file tasks. Each task must target a distinct file path.",
            items: {
              type: "object",
              properties: {
                task_id: { type: "string" },
                target_file: { type: "string", description: "Relative path from workspace root" },
                context_files: {
                  type: "array",
                  items: { type: "string" },
                  description: "Read-only reference files (shared types, schemas, related components)",
                },
                instructions: {
                  type: "string",
                  description: "Exact specification of types, functions, exports, and behavior to implement",
                },
                provider: {
                  type: "string",
                  enum: ["auto", "nim", "openrouter"],
                  default: "auto",
                },
              },
              required: ["task_id", "target_file", "instructions"],
            },
          },
          tsconfig_path: {
            type: "string",
            description: "Optional specific tsconfig.json path for typechecking",
          },
        },
        required: ["tasks"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name !== "dispatch_nemotron_workers") {
    throw new Error(`Unknown tool: ${request.params.name}`);
  }

  const args = request.params.arguments as {
    tasks: WorkerTask[];
    tsconfig_path?: string;
  };

  if (!args.tasks || args.tasks.length === 0 || args.tasks.length > 3) {
    return {
      isError: true,
      content: [{ type: "text", text: "Provide between 1 and 3 tasks per batch." }],
    };
  }

  const targets = args.tasks.map((t) => safeResolve(t.target_file));
  if (new Set(targets).size !== targets.length) {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: "Conflict rejected: Two parallel tasks cannot write to the same target_file in one wave.",
        },
      ],
    };
  }

  const settled = await Promise.allSettled(
    args.tasks.map((task, idx) => runSingleWorker(task, idx))
  );

  const workerReports = settled.map((res, idx) => {
    const t = args.tasks[idx];
    if (res.status === "fulfilled") {
      return `### [${res.value.task_id}] ${res.value.target_file} (via ${res.value.provider}, ${res.value.lines_written} lines)\n\`\`\`diff\n${res.value.diff}\n\`\`\``;
    }
    return `### [${t.task_id}] ${t.target_file} — FAILED\nError: ${String(res.reason)}`;
  });

  const tscSummary = runTypechecks(args.tsconfig_path);

  return {
    content: [
      {
        type: "text",
        text: `${workerReports.join("\n\n")}\n\n### TypeScript Verification\n${tscSummary}`,
      },
    ],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
