import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import Analytics from "@/app/Analytics";
import Vacations from "./Vacations";

export default async function VacationsPage() {
  if (!(await getUserId())) redirect("/");
  return (
    <>
      <Analytics />
      <Vacations />
    </>
  );
}
