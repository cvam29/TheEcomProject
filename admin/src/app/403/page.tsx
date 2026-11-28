import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8">
      <h1 className="text-2xl font-semibold">No access</h1>
      <p className="text-muted-foreground">Your role doesn&apos;t include permission for this page.</p>
      <Link href="/" className="underline">
        Back to dashboard
      </Link>
    </main>
  );
}
