// Fail fast unless the API (docker compose up -d --build) is running.
export default async function globalSetup() {
  const res = await fetch("http://localhost:8080/health").catch(() => null);
  if (res?.status !== 200)
    throw new Error("API not reachable at http://localhost:8080 - run `docker compose up -d --build` first");
}
