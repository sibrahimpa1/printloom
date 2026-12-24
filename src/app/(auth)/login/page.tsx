import { AuthForm } from "../auth-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <><h1 className="title mb-5">Log in</h1><AuthForm mode="login" next={(await searchParams).next} /></>;
}
