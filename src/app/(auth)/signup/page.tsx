import { AuthForm } from "../auth-form";

export const metadata = { title: "Create your account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="display text-3xl font-semibold">Start creating</h1>
      <p className="mb-8 mt-2 text-muted">Free plan includes 3 AI credits every month. No card needed.</p>
      <AuthForm mode="signup" next={next} />
    </>
  );
}
