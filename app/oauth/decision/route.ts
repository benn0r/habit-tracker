import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { getTranslator } from "@/lib/i18n/server";
import { validTimezone } from "@/lib/oauth";
import { isSameOrigin, oauthFor } from "@/lib/oauth-http";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const form = await request.formData();
  const location = oauthFor(request).decide(
    String(form.get("request") || ""),
    form.get("decision") === "allow",
    userId,
    validTimezone(form.get("timezone")),
  );
  if (!location) {
    const { t } = await getTranslator();
    return new NextResponse(`${t("consent.expired")}. ${t("consent.expiredText")}`, { status: 400 });
  }
  return NextResponse.redirect(location, 303);
}
