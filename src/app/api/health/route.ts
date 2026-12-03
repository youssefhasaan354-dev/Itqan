import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/config/env";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    supabaseConfigured: isSupabaseConfigured(),
    timestamp: new Date().toISOString(),
  });
}
