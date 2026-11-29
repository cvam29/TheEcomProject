import { execFileSync } from "node:child_process";
import { API_URL, COMPOSE, ROOT } from "./helpers";

// Starts (or updates) the storefront's isolated e2e stack and waits until the API answers.
export default async function globalSetup() {
  execFileSync("docker", [...COMPOSE, "up", "-d", "--build", "--wait"], { cwd: ROOT, stdio: "inherit" });
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${API_URL}/health`).catch(() => null);
    if (res?.status === 200) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`e2e API not healthy at ${API_URL}: docker ${COMPOSE.join(" ")} logs api`);
}
