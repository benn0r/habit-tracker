import { NextResponse } from "next/server";
import { baseUrl } from "@/lib/oauth";

export async function POST(request: Request) {
  // Behind a proxy, request.url holds the container's own address.
  const response = NextResponse.redirect(`${baseUrl(request)}/`, 303);
  response.cookies.delete("ritual_session");
  return response;
}
