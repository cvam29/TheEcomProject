import { execFileSync } from "node:child_process";
import { COMPOSE, ROOT } from "./helpers";

// Removes the e2e stack and its data. E2E_KEEP=1 leaves it running (faster reruns, or to inspect it).
export default async function globalTeardown() {
  if (process.env.E2E_KEEP === "1") return;
  execFileSync("docker", [...COMPOSE, "down", "-v"], { cwd: ROOT, stdio: "inherit" });
}
