export default function Home() {
  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-4xl font-semibold tracking-tight text-slate-100">
        Welcome to MakeApp
      </h1>
      <p className="max-w-2xl text-lg text-slate-300">
        This Next.js 14 starter is configured with the App Router, TypeScript, and
        Tailwind CSS so you can focus on building product experiences instead of
        wiring infrastructure. Use this page as a sandbox while you develop new
        features.
      </p>
    </section>
  );
}
