import { AuthForm } from "../auth-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="display text-3xl font-semibold">Welcome back</h1>
      <p className="mb-8 mt-2 text-muted">Pick up right where you left off.</p>
      <AuthForm mode="login" next={next} />
    </>
  );
}
