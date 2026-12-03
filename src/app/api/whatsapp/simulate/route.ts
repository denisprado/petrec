import { NextResponse } from "next/server";
import { processWhatsAppMessage } from "@/lib/whatsappBot";
import { getSessionFromRequest } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const session = getSessionFromRequest(request);
    if (!session?.userId) {
      return NextResponse.json(
        { error: "Autenticação obrigatória para utilizar o simulador." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const result = await processWhatsAppMessage({
      fromPhone: body.fromPhone,
      messageText: body.messageText,
      userId: body.userId || session.userId,
      mediaType: body.mediaType,
      mediaBase64: body.mediaBase64,
      mediaMimeType: body.mediaMimeType,
    });
    return NextResponse.json(result);
  } catch (error: any) {
    console.error("WhatsApp simulate error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
