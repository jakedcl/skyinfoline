import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: { "/*": ["./catalog/*.jsonl", "./.catalog/*.jsonl"] },
};

export default config;
