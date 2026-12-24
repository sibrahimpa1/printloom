import { AuthForm } from "../auth-form";

export const metadata = { title: "Create account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <><h1 className="title mb-5">Create account</h1><AuthForm mode="signup" next={(await searchParams).next} /></>;
}
