export const TRUSTED_ORIGINS = [
  "travelapp://",
  "exp://**",
  "https://dcrcnd63qlhu4.cloudfront.net",
  "https://lij4o25cnxkdw2viioynd7xzdy0czwrk.lambda-url.us-east-1.on.aws",
  "https://pezqajenysa3qbztgppxoafwgy0uwmry.lambda-url.us-east-1.on.aws",
  "http://localhost:8081",
  "http://localhost:8082",
  "http://localhost:3000",
  "http://127.0.0.1:8081",
  "http://127.0.0.1:8082",
  "http://127.0.0.1:3000",
  "http://localhost:*",
  "http://127.0.0.1:*",
] as const;

const EXACT_ALLOWED_ORIGINS = new Set<string>([
  "https://dcrcnd63qlhu4.cloudfront.net",
  "https://lij4o25cnxkdw2viioynd7xzdy0czwrk.lambda-url.us-east-1.on.aws",
  "https://pezqajenysa3qbztgppxoafwgy0uwmry.lambda-url.us-east-1.on.aws",
  "http://localhost:8081",
  "http://localhost:8082",
  "http://localhost:3000",
  "http://127.0.0.1:8081",
  "http://127.0.0.1:8082",
  "http://127.0.0.1:3000",
]);

export function resolveCorsOrigin(origin: string | undefined): string {
  if (!origin) return "*";
  if (EXACT_ALLOWED_ORIGINS.has(origin)) return origin;
  if (
    origin.startsWith("travelapp://") ||
    origin.startsWith("exp://") ||
    origin.startsWith("http://192.168.") ||
    origin.startsWith("http://localhost:")
  ) {
    return origin;
  }
  return "";
}
