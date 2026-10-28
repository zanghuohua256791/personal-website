import { NextResponse } from "next/server";
import { getUpcomingGames } from "@/lib/upcoming-games";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { games, sources } = await getUpcomingGames();
    return NextResponse.json({
      success: true,
      items: games,
      count: games.length,
      sources,
    });
  } catch (error) {
    console.error("Failed to fetch upcoming games:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch upcoming games" },
      { status: 500 },
    );
  }
}
