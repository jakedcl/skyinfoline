import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: {
    "/*": ["./catalog/*.jsonl", "./.catalog/*.jsonl"],
    "/api/mcp": ["./catalog/*.jsonl", "./catalog/*.json", "./.catalog/*.jsonl", "./.catalog/*.json"],
  },
};

export default config;
