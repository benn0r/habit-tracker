import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import Analytics from "@/app/Analytics";
import Dashboard from "./Dashboard";

export default async function AppPage() {
  if (!(await getUserId())) redirect("/");
  return (
    <>
      <Analytics />
      <Dashboard />
    </>
  );
}
